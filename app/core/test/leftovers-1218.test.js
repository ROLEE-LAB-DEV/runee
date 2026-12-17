import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { readRun } from '../../../engine/lib/runs.js';
import { growthRun } from '../run-growth-replay.js';
import { STORE_VERSION } from '../migrate.js';
import { rebuildFromRuns, rebuildStoredBody, stageWithLookFloor } from '../growth-profile.js';
import { prepareRoute } from '../../run/lib/geo.js';
import { processTrack } from '../../run/lib/track.js';

// 2026-12-18 큰 묶음 2 ⑫: 50km 넘는 한 걸음은 추정 표시가 있어도 0. Codex 반박 검사 재현 입력.
const pt = (lon, t, extra) => ({ lat: 0, lon, t, ...extra });
const base = { id: '먼길', startedAt: '2026-12-16T08:00:00+09:00', applied: true, activity: 'run', durationSec: 20000, distanceM: 55597 };

test('⑫ 이전 판이 만든 v:2 길 요약에 남은 50km 걸음도 0', () => {
  const old = { v: 2, d: 'rT6J064l60A=', t: 'gH8AAAAAAIjTQA==' };
  assert.equal(readRun({ ...base, growthRoute: old }).distance, 0);
  // 지운 기록·백업 구간([시각, 거리] 배열)도 같은 길로 읽힌다
  assert.equal(readRun(growthRun({ ...base, route: null, pace: [[0, 0], [20000, 55597.46]] })).distance, 0);
});

test('⑫ 3.4로 저장한 사람은 3.5로 다시 셀 때 외형 단계를 바닥으로 지킨다', () => {
  const profile = { joinedAt: '2026-12-15T09:00:00+09:00' };
  const now = new Date('2026-12-17T12:00:00+09:00');
  const far = { ...base, route: [pt(0, 0), pt(.5, 20000, { segBreak: true, est: true })] };
  // 3.4는 이 걸음을 셌다: 같은 거리를 50km 안쪽 걸음으로 나눈 길로 그때의 몸을 만든다
  const counted = { ...base, route: [pt(0, 0), pt(.25, 10000), pt(.5, 20000)] };
  const before = rebuildFromRuns(engine, [counted], profile, now);
  const after = rebuildFromRuns(engine, [far], profile, now);
  assert.ok(before.visibleStage > after.visibleStage, `${before.visibleStage} ${after.visibleStage}`);
  const data = { app: { onboarded: true, storeVersion: STORE_VERSION }, profile, body: before, runs: [far],
    character: { name: '새벽', stage: before.visibleStage, stageEngine: 'runee-engine/3.4' } };
  const store = { get: (k, f) => structuredClone(data[k] ?? f), set(k, v) { if (v === undefined) delete data[k]; else data[k] = structuredClone(v); },
    keys: () => Object.keys(data), transaction(fn) { return fn(this); } };
  rebuildStoredBody(store, engine, now);
  const ch = store.get('character');
  assert.equal(ch.stageEngine, engine.VERSION);
  assert.equal(ch.lookFloor?.stage, before.visibleStage);
  assert.equal(stageWithLookFloor(engine, store.get('body'), ch, [far], profile, now), before.visibleStage);
  assert.deepEqual(engine.displayStats(store.get('body')), engine.displayStats(after));   // 능력치는 새 계산
});

test('⑫ 저장한 길에서 빠진 50km 걸음은 추정 표시를 남기지 않아 좌표를 반올림해도 되살아나지 않는다', () => {
  const r = prepareRoute([pt(-.001, 0), pt(0, 60), pt(.4496603, 20000, { est: true })]);
  assert.ok(r.totalM < 200, String(r.totalM));
  assert.equal(r.pts.at(-1).est, undefined);
  assert.equal(r.pts.at(-1).segBreak, true);
  const rounded = r.pts.map(p => ({ ...p, lon: Math.round(p.lon * 1e6) / 1e6 }));
  assert.ok(readRun({ ...base, route: rounded }).distance < 200);
});

test('⑫ 기록 중 50km 넘게 떨어져 다시 잡힌 점은 추정 이동이 아니다', () => {
  const t0 = Date.parse('2026-12-16T08:00:00+09:00');
  const raw = [[0, 0], [0, 10], [0, 20], [0, 30], [0.5, 20030]].map(([lon, s]) => ({ lat: 0, lon, ts: t0 + s * 1000, acc: 5 }));
  const out = processTrack(raw, { startTs: t0 });
  assert.equal(out.estimatedM ?? 0, 0);
  assert.equal(out.points?.at(-1)?.est ?? out.pts?.at(-1)?.est, undefined);
});
