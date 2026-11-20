// sim/a4/s9-rival.mjs — 토론 2차용: 합친 안("칸마다 정해진 러너 7명")과 Codex·제미나이가 물은 계산.
//   A. 정해 둔 라이벌 한 명을 8명 경주에서 앞설 확률(내가 d점 자랐을 때) — Codex 계산 1
//   B. 칸의 러너 7명이 정해져 있을 때(2점 폭에 고르게), 내 자리별 1위·3위 안·앞지른 러너 수
//   C. 같은 칸·같은 몸에서 장비 묶음이 바꾸는 것(1위, 앞지른 러너 수)
//   D. 가끔 달리는 사람의 되찾기: 12주 쉰 뒤 주 1·2·3·4회 — 지금 규칙(경험치 3배) 대 "달린 날마다 빠진 몫의 15%"
// 돌리기: node sim/a4/s9-rival.mjs  (약 2분)
import { writeFileSync } from 'node:fs';
import { raceOrder, expectedTime } from '../../engine/lib/race.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { rankedStrategies } from '../../engine/lib/strategy.js';
import { credits, evolve, view, MODELS, STATS, g, gInv, bend, bendInv } from './model.mjs';
import { schedule, DAY0 } from './runners.mjs';
import { body, gearOf } from './s2-winprob.mjs';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const mean = (a) => a.length ? a.reduce((t, n) => t + n, 0) / a.length : 0;
const out = {};
const t0 = Date.now();
const strat = (b) => rankedStrategies(STATS.map((k) => b[k]))[0];
const shift = (b, d) => Object.fromEntries(STATS.map((k) => [k, Math.max(0, r1(b[k] + d))]));

// A. 라이벌 한 명(고정) + 나와 비슷한 여섯 명. 내가 라이벌보다 d점 높을 때 라이벌보다 먼저 들어올 확률
out.rival = [];
for (const course of ['river-5k', 'hill-5k', 'final-hill-10k']) for (const d of [-1, -0.5, 0, 0.36, 0.68, 1, 1.4, 2]) {
  const random = seededRandom(`rv|${course}|${d}`);
  let ahead = 0, win = 0; const n = 4000;
  for (let i = 0; i < n; i++) {
    const rivalBody = body(random, 55, 0);
    const me = body(random, 55, d);
    const entrants = [{ id: 'me', name: 'me', stats: me, gear: gearOf(1.4), strategy: strat(me), condition: 50 },
      { id: 'rival', name: 'rival', stats: rivalBody, gear: gearOf(1.4), strategy: strat(rivalBody), condition: 50 }];
    for (let j = 0; j < 6; j++) { const b = body(random, 55, d + (random() - 0.5) * 2); entrants.push({ id: 'o' + j, name: 'o' + j, stats: b, gear: gearOf(1.4), strategy: strat(b), condition: 50 }); }
    const order = raceOrder({ entrants, course, seed: Math.floor(random() * 2 ** 31) });
    if (order.indexOf(0) < order.indexOf(1)) ahead++;
    if (order[0] === 0) win++;
  }
  out.rival.push({ course, d, ahead: r1(100 * ahead / n), win: r1(100 * win / n) });
}

// B·C. 칸의 러너 7명이 정해져 있을 때. 칸 폭 W, 러너는 (k − 0.5)/7 × W 자리에 하나씩(몸 모양은 저마다), 장비는 그 칸의 보통(1.25)
function cellRoster(W, level, seedKey) {
  const random = seededRandom('roster|' + seedKey);
  return Array.from({ length: 7 }, (_, k) => { const b = body(random, level, -W / 2 + (k + 0.5) / 7 * W); return { id: 'n' + k, name: 'n' + k, stats: b, gear: gearOf(1.25), strategy: strat(b), condition: 50 }; });
}
function vsRoster(W, p, myGear, n, key, course = 'river-5k') {
  const random = seededRandom('vr|' + key);
  let win = 0, top3 = 0, beaten = 0, expAhead = 0;
  const rosters = 40;
  for (let r = 0; r < rosters; r++) {
    const roster = cellRoster(W, 40, key + r);
    const me = body(random, 40, -W / 2 + p);                     // 내 몸 모양도 판마다
    const meEntrant = { id: 'me', name: 'me', stats: me, gear: myGear, strategy: strat(me), condition: 50 };
    const myTime = expectedTime(me, undefined, course);
    expAhead += roster.filter((x) => expectedTime(x.stats, undefined, course) > myTime).length;
    for (let i = 0; i < n / rosters; i++) {
      const order = raceOrder({ entrants: [meEntrant, ...roster], course, seed: Math.floor(random() * 2 ** 31) });
      const rank = order.indexOf(0);
      win += rank === 0; top3 += rank < 3; beaten += 7 - rank;
    }
  }
  return { win: r1(100 * win / n), top3: r1(100 * top3 / n), beaten: r2(beaten / n), fasterThanOnPaper: r2(expAhead / rosters) };
}
out.roster = [];
for (const W of [2, 1.5]) for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
  out.roster.push({ width: W, position: frac, ...vsRoster(W, frac * W, gearOf(1.25), 4000, `B|${W}|${frac}`) });
}
const SETS = {
  '처음 지급(0.5)': [{ slot: 'shoes', bonus: { tempo: .2 } }, { slot: 'top', bonus: { endurance: .1 } }, { slot: 'accessory', bonus: { cardio: .1 } }, { slot: 'pet', bonus: { tempo: .1 } }],
  '8주 차(1.25)': [{ slot: 'shoes', bonus: { tempo: .4 } }, { slot: 'top', bonus: { endurance: .3 } }, { slot: 'accessory', bonus: { cardio: .2 } }, { slot: 'medal', bonus: { endurance: .1 } }, { slot: 'tattoo', bonus: { sprint: .1 } }, { slot: 'pet', bonus: { tempo: .15 } }],
  '1년 차(1.5)': [{ slot: 'shoes', bonus: { tempo: .4 } }, { slot: 'top', bonus: { endurance: .3 } }, { slot: 'accessory', bonus: { cardio: .2 } }, { slot: 'medal', bonus: { endurance: .2 } }, { slot: 'tattoo', bonus: { sprint: .2 } }, { slot: 'pet', bonus: { tempo: .2 } }],
  '다 채움(2.0)': [{ slot: 'shoes', bonus: { tempo: .5 } }, { slot: 'top', bonus: { endurance: .4 } }, { slot: 'accessory', bonus: { cardio: .3 } }, { slot: 'medal', bonus: { endurance: .2 } }, { slot: 'tattoo', bonus: { sprint: .2 } }, { slot: 'charm', bonus: { legs: .2 } }, { slot: 'pet', bonus: { tempo: .2 } }],
};
out.gearInCell = [];
for (const frac of [0, 0.5]) for (const [name, items] of Object.entries(SETS)) {
  out.gearInCell.push({ position: frac, set: name, ...vsRoster(2, frac * 2, items, 6000, `C|${frac}|${name}`) });
}

// D. 되찾기 규칙 비교: 1년 달린 뒤 12주 쉬고 예전 일정으로 복귀. 몸 평균이 쉬기 전 값에 닿는 주
//    (ㄱ) 지금 '나': 얻은 경험치의 3배  (ㄴ) 달린 날(10분 이상)마다 빠진 몫의 15%를 되찾음(+ 얻은 경험치)  (ㄷ) '가': 기본기 안 줄어듦
function evolveDayRegain(credit, lastDay, share) {
  // model.mjs 의 evolve 를 그대로 쓰되 되찾기만 "달린 날마다 빠진 몫의 share" 로 바꾼 판(견줌용)
  const m = { ...MODELS.slow80, regain: 1 };
  const stat = [];
  evolve(credit, m, { lastDay, onDay: (date, s) => {
    if (credit.days.has(date)) for (let i = 0; i < 5; i++) { const gap = s.X[i] - s.L[i]; if (gap > 0) s.L[i] += gap * share; }
    stat[date - DAY0] = view(s).statAvg;
  } });
  return stat;
}
out.regain = [];
for (const [name, freq, minutes] of [['주 1회', 1, 30], ['주 2회', 2, 30], ['주 3회', 3, 35], ['주 4회', 4, 35]]) for (const rest of [8, 12, 26]) {
  const rows = { xp3: [], day15: [], formOnly: [], lossSlow: [], lossForm: [] };
  for (let i = 0; i < 8; i++) {
    const total = 52 + rest + 40;
    const c = credits(schedule({ freq, minutes, weeks: total, pauses: [[52, 52 + rest]], seed: `rg${freq}|${i}`, skip: 0.05 }));
    const series = (model) => { const st = []; evolve(c, model, { lastDay: DAY0 + total * 7 - 1, onDay: (date, s) => { st[date - DAY0] = view(s).statAvg; } }); return st; };
    const back = (st) => { const before = st[52 * 7 - 1]; for (let w = 1; w <= 40; w++) if (st[(52 + rest + w) * 7 - 1] >= before - 1e-9) return w; return 41; };
    const a = series(MODELS.slow80), b = evolveDayRegain(c, DAY0 + total * 7 - 1, 0.15), f = series(MODELS.form12);
    rows.xp3.push(back(a)); rows.day15.push(back(b)); rows.formOnly.push(back(f));
    rows.lossSlow.push(a[52 * 7 - 1] - a[(52 + rest) * 7 - 1]); rows.lossForm.push(f[52 * 7 - 1] - f[(52 + rest) * 7 - 1]);
  }
  out.regain.push({ who: name, rest, loss_na: r1(mean(rows.lossSlow)), loss_ga: r1(mean(rows.lossForm)),
    back_na_xp3: r1(mean(rows.xp3)), back_na_day15: r1(mean(rows.day15)), back_ga: r1(mean(rows.formOnly)),
    over8_na_xp3: rows.xp3.filter((w) => w > 8).length + '/8', over8_na_day15: rows.day15.filter((w) => w > 8).length + '/8' });
}

out.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(new URL('./results/s9.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('== A. 라이벌(고정 1명)을 앞설 확률 / 내 1위 확률');
for (const x of out.rival) console.log(`${x.course} | 내가 ${x.d >= 0 ? '+' : ''}${x.d}점 | 라이벌보다 먼저 ${x.ahead}% | 1위 ${x.win}%`);
console.log('\n== B. 칸의 러너 7명이 정해져 있을 때');
for (const x of out.roster) console.log(`폭 ${x.width} · 자리 ${x.position * 100}% | 1위 ${x.win}% · 3위 안 ${x.top3}% · 한 판에 앞지른 러너 ${x.beaten}명 · 예상 기록이 나보다 느린 러너 ${x.fasterThanOnPaper}명`);
console.log('\n== C. 같은 몸에서 장비 묶음(칸 폭 2, 상대 장비 1.25)');
for (const x of out.gearInCell) console.log(`자리 ${x.position * 100}% · ${x.set} | 1위 ${x.win}% · 3위 안 ${x.top3}% · 앞지른 러너 ${x.beaten}명`);
console.log('\n== D. 되찾기: 1년 달린 뒤 쉬고 예전 일정으로 — 줄어든 점수(나/가), 되찾는 주(나·경험치 3배 / 나·달린 날마다 15% / 가)');
for (const x of out.regain) console.log(`${x.who} ${x.rest}주 쉼 | −${x.loss_na} / −${x.loss_ga} | ${x.back_na_xp3}주 (8주 넘김 ${x.over8_na_xp3}) / ${x.back_na_day15}주 (${x.over8_na_day15}) / ${x.back_ga}주`);
console.log(out.seconds + '초');
