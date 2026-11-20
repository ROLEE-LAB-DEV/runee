// sim/a4/s16-bag.mjs — 다섯 쟁점 토론(쟁점 3): 달려서 받는 무료 가방의 무작위가 8명 대결을 얼마나 바꾸나.
// 견주는 것(모두 같은 몸·같은 상대·같은 씨앗으로 짝지어 비교):
//   가) "어디에"만 무작위: 등급의 합계는 같고(템포 세 칸 0.9), 주 능력치와 덧붙는 능력치가 무작위 → 가장 잘 맞는 조합 / 가운데 / 가장 안 맞는 조합
//   나) "얼마나"가 무작위: 같은 장비에 +0.05(코덱스 1차 안의 폭) · +0.10 · +0.20 · +0.45(제미나이 1차 안의 운 최상−최악)
//   다) 등급 운: 데일리 세 칸(0.65)과 템포 세 칸(0.9) — 가방으로 템포를 먼저 얻은 사람과 아직인 사람
// 돌리기: node sim/a4/s16-bag.mjs  (약 3분)
import { writeFileSync } from 'node:fs';
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS, expectedTime, gearBonus } from '../../engine/index.js';
import { raceOrder } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';

const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;
const N = Number(process.argv[2] ?? 6000);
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
// 이력 칸으로 그 칸의 보통 합계까지 채운다(모든 조건에 똑같이).
const filler = (cell, used) => {
  let rest = Math.max(0, typicalGear(cell) - used), out = [];
  for (const [slot, stat] of [['medal', 'cardio'], ['tattoo', 'endurance'], ['charm', 'tempo'], ['pet', 'legs']]) {
    if (rest <= 1e-9) break;
    const p = Math.round(Math.min(0.2, rest) * 100) / 100; out.push({ slot, bonus: { [stat]: p } }); rest -= p;
  }
  return out;
};
const set = (shoes, top, acc) => [{ slot: 'shoes', bonus: shoes }, { slot: 'top', bonus: top }, { slot: 'accessory', bonus: acc }];
const add = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = r2((o[k] ?? 0) + v); return o; };
const TEMPO = set({ sprint: 0.4 }, { tempo: 0.3 }, { cardio: 0.2 });          // B3의 템포 세 칸(반발 러닝화·러닝 싱글렛·러닝 시계)
const DAILY = set({ tempo: 0.3 }, { endurance: 0.2 }, { cardio: 0.15 });      // B3의 데일리 세 칸
// 가) 합계가 같은 모든 조합: 신발 주 0.3(지속력·스퍼트·각력) + 덧 0.1(다섯 가운데), 의류 주 0.2(지구력·지속력) + 덧 0.1, 액세서리 심폐 0.15 + 덧 0.05
const combos = [];
for (const sm of ['tempo', 'sprint', 'legs']) for (const ss of STAT_KEYS) for (const tm of ['endurance', 'tempo']) for (const ts of STAT_KEYS) for (const as of STAT_KEYS)
  combos.push({ name: `신발 ${sm}+${ss} · 의류 ${tm}+${ts} · 액세서리 cardio+${as}`, gear: set(add({ [sm]: 0.3 }, { [ss]: 0.1 }), add({ [tm]: 0.2 }, { [ts]: 0.1 }), add({ cardio: 0.15 }, { [as]: 0.05 })) });

function races(stats, cell, gears) {
  // gears: {이름: 장비} — 같은 씨앗으로 모두 돌린다
  const names = Object.keys(gears);
  const tally = Object.fromEntries(names.map((n) => [n, { win: 0, top3: 0, rank: 0, byCourse: [0, 0, 0] }]));
  for (let seed = 1; seed <= N; seed++) {
    const lineup = pickLineup({ cell, seed });
    const course = COURSES[seed % 3].id;
    for (const n of names) {
      const me = { id: 'me', name: '나', stats, gear: gears[n], strategy: 'even', isMe: true };
      const order = raceOrder({ entrants: [me, ...lineup], course, seed });
      const rank = order.indexOf(0) + 1;
      const t = tally[n]; t.rank += rank; if (rank === 1) { t.win++; t.byCourse[seed % 3]++; } if (rank <= 3) t.top3++;
    }
  }
  return Object.fromEntries(names.map((n) => [n, { win: r1(100 * tally[n].win / N), top3: r1(100 * tally[n].top3 / N), rank: r2(tally[n].rank / N),
    winByCourse: tally[n].byCourse.map((w) => r1(100 * w / (N / 3))) }]));
}
const meanTime = (stats, gear) => COURSES.reduce((t, c) => t + expectedTime(stats, gearBonus(gear).total, c.id) / (c.distanceM / 5000), 0) / 3;   // 5km로 고른 평균 초

const out = { N, cells: {} };
for (const cell of [10, 22]) {
  const target = cellLow(cell) + cellWidth(cell) / 2;
  out.cells[cell] = {};
  for (const [bodyName, shape] of Object.entries(SHAPES)) {
    const stats = tuned(shape, target);
    const fill = filler(cell, 0.9);
    const scored = combos.map((c) => ({ ...c, time: meanTime(stats, [...c.gear, ...fill]) })).sort((a, b) => a.time - b.time);
    const best = scored[0], mid = scored[Math.floor(scored.length / 2)], worst = scored.at(-1);
    const gears = {
      '템포 세 칸(정해진 것)': [...TEMPO, ...fill],
      '합계 같음 · 가장 잘 맞음': [...best.gear, ...fill],
      '합계 같음 · 가운데': [...mid.gear, ...fill],
      '합계 같음 · 가장 안 맞음': [...worst.gear, ...fill],
    };
    if (bodyName === '보통 몸') {
      for (const d of [0.05, 0.1, 0.2, 0.45]) gears['정해진 것 + ' + d] = [...set(add({ sprint: 0.4 }, { sprint: Math.min(d, 0.1) }), add({ tempo: 0.3 }, { tempo: Math.max(0, Math.min(d - 0.1, 0.1)) }), add({ cardio: 0.2 }, { cardio: Math.max(0, Math.min(d - 0.2, 0.1)) })), ...(d > 0.3 ? [{ slot: 'pet', bonus: { sprint: r2(d - 0.3) } }] : []), ...fill.filter((g) => !(d > 0.3 && g.slot === 'pet'))];
      gears['데일리 세 칸'] = [...DAILY, ...filler(cell, 0.9)];
    }
    const res = races(stats, cell, gears);
    const river = (gear) => expectedTime(stats, gearBonus(gear).total, 'river-5k');
    for (const n of Object.keys(gears)) { res[n].sum = r2(gearBonus(gears[n]).sum); res[n].riverSec = r2(river(gears[n]) - river(gears['템포 세 칸(정해진 것)'])); }
    out.cells[cell][bodyName] = { stats, power: r1(power(stats)), best: best.name, worst: worst.name, spreadSec5k: r2(worst.time - best.time), results: res };
    console.log(`\n=== 칸 ${cell} (힘 ${r1(target)}) · ${bodyName} — 잘 맞음: ${best.name} / 안 맞음: ${worst.name} (5km 평균 ${r2(worst.time - best.time)}초 차)`);
    for (const [n, v] of Object.entries(res)) console.log(`${n.padEnd(22)} 합계 ${v.sum} · 1위 ${v.win}% · 3위 안 ${v.top3}% · 평균 ${v.rank}위 · 코스별 1위 ${v.winByCourse.join('/')} · 강변 5km ${v.riverSec}초`);
  }
}
writeFileSync(new URL('./results/s16.json', import.meta.url), JSON.stringify(out, null, 1));
