// sim/a4/s18-bag-final.mjs — 다섯 쟁점 결론(쟁점 3)의 가방 설계에서 운이 대결을 얼마나 바꾸나.
// 결론의 설계: 가방 장비의 등급은 내가 주간 목표로 연 등급까지. 무작위는 ① 종류(신발 지속력형·스퍼트형, 의류 지구력형·지속력형, 액세서리 심폐형)
//   ② 품질(일반 +0 · 우수 +0.03 · 특선 +0.06, 그 장비의 능력치에 얹음). 견줌: 운이 가장 나쁜 사람(안 맞는 종류 + 일반 세 칸)과 가장 좋은 사람(맞는 종류 + 특선 세 칸).
// 같은 몸·같은 상대·같은 씨앗으로 짝지은 판. 돌리기: node sim/a4/s18-bag-final.mjs  (약 1분)
import { writeFileSync } from 'node:fs';
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS, expectedTime, gearBonus } from '../../engine/index.js';
import { raceOrder } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';

const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;
const N = Number(process.argv[2] ?? 12000);
const SHAPES = {
  '보통 몸': { cardio: 52.4, tempo: 55.7, endurance: 53.9, sprint: 37.3, legs: 46.7 },
  '스퍼트형': { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 },
  '언덕형': { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 },
  '고른 몸': { cardio: 50, tempo: 50, endurance: 50, sprint: 50, legs: 50 },
};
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
    const p = Math.round(Math.min(0.2, rest) * 100) / 100; out.push({ slot, bonus: { [stat]: p } }); rest -= p;
  }
  return out;
};
// 템포 등급: 신발 0.4, 의류 0.3, 액세서리 0.2 (B3). q = 품질 덤(칸마다)
const gearOf = (shoe, top, q) => [{ slot: 'shoes', bonus: { [shoe]: r2(0.4 + q) } }, { slot: 'top', bonus: { [top]: r2(0.3 + q) } }, { slot: 'accessory', bonus: { cardio: r2(0.2 + q) } }];
const meanTime = (stats, gear) => COURSES.reduce((t, c) => t + expectedTime(stats, gearBonus(gear).total, c.id) / (c.distanceM / 5000), 0) / 3;

const out = { N, cells: {} };
let worstAll = 0, worstCourse = 0;
for (const cell of [2, 10, 22, 30]) {
  const target = cellLow(cell) + cellWidth(cell) / 2;
  out.cells[cell] = {};
  for (const [bodyName, shape] of Object.entries(SHAPES)) {
    const stats = tuned(shape, target);
    const fill = filler(cell, 0.9);
    const types = [];
    for (const shoe of ['tempo', 'sprint']) for (const top of ['endurance', 'tempo']) types.push({ shoe, top, time: meanTime(stats, [...gearOf(shoe, top, 0), ...fill]) });
    types.sort((a, b) => a.time - b.time);
    const good = types[0], bad = types.at(-1);
    const gears = {
      '운 최악(안 맞는 종류 · 일반 세 칸)': [...gearOf(bad.shoe, bad.top, 0), ...fill],
      '종류만 맞음(일반 세 칸)': [...gearOf(good.shoe, good.top, 0), ...fill],
      '품질만 좋음(안 맞는 종류 · 특선 세 칸)': [...gearOf(bad.shoe, bad.top, 0.06), ...fill],
      '운 최상(맞는 종류 · 특선 세 칸)': [...gearOf(good.shoe, good.top, 0.06), ...fill],
    };
    const names = Object.keys(gears);
    const tally = Object.fromEntries(names.map((n) => [n, { win: 0, top3: 0, by: [0, 0, 0] }]));
    for (let seed = 1; seed <= N; seed++) {
      const lineup = pickLineup({ cell, seed }); const course = COURSES[seed % 3].id;
      for (const n of names) {
        const order = raceOrder({ entrants: [{ id: 'me', name: '나', stats, gear: gears[n], strategy: 'even', isMe: true }, ...lineup], course, seed });
        const rank = order.indexOf(0) + 1; const t = tally[n];
        if (rank === 1) { t.win++; t.by[seed % 3]++; } if (rank <= 3) t.top3++;
      }
    }
    const res = Object.fromEntries(names.map((n) => [n, { win: r2(100 * tally[n].win / N), top3: r1(100 * tally[n].top3 / N), byCourse: tally[n].by.map((w) => r2(100 * w / (N / 3))) }]));
    const lo = res[names[0]], hi = res[names[3]];
    const gap = r2(hi.win - lo.win), gapCourse = r2(Math.max(...hi.byCourse.map((w, i) => w - lo.byCourse[i])));
    worstAll = Math.max(worstAll, gap); worstCourse = Math.max(worstCourse, gapCourse);
    out.cells[cell][bodyName] = { power: r1(power(stats)), good: good.shoe + '/' + good.top, bad: bad.shoe + '/' + bad.top, results: res, gap, gapCourse };
    console.log(`칸 ${cell} · ${bodyName}: 1위 ${names.map((n) => res[n].win + '%').join(' → ')} | 운 최악과 최상의 차 ${gap}%p (코스별 최대 ${gapCourse}%p) · 3위 안 ${lo.top3}% → ${hi.top3}%`);
  }
}
out.worst = { all: worstAll, perCourse: worstCourse };
console.log(`\n가장 큰 차: 세 코스 평균 ${worstAll}%p, 한 코스에서 ${worstCourse}%p`);
writeFileSync(new URL('./results/s18.json', import.meta.url), JSON.stringify(out, null, 1));
