import { writeFile } from 'node:fs/promises';
import * as engine from '../../../engine/index.js';

const trials = 300;
const shapes = [
  ['균형', [0, 0, 0, 0, 0]],
  ['지구력', [-2, -2, 8, -2, -2]],
  ['스퍼트', [-2, -2, -2, 8, -2]],
  ['심폐', [8, -2, -2, -2, -2]],
  ['각력', [-2, -2, -2, -2, 8]],
];
const full = [
  { slot: 'shoes', bonus: { tempo: 1 } },
  { slot: 'top', bonus: { endurance: 1 } },
];
const pct = (n) => (100 * n / trials).toFixed(1) + '%';
const mean = (n) => (n / trials).toFixed(2);
const plans = engine.STRATEGIES;
const strategyRows = [];
const gearRows = [];
let widest = { gap: -1 };
let widestRank = { gap: -1 };
const dominant = [[], []];
const equipmentTotals = [{ wins: 0, ranks: 0 }, { wins: 0, ranks: 0 }];
let changes = 0;
let groups = 0;

for (const course of engine.COURSES) {
  for (const [shape, offsets] of shapes) {
    for (const average of [25, 45]) {
      const label = course.name + ' · ' + shape + ' · ' + average;
      const stats = Object.fromEntries(engine.STAT_KEYS.map((key, index) => [key, average + offsets[index]]));
      const empty = () => plans.map(() => ({ wins: 0, ranks: 0, podiums: 0 }));
      const bare = empty();
      const equipped = empty();
      for (let trial = 0; trial < trials; trial++) {
        const seed = 100001 + trial;
        const me = { id: 'me', name: '내 러너', stats, condition: 50, strategy: 'even', isMe: true };
        for (const [gear, totals] of [[[], bare], [full, equipped]]) {
          const player = { ...me, gear };
          const opponents = engine.makeOpponents({ me: player, course, seed, count: 7 });
          const ranks = plans.map(({ id }, index) => {
            const result = engine.battle({ entrants: [{ ...player, strategy: id }, ...opponents], course, seed });
            const { rank } = result.places.find((place) => place.id === me.id);
            const tally = totals[index];
            tally.wins += Number(rank === 1);
            tally.ranks += rank;
            tally.podiums += Number(rank <= 3);
            return rank;
          });
          if (gear.length === 0) changes += Number(new Set(ranks).size > 1);
        }
        groups++;
      }
      const byWins = plans.map((plan, index) => ({ ...plan, ...bare[index] })).sort((a, b) => b.wins - a.wins);
      const [best, , worst] = byWins;
      const gap = best.wins - worst.wins;
      if (gap > widest.gap) widest = { label, gap, best, worst };
      [bare, equipped].forEach((rows, gearIndex) => {
        rows.forEach((row, index) => {
          equipmentTotals[gearIndex].wins += row.wins;
          equipmentTotals[gearIndex].ranks += row.ranks;
          if (row.wins > rows.reduce((sum, other) => sum + other.wins, 0) - row.wins) {
            dominant[gearIndex].push(label + ' (' + plans[index].label + ')');
          }
        });
      });
      const byRank = [...byWins].sort((a, b) => a.ranks - b.ranks);
      const rankGap = byRank.at(-1).ranks - byRank[0].ranks;
      if (rankGap > widestRank.gap) widestRank = { label, gap: rankGap, best: byRank[0], worst: byRank.at(-1) };
      const prefix = '| ' + [course.name, shape, average].join(' | ') + ' | ';
      strategyRows.push(prefix + bare.map((n) => [pct(n.wins), mean(n.ranks), pct(n.podiums)].join(' / ')).join(' | ') + ' |');
      plans.forEach((plan, index) => gearRows.push(prefix + [
        plan.label, pct(bare[index].wins), mean(bare[index].ranks),
        pct(equipped[index].wins), mean(equipped[index].ranks),
      ].join(' | ') + ' |'));
    }
  }
}

const total = groups * plans.length * 2;
const points = (100 * widest.gap / trials).toFixed(1) + '%p';
const describeDominance = (rows) => rows.length + '/30개' + (rows.length ? ' (' + rows.join(', ') + ')' : '');
const equipmentSummary = ({ wins, ranks }) =>
  (200 * wins / total).toFixed(1) + '% / ' + (2 * ranks / total).toFixed(2) + '위';
const output = [
  '# 캐릭터 대결 작전표',
  '',
  '- [확인: 이 점검] ' + engine.VERSION + '로 ' + total.toLocaleString('ko-KR') + '판을 돌렸어요. 코스 3개 × 능력치 모양 5개 × 평균 2개 × 작전 3개 × 장비 상태 2개 × ' + trials + '판이에요.',
  '- 작전 비교는 같은 씨앗과 같은 연습 상대 7명을 두고 내 작전만 바꿨어요.',
  '- 장비는 장비 없음과 풀장비(지속력 +1, 지구력 +1)를 비교했어요. 실제 앱처럼 상대는 **장비를 뺀 예상 기록**으로 맺으므로 두 경우의 연습 상대가 같아요(A2 3-5). 장비의 이점은 상한(+2) 안에서만 생겨요.',
  '- 작전이 결과를 실제로 바꾸는가? 같은 상대에서 내 순위가 달라진 경우는 ' + changes.toLocaleString('ko-KR') + '/' + groups.toLocaleString('ko-KR') + ' (' + (100 * changes / groups).toFixed(1) + '%). 가장 큰 우승률 차이 ' + points + ' (' + widest.label + ', ' + widest.best.label + ' ' + pct(widest.best.wins) + ' · ' + widest.worst.label + ' ' + pct(widest.worst.wins) + '). 가장 큰 평균 순위 차이 ' + mean(widestRank.gap) + '칸 (' + widestRank.label + ', ' + widestRank.best.label + ' ' + mean(widestRank.best.ranks) + ' · ' + widestRank.worst.label + ' ' + mean(widestRank.worst.ranks) + ').',
  '- 한 작전이 모든 몸에 통하는가? 아니요. 몸 모양마다 이기는 작전이 다르게 설계했어요(엔진 1.3 작전 궁합: 심폐형 선행, 지구력형 균형, 스퍼트·각력형 추입). 9명 같은 몸 조 54.6%, 섞인 조 작전별 11.8~13.7%는 sim/v04/작전깊이.md.',
  '- 몸에 맞는 작전의 우승 횟수가 나머지 둘의 합보다 큰 조건(맞는 작전이 뚜렷하게 유리한 곳)은 장비 없음 ' + describeDominance(dominant[0]) + ', 풀장비 ' + describeDominance(dominant[1]) + '예요.',
  '- 30가지 조건과 3가지 작전을 모두 합친 우승률 / 평균 순위는 장비 없음 ' + equipmentSummary(equipmentTotals[0]) + ', 풀장비 ' + equipmentSummary(equipmentTotals[1]) + '예요.',
  '',
  '## 작전별 결과 (장비 없음)',
  '',
  '칸마다 우승률 / 평균 순위 / 3위 안 비율 순서예요.',
  '',
  '| 코스 | 모양 | 능력치 평균 | 선행 | 균형 | 추입 |',
  '|---|---|---:|---:|---:|---:|',
  ...strategyRows,
  '',
  '## 장비별 결과',
  '',
  '| 코스 | 모양 | 능력치 평균 | 작전 | 장비 없음 우승률 | 장비 없음 평균 순위 | 풀장비 우승률 | 풀장비 평균 순위 |',
  '|---|---|---:|---|---:|---:|---:|---:|',
  ...gearRows,
  '',
  '## 본기지에 올릴 결정 사항',
  '',
  '- 같은 능력치 쌍둥이 기준 65% 확인은 sim/v04 E4(8명 조 최고 62.6%)에 있어요.',
  '',
].join('\n');

await writeFile(new URL('../작전표.md', import.meta.url), output, 'utf8');
console.log('작전표.md · ' + total.toLocaleString('ko-KR') + '판');
