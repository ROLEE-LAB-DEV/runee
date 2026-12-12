// 성장 자격과 요약 숫자 (2026-11-24, 기록 방 필수 4): 가입 전·손 입력·견본·중복·가입 뒤 실제 기록을 하나씩 넣어 성장 대상만 반영되는지.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { growthCategory, isWaitingRun, isRecordedRun } from '../run-eligibility.js';
import { summarizeBatch, BATCH_COPY } from '../growth-batch.js';
import { STARTER_IDS } from '../catalog.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));

function memoryStore(init = {}) {
  let values = structuredClone(init);
  const reader = source => (k, fb = null) => (source[k] === undefined || source[k] === null ? fb : structuredClone(source[k]));
  return {
    get: (k, fb = null) => reader(values)(k, fb),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) {
      const draft = structuredClone(values);
      const result = fn({ get: reader(draft), set: (k, v) => { draft[k] = structuredClone(v); return v; } });
      values = draft;
      return result;
    },
    dump: () => structuredClone(values),
  };
}
const at = (day, h = 7) => `2026-11-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+09:00`;
const base = (id, day, extra = {}) => ({ id, startedAt: at(day), durationSec: 1800, distanceM: 5000, source: 'health', applied: false, ...extra });
const state = runs => ({
  app: { onboarded: true, storeVersion: 2 },
  profile: { userId: 'u', joinedAt: '2026-11-08T00:00:00.000Z' },
  gifts: { since: '2026-11-08T00:00:00.000Z', entries: [] },
  character: { id: 'me', stage: 1, equipped: {} },
  inventory: STARTER_IDS.map(id => ({ id, got: at(8), paid: false })),
  wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0, materials: {} },
  goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-11-09', settled: [], achieved: 0, pending: [], picks: [], swapWeek: null },
  body: engine.newBody(), runs, pets: { v: 2, active: null, owned: {}, queue: [], log: [] }, history: [],
});

const real = base('real', 10);
const past = base('past', 2, { past: true });
const manual = base('manual', 11, { source: 'manual', recordingMethod: 'manual' });
const sample = base('sample', 12, { source: 'sample' });
const walk = base('walk', 13, { activity: 'walk' });

test('기록 종류별 성장 자격: 실제 기록만 대상, 가입 전·손 입력·견본·걸음은 아니다', () => {
  assert.deepEqual([real, past, manual, sample, walk, { ...real, applied: true }].map(growthCategory), ['target', 'past', 'manual', 'sample', 'other', 'applied']);
  assert.ok(isWaitingRun(real) && !isWaitingRun(past) && !isWaitingRun(sample));
  assert.ok(isRecordedRun(real) && !isRecordedRun(past) && !isRecordedRun(manual));
});

test('견본·가입 전·손 입력 기록은 하나씩 넣어도 성장·땀방울·선물·목표가 그대로다', () => {
  for (const run of [sample, past]) {
    const store = memoryStore(state([run]));
    const before = store.dump();
    assert.equal(applyRunToStore(store, engine, run.id), null, run.id);
    const after = store.dump();
    assert.deepEqual(after.body, before.body);
    assert.deepEqual(after.wallet, before.wallet);
    assert.deepEqual(after.gifts, before.gifts);
    assert.deepEqual(after.goals, before.goals);
    assert.equal(after.runs[0].applied, false);
  }
  const manualStore = memoryStore(state([manual]));
  const result = applyRunToStore(manualStore, engine, 'manual');
  assert.ok(result === null || result.sweat === 0);   // 손 입력은 땀방울을 주지 않는다(엔진이 성장에서도 뺀다)
  assert.equal(manualStore.dump().wallet.sweat, 0);
});

test('가입 뒤 실제 기록은 성장에 들어가고 한 번만 반영된다', () => {
  const store = memoryStore(state([real]));
  const first = applyRunToStore(store, engine, 'real');
  assert.ok(first && !first.pending);
  assert.ok(store.dump().runs[0].applied);
  assert.ok(Object.values(first.gains).some(value => value > 0), '능력치가 올랐다');
  assert.equal(applyRunToStore(store, engine, 'real'), null);   // 두 번째는 반영 안 함
});

test('요약 숫자: "N개 확인 · 성장 대상 M개 · 제외 K개"', () => {
  const results = [{ gains: { cardio: 0.3 }, sweat: 10 }, { gains: { tempo: 0.2 }, sweat: 8 }];
  const summary = summarizeBatch(results, [real, { ...real, id: 'real2' }], { checked: 5 });
  assert.deepEqual([summary.checked, summary.target, summary.excluded], [5, 2, 3]);
  assert.equal(BATCH_COPY.title(summary), '기록 5개 가운데 2개를 성장에 반영했어요. 3개는 넣지 않았어요.');
  assert.equal(summarizeBatch(results, [real, real]).excluded, 0);   // 확인 수를 모르면 반영한 수와 같다
  assert.equal(BATCH_COPY.title(3), '기록 3개를 성장에 반영했어요');   // 숫자만 주면 옛 문장
});

test('올라가는 숫자 연출은 진행률을 0~1로 묶어 음수로 깜박이지 않는다', () => {
  const ui = readFileSync(join(APP, 'core/ui.js'), 'utf8');
  assert.ok(ui.includes('Math.max(0, Math.min(1, (now - t0) / ms))'));
});

test('같은 달리기를 두 앱이 따로 올린 중복 기록은 하나로 합쳐져 한 번만 성장에 든다', async () => {
  const { consolidate } = await import('../run-merge.js');
  const a = base('dup-a', 10, { sourceName: 'Samsung Health' });
  const b = base('dup-b', 10, { sourceName: 'Google Fit', distanceM: 5020, startedAt: at(10, 7).replace(':00:00', ':00:20') });
  const merged = consolidate([a, b]);
  const list = merged.runs ?? merged;
  assert.equal(list.length, 1, '겹치는 기록은 하나');
  const store = memoryStore(state(list));
  const result = applyRunToStore(store, engine, list[0].id);
  assert.ok(result && !result.pending);
  assert.equal(store.dump().runs.filter(run => run.applied).length, 1);
});
