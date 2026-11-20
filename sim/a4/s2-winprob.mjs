// sim/a4/s2-winprob.mjs — 능력치·폼·장비·컨디션 차이가 승부를 얼마나 바꾸나(엔진의 경주 계산 그대로).
// 돌리기: node sim/a4/s2-winprob.mjs  (약 1~2분)
import { writeFileSync } from 'node:fs';
import { raceOrder } from '../../engine/lib/race.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { STATS } from './model.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const KEYS = STATS;
const FULL_GEAR = [
  { slot: 'shoes', bonus: { tempo: 0.5 } }, { slot: 'top', bonus: { endurance: 0.4 } },
  { slot: 'accessory', bonus: { cardio: 0.3 } }, { slot: 'medal', bonus: { sprint: 0.2 } },
  { slot: 'tattoo', bonus: { legs: 0.2 } }, { slot: 'charm', bonus: { tempo: 0.2 } }, { slot: 'pet', bonus: { endurance: 0.2 } },
];
export function gearOf(total) {   // 합계가 total 이 되게 앞 칸부터 채움
  const out = []; let left = total;
  for (const item of FULL_GEAR) {
    if (left <= 1e-9) break;
    const [k, v] = Object.entries(item.bonus)[0];
    const use = Math.min(v, left);
    out.push({ slot: item.slot, bonus: { [k]: Math.round(use * 100) / 100 } });
    left -= use;
  }
  return out;
}

/** 몸 하나: 평균 level, 모양은 다섯 가지 가운데(균형·한 능력치 특화) */
export function body(random, level, delta = 0) {
  const focus = Math.floor(random() * 6) - 1;         // -1 균형
  const boost = focus < 0 ? 0 : 6 + 6 * random();
  const jitter = () => (random() - 0.5) * 2;
  const v = KEYS.map((_, i) => level + delta + (focus < 0 ? 0 : i === focus ? boost : -boost / 4) + jitter());
  const stats = Object.fromEntries(KEYS.map((k, i) => [k, Math.min(100, Math.max(0, r1(v[i])))]));
  return stats;
}
const plan = (stats, random) => random() < 0.7 ? rankedStrategies(KEYS.map((k) => stats[k]))[0] : ['front', 'even', 'closer'][Math.floor(random() * 3)];

/** 나(0번) 대 상대 7명(또는 1명). me: {delta, gear, cond}, field: {delta spread, gear, cond} */
export function trial({ level, course, n, size = 8, me = {}, field = {}, key }) {
  const random = seededRandom('s2|' + key);
  let win = 0, top3 = 0, rankSum = 0;
  for (let i = 0; i < n; i++) {
    const mine = body(random, level, me.delta ?? 0);
    const entrants = [{ id: 'me', name: 'me', stats: mine, gear: me.items ?? gearOf(me.gear ?? 0), strategy: plan(mine, random), condition: me.cond ?? 50 }];
    for (let j = 1; j < size; j++) {
      const d = (field.spread ?? 0) * (random() - 0.5) * 2;
      const stats = body(random, level, d);
      const fg = field.gear === undefined ? 0 : typeof field.gear === 'function' ? field.gear(random) : field.gear;
      entrants.push({ id: 'o' + j, name: 'o' + j, stats, gear: field.items ?? gearOf(fg), strategy: plan(stats, random), condition: field.cond ?? 50 });
    }
    const rank = raceOrder({ entrants, course, seed: Math.floor(random() * 2 ** 31) }).indexOf(0) + 1;
    win += rank === 1; top3 += rank <= 3; rankSum += rank;
  }
  return { win: r1(100 * win / n), top3: r1(100 * top3 / n), rank: Math.round(100 * rankSum / n) / 100 };
}

if (process.argv[1]?.endsWith('s2-winprob.mjs')) {
  const N = 3000;
  const out = { delta: [], gear: [], cond: [], combo: [] };
  const t0 = Date.now();
  // 1) 몸 평균이 조의 다른 사람보다 delta 점 높을 때
  for (const level of [20, 40, 60]) for (const delta of [-6, -4, -2, -1, 0, 1, 2, 3, 4, 6, 8, 10]) {
    const a = trial({ level, course: 'river-5k', n: N, me: { delta }, key: `d${level}|${delta}` });
    const b = trial({ level, course: 'river-5k', n: N, size: 2, me: { delta }, key: `d2${level}|${delta}` });
    out.delta.push({ level, delta, win8: a.win, top3: a.top3, rank: a.rank, win1v1: b.win });
  }
  for (const course of ['hill-5k', 'final-hill-10k']) for (const delta of [-4, -2, 0, 2, 4, 6]) {
    const a = trial({ level: 40, course, n: N, me: { delta }, key: `c${course}|${delta}` });
    out.delta.push({ level: 40, course, delta, win8: a.win, top3: a.top3, rank: a.rank });
  }
  // 2) 장비: 같은 몸, 나만 장비 합계 x (상대는 0 / 상대는 1.0)
  for (const gear of [0, 0.5, 1, 1.5, 2]) {
    const a = trial({ level: 40, course: 'river-5k', n: N, me: { gear }, key: `g0|${gear}` });
    const b = trial({ level: 40, course: 'river-5k', n: N, me: { gear }, field: { gear: 1 }, key: `g1|${gear}` });
    out.gear.push({ gear, vsNone: a, vsOne: b });
  }
  // 3) 컨디션
  for (const cond of [30, 40, 50, 60, 68, 75]) {
    out.cond.push({ cond, ...trial({ level: 40, course: 'river-5k', n: N, me: { cond }, key: `k${cond}` }) });
  }
  // 4) 묶어서: "요즘 더 꾸준한 사람" = 폼 +3, 장비 +0.5, 컨디션 75  대  "쉬엄쉬엄" = 폼 -2, 컨디션 50
  out.combo.push({ name: '꾸준(+3점·장비 +0.5·컨디션 75)', ...trial({ level: 40, course: 'river-5k', n: N, me: { delta: 3, gear: 1.5, cond: 75 }, field: { gear: 1, cond: 60 }, key: 'combo1' }) });
  out.combo.push({ name: '쉬엄쉬엄(-2점·컨디션 50)', ...trial({ level: 40, course: 'river-5k', n: N, me: { delta: -2, gear: 1, cond: 50 }, field: { gear: 1, cond: 60 }, key: 'combo2' }) });
  out.combo.push({ name: '오래 쉬고 옴(-8점·컨디션 50)', ...trial({ level: 40, course: 'river-5k', n: N, me: { delta: -8, gear: 1, cond: 50 }, field: { gear: 1, cond: 60 }, key: 'combo3' }) });
  out.seconds = Math.round((Date.now() - t0) / 1000);
  writeFileSync(new URL('./results/s2.json', import.meta.url), JSON.stringify(out, null, 1));
  console.log('몸 평균 차이 → 8명 조 1위 / 3위 안 / 평균 순위 / 1대1 승률');
  for (const r of out.delta) console.log(`평균 ${r.level} ${r.course ?? '강변'} | ${r.delta >= 0 ? '+' : ''}${r.delta} | ${r.win8}% | ${r.top3}% | ${r.rank} | ${r.win1v1 ?? '-'}%`);
  console.log('장비'); for (const r of out.gear) console.log(r.gear, JSON.stringify(r.vsNone), JSON.stringify(r.vsOne));
  console.log('컨디션'); for (const r of out.cond) console.log(JSON.stringify(r));
  console.log('묶음'); for (const r of out.combo) console.log(JSON.stringify(r));
  console.log(out.seconds + '초');
}
