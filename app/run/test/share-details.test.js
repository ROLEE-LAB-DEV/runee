import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRoute, visibleRoute } from '../lib/geo.js';
import { previewPixels, privacySummary, shareCopy, stepForProgress, timeOfDay } from '../lib/share-details.js';
import { exportReady } from '../lib/share-details.js';

test('export steps follow progress and the real finish signal, including a GIF retry', () => {
  assert.equal(stepForProgress('png', 0), '오늘 길을 그리는 중');
  assert.equal(stepForProgress('png', { value: 1, stage: 'finish' }), '저장할 준비 중');
  for (const kind of ['gif', 'video']) {
    assert.equal(stepForProgress(kind, 0), '오늘 길을 그리는 중');
    assert.equal(stepForProgress(kind, 0.01), '캐릭터가 출발했어요');
    assert.equal(stepForProgress(kind, 0.9), '저장할 준비 중');
    assert.equal(stepForProgress(kind, { value: 0.7, stage: 'finish' }), '저장할 준비 중');
  }
  assert.equal(stepForProgress('gif', { value: 0.95, stage: 'frames' }), '캐릭터가 출발했어요');
});

test('default share title and text use only the distance, to one decimal place', () => {
  const expected = '5.2km 러닝 #runee';
  assert.deepEqual(shareCopy(5210), { title: expected, text: expected });
  assert.match(shareCopy(5000).text, /5\.0km/);
});

test('day part follows the start time as written in the record', () => {
  const at = clock => timeOfDay(`2026-11-19T${clock}:00+09:00`);
  for (const [clock, label] of [
    ['00:00', '밤'], ['04:59', '밤'], ['05:00', '아침'], ['10:59', '아침'],
    ['11:00', '낮'], ['16:59', '낮'], ['17:00', '저녁'], ['20:59', '저녁'], ['21:00', '밤'],
  ]) assert.equal(at(clock), label);
  assert.equal(timeOfDay('2026-11-27T13:40:00Z'), '밤');
  assert.equal(timeOfDay('2026-11-27T15:30:00Z'), '밤');
  assert.equal(timeOfDay('2026-11-27T13:40:00Z', 'passing', 0), '낮');
  assert.equal(timeOfDay('2026-11-19'), '');
  assert.equal(timeOfDay(undefined), '');
});

test('privacy summary uses the actual clipped distance after short-route reduction', () => {
  const route = prepareRoute([{ lat: 37, lon: 127 }, { lat: 37.001, lon: 127 }]);
  const hidden = visibleRoute(route, { hideEndsM: 200 });
  assert.equal(hidden.adjusted, true);
  assert.equal(privacySummary(hidden, { hideEnds: true, hideNames: true }),
    '출발·도착 근처 22m와 장소 이름을 가렸어요 · 바꾸기 ›');
  assert.equal(privacySummary(hidden, { hideEnds: true, hideNames: false }),
    '출발·도착 근처 22m를 가렸어요 · 바꾸기 ›');
  const all = visibleRoute(route, { hideAll: true });
  assert.equal(privacySummary(all, { hideEnds: false, hideNames: true }), '길 전체를 가렸어요 · 바꾸기 ›');
  const shown = visibleRoute(route, { hideEndsM: 0 });
  assert.equal(privacySummary(shown, { hideEnds: false, hideNames: true }), '출발·도착이 보여요 · 바꾸기 ›');
});

test('privacy summary names the radius around start and end, not the sum of hidden road', () => {
  const pts = [];
  for (let i = 0; i <= 50; i++) pts.push({ lat: 37 + i * 0.0002, lon: 127, t: i * 10 });
  const route = visibleRoute(prepareRoute(pts), { hideEndsM: 200, seed: 'a' });
  assert.ok(route.hiddenM > route.radiusM * 1.5);
  assert.equal(privacySummary(route, { hideEnds: true, hideNames: false }),
    `출발·도착 근처 ${Math.round(route.radiusM)}m를 가렸어요 · 바꾸기 ›`);
});

test('미리보기는 화면 밀도를 최대 세 배 쓰고 끄는 동안에는 한 배로 그린다', () => {
  assert.deepEqual(previewPixels(210, 374, 2.75), [578, 1029]);
  assert.deepEqual(previewPixels(210, 374, 4), [630, 1122]);
  assert.deepEqual(previewPixels(210, 374, 4, true), [210, 374]);
  assert.deepEqual(previewPixels(500, 800, 3), [1200, 1920]);
});

// 2026-11-19 본기지 검수: 지도 자료를 기다리는 동안에는 저장·공유를 막는다(지도 없이 길만 남은 그림 방지)
test('export waits for the runner sprite and the map layer', () => {
  assert.equal(exportReady({ spriteReady: true, mapPending: false, job: null, sharing: false }), true);
  assert.equal(exportReady({ spriteReady: true, mapPending: true, job: null, sharing: false }), false);
  assert.equal(exportReady({ spriteReady: false, mapPending: false, job: null, sharing: false }), false);
  assert.equal(exportReady({ spriteReady: true, mapPending: false, job: {}, sharing: false }), false);
  assert.equal(exportReady({ spriteReady: true, mapPending: false, job: null, sharing: true }), false);
});

test('weekNth counts the run days of that week up to this run (Mon–Sun), same-day runs once, past runs never', async () => {
  const { weekNth } = await import('../lib/share-details.js');
  const run = id => ({ id, startedAt: id });
  const runs = [run('2026-11-23T07:00:00+09:00'), run('2026-11-24T07:00:00+09:00'), { startedAt: '2026-11-25T07:00:00+09:00' }, { startedAt: '2026-11-22T07:00:00+09:00' }, { startedAt: '2026-11-21T07:00:00+09:00', past: true }];
  assert.equal(weekNth(runs, runs[0]), 1);
  assert.equal(weekNth(runs, runs[1]), 2);
  assert.equal(weekNth(runs, runs[2]), 3);
  assert.equal(weekNth([...runs, { startedAt: '2026-11-24T19:00:00+09:00' }], runs[1]), 2);   // 같은 날 두 번은 하루
  assert.equal(weekNth([], { startedAt: '2026-11-24T07:00:00+09:00' }), 1);
  assert.equal(weekNth(runs, {}), null);
});

test('weekNth uses local days at midnight and the Monday boundary and skips samples', async () => {
  const { weekNth } = await import('../lib/share-details.js');
  const wednesday = { startedAt: '2026-11-25T13:40:00Z' };
  const sample = { startedAt: '2026-11-26T13:40:00Z', source: 'sample', applied: true };
  const friday = { startedAt: '2026-11-27T13:40:00Z' };
  const saturday = { startedAt: '2026-11-27T15:30:00Z' };
  const sunday = { startedAt: '2026-11-29T15:20:00Z', utcOffsetMinutes: 0 };
  const monday = { startedAt: '2026-11-29T15:30:00Z' };
  const runs = [monday, sunday, sample, saturday, friday, wednesday];
  assert.equal(weekNth(runs, friday), 2);
  assert.equal(weekNth(runs, saturday), 3);
  assert.equal(weekNth(runs, sunday), 4);
  assert.equal(weekNth(runs, monday), 1);
  assert.equal(weekNth(runs, sample), null);
});
