// sim/a4/s7-league.mjs — 토론용: 상대 기준(배당 규칙)에 따라 승강 리그가 "요즘 꾸준한 사람"을 연차마다 얼마나 가려내나.
// 연차(리그 시작 때 달린 주 수) 12·40·90·140주마다 따로 리그를 돌린다(실제로는 몸이 가까운 사람끼리 조가 되므로).
// 한 리그 = 72명(여덟 유형 × 9명), 3부 × 24명, 12주, 사람마다 주 12판(같은 부의 7명과), 좋은 10판, 위·아래 4명 승강.
// 돌리기: node sim/a4/s7-league.mjs  (약 4분)
import { writeFileSync } from 'node:fs';
import { raceOrder } from '../../engine/lib/race.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { credits, evolve, view, MODELS, STATS } from './model.mjs';
import { schedule } from './runners.mjs';
import { DAY0 } from './runners.mjs';
import { gearOf, body } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const model = MODELS.slow80;
const t0 = Date.now();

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
  for (let d = 0; d < weeks * 7; d++) { stat[d] ??= 10; cond[d] ??= 50; comeback[d] ??= false; regain[d] ??= false; }
  return { stat, cond, comeback, regain };
}
const at = (h, d) => d < 0 ? 10 : h.stat[d];
function growth(h, d, lagWeeks) {            // (lagWeeks 주 전 ~ 그 앞 7주) 가운데 가장 좋았던 몸보다 자란 양
  if (h.comeback[d] || h.regain[d]) return 0;
  let high = 0;
  for (let k = lagWeeks * 7; k <= lagWeeks * 7 + 49; k++) high = Math.max(high, at(h, d - k));
  return Math.max(0, h.stat[d] - high);
}
const RULES = {
  '배당 없음': () => 0,
  '1주 전의 나, 상한 1': (h, d) => Math.min(1, growth(h, d, 1)),
  '4주 전의 나, 상한 1': (h, d) => Math.min(1, growth(h, d, 4)),
  '4주 전의 나, 부드러운 상한(1 − e^−자란 양)': (h, d) => 1 - Math.exp(-growth(h, d, 4)),
};
// 유형: T = 리그 시작 때까지 달린 주 수. 리그 12주 동안의 행동이 유형을 가른다(그 앞은 모두 주 3회 꾸준)
const TYPES = [
  { name: '주 3회 꾸준', gear: 1.4, tail: (T, i) => schedule({ freq: 3, minutes: 35, weeks: T + 12, from: T - 8, seed: 'a' + i, skip: 0.05 }) },
  { name: '주 5회(쉬는 날 있음)', gear: 1.45, tail: (T, i) => schedule({ freq: 5, minutes: 30, weeks: T + 12, from: T - 8, seed: 'b' + i, skip: 0.05 }) },
  { name: '매일 같은 양', gear: 1.45, tail: (T, i) => schedule({ freq: 7, minutes: 30, weeks: T + 12, from: T - 8, seed: 'c' + i }) },
  { name: '주 2회 꾸준', gear: 1.3, tail: (T, i) => schedule({ freq: 2, minutes: 30, weeks: T + 12, from: T - 8, seed: 'd' + i, skip: 0.05 }) },
  { name: '주 1회', gear: 0.9, tail: (T, i) => schedule({ freq: 1, minutes: 30, weeks: T + 12, from: T - 8, seed: 'e' + i }) },
  { name: '들쭉날쭉(절반은 빼먹음)', gear: 1.2, tail: (T, i) => schedule({ freq: 4, minutes: 35, weeks: T + 12, from: T - 8, seed: 'f' + i, skip: 0.5 }) },
  { name: '3주 달리고 3주 쉼', gear: 1.2, tail: (T, i) => schedule({ freq: 4, minutes: 35, weeks: T + 12, from: T - 8, seed: 'g' + i, pauses: [[T - 8 + i % 3, T - 5 + i % 3], [T - 2 + i % 3, T + 1 + i % 3], [T + 4 + i % 3, T + 7 + i % 3], [T + 10 + i % 3, T + 13]] }) },
  { name: '6주 쉬고 리그 첫 주에 복귀', gear: 1.3, tail: (T, i) => schedule({ freq: 3, minutes: 35, weeks: T + 12, from: T, seed: 'h' + i }), gap: 6 },
];
const TENURES = [12, 40, 90, 140], COPIES = 9, WEEKS = 12, RACES = 12, BEST = 10, MOVE = 4, REPS = 3, POINTS = [10, 7, 5, 4, 3, 2, 1, 1];
const out = { tenures: {} };
for (const T of TENURES) {
  const players = [];
  for (let k = 0; k < TYPES.length * COPIES; k++) {
    const type = TYPES[k % TYPES.length], i = Math.floor(k / TYPES.length);
    const headWeeks = type.gap ? T - type.gap : T - 8;         // 그 앞은 주 3회 꾸준
    const head = schedule({ freq: 3, minutes: 35, weeks: Math.max(0, headWeeks), seed: 'head' + T + '|' + k, skip: 0.05 });
    players.push({ type: type.name, gear: type.gear, h: history([...head, ...type.tail(T, i)], T + WEEKS) });
  }
  const table = {};
  for (const [ruleName, rule] of Object.entries(RULES)) {
    const tally = Object.fromEntries(TYPES.map((t) => [t.name, { div: [], wins: 0, races: 0, edge: [] }]));
    for (let rep = 0; rep < REPS; rep++) {
      const random = seededRandom(`s7|${T}|${ruleName}|${rep}`);
      const shapes = players.map((_, i) => body(seededRandom(`s7shape|${rep}|${i}`), 40, 0));
      const order = players.map((_, i) => i).sort(() => random() - 0.5);
      const division = []; order.forEach((p, k) => { division[p] = Math.floor(k / 24); });
      for (let wk = 0; wk < WEEKS; wk++) {
        const day = (T + wk) * 7 + 3;
        const entrant = players.map((p, i) => {
          const d = rule(p.h, day);
          const stats = Object.fromEntries(STATS.map((k) => [k, clamp(r1(shapes[i][k] + d), 0, 100)]));
          tally[p.type].edge.push(d);
          return { id: 'p' + i, name: 'p' + i, stats, gear: gearOf(p.gear), condition: clamp(p.h.cond[day], 30, 75), strategy: rankedStrategies(STATS.map((k) => stats[k]))[0] };
        });
        const score = players.map(() => 0);
        for (let dv = 0; dv < 3; dv++) {
          const members = players.map((_, i) => i).filter((i) => division[i] === dv);
          for (const p of members) {
            const got = [];
            for (let r = 0; r < RACES; r++) {
              const others = members.filter((i) => i !== p).sort(() => random() - 0.5).slice(0, 7);
              const rank = raceOrder({ entrants: [p, ...others].map((i) => entrant[i]), course: 'river-5k', seed: Math.floor(random() * 2 ** 31) }).indexOf(0);
              got.push(POINTS[rank]); tally[players[p].type].races++; if (rank === 0) tally[players[p].type].wins++;
            }
            score[p] = got.sort((a, b) => b - a).slice(0, BEST).reduce((a, b) => a + b, 0) + random() * 0.01;
          }
        }
        const next = division.slice();
        for (let dv = 0; dv < 3; dv++) {
          const members = players.map((_, i) => i).filter((i) => division[i] === dv).sort((x, y) => score[y] - score[x]);
          if (dv > 0) members.slice(0, MOVE).forEach((p) => { next[p] = dv - 1; });
          if (dv < 2) members.slice(-MOVE).forEach((p) => { if (!players[p].h.comeback[day]) next[p] = dv + 1; });
        }
        next.forEach((d, p) => { division[p] = d; });
      }
      players.forEach((p, i) => { tally[p.type].div.push(division[i] + 1); });
    }
    table[ruleName] = TYPES.map((t) => { const x = tally[t.name]; return { type: t.name, edge: r2(mean(x.edge)), win: r1(100 * x.wins / x.races),
      in1st: r1(100 * mean(x.div.map((d) => d === 1 ? 1 : 0))), in3rd: r1(100 * mean(x.div.map((d) => d === 3 ? 1 : 0))) }; });
  }
  out.tenures[T] = table;
  console.log(`\n=== 리그 시작 때 ${T}주 달린 사람들`);
  for (const [ruleName, rows] of Object.entries(table)) {
    console.log('-- ' + ruleName);
    for (const r of rows) console.log(`   ${r.type} | 배당 ${r.edge} | 1위 ${r.win}% | 1부 ${r.in1st}% · 3부 ${r.in3rd}%`);
  }
}
out.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(new URL('./results/s7.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(out.seconds + '초');
