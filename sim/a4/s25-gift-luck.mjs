// sim/a4/s25-gift-luck.mjs — 낮은 칸 조사(2026-12-15): 비율 지키기(scale) 몸으로 칸마다 무료 선물 운·품질 차를 다시 잰다.
// 판짜기는 s21-gear-luck.mjs·s24-low-cell.mjs와 같다(최악 = 안 맞는 종류 일반, 일반 = 맞는 종류 일반, 최상 = 맞는 종류 특선, 9명 무리 중 1위 확률).
// 시뮬 안에서만 바꿔 보는 두 길(엔진은 고치지 않음):
//   A안 "리그 1(칸 0~3) 무료 선물은 맞는 종류만": 그 칸의 최악이 '맞는 종류 일반'이 된다 → 선물 운 차 = 품질 차
//   B안 "품질 덤 절반": 특선 덤을 지금의 절반으로(bestHalf)
// 돌리기: node sim/a4/s25-gift-luck.mjs [판 수] [칸들, 예: 0,1,2,3] [결과 이름 꼬리]  → results/s25-gift-<꼬리>.json
import { writeFileSync } from 'node:fs';
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS, GIFT } from '../../engine/index.js';
import { raceOrder, LUCK } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';

const r2 = (n) => Math.round(n * 100) / 100;
const N = Number(process.argv[2] ?? 1000);
const cells = (process.argv[3] ?? '0,1,2,3,4,5').split(',').map(Number);
const tag = process.argv[4] ?? cells.join('-');
const Q = GIFT.qualityBonus;
const QH = Object.fromEntries(Object.entries(Q).map(([slot, q]) => [slot, Object.fromEntries(Object.entries(q).map(([k, v]) => [k, v / 2]))]));
const SHAPES = {
  '보통 몸': { cardio: 52.4, tempo: 55.7, endurance: 53.9, sprint: 37.3, legs: 46.7 },
  '스퍼트형': { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 },
  '언덕형': { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 },
  '고른 몸': { cardio: 50, tempo: 50, endurance: 50, sprint: 50, legs: 50 },
};
const SPOTS = { '아래': 0.2, '가운데': 0.5, '위': 0.8 };
/** 비율을 지킨 채 힘을 target으로(본기지 12-15 결정: 시뮬 보통 몸의 기준) */
function scaled(shape, target) {
  let lo = 0.01, hi = 3, best = shape;
  for (let i = 0; i < 30; i++) {
    const k = (lo + hi) / 2;
    best = Object.fromEntries(STAT_KEYS.map((s) => [s, Math.min(100, Math.max(1, Math.round(shape[s] * k * 10) / 10))]));
    if (power(best) < target) lo = k; else hi = k;
  }
  return best;
}
const filler = (cell, used) => {
  let rest = Math.max(0, typicalGear(cell) - used); const out = [];
  for (const [slot, stat] of [['medal', 'cardio'], ['tattoo', 'endurance'], ['charm', 'tempo'], ['pet', 'legs']]) {
    if (rest <= 1e-9) break;
    const p = r2(Math.min(0.2, rest)); out.push({ slot, bonus: { [stat]: p } }); rest -= p;
  }
  return out;
};
const gearOf = (shoe, top, q, table = Q) => [
  { slot: 'shoes', bonus: { [shoe]: r2(0.4 + (table.shoes[q] ?? 0)) } },
  { slot: 'top', bonus: { [top]: r2(0.3 + (table.top[q] ?? 0)) } },
  { slot: 'accessory', bonus: { cardio: r2(0.2 + (table.accessory[q] ?? 0)) } }];
const me = (stats, gear) => ({ id: 'me', name: '나', stats, gear, strategy: 'even', isMe: true });
const rankOf = (stats, gear, cell, seed) =>
  raceOrder({ entrants: [me(stats, gear), ...pickLineup({ cell, seed })], course: COURSES[seed % 3].id, seed, luck: LUCK.league }).indexOf(0) + 1;

const rows = [];
for (const cell of cells) {
  for (const [spot, at] of Object.entries(SPOTS)) for (const [body, shape] of Object.entries(SHAPES)) {
    const stats = scaled(shape, cellLow(cell) + cellWidth(cell) * at);
    const fill = filler(cell, 0.9);
    const types = [];
    for (const shoe of ['tempo', 'sprint']) for (const top of ['endurance', 'tempo']) types.push({ shoe, top });
    const M = Math.max(300, Math.round(N / 10));
    for (const t of types) { t.win = 0; for (let s = 1; s <= M; s++) if (rankOf(stats, [...gearOf(t.shoe, t.top, 'plain'), ...fill], cell, s + 900000) === 1) t.win++; }
    types.sort((a, b) => b.win - a.win);
    const g = types[0], b = types.at(-1);
    const sets = { worst: [...gearOf(b.shoe, b.top, 'plain'), ...fill], plain: [...gearOf(g.shoe, g.top, 'plain'), ...fill],
      best: [...gearOf(g.shoe, g.top, 'select'), ...fill], bestHalf: [...gearOf(g.shoe, g.top, 'select', QH), ...fill] };
    const w = { worst: 0, plain: 0, best: 0, bestHalf: 0 };
    for (let s = 1; s <= N; s++) for (const k of Object.keys(w)) if (rankOf(stats, sets[k], cell, s) === 1) w[k]++;
    const p = (n) => r2(100 * n / N);
    const row = { cell, spot, body, power: r2(power(stats)), win: Object.fromEntries(Object.entries(w).map(([k, v]) => [k, p(v)])),
      luckGap: p(w.best - w.worst), qualityGap: p(w.best - w.plain), qualityGapHalf: p(w.bestHalf - w.plain), luckGapHalf: p(w.bestHalf - w.worst) };
    rows.push(row);
    console.log(`칸 ${cell} ${spot} ${body}: 1위 ${row.win.worst}/${row.win.plain}/${row.win.best} · 운 ${row.luckGap}%p · 품질 ${row.qualityGap}%p · 품질(덤 절반) ${row.qualityGapHalf}%p`);
  }
}
writeFileSync(new URL(`./results/s25-gift-${tag}.json`, import.meta.url), JSON.stringify({ N, luck: LUCK.league, body: 'scale', quality: Q, qualityHalf: QH, rows }, null, 1));
