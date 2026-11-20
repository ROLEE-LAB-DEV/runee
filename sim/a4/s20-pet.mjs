// sim/a4/s20-pet.mjs — 펫을 못 만났거나 늦게 만난 사람이 얼마나 불리한가 (2026-11-20 밤, design/A7-펫.md).
// 같은 몸·같은 상대·같은 씨앗으로 펫만 바꿔 다시 달린다: 펫 없음 / 기본 새 친구(0.1) / 기본 단짝(0.2) / 특별 단짝(0.25) / 희귀 새 친구(0.15) / 희귀 단짝(0.3).
// 펫은 내 몸에 가장 잘 맞는 것(예상 기록이 가장 빠른 것)으로 고른다(유리한 쪽으로 잡음).
// 돌리기: node sim/a4/s20-pet.mjs [판 수]   (약 2분)
import { writeFileSync } from 'node:fs';
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS, expectedTime, gearBonus, PETS, petItem } from '../../engine/index.js';
import { raceOrder } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';

const r2 = (n) => Math.round(n * 100) / 100, r1 = (n) => Math.round(n * 10) / 10;
const N = Number(process.argv[2] ?? 9000);
const SHAPES = {
  '보통 몸': { cardio: 52.4, tempo: 55.7, endurance: 53.9, sprint: 37.3, legs: 46.7 },
  '스퍼트형': { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 },
  '언덕형': { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 },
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
function baseGear(cell) {            // 펫 칸을 뺀 그 칸의 보통 장비
  let rest = Math.max(0, typicalGear(cell) - 0.2); const out = [];
  for (const [slot, stat, max] of [['shoes', 'tempo', 0.5], ['top', 'endurance', 0.4], ['accessory', 'cardio', 0.3], ['medal', 'tempo', 0.2], ['tattoo', 'endurance', 0.2]]) {
    if (rest <= 1e-9) break;
    const p = r2(Math.min(max, rest)); out.push({ slot, bonus: { [stat]: p } }); rest -= p;
  }
  return out;
}
const meanTime = (stats, gear) => COURSES.reduce((t, c) => t + expectedTime(stats, gearBonus(gear).total, c.id) / (c.distanceM / 5000), 0) / 3;
const bestOf = (stats, base, items) => items.reduce((a, b) => meanTime(stats, [...base, a]) <= meanTime(stats, [...base, b]) ? a : b);
const basics = (sweat) => ['pace', 'cheer', 'hill'].map((role) => petItem({ petId: 'pet-dog', role, sweat }));
const tier = (name, sweat) => PETS.filter((p) => p.tier === name).map((p) => petItem({ petId: p.id, sweat }));

const out = { N, cells: {} };
let worst = 0;
for (const cell of [2, 10, 22]) {
  for (const [bodyName, shape] of Object.entries(SHAPES)) {
    const stats = tuned(shape, cellLow(cell) + cellWidth(cell) / 2);
    const base = baseGear(cell);
    const sets = {
      '펫 없음': [],
      '기본 · 새 친구(0.1)': [bestOf(stats, base, basics(0))],
      '기본 · 단짝(0.2)': [bestOf(stats, base, basics(1000))],
      '특별 · 단짝(0.25)': [bestOf(stats, base, tier('special', 1000))],
      '희귀 · 새 친구(0.15)': [bestOf(stats, base, tier('rare', 0))],
      '희귀 · 단짝(0.3)': [bestOf(stats, base, tier('rare', 1000))],
    };
    const names = Object.keys(sets);
    const win = names.map(() => 0), top3 = names.map(() => 0);
    for (let seed = 1; seed <= N; seed++) {
      const lineup = pickLineup({ cell, seed }); const course = COURSES[seed % 3].id;
      names.forEach((name, i) => {
        const rank = raceOrder({ entrants: [{ id: 'me', name: '나', stats, gear: [...base, ...sets[name]], strategy: 'even', isMe: true }, ...lineup], course, seed }).indexOf(0) + 1;
        if (rank === 1) win[i]++; if (rank <= 3) top3[i]++;
      });
    }
    const res = Object.fromEntries(names.map((name, i) => [name, { win: r2(100 * win[i] / N), top3: r1(100 * top3[i] / N), pet: sets[name][0]?.id ?? null }]));
    out.cells[cell + '/' + bodyName] = res;
    worst = Math.max(worst, res['희귀 · 단짝(0.3)'].win - res['펫 없음'].win);
    console.log(`칸 ${cell} · ${bodyName}: 1위 ${names.map((n) => res[n].win + '%').join(' → ')} | 기본 단짝과 희귀 단짝의 차 ${r2(res['희귀 · 단짝(0.3)'].win - res['기본 · 단짝(0.2)'].win)}%p, 펫 없음과 희귀 단짝의 차 ${r2(res['희귀 · 단짝(0.3)'].win - res['펫 없음'].win)}%p (${res['희귀 · 단짝(0.3)'].pet})`);
  }
}
out.worst = r2(worst);
console.log('\n펫 없음과 희귀 단짝의 가장 큰 차: ' + out.worst + '%p');
writeFileSync(new URL('./results/s20.json', import.meta.url), JSON.stringify(out, null, 1));
