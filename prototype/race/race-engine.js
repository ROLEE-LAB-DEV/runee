/*
 * 방 A 확정 뒤 바꿀 숫자
 * RP는 sim/v03/race.py의 값을 옮겼다. 코스와 화면에서 쓰는 기본값도 여기서 관리한다.
 *
 * 합산 맛보기는 나이·성별 보정을 생략하고, 내 실제 기록 ±8%로 체급 편성을 흉내 낸다.
 * 지난 기록에 따른 체급과 즉시 승급은 생략한다. 장비·이력 아이템·펫 효과는 0이다.
 */
const RaceEngine = (() => {
  "use strict";

  const { characters, opponentNames, opponentPool } = typeof window !== "undefined" && window.RUNEE_CHARACTERS
    ? { characters: window.RUNEE_CHARACTERS, opponentNames: window.RUNEE_OPPONENT_NAMES, opponentPool: window.RUNEE_OPPONENT_POOL }
    : require("./characters.js");

  const CONFIG = {
    RP: {
      v0: 3.3, v1: 0.004,
      a_early: 0.375, a_late: 0.25, late_from: 0.5,
      a_final: 0.625, final_from: 0.8,
      cap0: 60, cap1: 0.5, eff1: 0.004,
      kick0: 0.04, kick1: 0.07, tank_use: 0.92,
      draft_gap: 1, draft_save: 0.06,
      war_gap: 1, war: 0.06, war_until: 0.5,
      pass_cost: 0.25,
      block_gap: 3, block_p: 0.08, block_max: 0.4, block_factor: 0.5, block_len: 0.5,
      up_slow: 3, up_cost: 4, down_fast: 1.5, down_cost: 3,
      floor: 0.86, sigma: 0.02,
      plan: {
        선행: { r: [1.02, 1, 1], kick_at: 0.90, kick_mult: 0.9 },
        균형: { r: [1, 1, 1], kick_at: 0.88, kick_mult: 1, adaptive: 2, adapt_cap: 1.02 },
        추입: { r: [0.98, 1, 1], kick_at: 0.80, kick_mult: 1.3 },
      },
      phases: [0.3, 0.7],
    },
    dist: 5000,
    distances: [3000, 5000, 10000],
    combined: { dist: 5000, H: 1.0, realSpread: 0.08, min: 1200, max: 2400, initial: 1680 },
    steps: 100,
    courseKinds: ["평지", "언덕", "막판언덕"],
    grades: {
      평지: [],
      언덕: [[0.30, 0.40, 0.03], [0.40, 0.50, -0.03]],
      막판언덕: [[0.80, 0.92, 0.03]],
    },
    strategies: {
      선행: "초반에 앞자리를 잡기 좋지만, 선행끼리 선두를 다투면 체력을 더 써요.",
      균형: "고른 속도로 달리다가 후반에 남는 체력을 나눠 써요.",
      추입: "초반에 바람막이로 체력을 아끼고 막판에 길게 가속해요. 앞이 막힐 수도 있어요.",
    },
    statNames: ["심폐력", "지속력", "지구력", "스퍼트", "각력"],
    statExplanations: [
      "초반 속도와 체력 소모에 영향을 줘요.",
      "기본 달리기 속도에 영향을 줘요.",
      "후반 속도와 남은 체력에 영향을 줘요.",
      "막판 속도와 가속에 영향을 줘요.",
      "초반과 막판 속도, 언덕에서 쓰는 체력에 영향을 줘요.",
    ],
    closeFinishRatio: 0.008,
    defaultCondition: 50,
    oppSpread: 5,
    oppTotalSpread: 3,
    oppCondition: [40, 65],
    oppShapeLimit: 2,
    oppPreferredStrategyChance: 0.6,
    oppStrategyThresholds: { 추입: 15, 선행: 25 },
    watchSeconds: 45,
    samples: characters,
  };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const sum = values => values.reduce((total, value) => total + value, 0);
  const effectiveBlocks = new WeakSet();

  function startDelay(value) {
    const delay = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
    return Number.isFinite(delay) && delay > 0 ? delay : 0;
  }

  function makeRng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let mixed = Math.imul(state ^ (state >>> 15), state | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  function course(dist = CONFIG.dist, kind = CONFIG.courseKinds[0], steps = CONFIG.steps) {
    const grades = new Array(steps).fill(0);
    for (const [from, to, grade] of CONFIG.grades[kind] ?? []) {
      for (let j = 0; j < steps; j++) {
        if (j / steps >= from && j / steps < to) grades[j] = grade;
      }
    }
    return { dist, kind, steps, grades };
  }

  function cond_factor(condition) {
    return clamp(1 - (condition - 50) * 0.01, 0.8, 1.2);
  }

  function race(entrants, crs, rng, P = CONFIG.RP) {
    const { dist: D, steps: N, grades } = crs;
    const step = D / N;
    const cap50 = P.cap0 + P.cap1 * 50;
    const k = P.tank_use * cap50 / D;
    const runners = entrants.map(({ stats: s, strat, cond = CONFIG.defaultCondition, delay = 0 }) => {
      const amp = P.sigma * cond_factor(cond);
      const u = -amp + (amp - (-amp)) * rng();
      const average = sum(s) / 5;
      const capacity = P.cap0 + P.cap1 * (50 + s[2] - average);
      return {
        vc: (P.v0 + P.v1 * s[1]) * (1 + u),
        tank: capacity, capacity,
        eff: clamp(1 - P.eff1 * (s[0] - average), 0.7, 1.3),
        legrel: s[4] - average,
        kmax: P.kick0 + P.kick1 * s[3] / 100,
        earlyStat: 0.7 * s[0] + 0.3 * s[4],
        lateStat: s[2],
        finalStat: 0.7 * s[3] + 0.3 * s[4],
        strat, plan: P.plan[strat], t: startDelay(delay), blockedUntil: -1, blockEvent: null,
        kicking: false, exhausted: false, hasFought: false,
      };
    });
    // perStep의 첫 값은 출발선(0m) 통과 시각이다. tankPct는 구간 종료 때부터 기록한다.
    const perStep = runners.map(({ t }) => {
      const times = new Array(N + 1);
      times[0] = t;
      return times;
    });
    const tankPct = runners.map(() => new Array(N));
    const events = [];
    const order = runners.map((_, i) => i);
    const rankBefore = new Array(runners.length);
    const tj = new Array(runners.length);
    const byTime = (a, b) => runners[a].t - runners[b].t || a - b;
    order.sort(byTime);

    for (let j = 0; j < N; j++) {
      const d0 = j * step;
      const frac = j / N;
      const rem = D - d0;
      const g = grades[j];
      for (let i = 0; i < runners.length; i++) {
        tj[i] = runners[i].t;
        rankBefore[order[i]] = i;
      }
      const previousLeader = order[0];
      let frontLeaders = 0;
      if (j > 0 && frac < P.war_until) {
        for (const i of order) {
          if (tj[i] - tj[previousLeader] > P.war_gap) break;
          if (runners[i].strat === "선행") frontLeaders++;
        }
      }

      for (let idx = 0; idx < order.length; idx++) {
        const i = order[idx];
        const x = runners[i];
        const pl = x.plan;
        const draft = j > 0 && idx > 0 && tj[i] - tj[order[idx - 1]] <= P.draft_gap;
        const war = frontLeaders >= 2 && x.strat === "선행" && tj[i] - tj[previousLeader] <= P.war_gap;
        if (war && !x.hasFought) {
          x.hasFought = true;
          events.push({ step: j, who: i, type: "선두 다툼", time: tj[i] });
        }
        let dm = x.eff * (draft ? 1 - P.draft_save : 1) * (war ? 1 + P.war : 1);
        let hs = 1;
        if (g > 0) {
          const hillFactor = Math.max(0.5, 1 - 0.6 * x.legrel / 100);
          dm *= 1 + P.up_cost * g * hillFactor;
          hs = 1 - P.up_slow * g * hillFactor;
        } else if (g < 0) {
          dm *= 1 + P.down_cost * (-g) * Math.max(0, 0.5 - x.legrel / 100);
          hs = 1 + P.down_fast * (-g);
        }
        let r;
        if (frac >= pl.kick_at) {
          if (!x.kicking) {
            x.kicking = true;
            let cnt = 0;
            for (let ahead = 0; ahead < idx; ahead++) {
              if (tj[i] - tj[order[ahead]] <= P.block_gap) cnt++;
            }
            if (rng() < Math.min(P.block_max, P.block_p * cnt)) {
              x.blockedUntil = frac + (1 - pl.kick_at) * P.block_len;
              x.blockEvent = { step: j, who: i, type: "막힘", time: tj[i] };
              events.push(x.blockEvent);
            }
            events.push({ step: j, who: i, type: "스퍼트 시작", time: tj[i] });
          }
          const blocked = frac < x.blockedUntil;
          const mult = pl.kick_mult * (blocked ? P.block_factor : 1);
          const desired = 1 + x.kmax * mult;
          const feasible = (Math.max(x.tank, 0) / (k * dm * rem)) ** (1 / 3);
          const limit = Math.max(feasible, P.floor);
          r = Math.min(desired, limit);
          if (blocked && x.tank > 0 && r < Math.min(1 + x.kmax * pl.kick_mult, limit)) {
            effectiveBlocks.add(x.blockEvent);
          }
        } else {
          const phase = frac < P.phases[0] ? 0 : (frac < P.phases[1] ? 1 : 2);
          r = pl.r[phase];
          const need = k * dm * rem;
          if (pl.adaptive && phase >= pl.adaptive && x.tank > need) {
            r = Math.max(r, Math.min(pl.adapt_cap ?? 1.03, (x.tank / (k * dm * rem)) ** (1 / 3)));
          }
          if (x.tank < need) {
            r = Math.min(r, Math.max(P.floor, (Math.max(x.tank, 0) / (k * dm * rem)) ** (1 / 3)));
          }
        }
        if (x.tank <= 0) {
          r = P.floor;
          if (!x.exhausted) {
            x.exhausted = true;
            events.push({ step: j, who: i, type: "탈진", time: tj[i], grade: g, late: frac >= P.final_from });
          }
        }
        let pm = 1;
        if (frac < 0.3) pm += P.a_early * (x.earlyStat - 50) / 100;
        if (frac >= P.late_from) pm += P.a_late * (x.lateStat - 50) / 100;
        if (frac >= P.final_from) pm += P.a_final * (x.finalStat - 50) / 100;
        const v = x.vc * r * hs * pm;
        if (x.tank > 0) x.tank -= k * dm * r ** 3 * step;
        x.t += step / v;
      }

      order.sort(byTime);
      for (let rank = 0; rank < order.length; rank++) {
        const i = order[rank];
        const x = runners[i];
        const passed = j > 0 ? rankBefore[i] - rank : 0;
        if (passed > 0) {
          x.tank -= P.pass_cost * passed;
          if (rank <= 2) events.push({ step: j, who: i, type: "추월", time: x.t, n: passed });
        }
        perStep[i][j + 1] = x.t;
        tankPct[i][j] = Math.max(0, x.tank) / x.capacity * 100;
      }
      if (j > 0 && order[0] !== previousLeader) {
        events.push({ step: j, who: order[0], type: "선두", time: runners[order[0]].t });
      }
    }
    return { times: runners.map(x => x.t), perStep, tankPct, events, order, course: crs };
  }

  function simulate({ entrants, courseKind = CONFIG.courseKinds[0], dist = CONFIG.dist, seed = 0 }) {
    return race(entrants, course(dist, courseKind), makeRng(seed));
  }

  function makeField({ me, courseKind = CONFIG.courseKinds[0], seed = 0 }) {
    // 매칭과 경주의 난수열을 분리하고 코스는 매칭 씨앗에 섞는다.
    const rng = makeRng((seed >>> 0) ^ 0xA341316C ^ CONFIG.courseKinds.indexOf(courseKind));
    const { oppSpread, oppTotalSpread, oppCondition, oppShapeLimit, oppPreferredStrategyChance,
      oppStrategyThresholds, strategies, samples } = CONFIG;
    const total = sum(me.stats);
    const [low, high] = oppCondition;
    const strategyNames = Object.keys(strategies);
    const pick = values => values[Math.floor(rng() * values.length)];
    const shapeCounts = new Map();
    return opponentNames.map((name, index) => {
      const shape = pick(samples.filter(sample => (shapeCounts.get(sample.id) ?? 0) < oppShapeLimit));
      shapeCounts.set(shape.id, (shapeCounts.get(shape.id) ?? 0) + 1);
      // 견본과 체급이 다르면 모든 능력치에 같은 폭으로 값을 더하거나 뺀다.
      const shift = (total - sum(shape.stats)) / shape.stats.length;
      const base = shape.stats.map(value => clamp(Math.round(value + shift), 0, 100));
      while (sum(base) !== Math.round(total)) {
        const direction = Math.sign(total - sum(base));
        const eligible = base.map((_, i) => i).filter(i => base[i] + direction >= 0 && base[i] + direction <= 100);
        const closest = eligible.reduce((a, b) => direction * (base[b] - shape.stats[b]) <
          direction * (base[a] - shape.stats[a]) ? b : a);
        base[closest] += direction;
      }
      const lower = base.map(value => Math.max(0, value - oppSpread));
      const upper = base.map(value => Math.min(100, value + oppSpread));
      const stats = lower.map((min, i) => min + Math.floor(rng() * (upper[i] - min + 1)));
      const initialTotal = sum(stats);
      const target = clamp(initialTotal, Math.ceil(total - oppTotalSpread), Math.floor(total + oppTotalSpread));
      const direction = Math.sign(target - initialTotal);
      for (let remaining = Math.abs(target - initialTotal); remaining > 0; remaining--) {
        const available = stats.map((value, i) => i).filter(i => direction > 0 ? stats[i] < upper[i] : stats[i] > lower[i]);
        stats[pick(available)] += direction;
      }
      const cond = low + Math.floor(rng() * (high - low + 1));
      const kickGap = stats[3] - stats[2];
      const preferred = kickGap >= oppStrategyThresholds.추입 ? "추입"
        : kickGap <= -oppStrategyThresholds.선행 ? "선행" : "균형";
      const usePreferred = rng() < oppPreferredStrategyChance;
      const randomStrategy = pick(strategyNames);
      const strat = usePreferred ? preferred : randomStrategy;
      const id = opponentPool[index % opponentPool.length];
      return { ...samples.find(sample => sample.id === id), name, shapeId: shape.id, stats, strat, cond };
    });
  }

  function assignRealRecords(entrants, myRecord, seed) {
    const { realSpread } = CONFIG.combined;
    const rng = makeRng((seed >>> 0) ^ 0x94D049BB);
    const low = Math.ceil(myRecord * (1 - realSpread));
    const high = Math.floor(myRecord * (1 + realSpread));
    return entrants.map((entrant, i) => ({
      ...entrant,
      realTime: i === 0 ? myRecord : low + Math.floor(rng() * (high - low + 1)),
    }));
  }

  function withStartDelays(entrants) {
    const { H, dist } = CONFIG.combined;
    const { v0, v1 } = CONFIG.RP;
    const totalCruise = sum(entrants.map(entrant => entrant.stats[1]));
    const referenceTime = dist / (v0 + v1 * totalCruise / entrants.length);
    const best = Math.min(...entrants.map(entrant => entrant.realTime));
    return entrants.map(entrant => ({
      ...entrant, delay: H * referenceTime * (entrant.realTime / best - 1),
    }));
  }

  function analyze(result, entrants, myIndex) {
    const { perStep, events, course: crs } = result;
    const { steps } = crs;
    const stats = entrants[myIndex].stats;
    const opponents = entrants.filter((_, i) => i !== myIndex);
    const average = stats.map((value, k) => opponents.length
      ? sum(opponents.map(e => e.stats[k])) / opponents.length : value);
    const sectionNames = ["초반", "중반", "후반", "막판"];
    const boundaries = [0, 0.3, CONFIG.RP.late_from, CONFIG.RP.final_from, 1]
      .map(fraction => Math.round(fraction * steps));
    const timeAt = (i, boundary) => perStep[i][boundary];
    const ranks = times => times.map((time, i) => 1 + times.filter((other, j) =>
      other < time || (time === other && j < i)).length);
    const rankAt = boundary => ranks(perStep.map((_, i) => timeAt(i, boundary)))[myIndex];
    const simultaneousStart = perStep.every(times => times[0] === perStep[0][0]);
    const sections = sectionNames.map((name, i) => {
      const start = boundaries[i];
      const end = boundaries[i + 1];
      const times = perStep.map((_, runner) => timeAt(runner, end) - timeAt(runner, start));
      // 동시 출발이면 첫 통과 지점부터 실제 순위 변화를 센다.
      const rankStart = start === 0 && simultaneousStart ? 1 : start;
      return { name, startRank: rankAt(rankStart), endRank: rankAt(end), timeRank: ranks(times)[myIndex], time: times[myIndex] };
    });
    const hillStart = crs.grades.findIndex(grade => grade > 0);
    const hillEnd = crs.grades.findIndex((grade, i) => i > hillStart && grade <= 0);
    const rise = hillStart < 0 ? 0 : rankAt(hillStart) - rankAt(hillEnd < 0 ? steps : hillEnd);
    const sectionStats = [[0, 4], [], [2], [3, 4]];
    const biggestChange = sections
      .map((section, i) => ({ ...section, stats: sectionStats[i], change: section.startRank - section.endRank }))
      .filter(section => Math.abs(section.change) >= 2 && section.stats.some(k =>
        Math.sign(stats[k] - average[k]) === Math.sign(section.change)))
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
    const mine = events.filter(event => event.who === myIndex);
    const had = type => mine.some(event => event.type === type);
    const block = mine.find(event => event.type === "막힘");
    const delay = timeAt(myIndex, 0);
    const finishRank = rankAt(steps);
    const runningRank = ranks(perStep.map(times => times[steps] - times[0]))[myIndex];
    const seconds = value => Number(value.toFixed(2)) || value;
    const numbers = k => "(내 " + stats[k] + " / 상대 평균 " + Math.round(average[k] * 10) / 10 + ")";
    const move = delta => Math.abs(delta) + "칸 " + (delta > 0 ? "앞섰어요." : "밀렸어요.");
    const statDifference = (k, delta) => {
      const comparison = Math.sign(stats[k] - average[k]);
      const label = CONFIG.statNames[k] + " " + numbers(k);
      if (comparison === Math.sign(delta)) {
        return label + (comparison > 0 ? "이 더 높았어요." : "이 더 낮았어요.");
      }
      return "이 구간에 영향을 주는 능력치는 " + label + "예요.";
    };

    let reason;
    if (delay > 0 && runningRank <= 3 && runningRank < finishRank) {
      reason = seconds(delay) + "초 늦게 출발해 달린 시간은 " + runningRank +
        "위였지만 결승에는 " + finishRank + "위로 들어왔어요.";
    } else if (block && effectiveBlocks.has(block)) {
      reason = "스퍼트 때 앞에 선수가 있어 속도가 덜 올랐어요.";
    } else if (block) {
      reason = "스퍼트를 시작할 때 앞에 선수가 있었어요.";
    } else if (had("탈진")) {
      reason = "체력이 바닥나 속도가 떨어졌어요. 남은 체력에는 지구력이 영향을 줘요.";
    } else if (Math.abs(rise) >= 2) {
      reason = "오르막에서 " + move(rise) + " " + statDifference(4, rise);
    } else if (biggestChange) {
      const comparisons = biggestChange.stats.map(k => CONFIG.statNames[k] + " " + numbers(k));
      reason = biggestChange.name + " 구간에서 " + move(biggestChange.change) +
        " " + comparisons.join(" · ") + " 수치가 이 구간 속도에 영향을 줘요.";
    } else if (had("선두 다툼") && entrants[myIndex].strat === "선행") {
      reason = "선행끼리 자리 다툼으로 체력을 더 썼어요.";
    } else {
      const [winner, second] = result.order;
      const won = winner === myIndex;
      reason = "결승선을 " + finishRank + "위로 통과했어요.";
      if (second !== undefined) {
        const gap = result.times[won ? second : myIndex] - result.times[winner];
        reason += " " + (won ? "2위" : "1위") + "와 " + seconds(gap) + "초 차이였어요.";
      }
    }
    return { reason, sections };
  }

  function commentary(events, entrants, myIndex) {
    const lines = {
      선두: (name, subject) => subject + " 선두로 나섭니다",
      "스퍼트 시작": name => name + " 스퍼트 시작!",
      탈진: (name, subject, event) => name + (event.grade > 0
        ? (event.late ? " 막판 오르막에서" : " 오르막에서") : (event.late ? " 막판에" : "")) + " 지쳤습니다",
      막힘: name => name + " 앞이 막혔습니다",
      추월: (name, subject, event) => subject + " " + event.n + "명 추월했습니다",
      "선두 다툼": name => name + " 앞자리 다툼에 뛰어듭니다",
    };
    const priority = { 탈진: 5, 막힘: 5, 선두: 4, "스퍼트 시작": 3, "선두 다툼": 2, 추월: 1 };
    const sorted = events.filter(event => lines[event.type]).slice().sort((a, b) =>
      Number(b.who === myIndex) - Number(a.who === myIndex) ||
      priority[b.type] - priority[a.type] || a.step - b.step);
    const chosen = [];
    for (const event of sorted) {
      if (chosen.length === 10) break;
      if (chosen.some(other => Math.abs(other.step - event.step) < (other.type === event.type ? 12 : 6))) continue;
      chosen.push(event);
    }
    return chosen.sort((a, b) => (a.time ?? a.step) - (b.time ?? b.step)).map(event => {
      const name = entrants[event.who].name;
      const last = name.charCodeAt(name.length - 1) - 0xAC00;
      const subject = name + (last >= 0 && last <= 11171 && last % 28 !== 0 ? "이" : "가");
      return { step: event.step, time: event.time, text: lines[event.type](name, subject, event), mine: event.who === myIndex };
    });
  }

  return { CONFIG, makeRng, course, cond_factor, race, simulate, makeField, assignRealRecords, withStartDelays, analyze, commentary };
})();

if (typeof window !== "undefined") window.RaceEngine = RaceEngine;
if (typeof module !== 'undefined') module.exports = RaceEngine;
