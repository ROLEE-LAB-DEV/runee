// node tools/engine-check/route-size.mjs
// 기기의 자료를 건드리지 않는다. 앱 저장소가 쓰는 키와 값을 메모리에서 그대로 센다.
import assert from 'node:assert/strict';
import { applyRun } from '../../engine/index.js';
import { summaryValues } from '../../engine/lib/runs.js';
import { buildRun, routeForStorage } from '../../app/run/lib/geo.js';
import { processTrack } from '../../app/run/lib/track.js';
import { growthReplayOf } from '../../app/core/run-growth-replay.js';
import { EMPTY_STATE } from '../../app/core/sample.js';
import { store, STORAGE_LIMIT_CHARS } from '../../app/core/store.js';
import { nextRun, oldPaceSlots } from '../../app/core/test/legacy-pace.js';
import { rng, T0 } from './gen.mjs';

const random = rng(20261217);
const delays = rng(17);
const wholeSeconds = process.argv.includes('--whole-seconds');
const slots = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  get length() { return slots.size; },
  key: i => [...slots.keys()][i],
  getItem: key => slots.get(key) ?? null,
  setItem: (key, value) => slots.set(key, String(value)),
  removeItem: key => slots.delete(key),
} });

// 주 3회. 1초 간격으로 완만하게 굽은 한 바퀴를 만들고 실제 기록기의 km 경계 보존·길 줄이기를 거친다.
function makeRun(i) {
  const start = T0 + Math.floor(i * 7 / 3) * 86400000;
  const metres = 3010 + random() * 6970;
  const durationSec = Math.round(metres * (0.30 + random() * 0.15));
  const latitude = 37.5 + random() / 10, longitude = 127 + random() / 10;
  const radius = metres / (2 * Math.PI);
  const phase = random() * 2 * Math.PI;
  // 시작 버튼과 첫 GPS 점 사이의 시간은 기록마다 다르다. --whole-seconds는 첫 점이 0초인 대조군.
  const delay = wholeSeconds ? 0 : Math.floor(delays() * 1000);
  const raw = Array.from({ length: durationSec }, (_, t) => {
    const angle = t * 2 * Math.PI / durationSec;
    const a = angle + 0.04 * Math.sin(3 * angle + phase);
    const r = radius + 3 * Math.sin(13 * angle + phase) + Math.sin(t / 9);
    return { lat: latitude + r * Math.sin(a) / 111195,
      lon: longitude + r * Math.cos(a) / (111195 * Math.cos(latitude * Math.PI / 180)),
      ts: start + delay + t * 1000, acc: 5, ele: 20 + 4 * Math.sin(t / 200 + phase) };
  });
  const { points } = processTrack(raw, { startTs: start });
  const run = buildRun({ source: 'gps', activity: 'run', recordingMethod: 'active', utcOffsetMinutes: 540,
    startedAt: new Date(start).toISOString(), points, durationSec, autoPauses: [] });
  assert.ok(run.distanceM >= 3000 && run.distanceM <= 10000);
  const route = Object.freeze(routeForStorage(run).map(Object.freeze));
  return { ...run, route, applied: true, appliedAt: new Date(start + 1000 * durationSec).toISOString() };
}

const runs = [], history = [];
const profile = { joinedAt: new Date(T0 - 86400000).toISOString() };
let body = null;
for (let i = 0; i < 1000; i++) {
  const run = makeRun(i);
  const result = applyRun(body, run, runs, { profile, now: run.appliedAt });
  const from = body?.stage ?? 1, to = result.body.stage;
  history.push({ at: run.startedAt, runId: run.id, gains: result.gains, stageUp: to > from ? { from, to } : null,
    km: run.distanceM / 1000 });
  body = result.body;
  runs.push(run);
}
assert.equal(new Set(runs.map(r => r.id)).size, runs.length);
const state = { ...EMPTY_STATE, app: { ...EMPTY_STATE.app, onboarded: true },
  character: { name: '러너', stage: body.stage }, profile, body, history, runs };
store.transaction(draft => {
  for (const [key, value] of Object.entries(state)) draft.set(key, value);
});

function measure(name, prefix) {
  const packed = [...slots].filter(([key]) => key.startsWith(prefix))
    .flatMap(([, json]) => Object.values(JSON.parse(json)));
  assert.equal(packed.length, runs.length);
  const chars = packed.reduce((sum, value) => sum + JSON.stringify(value).length, 0);
  return { name, chars, total: store.usage().chars };
}

const original = measure('원래 길', 'runee.v2.r.');
const summaries = store.get('runs').map(run => ({ ...run, route: null, pace: growthReplayOf(run).pace }));
assert.equal(new Set(summaries.map(run => run.pace.d)).size, runs.length);
store.set('runs', summaries);
const current = measure('v:2 요약', 'runee.v2.r.p.');

// 앱은 v:1 입력도 v:2로 저장한다. 같은 목차·참조·월별 칸에 요약 내용만 v:1로 치환해 비교한다.
for (const [key, json] of slots) {
  if (!key.startsWith('runee.v2.r.p.')) continue;
  const month = JSON.parse(json);
  for (const [id, summary] of Object.entries(month)) {
    const td = summaryValues(summary).map(n => Object.is(n, -0) ? '-0' : n);
    month[id] = { v: 1, td };
  }
  globalThis.localStorage.setItem(key, JSON.stringify(month));
}
const old = measure('v:1 요약', 'runee.v2.r.p.');
const fmt = n => n.toLocaleString('en-US');
const lengths = runs.map(r => r.route.length);
console.log(`서로 다른 길 1,000개 · 3~10km · ${wholeSeconds ? '첫 점 0초' : '첫 점 0~999밀리초'} · 저장한 점 ${Math.min(...lengths)}~${Math.max(...lengths)}개 · 한도 ${fmt(STORAGE_LIMIT_CHARS)}자`);
console.log('| 저장 방식 | 길 하나 평균(자) | 길 합계(자) | 전체 저장량(자) | 한도 안 |');
console.log('|---|---:|---:|---:|:---:|');
for (const { name, chars, total } of [old, current, original]) {
  console.log(`| ${name} | ${fmt(Math.round(chars / runs.length * 10) / 10)} | ${fmt(chars)} | ${fmt(total)} | ${total <= STORAGE_LIMIT_CHARS ? '예' : '아니요'} |`);
}
const reduction = row => (100 * (1 - current.chars / row.chars)).toFixed(1);
console.log(`길만 비교하면 v:2는 v:1보다 ${reduction(old)}%, 원래 길보다 ${reduction(original)}% 작습니다.`);

// 이전 목차가 가리키는 칸을 지우기 전까지 새 칸도 함께 차지한다. 한도를 넘더라도 필요한 총량까지 잰다.
const legacy = new Map(Object.entries(oldPaceSlots()));
let used = [...legacy].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
let peak = used;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  get length() { return legacy.size; },
  key: i => [...legacy.keys()][i],
  getItem: key => legacy.get(key) ?? null,
  setItem(key, value) {
    used += legacy.has(key) ? value.length - legacy.get(key).length : key.length + value.length;
    peak = Math.max(peak, used);
    legacy.set(key, value);
  },
  removeItem(key) {
    if (legacy.has(key)) used -= key.length + legacy.get(key).length;
    legacy.delete(key);
  },
} });
store.set('runs', [...store.get('runs'), nextRun]);
assert.equal(store.get('runs').length, 801);
assert.equal(used, store.usage().chars);
console.log(`옛 꼴에서 새 기록 하나 저장할 때 도중 최대 필요량(800 → 801건) · ${fmt(peak)}자 · 한도 안 ${peak <= STORAGE_LIMIT_CHARS ? '예' : '아니요'}`);
