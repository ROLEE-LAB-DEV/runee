// sim/a4/s10-down.mjs — 토론 2차용: 고정 칸에서 "쉬면 칸이 내려가는가"를 규칙별로.
//   R1 아래 경계에서 0.5점 더 내려가면 바로 / R2 1.0점 더 내려가면 바로 / R3 요즘 8주 가운데 가장 좋았던 몸의 칸(8주 유예) / R4 안 내려감(역대 최고의 칸)
// 그리고 주간 메달 선을 정하기 위한 점수 분포(칸의 정해진 러너 10명 가운데 7명과, 좋은 10판).
// 돌리기: node sim/a4/s10-down.mjs  (약 2분)
import { writeFileSync } from 'node:fs';
import { raceOrder } from '../../engine/lib/race.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { credits, evolve, view, MODELS, STATS } from './model.mjs';
import { schedule, DAY0 } from './runners.mjs';
import { body, gearOf } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const model = MODELS.slow80;
const out = {};
const t0 = Date.now();
const POINTS = [10, 7, 5, 4, 3, 2, 1, 1];
const strat = (b) => rankedStrategies(STATS.map((k) => b[k]))[0];

const widthAt = (b) => b < 50 ? 2 : 1.5;
const lowerOf = (b) => b < 50 ? 10 + 2 * Math.floor((b - 10) / 2) : 50 + 1.5 * Math.floor((b - 50) / 1.5);

// 표: 폭 W 칸의 정해진 러너 10명(고르게) 가운데 7명과 붙을 때, 내 자리 e(칸 아래 끝에서 몇 점)별 1위·3위 안과 주간 점수
function rosterTable(W) {
  const rows = [];
  for (let e = -6; e <= W + 1e-9; e += e < -2 ? 1 : 0.25) {
    const random = seededRandom(`s10|${W}|${e}`);
    let win = 0, top3 = 0; const n = 2400; const pts = [];
    for (let i = 0; i < n; i++) {
      const me = body(random, 40, e - W / 2);
      const ten = Array.from({ length: 10 }, (_, k) => body(random, 40, -W / 2 + (k + 0.5) / 10 * W));
      const seven = ten.sort(() => random() - 0.5).slice(0, 7);
      const entrants = [{ id: 'me', name: 'me', stats: me, gear: gearOf(1.25), strategy: strat(me), condition: 50 },
        ...seven.map((b, k) => ({ id: 'n' + k, name: 'n' + k, stats: b, gear: gearOf(1.25), strategy: strat(b), condition: 50 }))];
      const rank = raceOrder({ entrants, course: 'river-5k', seed: Math.floor(random() * 2 ** 31) }).indexOf(0);
      win += rank === 0; top3 += rank < 3; pts.push(POINTS[rank]);
    }
    rows.push({ e, win: 100 * win / n, top3: 100 * top3 / n, pts });
  }
  return rows;
}
const TABLE = { 2: rosterTable(2), 1.5: rosterTable(1.5) };
const look = (W, e, key) => {
  const t = TABLE[W];
  if (e <= t[0].e) return t[0][key];
  for (let i = 1; i < t.length; i++) if (e <= t[i].e) { const a = t[i - 1], b = t[i]; return a[key] + (b[key] - a[key]) * (e - a.e) / (b.e - a.e); }
  return t.at(-1)[key];
};

function history(runs, weeks) {
  const stat = [];
  evolve(credits(runs), model, { lastDay: DAY0 + weeks * 7 - 1, onDay: (date, s) => { stat[date - DAY0] = view(s).statAvg; } });
  for (let d = 0; d < weeks * 7; d++) stat[d] ??= 10;
  return stat;
}
const RULES = {
  '0.5점 더 내려가면 바로': (stat) => { const res = []; let low = lowerOf(stat[0]); for (const b of stat) { while (b >= low + widthAt(low)) low += widthAt(low); while (b < low - 0.5) low -= widthAt(low - 0.01); res.push(low); } return res; },
  '1.0점 더 내려가면 바로': (stat) => { const res = []; let low = lowerOf(stat[0]); for (const b of stat) { while (b >= low + widthAt(low)) low += widthAt(low); while (b < low - 1.0) low -= widthAt(low - 0.01); res.push(low); } return res; },
  '8주 유예(요즘 8주 최고의 칸)': (stat) => stat.map((_, d) => { let best = 0; for (let k = 0; k <= 56 && d - k >= 0; k++) best = Math.max(best, stat[d - k]); return lowerOf(best); }),
  '안 내려감(역대 최고의 칸)': (stat) => { let best = 0; return stat.map((b) => { best = Math.max(best, b); return lowerOf(best); }); },
};
const SCEN = [
  { name: '2주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 70, pauses: [[52, 54]] }), rest: [52, 54] },
  { name: '4주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 72, pauses: [[52, 56]] }), rest: [52, 56] },
  { name: '8주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 76, pauses: [[52, 60]] }), rest: [52, 60] },
  { name: '12주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 80, pauses: [[52, 64]] }), rest: [52, 64] },
  { name: '26주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 94, pauses: [[52, 78]] }), rest: [52, 78] },
  { name: '주 4회 → 주 1회로 줄임(26주)', runs: [...schedule({ freq: 4, minutes: 35, weeks: 52 }), ...schedule({ freq: 1, minutes: 30, weeks: 78, from: 52 })], rest: [52, 78], noReturn: true },
];
out.down = [];
for (const sc of SCEN) {
  const weeks = sc.rest[1] + (sc.noReturn ? 0 : 12);
  const stat = history(sc.runs, weeks);
  const row = { scenario: sc.name, bodyBefore: r1(stat[sc.rest[0] * 7 - 1]), bodyLowest: r1(Math.min(...stat.slice(sc.rest[0] * 7, sc.rest[1] * 7))) };
  for (const [name, rule] of Object.entries(RULES)) {
    const lows = rule(stat);
    const weekWin = (wk) => mean(Array.from({ length: 7 }, (_, k) => { const d = wk * 7 + k; return look(widthAt(lows[d]), stat[d] - lows[d], 'win'); }));
    const weekTop = (wk) => mean(Array.from({ length: 7 }, (_, k) => { const d = wk * 7 + k; return look(widthAt(lows[d]), stat[d] - lows[d], 'top3'); }));
    const during = [], duringTop = [], after = [];
    for (let wk = sc.rest[0]; wk < sc.rest[1]; wk++) { during.push(weekWin(wk)); duringTop.push(weekTop(wk)); }
    if (!sc.noReturn) for (let wk = sc.rest[1]; wk < sc.rest[1] + 4; wk++) after.push(weekWin(wk));
    let downs = 0, ups = 0;
    for (let d = sc.rest[0] * 7; d < weeks * 7; d++) { if (lows[d] < lows[d - 1]) downs++; if (lows[d] > lows[d - 1]) ups++; }
    row[name] = { winDuring: r1(mean(during)), top3During: r1(mean(duringTop)), worstWeek: r1(Math.min(...during)), weeksUnder3: during.filter((w) => w < 3).length,
      winFirst4Back: sc.noReturn ? null : r1(mean(after)), downs, ups };
  }
  out.down.push(row);
}

// 주간 메달 선: 칸 안의 자리(맨 아래·가운데·맨 위)와 한 주에 한 판 수(5·10·21)별, 좋은 10판 점수의 가운데 값과 선을 넘을 확률
out.medal = [];
for (const [posName, e] of [['맨 아래', 0], ['25%', 0.5], ['가운데', 1], ['75%', 1.5], ['맨 위', 2]]) for (const races of [5, 10, 21]) {
  const pts = TABLE[2].find((r) => Math.abs(r.e - e) < 1e-9).pts;
  const random = seededRandom(`medal|${e}|${races}`);
  const scores = [];
  for (let i = 0; i < 4000; i++) { const got = Array.from({ length: races }, () => pts[Math.floor(random() * pts.length)]); scores.push(got.sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0)); }
  scores.sort((a, b) => a - b);
  const over = (line) => r1(100 * scores.filter((s) => s >= line).length / scores.length);
  out.medal.push({ position: posName, races, median: scores[2000], p25: scores[1000], p75: scores[3000], bronze30: over(30), silver45: over(45), gold60: over(60) });
}
out.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(new URL('./results/s10.json', import.meta.url), JSON.stringify({ ...out, table: Object.fromEntries(Object.entries(TABLE).map(([W, rows]) => [W, rows.map((r) => ({ e: r.e, win: r1(r.win), top3: r1(r.top3) }))])) }, null, 1));
console.log('정해진 10명 가운데 7명과(폭 2): ' + TABLE[2].map((r) => `${r.e}:${r1(r.win)}/${r1(r.top3)}`).join(' '));
for (const row of out.down) {
  console.log(`\n== ${row.scenario} (몸 ${row.bodyBefore} → 가장 낮을 때 ${row.bodyLowest})`);
  for (const name of Object.keys(RULES)) { const x = row[name]; console.log(`  ${name} | 쉬는(줄인) 동안 1위 ${x.winDuring}% · 3위 안 ${x.top3During}% · 가장 나쁜 주 ${x.worstWeek}% · 1위 3% 미만인 주 ${x.weeksUnder3} | 돌아온 첫 4주 ${x.winFirst4Back ?? '-'}% | 내려감 ${x.downs}번 · 올라감 ${x.ups}번`); }
}
console.log('\n== 주간 점수(좋은 10판) — 자리 · 판 수 | 가운데 값(25%~75%) | 30점 넘김 · 45점 · 60점');
for (const m of out.medal) console.log(`${m.position} · ${m.races}판 | ${m.median} (${m.p25}~${m.p75}) | ${m.bronze30}% · ${m.silver45}% · ${m.gold60}%`);
console.log(out.seconds + '초');
