// 대결 공정감·"평소" 기준 숫자 재기 (2026-12-12, briefs/개발-대결공정감-평소기준.md).
// 브라우저 없이 계산 모듈만으로 걷기 도구(weeks-2-4·month-2)의 사람들과 비슷한 달리기를 날마다 쌓고,
// 달린 날마다 공식 대결 두 판을 치러 "경기 전 예상과 결과", "승급 직후 첫 경기", "다음 작전 권유", "평소보다 많이 알림"을 센다.
//   node tools/smoke/duel-fairness.mjs                       → 지금 계산 모듈(고친 뒤)
//   node tools/smoke/duel-fairness.mjs --engine <폴더>/engine/index.js --before   → 예전 계산 모듈로 같은 사람들(고치기 전 숫자)
// 예전 계산 모듈은 git archive로 따로 꺼내 둔다: git archive HEAD engine | tar -x -C tmp/duel/head
// 가정: 장비 합계는 달린 횟수에 따라 0.3 + 0.03 × 횟수(최대 2), 작전은 늘 추천을 따른다, 코스는 판마다 돌아간다.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { settlingFor } from '../../app/game/lib/data.js';

const { values } = parseArgs({ options: {
  engine: { type: 'string', default: 'engine/index.js' }, before: { type: 'boolean', default: false },
  battles: { type: 'string', default: '2' }, luck: { type: 'string' }, 'no-settling': { type: 'boolean', default: false }, balance: { type: 'boolean', default: false }, json: { type: 'boolean', default: false },
} });
const engine = await import(pathToFileURL(resolve(values.engine)).href);
const BEFORE = values.before;
const PER_DAY = Number(values.battles);
const DAY = 86_400_000;
const JOIN = Date.parse('2027-02-08T00:00:00+09:00');           // 1일 = 월요일
const at = (day, hm) => JOIN + (day - 1) * DAY + (Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))) * 60_000;
const iso = (ms) => new Date(ms).toISOString();
const run = (id, day, hm, minutes, metres) => ({ id, startedAt: iso(at(day, hm)), durationSec: minutes * 60, distanceM: metres,
  zones: [0.1 * minutes, 0.8 * minutes, 0.1 * minutes, 0, 0], source: 'health' });
const weekly = (days, last, pick) => { const out = []; for (let d = 1; d <= last; d++) { const r = pick(d); if (r && days.includes((d - 1) % 7)) out.push([d, ...r]); } return out; };
const pastEasy = [[-27, '20:00', 33, 5000], [-20, '19:50', 31, 5100], [-13, '20:10', 34, 5000], [-6, '20:05', 30, 4800]];
const pastLong = [[-27, '20:00', 45, 8000], [-23, '08:00', 70, 12000], [-20, '20:10', 45, 8000], [-16, '08:00', 80, 14000], [-13, '20:00', 45, 8000], [-6, '20:05', 50, 9000]];
// 걷기 도구의 사람들(tools/smoke/weeks-2-4.mjs·month-2.mjs)과 같은 모양
const PEOPLE = {
  da: { who: '다(주 3회 28일)', past: pastEasy, runs: weekly([0, 2, 4], 28, () => ['20:00', 33, 5300]) },
  ra: { who: '라(주 2회, 9일 쉼)', past: pastEasy, runs: weekly([1, 5], 28, d => d >= 10 && d <= 18 ? null : ['20:30', 30, 4700]) },
  ma: { who: '마(주 5회 많이 28일)', past: pastLong, runs: weekly([0, 1, 3, 5, 6], 28, d => (d - 1) % 7 === 5 ? ['07:30', 80, 13000] : ['19:30', 50, 8800]) },
  ba: { who: '바(주 3회 60일)', past: pastEasy, runs: weekly([0, 2, 4], 60, d => d % 14 === 5 ? ['09:00', 50, 8000] : ['20:00', 32 + (d % 5), 5100 + (d % 5) * 150]) },
  sa: { who: '사(4주 뛰고 35일 쉼)', past: pastEasy, runs: [...weekly([0, 2, 4], 26, () => ['20:00', 33, 5300]), [62, '20:00', 30, 4600], [64, '20:00', 31, 4800], [66, '20:00', 33, 5100]] },
  ja: { who: '자(주 5회 60일, 토요일 길게)', past: pastLong, runs: weekly([0, 1, 3, 5, 6], 60, d => (d - 1) % 7 === 5 ? ['07:30', 85 + (d % 3) * 10, 14000 + (d % 3) * 1500] : ['19:30', 45 + (d % 4) * 3, 8000 + (d % 4) * 400]) },
  // 자와 같고, 44일(토)에만 평소보다 정말 길게(150분) — 이런 날에는 알림이 나와야 한다
  'ja+': { who: '자+(44일에 150분)', past: pastLong, runs: weekly([0, 1, 3, 5, 6], 60, d => d === 44 ? ['07:00', 150, 24000] : (d - 1) % 7 === 5 ? ['07:30', 85 + (d % 3) * 10, 14000 + (d % 3) * 1500] : ['19:30', 45 + (d % 4) * 3, 8000 + (d % 4) * 400]) },
};
const profile = { growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } }, joinedAt: iso(JOIN) };
const SLOTS = [['shoes', 0.5, 'legs'], ['top', 0.4, 'endurance'], ['accessory', 0.3, 'cardio'], ['medal', 0.2, 'sprint'], ['tattoo', 0.2, 'tempo'], ['charm', 0.2, 'endurance'], ['pet', 0.2, 'tempo']];
function gearFor(points) {
  const gear = [];
  let left = Math.min(2, points);
  for (const [slot, max, key] of SLOTS) {
    if (left <= 1e-9) break;
    const p = Math.round(Math.min(max, left) * 100) / 100;
    gear.push({ id: 'g-' + slot, slot, bonus: { [key]: p } });
    left -= p;
  }
  return gear;
}

// --balance: 몸 모양(고른·심폐·지속·지구·스퍼트·각력) × 코스 × 칸에서 어느 작전이 평균 순위가 가장 좋은지(작전 균형)
if (values.balance && !BEFORE) {
  const shapedAt = (target, focus, boost) => { const make = (b) => Object.fromEntries(engine.STAT_KEYS.map((k, i) => [k, b + (focus < 0 ? 0 : i === focus ? boost : -boost / 4)]));
    let lo = 0, hi = 100; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (engine.power(make(m)) < target) lo = m; else hi = m; } return make(hi); };
  const best = { front: 0, even: 0, closer: 0 };
  let agree = 0, n = 0;
  for (const course of engine.COURSES) for (const focus of [-1, 0, 1, 2, 3, 4]) for (const cell of [2, 8, 14]) {
    const stats = shapedAt(engine.cellLow(cell) + 1, focus, focus < 0 ? 0 : 5);
    const me = { id: 'me', name: '나', stats, gear: gearFor(engine.typicalGear(cell)), strategy: 'even', isMe: true };
    const lineup = engine.pickLineup({ cell, seed: cell * 31 + focus + 7, rivalId: engine.cellStanding(me, cell, course).next?.id });
    const forecast = engine.battleForecast({ entrants: [me, ...lineup], course, seed: cell * 31 + focus + 7, luck: engine.LUCK.league });
    const top = Object.keys(forecast.plans).sort((a, b) => forecast.plans[a].mean - forecast.plans[b].mean)[0];
    best[top]++; n++;
    if (engine.planAdvice(forecast, stats, course).suggested === engine.describeStrategy(stats, course).suggested) agree++;
  }
  console.log(`## 작전 균형 — 몸 6 × 코스 3 × 칸 3 = ${n}판: 가장 좋은 작전 ${JSON.stringify(best)}, 추천이 능력치 추천과 같음 ${agree}/${n}`);
  process.exit(0);
}
const total = { battles: 0, hit: 0, near: 0, far: 0, frontPredBackResult: 0, promo: 0, promoLast: 0, promoRanks: [],
  tips: {}, plans: {}, planMeans: { front: [], even: [], closer: [] }, strategyTipAfterFollow: 0, longestSameTip: 0, widths: [] };
const lines = [];
for (const [key, person] of Object.entries(PEOPLE)) {
  const all = [...person.past.map(([d, hm, m, km], i) => run(`p${i}`, d, hm, m, km)),
    ...person.runs.map(([d, hm, m, km]) => run(`r${d}`, d, hm, m, km))];
  // ── "평소보다 많이" 알림 ──
  const alerts = [];
  for (const [d, hm, minutes] of person.runs) {
    const current = all.find(r => r.id === `r${d}`);
    const before = all.filter(r => Date.parse(r.startedAt) < Date.parse(current.startedAt));
    const { notices } = engine.checkRun(current, before, { now: iso(Date.parse(current.startedAt) + current.durationSec * 1000 + 60_000), profile });
    for (const n of notices) if (n.key === 'over-usual' || n.key === 'day-over') alerts.push(`${d}일 ${minutes}분 → ${n.key}(평소 ${Math.round(n.values.usualMinutes)}분)`);
  }
  // ── 대결 ──
  const history = [];
  let lastCell = null;
  let sameTip = 0;
  let previousTip = null;
  let battleNo = 0;
  const personRows = { battles: 0, hit: 0 };
  if (key !== 'ja+') for (const [d] of person.runs.filter(([d]) => d >= 8)) {
    const now = at(d, '22:00');
    const runsSoFar = all.filter(r => Date.parse(r.startedAt) < now);
    const body = engine.rebuildBody(runsSoFar, { now: iso(now), profile });
    const stats = engine.displayStats(body);
    const joinedRuns = runsSoFar.filter(r => Date.parse(r.startedAt) >= JOIN).length;
    const me = { id: 'me', name: '나', stats, gear: gearFor(0.3 + 0.03 * joinedRuns), strategy: 'even', isMe: true };
    const cell = body.cell;
    for (let b = 0; b < PER_DAY; b++) {
      const course = engine.COURSES[battleNo % engine.COURSES.length];
      const seed = (d * 1000 + b * 17 + key.charCodeAt(0) * 7) >>> 0;
      battleNo++;
      const standing = engine.cellStanding(me, cell, course);
      const rival = standing.next ?? standing.runners[0];
      const half = (engine.leagueOf(cell).low + engine.leagueOf(cell).high) / 2;   // 앱(battleField)과 같이 칸의 아래쪽 절반일 때만
      const settling = !BEFORE && !values['no-settling'] && engine.power(stats) < half && settlingFor(history, 'me', cell, engine.SETTLING?.battles ?? 3);
      const lineup = engine.pickLineup({ cell, seed, rivalId: rival.id, ...(settling ? { settling: true } : {}) });
      const entrants = [me, ...lineup];
      const luck = BEFORE ? undefined : values.luck ? Number(values.luck) : engine.LUCK.league;
      let advice;
      let predicted;
      if (BEFORE) {
        advice = engine.describeStrategy(stats, course);
        const mine = engine.expectedTime(stats, engine.gearBonus(me.gear).total, course);
        const ahead = lineup.filter(r => engine.expectedTime(r.stats, engine.gearBonus(r.gear).total, course) < mine).length;
        predicted = { low: 1 + ahead, high: 1 + ahead };       // 예전 화면: "N명보다 빠른 예상 기록" = 한 점
      } else {
        advice = engine.planAdvice(engine.battleForecast({ entrants, course, seed, luck }), stats, course);
        predicted = advice.plans[advice.suggested];
        for (const id of Object.keys(total.planMeans)) total.planMeans[id].push(advice.plans[id].mean);
      }
      const strategy = advice.suggested;
      const input = { entrants: [{ ...me, strategy }, ...lineup], course, seed, ...(luck !== undefined ? { luck } : {}) };
      const result = engine.battle(input);
      const rank = result.places.find(p => p.id === 'me').rank;
      const recent = history.filter(h => 'tipKey' in h).slice(-2).map(h => h.tipKey);
      const tip = engine.nextTip({ result, meId: 'me', stats, course, strategy, ...(BEFORE ? {} : { advice, recent }) });
      const promoted = lastCell !== null && cell > lastCell && history.filter(h => h.standing.cell === cell).length === 0;
      // 집계
      total.battles++; personRows.battles++;
      total.plans[strategy] = (total.plans[strategy] ?? 0) + 1;
      total.widths.push(predicted.high - predicted.low + 1);
      const miss = rank < predicted.low ? predicted.low - rank : rank > predicted.high ? rank - predicted.high : 0;
      if (miss === 0) { total.hit++; personRows.hit++; } else if (miss === 1) total.near++; else total.far++;
      if (predicted.high <= 3 && rank >= 6) total.frontPredBackResult++;
      if (promoted) { total.promo++; total.promoRanks.push(rank); if (rank === entrants.length) total.promoLast++; }
      const tipKey = tip?.key ?? null;
      if (tipKey) total.tips[tipKey] = (total.tips[tipKey] ?? 0) + 1;
      if (tipKey === 'strategy') total.strategyTipAfterFollow++;      // 늘 추천을 따르므로 작전을 바꾸라는 말은 어긋남
      if (tipKey && tipKey === previousTip) sameTip++; else sameTip = tipKey ? 1 : 0;
      previousTip = tipKey ?? previousTip;
      total.longestSameTip = Math.max(total.longestSameTip, sameTip);
      history.push({ at: iso(now + b * 60_000), official: true, meId: 'me', standing: { cell }, tipKey });
      lastCell = cell;
    }
  }
  lines.push(`${person.who}: 대결 ${personRows.battles}판, 예상 안 ${personRows.hit}판 · 알림 ${alerts.length}번${alerts.length ? ' — ' + alerts.join(', ') : ''}`);
}
const pct = (n, d) => d ? (100 * n / d).toFixed(0) + '%' : '-';
const avgWidth = total.widths.reduce((a, b) => a + b, 0) / (total.widths.length || 1);
const out = {
  mode: BEFORE ? '고치기 전' : '고친 뒤', battles: total.battles,
  hit: pct(total.hit, total.battles), near: pct(total.near, total.battles), far: pct(total.far, total.battles),
  width: avgWidth.toFixed(2), frontPredBackResult: total.frontPredBackResult,
  promotions: total.promo, promoLast: `${total.promoLast} / ${total.promo} (${pct(total.promoLast, total.promo)})`,
  promoMeanRank: (total.promoRanks.reduce((a, b) => a + b, 0) / (total.promoRanks.length || 1)).toFixed(2),
  plans: total.plans, planMeans: Object.fromEntries(Object.entries(total.planMeans).filter(([, v]) => v.length).map(([k, v]) => [k, (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)])), tips: total.tips, strategyTipAfterFollow: total.strategyTipAfterFollow, longestSameTip: total.longestSameTip,
};
if (values.json) console.log(JSON.stringify(out));
else {
  console.log(`## ${out.mode} — 공식 대결 ${out.battles}판`);
  console.log(`- 결과가 경기 전 예상 안: ${out.hit} · 한 칸 밖 ${out.near} · 두 칸 이상 밖 ${out.far} (예상 폭 평균 ${out.width}칸)`);
  console.log(`- 예상 3위 안인데 결과 6위 밖: ${out.frontPredBackResult}판`);
  console.log(`- 칸이 오른 뒤 첫 경기: ${out.promotions}번, 꼴찌 ${out.promoLast}, 평균 ${out.promoMeanRank}위`);
  console.log(`- 추천 작전 분포: ${JSON.stringify(out.plans)}${Object.keys(out.planMeans).length ? ' · 작전별 예상 평균 순위 ' + JSON.stringify(out.planMeans) : ''}`);
  console.log(`- 다음 작전 권유 분포: ${JSON.stringify(out.tips)} · 추천을 따랐는데 작전을 바꾸라 함 ${out.strategyTipAfterFollow}번 · 같은 권유 최장 연속 ${out.longestSameTip}번`);
  for (const line of lines) console.log('- ' + line);
}
