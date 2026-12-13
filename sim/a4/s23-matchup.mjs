// sim/a4/s23-matchup.mjs — 대결 상성 재기(2026-12-13, briefs/개발-상성-다시맞추기.md).
// 같은 달리기 힘(power)으로 맞춘 몸 네 종이 코스마다 몇 번 1등 하는지, 작전 셋이 물고 물리는지, 혼자 달린 실력과 함께 달린 결과가 어긋나는지 잰다.
//   node sim/a4/s23-matchup.mjs [판 수] [--luck 0.0015] [--engine <폴더>/engine/index.js] [--real] [--json 이름]
//   --engine: 다른 계산 모듈(예: git archive로 꺼낸 고치기 전 판)로 같은 판을 돌린다.
//   --real: 임시 모양 대신 성장 엔진으로 만든 실제 몸 모양(8주·26주)으로 잰다.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { writeFileSync } from 'node:fs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  engine: { type: 'string', default: 'engine/index.js' }, luck: { type: 'string' }, real: { type: 'boolean', default: false },
  json: { type: 'string' }, cells: { type: 'string', default: '2,10,22,30' },
} });
const enginePath = resolve(values.engine);
const engine = await import(pathToFileURL(enginePath).href);
const race = await import(pathToFileURL(resolve(dirname(enginePath), 'lib/race.js')).href);
const strategyLib = await import(pathToFileURL(resolve(dirname(enginePath), 'lib/strategy.js')).href);
const N = Number(positionals[0] ?? 400);
const luck = values.luck === undefined ? race.LUCK.league : (race.LUCK[values.luck] ?? Number(values.luck));
const CELLS = values.cells.split(',').map(Number);
const { STAT_KEYS, COURSES, power, cellLow, pickLineup, expectedTime } = engine;
const cellWidth = (cell) => engine.ladderAt(cellLow(cell)).high - cellLow(cell);
const r1 = (n) => Math.round(n * 10) / 10;
const pct = (n, d) => r1(100 * n / d);

// ── 몸 모양 ──
const TEMP = {
  '스퍼트형': { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 },
  '언덕형': { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 },
  '지구력형': { cardio: 47, tempo: 48, endurance: 60, sprint: 44, legs: 47 },
  '고른 몸': { cardio: 50, tempo: 50, endurance: 50, sprint: 50, legs: 50 },
};

async function realShapes() {
  const { schedule } = await import('./runners.mjs');
  // 구간 비율 [쉬움1, 쉬움2, 템포, 빠름, 아주 빠름], 속도 m/s, 오르막 m/km
  const people = {
    '느리게 많이': { freq: 4, minutes: 60, mix: [.15, .85, 0, 0, 0], speed: 2.4, hill: 4 },
    '빠르게 짧게': { freq: 3, minutes: 30, mix: [.15, .25, .25, .25, .10], speed: 3.4, hill: 4 },
    '언덕': { freq: 3, minutes: 45, mix: [.1, .7, .15, .05, 0], speed: 2.7, hill: 30 },
    '고르게': { freq: 3, minutes: 45, mix: [.10, .70, 0, .15, .05], speed: 2.8, hill: 8 },
  };
  const out = {};
  for (const weeks of [8, 26]) {
    for (const [name, p] of Object.entries(people)) {
      const runs = schedule({ ...p, weeks });
      const body = engine.rebuildBody(runs, { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } });
      const shown = engine.displayStats(body);
      out[`${name} ${weeks}주`] = Object.fromEntries(STAT_KEYS.map((k) => [k, shown[k]]));
    }
  }
  return out;
}

/** 모양을 지킨 채 힘을 target으로 */
function tuned(shape, target) {
  let lo = -80, hi = 80, best = shape;
  for (let i = 0; i < 26; i++) {
    const shift = (lo + hi) / 2;
    best = Object.fromEntries(STAT_KEYS.map((k) => [k, Math.min(100, Math.max(1, Math.round((shape[k] + shift) * 10) / 10))]));
    if (power(best) < target) lo = shift; else hi = shift;
  }
  return best;
}

const shapes = values.real ? await realShapes() : TEMP;
const names = Object.keys(shapes);
const best = (stats) => strategyLib.rankedStrategies(STAT_KEYS.map((k) => stats[k]))[0];
const result = { N, luck, engine: values.engine, real: values.real, raw: shapes, solo: {}, fourWay: {}, fourWayBest: {}, field: {}, plans: {}, planBest: {} };

if (values.real) {
  console.log('## 실제 몸 모양(표시 능력치)');
  for (const [name, s] of Object.entries(shapes)) console.log(`${name}: ${STAT_KEYS.map((k) => s[k]).join(' / ')} · 힘 ${r1(power(s))}`);
}

// 실제 몸 모양은 8주·26주가 섞여 있어 네 종씩 묶어 잰다
const groups = values.real ? [names.filter((n) => n.endsWith('8주')), names.filter((n) => n.endsWith('26주'))] : [names];

for (const [g, group] of groups.entries()) {
  for (const cell of CELLS) {
    const target = cellLow(cell) + cellWidth(cell) * 0.5;
    const bodies = group.map((name) => ({ name, stats: tuned(shapes[name], target) }));
    // ① 혼자 달린 예상 기록(같은 힘인데 코스마다 몇 초 차이인가)
    for (const course of COURSES) {
      const times = bodies.map((b) => expectedTime(b.stats, undefined, course.id));
      const fastest = Math.min(...times);
      const key = `${g}|${cell}|${course.id}`;
      result.solo[key] = Object.fromEntries(bodies.map((b, i) => [b.name, r1(times[i] - fastest)]));
    }
    // ② 네 몸끼리(장비 없음): 모두 균형 / 저마다 맞는 작전
    for (const [label, pick] of [['fourWay', () => 'even'], ['fourWayBest', (b) => best(b.stats)]]) {
      for (const course of COURSES) {
        const wins = Object.fromEntries(group.map((n) => [n, 0]));
        for (let seed = 1; seed <= N; seed++) {
          const entrants = bodies.map((b, i) => ({ id: 'b' + i, name: b.name, stats: b.stats, gear: [], strategy: pick(b), condition: 50 }));
          const order = race.raceOrder({ entrants, course: course.id, seed: seed * 7919 + cell, luck });
          wins[bodies[order[0]].name]++;
        }
        result[label][`${g}|${cell}|${course.id}`] = Object.fromEntries(group.map((n) => [n, pct(wins[n], N)]));
      }
    }
    // ③ 칸의 상대 다섯 + 네 몸(아홉 명): 넷 중 누가 가장 앞인가, 저마다 맞는 작전, 상대는 칸의 보통 장비
    for (const course of COURSES) {
      const wins = Object.fromEntries(group.map((n) => [n, 0]));
      for (let seed = 1; seed <= N; seed++) {
        const lineup = pickLineup({ cell, seed }).slice(0, 5);
        const entrants = [...bodies.map((b, i) => ({ id: 'b' + i, name: b.name, stats: b.stats, gear: [], strategy: best(b.stats), condition: 50 })), ...lineup];
        const order = race.raceOrder({ entrants, course: course.id, seed: seed * 104729 + cell, luck });
        const first = order.find((i) => i < bodies.length);
        wins[bodies[first].name]++;
      }
      result.field[`${g}|${cell}|${course.id}`] = Object.fromEntries(group.map((n) => [n, pct(wins[n], N)]));
    }
    // ④ 작전: 몸마다 코스마다 칸 상대 일곱과 세 작전의 평균 순위, 가장 좋은 작전
    for (const b of bodies) for (const course of COURSES) {
      const mean = {};
      for (const plan of ['front', 'even', 'closer']) {
        let total = 0;
        const M = Math.max(60, Math.round(N / 4));
        for (let seed = 1; seed <= M; seed++) {
          const me = { id: 'me', name: '나', stats: b.stats, gear: [], strategy: plan, condition: 50, isMe: true };
          total += race.raceOrder({ entrants: [me, ...pickLineup({ cell, seed })], course: course.id, seed: seed * 31 + cell, luck }).indexOf(0) + 1;
        }
        mean[plan] = Math.round(100 * total / M) / 100;
      }
      const top = Object.keys(mean).sort((x, y) => mean[x] - mean[y])[0];
      result.plans[`${g}|${cell}|${course.id}|${b.name}`] = mean;
      result.planBest[top] = (result.planBest[top] ?? 0) + 1;
    }
  }
}

// ── 요약 ──
const courseName = Object.fromEntries(COURSES.map((c) => [c.id, c.name]));
function summary(label, table, groupNames, g) {
  console.log(`\n## ${label} (칸 ${CELLS.join('·')} 평균, 운 ${luck})`);
  const avg = {};
  for (const course of COURSES) {
    avg[course.id] = {};
    for (const n of groupNames) {
      const vals = CELLS.map((cell) => table[`${g}|${cell}|${course.id}`]?.[n]).filter((v) => v !== undefined);
      avg[course.id][n] = r1(vals.reduce((t, v) => t + v, 0) / vals.length);
    }
    console.log(`${courseName[course.id]}: ${groupNames.map((n) => `${n} ${avg[course.id][n]}`).join(' · ')}`);
  }
  const maxAll = Math.max(...groupNames.map((n) => Math.min(...COURSES.map((c) => avg[c.id][n]))));
  const winners = COURSES.map((c) => groupNames.reduce((a, n) => avg[c.id][n] > avg[c.id][a] ? n : a, groupNames[0]));
  console.log(`  → 코스별 1등 몸: ${winners.join(' / ')} · 세 코스 모두에서 가장 낮은 값의 최대(40 넘으면 한 줄 서열): ${maxAll}`);
  return { avg, winners, maxAll };
}
result.summary = {};
for (const [g, group] of groups.entries()) {
  const tag = values.real ? (group[0].endsWith('8주') ? ' 8주' : ' 26주') : '';
  result.summary['solo' + tag] = (() => {
    console.log(`\n## 혼자 달린 예상 기록, 가장 빠른 몸보다 몇 초 느린가${tag}`);
    for (const course of COURSES) console.log(`${courseName[course.id]}: ${group.map((n) => `${n} +${r1(CELLS.reduce((t, cell) => t + result.solo[`${g}|${cell}|${course.id}`][n], 0) / CELLS.length)}`).join(' · ')}`);
  })();
  result.summary['fourWay' + tag] = summary('네 몸끼리, 모두 균형 작전 — 1등 비율' + tag, result.fourWay, group, g);
  result.summary['fourWayBest' + tag] = summary('네 몸끼리, 저마다 맞는 작전 — 1등 비율' + tag, result.fourWayBest, group, g);
  result.summary['field' + tag] = summary('칸 상대 다섯과 함께(아홉 명), 넷 중 가장 앞 비율' + tag, result.field, group, g);
}
console.log(`\n## 작전: 가장 좋은 작전(몸×코스×칸 ${Object.keys(result.plans).length}판) ${JSON.stringify(result.planBest)}`);
for (const course of COURSES) {
  const per = { front: 0, even: 0, closer: 0 };
  for (const [key, mean] of Object.entries(result.plans)) if (key.includes(course.id)) per[Object.keys(mean).sort((x, y) => mean[x] - mean[y])[0]]++;
  console.log(`  ${courseName[course.id]}: ${JSON.stringify(per)}`);
}
if (values.json) writeFileSync(new URL(`./results/s23-${values.json}.json`, import.meta.url), JSON.stringify(result, null, 1));
