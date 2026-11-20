// sim/a4/s17-adopted.mjs — 4판(엔진 2.1: 폼 = min(12, 14 × (w/100)^0.75))의 주요 숫자를 3판(폼 12·w/(w+40))과 나란히.
// design/A4-성장모델.md의 "4판에서 바뀐 숫자" 표에 쓴다. 돌리기: node sim/a4/s17-adopted.mjs  (약 1분)
import { writeFileSync } from 'node:fs';
import { credits, weeklyViews, MODELS } from './model.mjs';
import { schedule, DAY0, MIXED } from './runners.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const pool = [1, 1, 1, 1, 1];
const SCH = { '주 1회 30분': { freq: 1, minutes: 30 }, '주 2회 30분': { freq: 2, minutes: 30 }, '주 3회 35분': { freq: 3, minutes: 35 }, '주 4회 35분': { freq: 4, minutes: 35 },
  '주 5회 40분': { freq: 5, minutes: 40 }, '매일 45분': { freq: 7, minutes: 45 }, '매일 45분(빠름 섞음)': { freq: 7, minutes: 45, mix: MIXED } };
const WEEKS = 320;
const LEAGUE = [18, 26, 34, 42, 50, 56, 62, 68];          // 리그 2~8과 정상의 아래 경계(몸 평균으로 어림)
const out = {};
for (const [mn, model] of [['4판', MODELS.slow80], ['3판', MODELS.slow80v3]]) {
  const o = { growth: {}, rest: {} };
  for (const [n, s] of Object.entries(SCH)) {
    const w = weeklyViews(credits(schedule({ ...s, weeks: WEEKS })), model, WEEKS, DAY0, { pool });
    o.growth[n] = { form: r1(w[60].formAvg), body: [4, 8, 13, 26, 52, 104, 208].map((k) => r1(w[k].statAvg)),
      league: LEAGUE.map((b) => { const i = w.findIndex((v) => v && v.statAvg >= b); return i < 0 ? null : i; }) };
  }
  for (const [n, s] of [['주 2회 30분', { freq: 2, minutes: 30 }], ['주 4회 35분', { freq: 4, minutes: 35 }]]) {
    o.rest[n] = [1, 2, 4, 8, 12, 26].map((rest) => {
      const w = weeklyViews(credits(schedule({ ...s, weeks: 52 + rest + 40, pauses: [[52, 52 + rest]] })), model, 52 + rest + 40, DAY0, { pool });
      let back = null;
      for (let k = 1; k <= 40; k++) if (w[52 + rest + k].statAvg >= w[52].statAvg - 1e-9) { back = k; break; }
      return { rest, before: r1(w[52].statAvg), loss: r1(w[52].statAvg - w[52 + rest].statAvg), pct: r1(100 * (w[52].statAvg - w[52 + rest].statAvg) / w[52].statAvg), back };
    });
  }
  out[mn] = o;
}
writeFileSync(new URL('./results/s17.json', import.meta.url), JSON.stringify(out, null, 1));
for (const [mn, o] of Object.entries(out)) {
  console.log('\n=== ' + mn + ' — 폼 · 몸 평균(4·8·13·26·52·104·208주) · 리그 2~8과 정상에 닿는 주');
  for (const [n, g] of Object.entries(o.growth)) console.log(n.padEnd(16), '폼', g.form, '| 몸', g.body.join(' · '), '| 리그', g.league.map((x) => x ?? '-').join(' · '));
  for (const [n, rs] of Object.entries(o.rest)) console.log('쉼(' + n + ' 1년 뒤, 쉬기 전 ' + rs[0].before + '):', rs.map((r) => `${r.rest}주 −${r.loss}(${r.pct}%) 되찾기 ${r.back ?? '40+'}주`).join(' | '));
}
