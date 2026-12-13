// sim/a4/s21-gear-luck.mjs — 경제 정리 1차(2026-12-12): 운의 폭을 줄인 리그 대결(±0.3%)에서 장비·품질 효과를 다시 잰다.
// s18(가방의 운)·s19 ③(쌍둥이 65% 기준)과 같은 판짜기에 운의 폭과 품질 덤만 바꿔 넣는다.
//   ① 무료 선물 운 최악(안 맞는 종류 · 일반 세 칸) ~ 최상(맞는 종류 · 특선 세 칸)의 1위 확률 차
//   ② 일반 ~ 특선(맞는 종류, 세 칸)의 1위 확률 차
//   ③ 장비 0 대 +2 쌍둥이: 같은 판에서 장비 낀 쪽이 먼저 들어온 비율
//   ④ 장비로 순위가 바뀐 판: 그 칸의 보통 장비를 낀 판과 같은 판을 맨몸으로 다시 달렸을 때 내 순위가 다른 비율
// 돌리기: node sim/a4/s21-gear-luck.mjs [판 수] [--luck classic|league] [--half]
//   --half: 품질 덤을 절반으로(신발·의류 +0.015/+0.03 → 지시문 기준 +0.02/+0.04, 액세서리 +0.01/+0.02)
import { writeFileSync } from 'node:fs';
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS, GIFT } from '../../engine/index.js';
import { raceOrder, LUCK } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';

const args = process.argv.slice(2);
const N = Number(args.find((a) => /^\d+$/.test(a)) ?? 6000);
const luckName = args.includes('--luck') ? args[args.indexOf('--luck') + 1] : 'league';
const luck = LUCK[luckName] ?? Number(luckName); // 숫자도 받는다(예: --luck 0.0015)
const half = args.includes('--half');
const Q = half
  ? { shoes: { fine: 0.02, select: 0.04 }, top: { fine: 0.02, select: 0.04 }, accessory: { fine: 0.01, select: 0.02 } }
  : { shoes: GIFT.qualityBonus.shoes, top: GIFT.qualityBonus.top, accessory: GIFT.qualityBonus.accessory };

const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;
const SHAPES = {
  '보통 몸': { cardio: 52.4, tempo: 55.7, endurance: 53.9, sprint: 37.3, legs: 46.7 },
  '스퍼트형': { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 },
  '언덕형': { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 },
  '고른 몸': { cardio: 50, tempo: 50, endurance: 50, sprint: 50, legs: 50 },
};
// 칸 안 자리: 운의 폭이 작으면 칸 안 어디에 서 있느냐가 결과를 크게 가르므로 세 자리를 모두 잰다.
const SPOTS = { '아래': 0.2, '가운데': 0.5, '위': 0.8 };
function tuned(shape, target) {
  let lo = -60, hi = 60, best = shape;
  for (let i = 0; i < 24; i++) {
    const shift = (lo + hi) / 2;
    best = Object.fromEntries(STAT_KEYS.map((k) => [k, Math.min(100, Math.max(1, Math.round((shape[k] + shift) * 10) / 10))]));
    if (power(best) < target) lo = shift; else hi = shift;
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
// 템포 등급(신발 0.4 · 의류 0.3 · 액세서리 0.2)에 품질 덤
const gearOf = (shoe, top, q) => [
  { slot: 'shoes', bonus: { [shoe]: r2(0.4 + (Q.shoes[q] ?? 0)) } },
  { slot: 'top', bonus: { [top]: r2(0.3 + (Q.top[q] ?? 0)) } },
  { slot: 'accessory', bonus: { cardio: r2(0.2 + (Q.accessory[q] ?? 0)) } }];
const me = (stats, gear) => ({ id: 'me', name: '나', stats, gear, strategy: 'even', isMe: true });
const rankOf = (stats, gear, cell, seed) =>
  raceOrder({ entrants: [me(stats, gear), ...pickLineup({ cell, seed })], course: COURSES[seed % 3].id, seed, luck }).indexOf(0) + 1;
// 상한 +2를 일곱 칸으로 채운 모습(s19 ③과 같은 장비)
const FULL = [{ slot: 'shoes', bonus: { tempo: 0.46 } }, { slot: 'top', bonus: { endurance: 0.36 } }, { slot: 'accessory', bonus: { cardio: 0.24 } },
  { slot: 'medal', bonus: { tempo: 0.2 } }, { slot: 'tattoo', bonus: { legs: 0.2 } }, { slot: 'charm', bonus: { sprint: 0.2 } }, { slot: 'pet', bonus: { sprint: 0.2 } }];

const out = { N, luck: luckName, half, quality: Q, rows: [] };
const worst = { luckGap: 0, qualityGap: 0, twin: 0, flip: 0 };
const mean = { luckGap: 0, qualityGap: 0, twin: 0, flip: 0, n: 0 };
for (const cell of [2, 10, 22, 30]) {
  for (const [spot, at] of Object.entries(SPOTS)) {
    for (const [bodyName, shape] of Object.entries(SHAPES)) {
      const stats = tuned(shape, cellLow(cell) + cellWidth(cell) * at);
      const fill = filler(cell, 0.9);
      // 맞는 종류·안 맞는 종류는 1위 확률로 고른다(운이 작으면 예상 시간보다 판 결과가 더 정확한 잣대)
      const types = [];
      for (const shoe of ['tempo', 'sprint']) for (const top of ['endurance', 'tempo']) types.push({ shoe, top });
      const M = Math.max(300, Math.round(N / 10));
      for (const t of types) { t.win = 0; for (let seed = 1; seed <= M; seed++) if (rankOf(stats, [...gearOf(t.shoe, t.top, 'plain'), ...fill], cell, seed + 900000) === 1) t.win++; }
      types.sort((a, b) => b.win - a.win);
      const good = types[0], bad = types.at(-1);
      const sets = {
        worst: [...gearOf(bad.shoe, bad.top, 'plain'), ...fill],
        plain: [...gearOf(good.shoe, good.top, 'plain'), ...fill],
        best: [...gearOf(good.shoe, good.top, 'select'), ...fill],
        typical: [...gearOf(good.shoe, good.top, 'plain'), ...fill],
      };
      const win = { worst: 0, plain: 0, best: 0 }; let flips = 0, twinAhead = 0;
      for (let seed = 1; seed <= N; seed++) {
        const rank = {};
        for (const k of ['worst', 'plain', 'best']) { rank[k] = rankOf(stats, sets[k], cell, seed); if (rank[k] === 1) win[k]++; }
        if (rank.plain !== rankOf(stats, [], cell, seed)) flips++;
        const lineup = pickLineup({ cell, seed }).slice(0, 6);
        const order = raceOrder({ entrants: [me(stats, FULL), { ...me(stats, []), id: 'twin', name: '쌍둥이', isMe: false }, ...lineup], course: COURSES[seed % 3].id, seed, luck });
        if (order.indexOf(0) < order.indexOf(1)) twinAhead++;
      }
      const pct = (n) => 100 * n / N;
      const row = { cell, spot, body: bodyName, power: r1(power(stats)),
        win: { worst: r2(pct(win.worst)), plain: r2(pct(win.plain)), best: r2(pct(win.best)) },
        luckGap: r2(pct(win.best - win.worst)), qualityGap: r2(pct(win.best - win.plain)), twin: r1(pct(twinAhead)), flip: r1(pct(flips)) };
      out.rows.push(row);
      for (const k of ['luckGap', 'qualityGap', 'twin', 'flip']) { worst[k] = Math.max(worst[k], row[k]); mean[k] += row[k]; }
      mean.n++;
      console.log(`칸 ${cell} ${spot} · ${bodyName}: 1위 ${row.win.worst}% / ${row.win.plain}% / ${row.win.best}% | 최악~최상 ${row.luckGap}%p · 일반~특선 ${row.qualityGap}%p · 쌍둥이 ${row.twin}% · 순위 바뀜 ${row.flip}%`);
    }
  }
}
for (const k of ['luckGap', 'qualityGap', 'twin', 'flip']) mean[k] = r2(mean[k] / mean.n);
delete mean.n;
out.worst = worst; out.mean = mean;
console.log(`\n[운 ${luckName}${half ? ', 품질 덤 절반' : ''}] 가장 큰 값: 최악~최상 ${worst.luckGap}%p · 일반~특선 ${worst.qualityGap}%p · 쌍둥이 ${worst.twin}% · 순위 바뀜 ${worst.flip}%`);
console.log(`[운 ${luckName}${half ? ', 품질 덤 절반' : ''}] 평균: 최악~최상 ${mean.luckGap}%p · 일반~특선 ${mean.qualityGap}%p · 쌍둥이 ${mean.twin}% · 순위 바뀜 ${mean.flip}%`);
writeFileSync(new URL(`./results/s21-${luckName}${half ? '-half' : ''}.json`, import.meta.url), JSON.stringify(out, null, 1));
