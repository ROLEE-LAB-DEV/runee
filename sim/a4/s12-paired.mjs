// sim/a4/s12-paired.mjs — 토론 2차(Codex의 마지막 물음): 같은 러너들·같은 운으로, ① 몸만 4주 치 키웠을 때 ② 장비만 바꿨을 때 무엇이 달라지나.
// 칸: 2점 폭(힘 54~56 근처)의 정해진 러너 10명(모양은 저마다, 코스마다 강한 사람이 다름) 가운데 판마다 7명. 나는 칸 가운데.
// "4주 전의 나였다면 N위" 화면이 보여 줄 숫자이기도 하다.
// 돌리기: node sim/a4/s12-paired.mjs  (약 1분)
import { writeFileSync } from 'node:fs';
import { raceOrder, expectedTime } from '../../engine/lib/race.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { STATS } from './model.mjs';
import { body } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const strat = (b) => rankedStrategies(STATS.map((k) => b[k]))[0];
const shift = (b, d) => Object.fromEntries(STATS.map((k) => [k, r2(b[k] + d)]));
const SETS = {
  '처음 지급(0.5)': [{ slot: 'shoes', bonus: { tempo: .2 } }, { slot: 'top', bonus: { endurance: .1 } }, { slot: 'accessory', bonus: { cardio: .1 } }, { slot: 'pet', bonus: { tempo: .1 } }],
  '8주 차(1.25)': [{ slot: 'shoes', bonus: { tempo: .4 } }, { slot: 'top', bonus: { endurance: .3 } }, { slot: 'accessory', bonus: { cardio: .2 } }, { slot: 'medal', bonus: { endurance: .1 } }, { slot: 'tattoo', bonus: { sprint: .1 } }, { slot: 'pet', bonus: { tempo: .15 } }],
  '1년 차(1.5)': [{ slot: 'shoes', bonus: { tempo: .4 } }, { slot: 'top', bonus: { endurance: .3 } }, { slot: 'accessory', bonus: { cardio: .2 } }, { slot: 'medal', bonus: { endurance: .2 } }, { slot: 'tattoo', bonus: { sprint: .2 } }, { slot: 'pet', bonus: { tempo: .2 } }],
  '다 채움(2.0)': [{ slot: 'shoes', bonus: { tempo: .5 } }, { slot: 'top', bonus: { endurance: .4 } }, { slot: 'accessory', bonus: { cardio: .3 } }, { slot: 'medal', bonus: { endurance: .2 } }, { slot: 'tattoo', bonus: { sprint: .2 } }, { slot: 'charm', bonus: { legs: .2 } }, { slot: 'pet', bonus: { tempo: .2 } }],
};
const out = { growth: [], gear: [] };
const WORLDS = 30, RACES = 200;       // 서로 다른 칸(러너 10명 + 내 몸 모양) 30개 × 판 200개, 조건끼리는 같은 판(같은 7명·같은 운)

for (const course of ['river-5k', 'hill-5k', 'final-hill-10k']) {
  const conds = [
    ...[['4주 전의 나(3년 차, −0.36점)', -0.36], ['4주 전의 나(2년 차, −0.68점)', -0.68], ['4주 전의 나(1년 차, −1.4점)', -1.4]].map(([name, d]) => ({ kind: 'growth', name, d, gear: SETS['8주 차(1.25)'] })),
    ...Object.entries(SETS).map(([name, gear]) => ({ kind: 'gear', name, d: 0, gear })),
  ];
  const base = { rank: 0, win: 0, top3: 0 };
  const acc = conds.map(() => ({ rank: 0, win: 0, top3: 0, better: 0, worse: 0, sec: 0 }));
  let n = 0;
  for (let w = 0; w < WORLDS; w++) {
    const random = seededRandom(`s12|${course}|${w}`);
    const roster = Array.from({ length: 10 }, (_, k) => { const b = body(random, 55, -1 + (k + 0.5) / 10 * 2); return { id: 'n' + k, name: 'n' + k, stats: b, gear: SETS['8주 차(1.25)'], strategy: strat(b), condition: 50 }; });
    const me = body(random, 55, 0);
    const myStrategy = strat(me);           // 작전은 고정(몸이 조금 달라도 같은 작전)
    for (let i = 0; i < RACES; i++) {
      const seven = roster.map((x, k) => [x, random()]).sort((a, b) => a[1] - b[1]).slice(0, 7).map((x) => x[0]);
      const seed = Math.floor(random() * 2 ** 31);
      const run = (stats, gear) => raceOrder({ entrants: [{ id: 'me', name: 'me', stats, gear, strategy: myStrategy, condition: 50 }, ...seven], course, seed }).indexOf(0);
      const now = run(me, SETS['8주 차(1.25)']);
      base.rank += now + 1; base.win += now === 0; base.top3 += now < 3; n++;
      conds.forEach((c, k) => {
        const r = run(shift(me, c.d), c.gear);
        acc[k].rank += r + 1; acc[k].win += r === 0; acc[k].top3 += r < 3;
        if (now < r) acc[k].better++; if (now > r) acc[k].worse++;       // 지금의 내가 더 앞(성장) / 그 조건이 더 앞
      });
    }
    conds.forEach((c, k) => { acc[k].sec += expectedTime(shift(me, c.d), undefined, course) - expectedTime(me, undefined, course); });
  }
  const now = { rank: r2(base.rank / n), win: r1(100 * base.win / n), top3: r1(100 * base.top3 / n) };
  conds.forEach((c, k) => {
    const row = { course, name: c.name, rank: r2(acc[k].rank / n), win: r1(100 * acc[k].win / n), top3: r1(100 * acc[k].top3 / n),
      nowAhead: r1(100 * acc[k].better / n), nowBehind: r1(100 * acc[k].worse / n), now };
    if (c.kind === 'growth') out.growth.push({ ...row, secondsSlower: r1(acc[k].sec / WORLDS) }); else out.gear.push(row);
  });
}
writeFileSync(new URL('./results/s12.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('== ① 몸만: 지금의 나(칸 가운데, 장비 1.25) 대 "4주 전의 나" — 같은 7명·같은 운');
for (const x of out.growth) console.log(`${x.course} | ${x.name} (예상 기록 ${x.secondsSlower}초 느림) | 그때라면 평균 ${x.rank}위 · 1위 ${x.win}% · 3위 안 ${x.top3}% | 지금 ${x.now.rank}위 · ${x.now.win}% · ${x.now.top3}% | 지금이 더 앞선 판 ${x.nowAhead}% · 뒤진 판 ${x.nowBehind}%`);
console.log('\n== ② 장비만: 같은 몸·같은 7명·같은 운 (기준은 8주 차 묶음)');
for (const x of out.gear) console.log(`${x.course} | ${x.name} | 평균 ${x.rank}위 · 1위 ${x.win}% · 3위 안 ${x.top3}% | 기준보다 순위가 앞선 판 ${x.nowBehind}% · 뒤진 판 ${x.nowAhead}%`);
