// sim/a4/s5-start.mjs — 처음 능력치(시작 몫), 지난 8주 가져오기, 심박·경로 권한을 거부했을 때의 차이.
// 돌리기: node sim/a4/s5-start.mjs
import { writeFileSync } from 'node:fs';
import * as engine from '../../engine/index.js';
import { credits, weeklyViews, MODELS } from './model.mjs';
import { schedule, DAY0, E2_MIX, MIXED } from './runners.mjs';
const r1 = (n) => Math.round(n * 10) / 10;
const out = {};

// 1) 시작 몫: 5점을 성향(lean, 합 1, 각 0.15~0.3)대로 나눈다. 능력치 = 10 + 5 × (lean − 0.15) / 0.25, 0.1점 단위
export function startPool(lean) {
  const keys = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
  const exact = keys.map((k) => 5 * (lean[k] - 0.15) / 0.25);
  const tenths = exact.map((v) => Math.floor(v * 10 + 1e-9));
  let left = 50 - tenths.reduce((a, b) => a + b, 0);                  // 합이 꼭 5.0이 되게
  const order = keys.map((k, i) => i).sort((a, b) => lean[keys[b]] - lean[keys[a]] || a - b);   // lean 큰 칸부터
  for (let i = 0; left > 0; i = (i + 1) % 5, left--) tenths[order[i]]++;
  return Object.fromEntries(keys.map((k, i) => [k, tenths[i] / 10]));
}
const leans = {
  '모두 모르겠어요': { cardio: .2, tempo: .2, endurance: .2, sprint: .2, legs: .2 },
  '천천히 오래 + 숨이 먼저': { cardio: .2 / 1.2, tempo: .25 / 1.2, endurance: .30 / 1.2, sprint: .2 / 1.2, legs: .25 / 1.2 },
  '짧고 빠르게 + 뒤로 갈수록': { cardio: .30 / 1.2, tempo: .2 / 1.2, endurance: .2 / 1.2, sprint: .30 / 1.2, legs: .2 / 1.2 },
  '오르막 + 숨이 먼저': { cardio: .2 / 1.2, tempo: .2 / 1.2, endurance: .25 / 1.2, sprint: .2 / 1.2, legs: .35 / 1.2 },
};
out.pool = Object.fromEntries(Object.entries(leans).map(([name, lean]) => {
  const p = startPool(lean);
  return [name, { lean: Object.fromEntries(Object.entries(lean).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
    start: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, r1(10 + v)])), sum: r1(50 + Object.values(p).reduce((a, b) => a + b, 0)) }];
}));

// 2) 지난 8주 가져오기: 그때그때 넣은 사람과 한꺼번에(순서를 뒤집어) 넣은 사람은 같은 몸이어야 한다
const eight = schedule({ freq: 3, minutes: 35, weeks: 8 });
const lived = eight.reduce((acc, run) => ({ runs: [...acc.runs, run], body: engine.applyRun(acc.body, run, acc.runs).body }), { runs: [], body: null }).body;
const now = new Date(Date.parse(eight.at(-1).startedAt) + 9 * 3_600_000).toISOString().slice(0, 10);   // 한국 날짜
const imported = engine.rebuildBody([...eight].reverse(), { now });
const livedAtNow = engine.rebuildBody(eight, { now });
// 56일보다 앞선 기록은 받지 않는다: 처음 설정을 끝낸 시각 기준으로 거른 뒤 같은 계산
const completedAt = Date.parse(eight.at(-1).startedAt) + 3_600_000;
const within56 = (runs) => runs.filter((r) => { const t = Date.parse(r.startedAt); return t <= completedAt && t > completedAt - 56 * 86_400_000; });
const older = schedule({ freq: 3, minutes: 35, weeks: 8 }).map((r) => ({ ...r, id: 'old' + r.id, startedAt: new Date(Date.parse(r.startedAt) - 70 * 86_400_000).toISOString() }));
const pool11 = [1, 1, 1, 1, 1];
const withModel = (runs) => { const w = weeklyViews(credits(runs), MODELS.slow80, 8, DAY0, { pool: pool11 }); return r1(w[8].statAvg); };
out.import = {
  sameWholeBody: JSON.stringify(imported) === JSON.stringify(livedAtNow),                     // 숙련·단련·컨디션·단계 모두
  sameAsStepByStep: JSON.stringify(lived.mastery) === JSON.stringify(imported.mastery),
  engineNowStatAvg: engine.displayStats(imported).average, engineNowStage: imported.stage,       // 지금 엔진(시작 몫 없음)
  recommendedStatAvg: withModel(eight),                                                           // 추천안 + 시작 몫 고르게(11.0)
  olderRunsDropped: within56([...older, ...eight]).length === within56(eight).length,
  keptOf56: within56([...older, ...eight]).length, offered: older.length + eight.length,
};
// 3) 권한: 같은 달리기를 심박 구간(zones) 있음 / 없음(속도로 추정)으로 넣었을 때 8주·26주 뒤
out.permission = [];
for (const [name, mix] of [['쉬움 위주', E2_MIX], ['쉬움 80 / 빠름 20', MIXED]]) {
  const withZones = schedule({ freq: 3, minutes: 35, weeks: 26, mix });
  const noZones = withZones.map((r) => ({ ...r, zones: null }));
  const a = weeklyViews(credits(withZones), MODELS.slow80, 26, DAY0), b = weeklyViews(credits(noZones), MODELS.slow80, 26, DAY0);
  const sweat = (runs) => { const c = credits(runs); let t = 0; for (const w of c.weeks.values()) t += w.sweatLoad * w.ratio; return Math.round(0.3 * t); };
  out.permission.push({ name, avg8: [r1(a[8].statAvg), r1(b[8].statAvg)], avg26: [r1(a[26].statAvg), r1(b[26].statAvg)],
    stats26withHr: a[26].stat.map(r1), stats26paceOnly: b[26].stat.map(r1), sweat26: [sweat(withZones), sweat(noZones)] });
}
writeFileSync(new URL('./results/s5.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
