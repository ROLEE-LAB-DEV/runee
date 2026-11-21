import test from 'node:test';
import assert from 'node:assert/strict';
import { addRunOnce, buildRun, localIsoTime, routeFingerprint } from '../lib/geo.js';
import { parseRouteFile } from '../lib/gpx.js';
import { createGrowthSequence } from '../lib/growth-moment.js';
import { checkRunQuietly, growthFeedback, selectNotices } from '../lib/notices.js';
import { createRecorder } from '../lib/recorder.js';

const low = { level: 1, code: 'first', text: '첫 기록이에요.' };
const medium = { level: 2, code: 'usual', text: '평소보다 길게 달렸어요.' };
const high = { level: 3, code: 'long', text: '오늘 달린 시간이 평소보다 길어요.' };
const cap = { level: 2, code: 'day_limit', key: 'day-cap', text: '오늘 성장 한도에 닿았어요.' };
const saved = '달린 기록과 인증은 그대로 저장돼요.';
// 엔진 글은 이유 코드(day-cap)로 앱 문장을 골라 바꿔 읽는다(app/copy/engine-text.js). 앱 한도 문장에는 저장 안내가 들어 있다.
const capText = '오늘 성장은 여기까지예요. 달린 기록과 인증은 그대로 저장돼요. 성장 배터리는 내일 다시 채워져요.';

test('notices preserve text, sort by level, deduplicate by code, and filter by settings and content', () => {
  const blocked = ['상점', '결제', '구매', '충전'].map(text => ({ level: 3, code: text, text }));
  const sameCode = { ...high, level: 1 };
  assert.deepEqual(selectNotices([sameCode, low, medium, high, ...blocked]), [high, medium, low]);
  assert.deepEqual(selectNotices([low, medium], { hideLevel1Notices: true }), [medium]);
  assert.equal(selectNotices([{ ...medium, text: '  문장을  유지해요. ' }])[0].text, '  문장을  유지해요. ');
});

test('growth uses the preview battery and applied notices first, and adds the saved line once', () => {
  const preview = { notices: [cap], curve: { battery: { before: 100, after: 72 } } };
  assert.equal(growthFeedback({ notices: [low] }, preview).batteryLine, '성장 배터리 100% → 72%');
  assert.deepEqual(growthFeedback({ notices: [] }, preview).notices, [
    { level: cap.level, code: cap.code, text: capText },
  ]);
  assert.equal(growthFeedback({}, preview).batteryLine, capText);
  assert.equal(growthFeedback({}, preview).capSaved, '');
  const quietCap = { ...preview, notices: [{ ...cap, level: 1 }] };
  assert.equal(growthFeedback({}, quietCap).batteryLine, capText);
  assert.equal(growthFeedback({}, quietCap, { hideLevel1Notices: true }).batteryLine, '성장 배터리 100% → 72%');
  assert.equal(growthFeedback({ notices: [{ ...cap, text: cap.text + ' ' + saved }] }, preview).capSaved, '');
  assert.equal(growthFeedback({}, { curve: { battery: { before: 72, after: 72 } } }).batteryLine, '성장 배터리는 72% 그대로예요');
  assert.equal(growthFeedback({}, undefined).batteryLine, '');
  assert.equal(checkRunQuietly({}, {}, []), undefined);
  assert.equal(checkRunQuietly({ engine: { checkRun() { throw Error('unavailable'); } } }, {}, []), undefined);
});

test('prominent notices gate the celebration and level 1 waits until its end', () => {
  const sequence = createGrowthSequence([high, medium, low]);
  assert.deepEqual(sequence.prominent, [high, medium]);
  assert.deepEqual(sequence.quiet, [low]);
  assert.equal(sequence.phase, 'notice');
  sequence.finish();
  assert.equal(sequence.phase, 'notice');
  sequence.confirm();
  assert.equal(sequence.phase, 'celebration');
  sequence.finish();
  assert.equal(sequence.phase, 'finished');
  assert.equal(createGrowthSequence([low]).phase, 'celebration');
});

function fixture(engine, settings = {}) {
  const start = Date.parse('2026-11-18T06:32:00+09:00');
  let time = start;
  let position;
  const pending = new Map();
  const recent = [{ id: 'earlier' }];
  const timers = {
    setTimeout(fn, delay) { const id = Symbol(); pending.set(id, { at: time + delay, fn }); return id; },
    clearTimeout(id) { pending.delete(id); },
  };
  const recorder = createRecorder({
    geo: { watchPosition(fn) { position = fn; return 1; }, clearWatch() {} },
    now: () => time, timers, ctx: { engine, store: { get: key => key === 'runs' ? recent : settings } },
  });
  return {
    recorder, recent, pending,
    addPoint(lon) { position({ coords: { latitude: 37, longitude: lon, accuracy: 4 }, timestamp: time }); },
    advance(ms) {
      time += ms;
      for (const [id, { at, fn }] of [...pending]) {
        if (at > time) continue;
        pending.delete(id);
        fn();
      }
    },
  };
}

test('recording checks every minute and once before finish, without repeated sound, vibration, or notices', t => {
  let sound = 0;
  let vibration = 0;
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: function () { sound++; } });
  const navigator = globalThis.navigator;
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value() { vibration++; } });
  t.after(() => { delete globalThis.Audio; delete navigator.vibrate; });
  const calls = [];
  const { recorder, recent, pending, advance, addPoint } = fixture({
    checkRun(run, runs, options) {
      calls.push({ run, runs, options });
      return { notices: [low, high, { level: 3, code: 'store', text: '상점 안내' },
        ...(calls.length === 3 ? [medium] : [])] };
    },
  }, { hideLevel1Notices: true });
  const shown = [];
  let previous;
  recorder.onUpdate(({ notices }) => {
    if (notices !== previous) {
      shown.push(...notices);
      previous = notices;
    }
  });
  recorder.start();
  addPoint(127);
  advance(20_000);
  addPoint(127.001);
  advance(39_999);
  assert.equal(calls.length, 0);
  advance(1);
  assert.equal(calls.length, 1);
  advance(60_000);
  assert.equal(calls.length, 2);
  assert.deepEqual(shown, [high]);
  assert.deepEqual(recorder.stop().notices, [medium]);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].runs, recent);
  assert.equal(calls[0].run.id, recorder.state.id);
  assert.equal(calls[0].run.source, 'gps');
  assert.equal(calls[0].run.durationSec, 60);
  assert.ok(calls[0].run.distanceM > 0);
  assert.deepEqual(calls[0].run.route.map(point => point.t), [0, 20]);
  assert.equal(Date.parse(calls[0].options.now) - Date.parse(calls[0].run.startedAt), 60_000);
  assert.equal(pending.size, 0);
  advance(60_000);
  recorder.start();
  advance(60_000);
  assert.deepEqual(shown, [high, high]);
  recorder.stop();
  assert.equal(sound, 0);
  assert.equal(vibration, 0);
});

test('missing and throwing engine checks leave recording and stopping available', () => {
  for (const engine of [undefined, {}, { checkRun() { throw Error('unavailable'); } }]) {
    const { recorder, pending, advance } = fixture(engine);
    recorder.start();
    advance(60_000);
    assert.equal(recorder.state.status, 'recording');
    recorder.pause();
    assert.equal(pending.size, 0);
    recorder.resume();
    const stopped = recorder.stop();
    assert.equal(stopped.notices, undefined);
    assert.equal(stopped.durationSec, 60);
    assert.equal(pending.size, 0);
  }
});

test('untimed GPX and CSV copies keep their ID and store once despite changed file dates', () => {
  const files = [
    ['run.gpx', '<gpx><trk><trkseg><trkpt lat="37" lon="127"/><trkpt lat="37.001" lon="127"/></trkseg></trk></gpx>'],
    ['run.csv', 'lat,lon\n37,127\n37.001,127'],
  ];
  for (const [name, contents] of files) {
    const { points } = parseRouteFile(name, contents);
    const attrs = { source: 'gpx', points };
    const first = buildRun({ ...attrs, startedAt: '2026-11-18T00:00Z' });
    const copy = buildRun({ ...attrs, startedAt: '2026-11-19T00:00Z' });
    const different = buildRun({ ...attrs, startedAt: first.startedAt, distanceM: first.distanceM,
      points: points.map(point => ({ ...point, lat: point.lat + 0.01 })) });
    const state = new Map();
    assert.deepEqual(first.route.map(point => point.t), [null, null]);
    assert.equal(first.id, copy.id);
    assert.notEqual(first.id, different.id);
    assert.equal(addRunOnce(state, first).added, true);
    assert.equal(addRunOnce(state, copy).added, false);
    assert.equal(state.get('runs').length, 1);
    const legacy = { ...first, id: 'gpx-202611180000-' + Math.round(first.distanceM) + '-2' };
    state.set('runs', [legacy]);
    assert.equal(addRunOnce(state, copy).run, legacy);
  }
});

test('buildRun preserves offset, route seconds and climb and honors declared GPX activity', () => {
  const startedAt = '2026-11-18T06:32:00+09:00';
  const fromType = type => parseRouteFile('workout.gpx', '<gpx><trk><type>' + type +
    '</type><trkseg><trkpt lat="37" lon="127"><ele>10</ele><time>2026-11-18T06:32:00+09:00</time></trkpt>' +
    '<trkpt lat="37.001" lon="127"><ele>25</ele><time>2026-11-18T06:34:00+09:00</time></trkpt></trkseg></trk></gpx>');
  const { points, activity } = fromType('running');
  const run = buildRun({ source: 'gpx', points, startedAt, activity });
  assert.equal(run.startedAt, startedAt);
  assert.match(run.id, new RegExp('^gpx-202611180632-' + Math.round(run.distanceM) + '-2-[0-9a-f]{10}$'));
  assert.equal(run.climbM, 15);
  assert.equal(run.elevGainM, 15);
  assert.equal(run.zones, null);
  assert.deepEqual(run.route.map(point => point.t), [0, 120]);
  assert.equal(run.activity, 'run');
  assert.equal(Object.hasOwn(buildRun({ source: 'gpx', points, startedAt }), 'activity'), false);
  assert.equal(fromType('walking').activity, 'walk');
  assert.equal(Object.hasOwn(buildRun({ source: 'gps', startedAt, durationSec: 100, distanceM: 140 }), 'activity'), false);
  const gps = buildRun({ source: 'gps', startedAt, durationSec: 100, points: [
    { lat: 37, lon: 127, t: 5 }, { lat: 37.001, lon: 127, t: 98 },
  ] });
  assert.deepEqual(gps.route.map(point => point.t), [5, 98]);
  assert.equal(buildRun({ source: 'sample', key: 'park', startedAt, points }).id, 'sample-park');
  const timestamp = localIsoTime(Date.parse(startedAt));
  assert.match(timestamp, /[+-]\d{2}:\d{2}$/);
  assert.equal(Date.parse(timestamp), Date.parse(startedAt));
});

// 인증 품질 2차: 남은 문제 ③ 경로 지문으로 같은 기록 판정
test('different routes with the same minute, distance and point count are both kept; the same route is not', () => {
  const startedAt = '2026-11-18T06:32:00+09:00';
  const a = [{ lat: 37, lon: 127, t: 0 }, { lat: 37.001, lon: 127, t: 60 }, { lat: 37.002, lon: 127, t: 120 }];
  const b = [{ lat: 37, lon: 127, t: 0 }, { lat: 37.001, lon: 127.0000, t: 60 }, { lat: 37.002, lon: 127.00001, t: 120 }];
  const runA = buildRun({ source: 'gpx', points: a, startedAt });
  const runB = buildRun({ source: 'gpx', points: b, startedAt, distanceM: runA.distanceM });
  assert.notEqual(runA.id, runB.id);
  const values = new Map();
  const state = { get: key => values.get(key), set: (key, value) => values.set(key, value) };
  assert.equal(addRunOnce(state, runA).added, true);
  assert.equal(addRunOnce(state, runB).added, true);
  assert.equal(addRunOnce(state, buildRun({ source: 'gpx', points: a, startedAt })).added, false);
  // 예전 id(지문 없음)로 저장된 같은 기록도 같은 기록으로 본다
  const legacy = { ...runA, id: 'gpx-202611180632-' + Math.round(runA.distanceM) + '-3' };
  values.set('runs', [legacy]);
  assert.equal(addRunOnce(state, runA).run, legacy);
  assert.equal(routeFingerprint(runA.route), routeFingerprint(a));
});
