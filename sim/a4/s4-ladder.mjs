// sim/a4/s4-ladder.mjs — 사다리 안 비교: 성장 배당, 체급 폭, 승강 리그(1·2·3부), 등급 컵, 장비 묶음, 꼼수.
// 돌리기: node sim/a4/s4-ladder.mjs  (약 5분. s2 결과를 읽는다)
// 2판(Codex 검토 반영): 배당 기준을 "월요일"에서 "7일 전까지의 최근 8주 최고"로, 리그는 사람마다 같은 수의 판·좋은 10판·5명 승강·복귀 보호.
import { readFileSync, writeFileSync } from 'node:fs';
import { raceOrder, expectedTime } from '../../engine/lib/race.js';
import { gearBonus } from '../../engine/lib/gear.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { credits, evolve, view, MODELS, STATS } from './model.mjs';
import { schedule, record, DAY0 } from './runners.mjs';
import { trial, gearOf, body } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const s2 = JSON.parse(readFileSync(new URL('./results/s2.json', import.meta.url)));
const curve = s2.delta.filter((r) => r.level === 40 && !r.course).sort((a, b) => a.delta - b.delta);
/** 몸 평균 차이(점) → 8명 조 1위 확률(%) — s2 표를 이어 읽음. "다른 일곱 명은 그 이점이 없을 때"의 값이다 */
function winOf(delta) {
  if (delta <= curve[0].delta) return curve[0].win8;
  for (let i = 1; i < curve.length; i++) if (delta <= curve[i].delta) {
    const a = curve[i - 1], b = curve[i];
    return a.win8 + (b.win8 - a.win8) * (delta - a.delta) / (b.delta - a.delta);
  }
  return curve.at(-1).win8;
}
const out = { note: '2판' };
const N = 3000;
const t0 = Date.now();

// (a) 크기표: 조의 다른 사람보다 d점 높을 때 / 컨디션 / 장비 합계
out.edges = {
  dividend: [0, 0.25, 0.5, 0.75, 1, 1.5].map((d) => ({ d, ...trial({ level: 40, course: 'river-5k', n: N, me: { delta: d }, key: 'ed' + d }) })),
  condFull: [50, 60, 70, 75].map((c) => ({ cond: c, ...trial({ level: 40, course: 'river-5k', n: N, me: { cond: c }, field: { cond: 70 }, key: 'cf' + c }) })),
  condHalf: [50, 60, 70, 75].map((c) => ({ cond: c, ...trial({ level: 40, course: 'river-5k', n: N, me: { cond: 50 + (c - 50) / 2 }, field: { cond: 60 }, key: 'ch' + c }) })),
  gear: [0.5, 1.0, 1.2, 1.5, 2.0].map((x) => ({ gear: x, ...trial({ level: 40, course: 'river-5k', n: N * 2, me: { gear: x }, field: { gear: 1.2 }, key: 'eg' + x }) })),
};

// (a2) 실제로 얻는 장비 묶음(B3 1-2·1-3, B2 2-2): 상대는 8주 차 묶음(1.25)
const SETS = {
  '처음 지급(0.5)': [{ slot: 'shoes', bonus: { tempo: .2 } }, { slot: 'top', bonus: { endurance: .1 } }, { slot: 'accessory', bonus: { cardio: .1 } }, { slot: 'pet', bonus: { tempo: .1 } }],
  '8주 차 템포(1.25)': [{ slot: 'shoes', bonus: { tempo: .4 } }, { slot: 'top', bonus: { endurance: .3 } }, { slot: 'accessory', bonus: { cardio: .2 } }, { slot: 'medal', bonus: { endurance: .1 } }, { slot: 'tattoo', bonus: { sprint: .1 } }, { slot: 'pet', bonus: { tempo: .15 } }],
  '1년 차 첫 버전 최대(1.5)': [{ slot: 'shoes', bonus: { tempo: .4 } }, { slot: 'top', bonus: { endurance: .3 } }, { slot: 'accessory', bonus: { cardio: .2 } }, { slot: 'medal', bonus: { endurance: .2 } }, { slot: 'tattoo', bonus: { sprint: .2 } }, { slot: 'pet', bonus: { tempo: .2 } }],
  '레이스까지 다 채움(2.0)': [{ slot: 'shoes', bonus: { tempo: .5 } }, { slot: 'top', bonus: { endurance: .4 } }, { slot: 'accessory', bonus: { cardio: .3 } }, { slot: 'medal', bonus: { endurance: .2 } }, { slot: 'tattoo', bonus: { sprint: .2 } }, { slot: 'charm', bonus: { legs: .2 } }, { slot: 'pet', bonus: { tempo: .2 } }],
};
const flat40 = Object.fromEntries(STATS.map((k) => [k, 40]));
out.gearSets = [];
for (const course of ['river-5k', 'hill-5k', 'final-hill-10k']) for (const [name, items] of Object.entries(SETS)) {
  const t = trial({ level: 40, course, n: 4000, me: { items }, field: { items: SETS['8주 차 템포(1.25)'] }, key: `gs|${course}|${name}` });
  out.gearSets.push({ course, set: name, win: t.win, top3: t.top3, rank: t.rank,
    seconds: r2(expectedTime(flat40, gearBonus(items).total, course) - expectedTime(flat40, undefined, course)) });
}

// (b) 3안 체급 폭
out.band = [];
for (const W of [2, 3, 4, 6]) for (const [pos, d] of [['맨 아래', -W / 2], ['가운데', 0], ['맨 위', W / 2]]) {
  out.band.push({ width: W, pos, ...trial({ level: 40, course: 'river-5k', n: N, me: { delta: d }, field: { spread: W / 2 }, key: `b${W}${pos}` }) });
}

// (d) 성장 배당: 상대를 "7일 전까지의 최근 8주 가운데 가장 좋았던 몸"으로 맺을 때 지금 몸이 얼마나 앞서 있나
const model = MODELS.slow80;
function history(runs, weeks) {
  const stat = [], cond = [], comeback = [], regain = [];
  let lastRun = -Infinity, comebackUntil = -Infinity;
  const c = credits(runs);
  evolve(c, model, { lastDay: DAY0 + weeks * 7 - 1, onDay: (date, s) => {
    const d = date - DAY0;
    if (c.days.has(date)) { if (lastRun > -Infinity && date - lastRun > 28) comebackUntil = date + 27; lastRun = date; }
    const v = view(s);
    stat[d] = v.statAvg; cond[d] = v.cond; comeback[d] = date <= comebackUntil; regain[d] = v.peakAvg - v.baseAvg > 0.05;
  } });
  for (let d = 0; d < weeks * 7; d++) { stat[d] ??= 10; cond[d] ??= 50; comeback[d] ??= false; }
  return { stat, cond, comeback, regain };
}
const at = (h, d) => d < 0 ? 10 : h.stat[d];
function dividendAt(h, d) {
  const cur = h.stat[d];
  const raw = cur - at(h, d - 7);                         // 막지 않음: 7일 전 몸으로만 맺음
  let high = 0;
  for (let k = 7; k <= 56; k++) high = Math.max(high, at(h, d - k));
  // 2안: 최근 8주 최고보다 자란 만큼, 최대 1. 복귀 4주와 기본기를 되찾는 동안은 0
  const guarded = h.comeback[d] || h.regain[d] ? 0 : clamp(cur - high, 0, 1);
  return { raw, guarded };
}
const PERSONAS = [
  { name: '새로 시작 2~5주, 주 3회', runs: () => schedule({ freq: 3, minutes: 35, weeks: 60 }), window: [1, 4] },
  { name: '6~13주, 주 3회', runs: () => schedule({ freq: 3, minutes: 35, weeks: 60 }), window: [5, 12] },
  { name: '반년 차(26~37주), 주 3회', runs: () => schedule({ freq: 3, minutes: 35, weeks: 60 }), window: [26, 37] },
  { name: '1년 차(52~59주), 주 3회', runs: () => schedule({ freq: 3, minutes: 35, weeks: 60 }), window: [52, 59] },
  { name: '2년 차(104~111주), 주 4회', runs: () => schedule({ freq: 4, minutes: 35, weeks: 112 }), window: [104, 111] },
  { name: '1년 차, 3주 달리고 3주 쉼 되풀이(달리는 주만)', runs: () => schedule({ freq: 4, minutes: 35, weeks: 76, pauses: [[52, 55], [58, 61], [64, 67], [70, 73]] }), window: [55, 57], more: [[61, 63], [67, 69]] },
  { name: '1년 차, 8주 쉬고 돌아온 첫 4주', runs: () => schedule({ freq: 4, minutes: 35, weeks: 70, pauses: [[52, 60]] }), window: [60, 63] },
  { name: '1년 차, 8주 쉬고 돌아온 5~8주', runs: () => schedule({ freq: 4, minutes: 35, weeks: 70, pauses: [[52, 60]] }), window: [64, 67] },
  { name: '1년 차, 26주 쉬고 돌아온 첫 4주', runs: () => schedule({ freq: 4, minutes: 35, weeks: 90, pauses: [[52, 78]] }), window: [78, 81] },
  { name: '1년 차, 26주 쉬고 돌아온 5~8주', runs: () => schedule({ freq: 4, minutes: 35, weeks: 90, pauses: [[52, 78]] }), window: [82, 85] },
  { name: '1년 차, 2주 쉬는 동안', runs: () => schedule({ freq: 4, minutes: 35, weeks: 60, pauses: [[52, 54]] }), window: [52, 53] },
  // 같은 양(35분 × 3)을 요일만 달리해서: 월화수 / 금토일 / 화목토
  { name: '1년 차, 주 3회를 월·화·수에', runs: () => weekdayRuns([0, 1, 2]), window: [52, 59] },
  { name: '1년 차, 주 3회를 금·토·일에', runs: () => weekdayRuns([4, 5, 6]), window: [52, 59] },
];
function weekdayRuns(days) { const runs = []; for (let w = 0; w < 60; w++) for (const d of days) runs.push(record(w * 7 + d, 35)); return runs; }
out.dividend = PERSONAS.map((p) => {
  const windows = [p.window, ...(p.more ?? [])];
  const h = history(p.runs(), Math.max(...windows.map((w) => w[1])) + 1);
  const raws = [], guards = [];
  for (const [a, b] of windows) for (let d = a * 7; d < (b + 1) * 7; d++) { const x = dividendAt(h, d); raws.push(x.raw); guards.push(x.guarded); }
  return { name: p.name, rawEdge: r2(mean(raws)), rawWin: r1(mean(raws.map(winOf))), rawWinMax: r1(Math.max(...raws.map(winOf))),
    guardedEdge: r2(mean(guards)), guardedWin: r1(mean(guards.map(winOf))), guardedWinMax: r1(Math.max(...guards.map(winOf))) };
});

// (d2) 섞인 조에서 직접 경주: 배당이 서로 다른 8명(같은 몸·같은 장비·같은 컨디션)
{
  const divs = [1, 0.7, 0.3, 0.3, 0.2, 0, 0, 0];
  const wins = divs.map(() => 0), ranks = divs.map(() => 0);
  const random = seededRandom('mixed');
  const n = 4000;
  for (let i = 0; i < n; i++) {
    const entrants = divs.map((d, j) => {
      const b = body(random, 40, d);
      return { id: 'm' + j, name: 'm' + j, stats: b, gear: gearOf(1.2), condition: 70, strategy: rankedStrategies(STATS.map((k) => b[k]))[0] };
    });
    const order = raceOrder({ entrants, course: 'river-5k', seed: Math.floor(random() * 2 ** 31) });
    wins[order[0]]++; order.forEach((idx, rank) => { ranks[idx] += rank + 1; });
  }
  out.mixed = divs.map((d, j) => ({ dividend: d, win: r1(100 * wins[j] / n), rank: r2(ranks[j] / n) }));
}

// (c) 2안 승강 리그: 같은 등급 90명(3부 × 30명), 12주. 사람마다 주 12판(상대는 같은 부에서 뽑은 7명), 좋은 10판의 점수, 위·아래 5명.
const TYPES = [
  { name: '주 3회 꾸준', gear: 1.4, runs: (i) => schedule({ freq: 3, minutes: 35, weeks: 42, seed: 'A' + i, skip: 0.05 }) },
  { name: '주 5회(쉬는 날 있음)', gear: 1.45, runs: (i) => schedule({ freq: 5, minutes: 30, weeks: 42, seed: 'B' + i, skip: 0.05 }) },
  { name: '매일 같은 양', gear: 1.45, runs: (i) => schedule({ freq: 7, minutes: 30, weeks: 42, seed: 'C' + i }) },
  { name: '주 2회 꾸준', gear: 1.3, runs: (i) => schedule({ freq: 2, minutes: 30, weeks: 42, seed: 'D' + i, skip: 0.05 }) },
  { name: '주 1회', gear: 0.7, runs: (i) => schedule({ freq: 1, minutes: 30, weeks: 42, seed: 'E' + i }) },
  { name: '들쭉날쭉(절반은 빼먹음)', gear: 1.2, runs: (i) => schedule({ freq: 4, minutes: 35, weeks: 42, seed: 'F' + i, skip: 0.5 }) },
  { name: '3주 달리고 3주 쉼', gear: 1.2, runs: (i) => schedule({ freq: 4, minutes: 35, weeks: 42, seed: 'G' + i, pauses: [[9 + i % 3, 12 + i % 3], [15 + i % 3, 18 + i % 3], [21 + i % 3, 24 + i % 3], [27 + i % 3, 30 + i % 3], [33 + i % 3, 36 + i % 3], [39 + i % 3, 42]] }) },
  { name: '6주 쉬고 리그 첫 주에 복귀', gear: 1.3, runs: (i) => schedule({ freq: 3, minutes: 35, weeks: 42, seed: 'H' + i, pauses: [[24, 30]] }) },
];
const LEAGUE_START = 30, LEAGUE_WEEKS = 12, POINTS = [10, 7, 5, 4, 3, 2, 1, 1], RACES = 12, BEST = 10, MOVE = 5, REPS = 6;
const players = [];
for (let i = 0; i < 90; i++) {
  const type = TYPES[i % TYPES.length];
  players.push({ id: 'p' + i, type: type.name, gear: type.gear, h: history(type.runs(i), LEAGUE_START + LEAGUE_WEEKS) });
}
const RULES = {
  '지금(배당 없음, 컨디션 새 식)': (x) => 0,
  '2안(배당 최대 1 · 복귀 4주 0, 컨디션 새 식)': (x) => x.guarded,
};
out.league = {};
for (const [ruleName, dividendOf] of Object.entries(RULES)) {
  const tally = Object.fromEntries(TYPES.map((t) => [t.name, { div: [], wins: 0, races: 0, edge: [], cond: [], protectedWeeks: 0 }]));
  for (let rep = 0; rep < REPS; rep++) {
    const random = seededRandom(`league2|${ruleName}|${rep}`);
    const shapes = players.map((_, i) => body(seededRandom(`shape|${rep}|${i}`), 40, 0));   // 몸 모양의 운이 섞이지 않게 판마다 다시
    const order = players.map((_, i) => i).sort(() => random() - 0.5);
    const division = []; order.forEach((p, k) => { division[p] = Math.floor(k / 30); });       // 0 = 1부
    for (let wk = 0; wk < LEAGUE_WEEKS; wk++) {
      const day = (LEAGUE_START + wk) * 7 + 3;      // 그 주 목요일의 몸·컨디션으로 한 주를 대표
      const entrant = players.map((p, i) => {
        const d = dividendOf(dividendAt(p.h, day));
        const stats = Object.fromEntries(STATS.map((k) => [k, clamp(r1(shapes[i][k] + d), 0, 100)]));
        tally[p.type].edge.push(d); tally[p.type].cond.push(p.h.cond[day]);
        return { id: p.id, name: p.id, stats, gear: gearOf(p.gear), condition: clamp(p.h.cond[day], 30, 75),
          strategy: rankedStrategies(STATS.map((k) => stats[k]))[0] };
      });
      const score = players.map(() => 0);
      for (let dv = 0; dv < 3; dv++) {
        const members = players.map((_, i) => i).filter((i) => division[i] === dv);
        for (const p of members) {
          const got = [];
          for (let r = 0; r < RACES; r++) {
            const others = members.filter((i) => i !== p).sort(() => random() - 0.5).slice(0, 7);
            const group = [p, ...others];
            const rank = raceOrder({ entrants: group.map((i) => entrant[i]), course: 'river-5k', seed: Math.floor(random() * 2 ** 31) }).indexOf(0);
            got.push(POINTS[rank]); tally[players[p].type].races++; if (rank === 0) tally[players[p].type].wins++;
          }
          score[p] = got.sort((a, b) => b - a).slice(0, BEST).reduce((a, b) => a + b, 0) + random() * 0.01;   // 동점은 추첨
        }
      }
      const next = division.slice();
      for (let dv = 0; dv < 3; dv++) {
        const members = players.map((_, i) => i).filter((i) => division[i] === dv).sort((x, y) => score[y] - score[x]);
        if (dv > 0) members.slice(0, MOVE).forEach((p) => { next[p] = dv - 1; });
        if (dv < 2) members.slice(-MOVE).forEach((p) => {
          if (players[p].h.comeback[day]) { tally[players[p].type].protectedWeeks++; return; }   // 복귀 4주는 강등 없음
          next[p] = dv + 1;
        });
      }
      next.forEach((d, p) => { division[p] = d; });
    }
    players.forEach((p, i) => { tally[p.type].div.push(division[i] + 1); });
  }
  out.league[ruleName] = TYPES.map((t) => { const x = tally[t.name]; return { type: t.name, gear: t.gear,
    meanCond: r1(mean(x.cond)), meanEdge: r2(mean(x.edge)), win: r1(100 * x.wins / x.races),
    endDivision: r2(mean(x.div)), in1st: r1(100 * mean(x.div.map((d) => d === 1 ? 1 : 0))), in3rd: r1(100 * mean(x.div.map((d) => d === 3 ? 1 : 0))) }; });
}

// (e) 등급 컵(맞춤 없이 같은 등급끼리): 몸이 W점 폭에 고르게 퍼진 32명, 사람마다 10판(상대는 아무나 7명), 점수 합으로 순위
out.cup = [];
for (const W of [6, 10]) {
  const n = 32, reps = 60;
  const third = [0, 1, 2].map(() => ({ top3: 0, top8: 0, topHalf: 0, count: 0 }));
  const random = seededRandom('cup' + W);
  for (let rep = 0; rep < reps; rep++) {
    const entrant = Array.from({ length: n }, (_, i) => {
      const b = body(random, 40, -W / 2 + W * i / (n - 1));
      return { id: 'c' + i, name: 'c' + i, stats: b, gear: gearOf(1.25), condition: 70, strategy: rankedStrategies(STATS.map((k) => b[k]))[0] };
    });
    const score = entrant.map(() => 0);
    for (let p = 0; p < n; p++) for (let r = 0; r < 10; r++) {
      const others = entrant.map((_, i) => i).filter((i) => i !== p).sort(() => random() - 0.5).slice(0, 7);
      const rank = raceOrder({ entrants: [p, ...others].map((i) => entrant[i]), course: 'river-5k', seed: Math.floor(random() * 2 ** 31) }).indexOf(0);
      score[p] += POINTS[rank];
    }
    const placing = entrant.map((_, i) => i).sort((a, b) => score[b] - score[a]);
    placing.forEach((p, place) => {
      const t = third[Math.min(2, Math.floor(p * 3 / n))];
      t.count++; if (place < 3) t.top3++; if (place < 8) t.top8++; if (place < n / 2) t.topHalf++;
    });
  }
  ['아래 3분의 1', '가운데', '위 3분의 1'].forEach((name, k) => out.cup.push({ width: W, group: name,
    top3: r1(100 * third[k].top3 / third[k].count), top8: r1(100 * third[k].top8 / third[k].count), topHalf: r1(100 * third[k].topHalf / third[k].count) }));
}

out.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(new URL('./results/s4.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('== 크기표'); console.log(JSON.stringify(out.edges));
console.log('\n== 실제 장비 묶음(상대는 8주 차 묶음)'); for (const g of out.gearSets) console.log(`${g.course} | ${g.set} | 예상 기록 ${g.seconds}초 | 1위 ${g.win}% · 3위 안 ${g.top3}% · 평균 ${g.rank}위`);
console.log('\n== 체급 폭(3안)'); for (const b of out.band) console.log(`폭 ${b.width} ${b.pos}: 1위 ${b.win}% · 3위 안 ${b.top3}%`);
console.log('\n== 성장 배당 (7일 전 몸으로만 → 2안 규칙) — 1위 확률은 "다른 일곱 명에게 그 이점이 없을 때"');
for (const d of out.dividend) console.log(`${d.name} | 막지 않음 ${d.rawEdge}점 → ${d.rawWin}% (가장 큰 날 ${d.rawWinMax}%) | 2안 ${d.guardedEdge}점 → ${d.guardedWin}% (가장 큰 날 ${d.guardedWinMax}%)`);
console.log('\n== 섞인 조 직접 경주'); console.log(JSON.stringify(out.mixed));
for (const [name, rows] of Object.entries(out.league)) {
  console.log('\n== 승강 리그 12주 뒤 — ' + name);
  for (const r of rows) console.log(`${r.type} | 장비 ${r.gear} · 컨디션 ${r.meanCond} · 배당 ${r.meanEdge} | 1위 ${r.win}% | 끝난 부 평균 ${r.endDivision} · 1부 ${r.in1st}% · 3부 ${r.in3rd}%`);
}
console.log('\n== 등급 컵'); for (const c of out.cup) console.log(`폭 ${c.width} ${c.group}: 3위 안 ${c.top3}% · 8위 안 ${c.top8}% · 위 절반 ${c.topHalf}%`);
console.log(out.seconds + '초');
