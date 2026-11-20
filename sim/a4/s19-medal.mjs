// sim/a4/s19-medal.mjs — 메달에 능력치를 붙이면 "이긴 사람이 더 이기는" 정도가 얼마인가 (2026-11-20 사용자 결정 "메달에도 능력치").
// ① 메달 한 칸(+0.05 ~ +0.3)이 칸 안 8명 대결의 1위·3위 안 확률을 얼마나 바꾸나: 같은 몸·같은 상대·같은 씨앗으로 짝지은 판.
// ② 눈덩이: 메달 없이 시작해 공식 판(하루 3판)을 치르며 첫 시상대 → 첫 우승 → 코스의 주인을 차례로 얻는 사람과,
//    끝까지 메달 능력치가 0인 같은 사람의 120일 승수 차이.
// ③ 65% 기준 다시 계산(A2 4-4): 같은 몸의 쌍둥이 둘을 같은 판에 넣고, 장비를 낀 쪽이 맨몸 쪽보다 앞설 확률. 엔진 2.3·칸의 러너 기준.
// 돌리기: node sim/a4/s19-medal.mjs [판 수]   (약 2분)
import { writeFileSync } from 'node:fs';
import { power, cellLow, pickLineup, typicalGear, COURSES, STAT_KEYS } from '../../engine/index.js';
import { raceOrder } from '../../engine/lib/race.js';
import { cellWidth } from '../../engine/lib/ladder.js';

const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;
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
// 그 칸의 보통 장비(장비 세 칸 + 배지 두 칸)를 낀 나. 메달은 charm 칸에 따로 얹는다.
function baseGear(cell) {
  let rest = typicalGear(cell); const out = [];
  for (const [slot, stat, max] of [['shoes', 'tempo', 0.5], ['top', 'endurance', 0.4], ['accessory', 'cardio', 0.3], ['medal', 'tempo', 0.2], ['tattoo', 'endurance', 0.2]]) {
    if (rest <= 1e-9) break;
    const p = r2(Math.min(max, rest)); out.push({ slot, bonus: { [stat]: p } }); rest -= p;
  }
  return out;
}
const medal = (stat, value) => value > 0 ? [{ slot: 'charm', bonus: { [stat]: value } }] : [];
const me = (stats, gear) => ({ id: 'me', name: '나', stats, gear, strategy: 'even', isMe: true });
const rankOf = (stats, gear, cell, seed) => raceOrder({ entrants: [me(stats, gear), ...pickLineup({ cell, seed })], course: COURSES[seed % 3].id, seed }).indexOf(0) + 1;

const out = { N, one: {}, snowball: {}, twin: {} };

// ① 메달 한 칸의 값
console.log('① 메달 한 칸이 바꾸는 1위 확률 (같은 판을 메달만 바꿔 다시 달림)');
for (const cell of [2, 10, 22]) {
  for (const [bodyName, shape] of Object.entries(SHAPES)) {
    const stats = tuned(shape, cellLow(cell) + cellWidth(cell) / 2);
    const best = STAT_KEYS.reduce((a, b) => stats[a] >= stats[b] ? a : b);     // 가장 센 능력치에 얹는다(유리한 쪽으로 잡음)
    const values = [0, 0.05, 0.1, 0.15, 0.2, 0.3];
    const win = values.map(() => 0), top3 = values.map(() => 0);
    for (let seed = 1; seed <= N; seed++) values.forEach((v, i) => {
      const rank = rankOf(stats, [...baseGear(cell), ...medal(best, v)], cell, seed);
      if (rank === 1) win[i]++; if (rank <= 3) top3[i]++;
    });
    const row = Object.fromEntries(values.map((v, i) => [v, { win: r2(100 * win[i] / N), top3: r1(100 * top3[i] / N) }]));
    out.one[cell + '/' + bodyName] = row;
    console.log(`칸 ${cell} · ${bodyName}: 1위 ${values.map((v, i) => '+' + v + ' ' + row[v].win + '%').join(' | ')}  (3위 안 ${row[0].top3}% → +0.2에서 ${row[0.2].top3}%)`);
  }
}

// ② 눈덩이: 120일 × 하루 3판
console.log('\n② 눈덩이: 메달을 차례로 얻는 사람과 메달 능력치가 0인 같은 사람 (120일, 하루 3판 = 360판)');
const COURSE_STAT = { 'river-5k': 'tempo', 'hill-5k': 'legs', 'final-hill-10k': 'endurance' };
for (const cell of [2, 10, 22]) {
  for (const spot of ['칸의 아래', '칸의 가운데', '칸의 위']) {
    const at = cellLow(cell) + cellWidth(cell) * { '칸의 아래': 0.15, '칸의 가운데': 0.5, '칸의 위': 0.85 }[spot];
    const stats = tuned(SHAPES['보통 몸'], at);
    const people = Math.max(8, Math.round(N / 360));
    let winsWith = 0, winsBare = 0, firstWinDay = 0, masterDay = 0, masters = 0;
    for (let p = 0; p < people; p++) {
      let podium = false, won = false; const courseWins = {}; let best = null;   // best: 지금 낀 메달
      let gotWin = null, gotMaster = null;
      for (let g = 0; g < 360; g++) {
        const seed = 100000 * (p + 1) + g; const course = COURSES[seed % 3].id;
        const gear = [...baseGear(cell), ...(best ? [{ slot: 'charm', bonus: best }] : [])];
        const rank = rankOf(stats, gear, cell, seed);
        if (rankOf(stats, baseGear(cell), cell, seed) === 1) winsBare++;
        if (rank === 1) {
          winsWith++; won = true; gotWin ??= Math.floor(g / 3) + 1;
          courseWins[course] = (courseWins[course] ?? 0) + 1;
          if (courseWins[course] === 5 && !gotMaster) gotMaster = Math.floor(g / 3) + 1;
        }
        if (rank <= 3) podium = true;
        const master = Object.keys(courseWins).find((c) => courseWins[c] >= 5);
        best = master ? { [COURSE_STAT[master]]: 0.15 } : won ? { sprint: 0.1 } : podium ? { cardio: 0.05 } : null;
      }
      firstWinDay += gotWin ?? 121; if (gotMaster) { masterDay += gotMaster; masters++; }
    }
    const games = people * 360;
    const res = { winBare: r2(100 * winsBare / games), winWith: r2(100 * winsWith / games), firstWinDay: r1(firstWinDay / people),
      masterShare: r1(100 * masters / people), masterDay: masters ? r1(masterDay / masters) : null };
    out.snowball[cell + '/' + spot] = res;
    console.log(`칸 ${cell} · ${spot}: 1위 ${res.winBare}% → ${res.winWith}% (차 ${r2(res.winWith - res.winBare)}%p) · 첫 우승 평균 ${res.firstWinDay}일째 · 코스의 주인을 120일 안에 얻는 사람 ${res.masterShare}%${res.masterDay ? ' (평균 ' + res.masterDay + '일째)' : ''}`);
  }
}

// ③ 쌍둥이: 장비를 낀 쪽이 맨몸 쪽보다 앞설 확률
console.log('\n③ 65% 기준: 같은 몸의 쌍둥이를 같은 판에 넣고 장비 낀 쪽이 앞설 확률 (나 + 쌍둥이 + 칸의 러너 6명)');
const SETS = {
  '메달만 +0.2': (s) => medal(STAT_KEYS.reduce((a, b) => s[a] >= s[b] ? a : b), 0.2),
  '일곱 칸을 다 채워 상한 2.0에 닿음(레이스 등급까지 간 뒤의 모습)': () => [{ slot: 'shoes', bonus: { tempo: 0.46 } }, { slot: 'top', bonus: { endurance: 0.36 } }, { slot: 'accessory', bonus: { cardio: 0.24 } },
    { slot: 'medal', bonus: { tempo: 0.2 } }, { slot: 'tattoo', bonus: { legs: 0.2 } }, { slot: 'charm', bonus: { sprint: 0.2 } }, { slot: 'pet', bonus: { sprint: 0.2 } }],
  '상한을 가장 유리하게 채움(+2.0, 센 능력치 둘에 +1씩)': (s) => { const [a, b] = [...STAT_KEYS].sort((x, y) => s[y] - s[x]); return [{ slot: 'shoes', bonus: { [a]: 1 } }, { slot: 'top', bonus: { [b]: 1 } }]; },
};
for (const [name, make] of Object.entries(SETS)) {
  const cells = {};
  for (const cell of [2, 10, 22, 30]) {
    let worst = 0;
    for (const [, shape] of Object.entries(SHAPES)) {
      const stats = tuned(shape, cellLow(cell) + cellWidth(cell) / 2);
      let ahead = 0; const M = Math.round(N / 2);
      for (let seed = 1; seed <= M; seed++) {
        const lineup = pickLineup({ cell, seed }).slice(0, 6);
        const order = raceOrder({ entrants: [me(stats, make(stats)), { ...me(stats, []), id: 'twin', name: '쌍둥이', isMe: false }, ...lineup], course: COURSES[seed % 3].id, seed });
        if (order.indexOf(0) < order.indexOf(1)) ahead++;
      }
      worst = Math.max(worst, 100 * ahead / M);
    }
    cells[cell] = r1(worst);
  }
  out.twin[name] = cells;
  console.log(`${name}: ${Object.entries(cells).map(([c, v]) => '칸 ' + c + ' ' + v + '%').join(' · ')}`);
}
writeFileSync(new URL('./results/s19.json', import.meta.url), JSON.stringify(out, null, 1));
