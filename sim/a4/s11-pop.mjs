// sim/a4/s11-pop.mjs — 토론 2차(제미나이의 물음): ① 완충 폭별 칸 오르내림 횟수 ② 이용자 500·1,000명일 때 칸마다 몇 명인가
// 돌리기: node sim/a4/s11-pop.mjs  (약 1분)
import { readFileSync, writeFileSync } from 'node:fs';
import { credits, evolve, view, weeklyViews, MODELS } from './model.mjs';
import { schedule, DAY0 } from './runners.mjs';
import { seededRandom } from '../../engine/lib/rng.js';
const r1 = (n) => Math.round(n * 10) / 10;
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const table = JSON.parse(readFileSync(new URL('./results/s10.json', import.meta.url))).table;
const look = (W, e) => { const t = table[W]; if (e <= t[0].e) return t[0].win; for (let i = 1; i < t.length; i++) if (e <= t[i].e) { const a = t[i - 1], b = t[i]; return a.win + (b.win - a.win) * (e - a.e) / (b.e - a.e); } return t.at(-1).win; };
const widthAt = (b) => b < 50 ? 2 : 1.5;
const lowerOf = (b) => b < 50 ? 10 + 2 * Math.floor((b - 10) / 2) : 50 + 1.5 * Math.floor((b - 50) / 1.5);
const out = {};
function history(runs, weeks) { const stat = []; evolve(credits(runs), MODELS.slow80, { lastDay: DAY0 + weeks * 7 - 1, onDay: (d, s) => { stat[d - DAY0] = view(s).statAvg; } }); for (let d = 0; d < weeks * 7; d++) stat[d] ??= 10; return stat; }

// ① 완충 폭 0.5 / 0.8 / 1.0: 1년 달린 뒤 26주 동안의 오르내림
const SCEN = [
  ['주 3회 꾸준(가끔 빼먹음 5%)', (i) => schedule({ freq: 3, minutes: 35, weeks: 78, seed: 'p' + i, skip: 0.05 })],
  ['들쭉날쭉(30% 빼먹음)', (i) => [...schedule({ freq: 3, minutes: 35, weeks: 52, seed: 'q' + i, skip: 0.05 }), ...schedule({ freq: 3, minutes: 35, weeks: 78, from: 52, seed: 'q2' + i, skip: 0.3 })]],
  ['들쭉날쭉(절반 빼먹음)', (i) => [...schedule({ freq: 4, minutes: 35, weeks: 52, seed: 'r' + i, skip: 0.05 }), ...schedule({ freq: 4, minutes: 35, weeks: 78, from: 52, seed: 'r2' + i, skip: 0.5 })]],
  ['4주 동안만 주 1회로 줄임', (i) => [...schedule({ freq: 4, minutes: 35, weeks: 52, seed: 's' + i, skip: 0.05 }), ...schedule({ freq: 1, minutes: 30, weeks: 56, from: 52, seed: 's2' + i }), ...schedule({ freq: 4, minutes: 35, weeks: 78, from: 56, seed: 's3' + i, skip: 0.05 })]],
  ['2주 쉼을 두 번', (i) => schedule({ freq: 4, minutes: 35, weeks: 78, seed: 't' + i, skip: 0.05, pauses: [[54, 56], [66, 68]] })],
  ['3주 달리고 3주 쉼', (i) => schedule({ freq: 4, minutes: 35, weeks: 78, seed: 'u' + i, pauses: [[52, 55], [58, 61], [64, 67], [70, 73]] })],
];
out.buffer = [];
for (const [name, make] of SCEN) {
  const row = { scenario: name };
  for (const buf of [0.5, 0.8, 1.0]) {
    const downs = [], wins = [], worst = [];
    for (let i = 0; i < 6; i++) {
      const stat = history(make(i), 78);
      let low = lowerOf(stat[52 * 7 - 1]), d = 0; const w = [];
      for (let day = 52 * 7; day < 78 * 7; day++) {
        const b = stat[day];
        while (b >= low + widthAt(low)) low += widthAt(low);
        while (b < low - buf) { low -= widthAt(low - 0.01); d++; }
        w.push(look(widthAt(low), b - low));
      }
      const weekly = Array.from({ length: 26 }, (_, k) => mean(w.slice(k * 7, k * 7 + 7)));
      downs.push(d); wins.push(mean(w)); worst.push(Math.min(...weekly));
    }
    row['완충 ' + buf] = { downs: r1(mean(downs)), win: r1(mean(wins)), worstWeek: r1(mean(worst)) };
  }
  out.buffer.push(row);
}

// ② 이용자 수별 칸마다의 인원: 가입한 지 0~104주(고르게), 빈도는 주 1·2·3·4회·매일 = 20·30·30·12·8%, 떠난 사람은 세지 않음
const curves = {};
for (const [f, m] of [[1, 30], [2, 30], [3, 35], [4, 35], [7, 30]]) curves[f] = weeklyViews(credits(schedule({ freq: f, minutes: m, weeks: 104 })), MODELS.slow80, 104, DAY0).map((v) => v ? v.statAvg : 10);
out.population = [];
for (const N of [200, 500, 1000, 3000]) {
  const random = seededRandom('pop' + N);
  const cells = new Map();
  for (let i = 0; i < N; i++) {
    const u = random(); const f = u < .2 ? 1 : u < .5 ? 2 : u < .8 ? 3 : u < .92 ? 4 : 7;
    const b = curves[f][1 + Math.floor(random() * 104)] + 1 + (random() - 0.5);     // 시작 몫 1점 + 사람마다 조금
    const low = lowerOf(b); cells.set(low, (cells.get(low) ?? 0) + 1);
  }
  const counts = [...cells.entries()].sort((a, b) => a[0] - b[0]);
  const used = counts.length, thin = counts.filter(([, c]) => c < 7).length;
  const peopleInThin = counts.filter(([, c]) => c < 7).reduce((t, [, c]) => t + c, 0);
  out.population.push({ users: N, cellsUsed: used, cellsUnder7: thin, shareOfUsersInThinCells: r1(100 * peopleInThin / N),
    median: counts.map(([, c]) => c).sort((a, b) => a - b)[Math.floor(used / 2)], byCell: counts.map(([low, c]) => `${low}:${c}`).join(' ') });
}
writeFileSync(new URL('./results/s11.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('== ① 완충 폭별(1년 달린 뒤 26주): 내려간 횟수 · 평균 1위 · 가장 나쁜 주의 1위');
for (const r of out.buffer) console.log(r.scenario, '|', [0.5, 0.8, 1.0].map((b) => { const x = r['완충 ' + b]; return `${b}점: ${x.downs}번 · ${x.win}% · ${x.worstWeek}%`; }).join(' | '));
console.log('\n== ② 이용자 수별 칸 인원');
for (const p of out.population) console.log(`${p.users}명 | 쓰인 칸 ${p.cellsUsed} · 7명이 안 되는 칸 ${p.cellsUnder7} (그 칸에 있는 사람 ${p.shareOfUsersInThinCells}%) · 칸 인원 가운데 값 ${p.median}\n   ${p.byCell}`);
