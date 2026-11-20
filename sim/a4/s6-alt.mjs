// sim/a4/s6-alt.mjs — 토론용 추가 계산: 평소 대결의 상대 기준을 달리했을 때 사람마다의 1위 확률이 어떻게 흘러가나.
//   (a) 가운데 맞춤 + N주 전의 나(배당 지연 1·2·4·8주, 상한 1 / 1.5)
//   (c) 고정 칸 사다리(폭 2 / 2.5 / 3점, 칸은 요즘 8주 가운데 가장 좋았던 몸으로)
// 돌리기: node sim/a4/s6-alt.mjs  (약 2분)
import { writeFileSync } from 'node:fs';
import { credits, evolve, view, MODELS } from './model.mjs';
import { schedule, DAY0 } from './runners.mjs';
import { trial } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const model = MODELS.slow80;
const out = {};
const t0 = Date.now();

function history(runs, weeks) {
  const stat = [], comeback = [], regain = [];
  let lastRun = -Infinity, comebackUntil = -Infinity;
  const c = credits(runs);
  evolve(c, model, { lastDay: DAY0 + weeks * 7 - 1, onDay: (date, s) => {
    const d = date - DAY0;
    if (c.days.has(date)) { if (lastRun > -Infinity && date - lastRun > 28) comebackUntil = date + 27; lastRun = date; }
    const v = view(s);
    stat[d] = v.statAvg; comeback[d] = date <= comebackUntil; regain[d] = v.peakAvg - v.baseAvg > 0.05;
  } });
  for (let d = 0; d < weeks * 7; d++) { stat[d] ??= 10; comeback[d] ??= false; regain[d] ??= false; }
  return { stat, comeback, regain };
}
const at = (h, d) => d < 0 ? 10 : h.stat[d];

// 1위 확률 표: 가운데 맞춤(±1점 안의 상대)에서 내가 e점 앞설 때
const EDGE = [-3, -2, -1.5, -1, -0.5, 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((e) => ({ e, win: trial({ level: 40, course: 'river-5k', n: 2500, me: { delta: e }, field: { spread: 1 }, key: 'c' + e }).win }));
// 고정 칸: 폭 W의 칸 안에 고르게 퍼진 상대, 내 자리는 칸 아래 끝에서 p점(음수 = 칸 아래로 내려가 있음)
const BAND = {};
for (const W of [2, 2.5, 3]) {
  BAND[W] = [];
  for (let p = -4; p <= W + 1e-9; p += 0.5) BAND[W].push({ p, win: trial({ level: 40, course: 'river-5k', n: 2500, me: { delta: p - W / 2 }, field: { spread: W / 2 }, key: `r${W}|${p}` }).win });
}
const interp = (table, key, x) => {
  if (x <= table[0][key]) return table[0].win;
  for (let i = 1; i < table.length; i++) if (x <= table[i][key]) { const a = table[i - 1], b = table[i]; return a.win + (b.win - a.win) * (x - a[key]) / (b[key] - a[key]); }
  return table.at(-1).win;
};
out.edgeTable = EDGE; out.bandTable = BAND;

// 사람들
const steady = (freq, minutes, weeks) => schedule({ freq, minutes, weeks });
const PEOPLE = [
  { name: '주 3회 꾸준', runs: steady(3, 35, 160), windows: { '2~8주': [1, 7], '9~26주': [8, 25], '27~52주': [26, 51], '2년 차': [52, 103], '3년 차': [104, 155] } },
  { name: '주 2회 꾸준', runs: steady(2, 30, 160), windows: { '2~8주': [1, 7], '9~26주': [8, 25], '27~52주': [26, 51], '2년 차': [52, 103], '3년 차': [104, 155] } },
  { name: '매일 30분', runs: steady(7, 30, 160), windows: { '2~8주': [1, 7], '9~26주': [8, 25], '27~52주': [26, 51], '2년 차': [52, 103], '3년 차': [104, 155] } },
  { name: '1년 주 4회 뒤 주 1회로 줄임', runs: [...schedule({ freq: 4, minutes: 35, weeks: 52 }), ...schedule({ freq: 1, minutes: 30, weeks: 104, from: 52 })], windows: { '줄인 뒤 1~8주': [52, 59], '줄인 뒤 9~26주': [60, 77], '줄인 뒤 27~52주': [78, 103] } },
  { name: '1년 주 4회 뒤 4주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 80, pauses: [[52, 56]] }), windows: { '돌아온 1~4주': [56, 59], '돌아온 5~12주': [60, 67] } },
  { name: '1년 주 4회 뒤 12주 쉼', runs: schedule({ freq: 4, minutes: 35, weeks: 90, pauses: [[52, 64]] }), windows: { '돌아온 1~4주': [64, 67], '돌아온 5~12주': [68, 75], '돌아온 13~20주': [76, 83] } },
];

// (a) N주 전의 나: 기준 = (N주 전부터 그 앞 7주까지 가운데 가장 좋았던 몸). 복귀 4주·되찾는 중은 0
function lagEdge(h, d, lagWeeks, cap) {
  if (h.comeback[d] || h.regain[d]) return 0;
  let high = 0;
  for (let k = lagWeeks * 7; k <= lagWeeks * 7 + 49; k++) high = Math.max(high, at(h, d - k));
  return clamp(h.stat[d] - high, 0, cap);
}
// (c) 고정 칸: 칸 = 요즘 8주(오늘 포함) 가운데 가장 좋았던 몸이 속한 칸
function rungState(h, d, W) {
  let best = 0;
  for (let k = 0; k <= 56; k++) best = Math.max(best, at(h, d - k));
  const rung = Math.floor((best - 10) / W);
  return { rung, p: h.stat[d] - (10 + rung * W) };
}

out.people = [];
for (const person of PEOPLE) {
  const lastWeek = Math.max(...Object.values(person.windows).map((w) => w[1])) + 1;
  const h = history(person.runs, lastWeek);
  const row = { name: person.name, windows: {} };
  for (const [wname, [a, b]] of Object.entries(person.windows)) {
    const cell = { body: [r1(h.stat[a * 7]), r1(h.stat[(b + 1) * 7 - 1])] };
    for (const [label, lag, cap] of [['1주 전·상한 1', 1, 1], ['2주 전·상한 1', 2, 1], ['4주 전·상한 1', 4, 1], ['4주 전·상한 1.5', 4, 1.5], ['8주 전·상한 1', 8, 1]]) {
      const wins = [], edges = [];
      for (let d = a * 7; d < (b + 1) * 7; d++) { const e = lagEdge(h, d, lag, cap); edges.push(e); wins.push(interp(EDGE, 'e', e)); }
      cell[label] = { edge: r2(mean(edges)), win: r1(mean(wins)) };
    }
    for (const W of [2, 2.5, 3]) {
      const wins = [];
      let promotions = 0, demotions = 0, prev = rungState(h, a * 7 - 1, W).rung;
      for (let d = a * 7; d < (b + 1) * 7; d++) {
        const s = rungState(h, d, W);
        if (s.rung > prev) promotions++; if (s.rung < prev) demotions++; prev = s.rung;
        wins.push(interp(BAND[W], 'p', s.p));
      }
      const weeks = b - a + 1;
      cell[`칸 ${W}점`] = { win: r1(mean(wins)), low: r1(100 * wins.filter((w) => w < 6).length / wins.length), high: r1(100 * wins.filter((w) => w > 18).length / wins.length),
        weeksPerRung: promotions ? r1(weeks / promotions) : null, promotions, demotions };
    }
    row.windows[wname] = cell;
  }
  out.people.push(row);
}
out.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(new URL('./results/s6.json', import.meta.url), JSON.stringify(out, null, 1));

console.log('가운데 맞춤에서 e점 앞설 때 1위 확률:', EDGE.map((x) => `${x.e}:${x.win}`).join(' '));
for (const W of [2, 2.5, 3]) console.log(`칸 ${W}점, 아래 끝에서 p점:`, BAND[W].map((x) => `${x.p}:${x.win}`).join(' '));
for (const p of out.people) {
  console.log('\n== ' + p.name);
  for (const [w, c] of Object.entries(p.windows)) {
    console.log(`[${w}] 몸 ${c.body[0]}→${c.body[1]}`);
    console.log('  N주 전의 나: ' + ['1주 전·상한 1', '2주 전·상한 1', '4주 전·상한 1', '4주 전·상한 1.5', '8주 전·상한 1'].map((k) => `${k} ${c[k].edge}점 ${c[k].win}%`).join(' | '));
    console.log('  고정 칸: ' + [2, 2.5, 3].map((W) => { const x = c[`칸 ${W}점`]; return `${W}점: 평균 ${x.win}% · 6% 미만인 날 ${x.low}% · 18% 넘는 날 ${x.high}% · 한 칸 ${x.weeksPerRung ?? '-'}주 · 강등 ${x.demotions}`; }).join(' | '));
  }
}
console.log(out.seconds + '초');
