// sim/a4/s13-shape.mjs — 몸 평균이 같아도 능력치 모양에 따라 승부가 갈리는가, "달리기 힘"(예상 기록을 점수로 바꾼 값)이 그것을 바로잡는가.
// 돌리기: node sim/a4/s13-shape.mjs  (약 1분)
import { writeFileSync } from 'node:fs';
import { raceOrder, expectedTime } from '../../engine/lib/race.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { body } from './s2-winprob.mjs';
const K = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const COURSES = ['river-5k', 'hill-5k', 'final-hill-10k'];
const flat = (v) => Object.fromEntries(K.map((k) => [k, v]));
const mk = (focus, boost, level) => Object.fromEntries(K.map((k, i) => [k, level + (focus < 0 ? 0 : i === focus ? boost : -boost / 4)]));
const strat = (b) => rankedStrategies(K.map((k) => b[k]))[0];
const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;
/** 달리기 힘: 장비 뺀 몸으로 세 코스를 혼자 달린 예상 기록을, 같은 기록을 내는 고른 몸의 평균 점수로 바꿔 평균 */
export function power(stats) {
  let total = 0;
  for (const c of COURSES) {
    const target = expectedTime(stats, undefined, c);
    let lo = 0, hi = 100;
    for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (expectedTime(flat(mid), undefined, c) > target) lo = mid; else hi = mid; }
    total += (lo + hi) / 2;
  }
  return total / 3;
}
const SHAPES = [['균형', -1, 0], ['심폐 +10', 0, 10], ['지속력 +10', 1, 10], ['지구력 +10', 2, 10], ['스퍼트 +10', 3, 10], ['각력 +10', 4, 10]];
const out = { sameAverage: [], samePower: [], scale: [] };
for (const course of COURSES) for (const [name, f, b] of SHAPES) {
  const me = mk(f, b, 40);
  // (가) 몸 평균이 같은 상대 7명과
  let random = seededRandom('shape|' + course + name), win = 0; const n = 2500;
  for (let i = 0; i < n; i++) {
    const entrants = [{ id: 'me', name: 'me', stats: me, gear: [], strategy: strat(me), condition: 50 }];
    for (let j = 1; j < 8; j++) { const o = body(random, 40, 0); entrants.push({ id: 'o' + j, name: 'o' + j, stats: o, gear: [], strategy: strat(o), condition: 50 }); }
    if (raceOrder({ entrants, course, seed: Math.floor(random() * 2 ** 31) })[0] === 0) win++;
  }
  out.sameAverage.push({ course, shape: name, seconds: r1(expectedTime(me, undefined, course) - expectedTime(flat(40), undefined, course)), win: r1(100 * win / n), power: r2(power(me)) });
  // (나) 달리기 힘이 같게 맞춘 뒤(내 몸 전체를 내려/올려 힘 40으로)
  const adj = 40 - power(me);
  const me2 = Object.fromEntries(K.map((k) => [k, r1(me[k] + adj)]));
  random = seededRandom('shape2|' + course + name); win = 0;
  for (let i = 0; i < n; i++) {
    const entrants = [{ id: 'me', name: 'me', stats: me2, gear: [], strategy: strat(me2), condition: 50 }];
    for (let j = 1; j < 8; j++) { const o = body(random, 40, 0); const a = 40 - power(o); const o2 = Object.fromEntries(K.map((k) => [k, Math.max(0, r1(o[k] + a))])); entrants.push({ id: 'o' + j, name: 'o' + j, stats: o2, gear: [], strategy: strat(o2), condition: 50 }); }
    if (raceOrder({ entrants, course, seed: Math.floor(random() * 2 ** 31) })[0] === 0) win++;
  }
  out.samePower.push({ course, shape: name, win: r1(100 * win / n) });
}
for (const p of [12, 20, 30, 40, 50, 60, 70, 80]) { const t = expectedTime(flat(p), undefined, 'river-5k'); out.scale.push({ power: p, river5k: Math.floor(t / 60) + ':' + String(Math.round(t % 60)).padStart(2, '0'), twoPointsSec: r1(t - expectedTime(flat(p + 2), undefined, 'river-5k')) }); }
if (process.argv[1]?.endsWith('s13-shape.mjs')) {
  writeFileSync(new URL('./results/s13.json', import.meta.url), JSON.stringify(out, null, 1));
  for (const course of COURSES) {
    console.log(course, '몸 평균이 같을 때 |', out.sameAverage.filter((x) => x.course === course).map((x) => `${x.shape} ${x.seconds}초 · 1위 ${x.win}% · 힘 ${x.power}`).join(' | '));
    console.log(course, '힘이 같을 때     |', out.samePower.filter((x) => x.course === course).map((x) => `${x.shape} 1위 ${x.win}%`).join(' | '));
  }
  console.log(out.scale.map((x) => `힘 ${x.power} = 5km ${x.river5k}, 2점 = ${x.twoPointsSec}초`).join(' / '));
}
