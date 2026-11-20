// sim/a4/s15-form.mjs — 다섯 쟁점 토론(쟁점 1): 제미나이의 수정안(곡선을 25점부터 눕히고 폼을 최대 16으로 넓힘)을 채택안과 견준다.
//   채택안 A4: 기본기 35점부터 눕힘(최대 75), 폼 12 × w/(w+40)
//   제미나이안: 기본기 25점부터 눕힘(최대 71), 폼 16 × (w/100)^0.75 (주 2회 5.5 / 3회 8.5 / 4회 10.5 / 5회 12.2 / 매일 13.5에 맞춤)
//   가운데안: 기본기 30점부터 눕힘(최대 73), 폼 14 × (w/100)^0.75
//   그 밖: 곡선은 채택안 그대로 두고 폼의 식만 바꾼 네 가지(w = 능력치 하나의 주간 경험치)
// 돌리기: node sim/a4/s15-form.mjs  (약 2분)
import { readFileSync, writeFileSync } from 'node:fs';
import { credits, evolve, view, weeklyViews, MODELS } from './model.mjs';
import { schedule, DAY0, MIXED } from './runners.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const pool = [1, 1, 1, 1, 1];
const power = (max) => (v) => max * Math.min(1, (v * 7) / 100) ** 0.75;
const capped = (max, cap) => (v) => Math.min(cap, max * Math.min(1, (v * 7) / 100) ** 0.75);
const hyper = (max, half) => (v) => max * (v * 7) / (v * 7 + half);
const V = {
  '채택안 A4': MODELS.slow80v3,
  '제미나이안': { ...MODELS.slow80, soft: { from: 25, span: 46 }, formFn: power(16), formMax: 16 },
  '가운데안': { ...MODELS.slow80, soft: { from: 30, span: 43 }, formFn: power(14), formMax: 14 },
  '폼 16 거듭제곱 + A4 곡선(천장 71)': { ...MODELS.slow80, formFn: power(16), formMax: 16, soft: { from: 35, span: 36 } },
  '폼 14 거듭제곱 + A4 곡선': { ...MODELS.slow80, formFn: power(14), formMax: 14 },
  '폼 20·w/(w+80) + A4 곡선': { ...MODELS.slow80, formFn: hyper(20, 80), formMax: 20 },
  '폼 16·w/(w+60) + A4 곡선': { ...MODELS.slow80, formFn: hyper(16, 60), formMax: 16 },
  // 2차 토론: 거듭제곱 식에 뚜껑(주 5회 위로는 덜 오르게, 100점을 넘지 않게)
  '폼 min(11, 14·(w/100)^0.75) + A4 곡선': { ...MODELS.slow80, formFn: capped(14, 11), formMax: 11 },
  '폼 min(12, 14·(w/100)^0.75) + A4 곡선': { ...MODELS.slow80, formFn: capped(14, 12), formMax: 12 },
  '폼 min(12, 15·(w/100)^0.75) + A4 곡선': { ...MODELS.slow80, formFn: capped(15, 12), formMax: 12 },
};
const SCH = { '주 1회': { freq: 1, minutes: 30 }, '주 2회': { freq: 2, minutes: 30 }, '주 3회': { freq: 3, minutes: 35 }, '주 4회': { freq: 4, minutes: 35 }, '주 5회': { freq: 5, minutes: 40 }, '매일': { freq: 7, minutes: 45 }, '매일(빠름 섞음)': { freq: 7, minutes: 45, mix: MIXED } };
const WEEKS = 300;
const cr = {};
for (const [n, s] of Object.entries(SCH)) cr[n] = credits(schedule({ ...s, weeks: WEEKS }));
const widthAt = (b) => b < 50 ? 2 : 1.5;
const lowerOf = (b) => b < 50 ? 10 + 2 * Math.floor((b - 10) / 2) : 50 + 1.5 * Math.floor((b - 50) / 1.5);
// 이름의 일부를 인자로 주면 그 안만 돌려 기존 결과에 합친다(예: node sim/a4/s15-form.mjs min)
const only = process.argv[2];
const out = only ? JSON.parse(readFileSync(new URL('./results/s15.json', import.meta.url), 'utf8')) : {};
for (const [vn, model] of Object.entries(V)) {
  if (only && !vn.includes(only)) continue;
  const curve = {};
  for (const n of Object.keys(SCH)) curve[n] = weeklyViews(cr[n], model, WEEKS, DAY0, { pool });
  const body = (n, w) => w <= 0 ? 11 : curve[n][w].statAvg;
  const o = {};
  o.form = Object.fromEntries(Object.keys(SCH).map((n) => [n, r1(curve[n][60].formAvg)]));
  o.body = Object.fromEntries(['주 2회', '주 3회', '매일'].map((n) => [n, [26, 52, 104, 208].map((w) => r1(body(n, w)))]));
  o.maxStat208 = r1(Math.max(...curve['매일(빠름 섞음)'][208].stat));
  o.leagueWeeks3x = [18, 26, 34, 42, 50, 56, 62, 68].map((b) => { const i = curve['주 3회'].findIndex((v) => v && v.statAvg >= b); return i < 0 ? null : i; });
  // 따라잡기
  o.pairs = [];
  for (const [up, low, head] of [['주 3회', '주 4회', 52], ['주 3회', '주 5회', 52], ['주 3회', '주 5회', 104], ['주 3회', '매일', 104], ['주 5회', '매일(빠름 섞음)', 52], ['주 3회', '주 3회', 52]]) {
    const gap = (k) => body(up, head + k) - body(low, k);
    let cell = null, pass = null;
    for (let k = 1; head + k < WEEKS; k++) { if (cell === null && gap(k) <= 2) cell = k; if (gap(k) <= 0) { pass = k; break; } }
    o.pairs.push({ upper: up, head, lower: low, gap26: r1(gap(26)), gap52: r1(gap(52)), gap104: r1(gap(104)), oneCell: cell, pass });
  }
  // 같은 자리에서 한 사람만 바꿈(1년 주 3회 뒤)
  const base = weeklyViews(cr['주 3회'], model, 160, DAY0, { pool });
  const split = (s) => weeklyViews(credits([...schedule({ freq: 3, minutes: 35, weeks: 52 }), ...schedule({ ...s, weeks: 160, from: 52 })]), model, 160, DAY0, { pool });
  const more = split({ freq: 5, minutes: 40 }), less = split({ freq: 1, minutes: 30 });
  o.split = { to5_4w: r1(more[56].statAvg - base[56].statAvg), to5_8w: r1(more[60].statAvg - base[60].statAvg), to5_13w: r1(more[65].statAvg - base[65].statAvg), to5_52w: r1(more[104].statAvg - base[104].statAvg),
    to1_4w: r1(less[56].statAvg - base[56].statAvg), to1_8w: r1(less[60].statAvg - base[60].statAvg) };
  // 쉼: 1년 달린 주 4회
  o.rest = [];
  for (const rest of [1, 2, 4, 8, 12]) {
    const w = weeklyViews(credits(schedule({ freq: 4, minutes: 35, weeks: 52 + rest + 30, pauses: [[52, 52 + rest]] })), model, 52 + rest + 30, DAY0, { pool });
    let back = null;
    for (let k = 1; k <= 30; k++) if (w[52 + rest + k].statAvg >= w[52].statAvg - 1e-9) { back = k; break; }
    o.rest.push({ rest, loss: r1(w[52].statAvg - w[52 + rest].statAvg), pct: r1(100 * (w[52].statAvg - w[52 + rest].statAvg) / w[52].statAvg), back });
  }
  // 들쭉날쭉한 사람의 흔들림: 1년 뒤 26주 동안 30%를 빼먹음 — 주마다 몸 평균이 내려간 주의 비율, 오늘의 상대 칸이 내려간 횟수
  const downs = [], dipWeeks = [], swing = [];
  for (let i = 0; i < 8; i++) {
    const runs = [...schedule({ freq: 3, minutes: 35, weeks: 52, seed: 'v' + i, skip: 0.05 }), ...schedule({ freq: 3, minutes: 35, weeks: 78, from: 52, seed: 'w' + i, skip: 0.3 })];
    const stat = []; evolve(credits(runs), model, { lastDay: DAY0 + 78 * 7 - 1, pool, onDay: (d, s) => { stat[d - DAY0] = view(s).statAvg; } });
    let low = lowerOf(stat[52 * 7 - 1]), d = 0;
    for (let day = 52 * 7; day < 78 * 7; day++) { const b = stat[day]; while (b >= low + widthAt(low)) low += widthAt(low); while (b < low - 0.5) { low -= widthAt(low - 0.01); d++; } }
    downs.push(d);
    const wk = Array.from({ length: 26 }, (_, k) => stat[(52 + k) * 7 + 6] - stat[(52 + k) * 7 - 1]);
    dipWeeks.push(wk.filter((x) => x < -0.05).length); swing.push(Math.max(...wk) - Math.min(...wk));
  }
  o.irregular = { cellDowns26w: r1(mean(downs)), dipWeeksOf26: r1(mean(dipWeeks)), weeklySwing: r1(mean(swing)) };
  out[vn] = o;
}
writeFileSync(new URL('./results/s15.json', import.meta.url), JSON.stringify(out, null, 1));
for (const [vn, o] of Object.entries(out)) {
  if (only && !vn.includes(only)) continue;
  console.log('\n=== ' + vn);
  console.log('폼:', JSON.stringify(o.form), '| 4년 뒤 가장 높은 능력치', o.maxStat208);
  console.log('몸 평균 26·52·104·208주:', JSON.stringify(o.body), '| 주 3회 리그 2~8·정상 도달 주:', o.leagueWeeks3x.join('·'));
  for (const p of o.pairs) console.log(`위 ${p.upper}(${p.head}주 먼저) / 아래 ${p.lower}: 26주 ${p.gap26} · 1년 ${p.gap52} · 2년 ${p.gap104} | 한 칸 안 ${p.oneCell ?? '-'}주 · 앞지름 ${p.pass ?? '-'}주`);
  console.log('한 사람만 주 5회로: 4주', o.split.to5_4w, '· 8주', o.split.to5_8w, '· 13주', o.split.to5_13w, '· 1년', o.split.to5_52w, '| 주 1회로: 4주', o.split.to1_4w, '· 8주', o.split.to1_8w);
  console.log('쉼(1년 주 4회):', o.rest.map((r) => `${r.rest}주 −${r.loss}(${r.pct}%) 되찾기 ${r.back}주`).join(' | '));
  console.log('들쭉날쭉(30% 빼먹음, 26주): 상대 칸이 내려간 횟수', o.irregular.cellDowns26w, '· 몸이 내려간 주', o.irregular.dipWeeksOf26, '/26 · 한 주 변화의 폭', o.irregular.weeklySwing);
}
