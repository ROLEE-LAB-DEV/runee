// 2026-12-17 밤 출시 전 첫 2주 버그 사냥에서 고친 것을 지킨다(briefs/개발-출시전-첫주-버그사냥-결과.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pace } from '../labels.js';
import { summarizeBatch } from '../growth-batch.js';
import { consolidate, consolidateInto } from '../run-merge.js';

const mem = init => {
  const data = structuredClone(init);
  return { get: (k, d) => (k in data ? data[k] : d), set: (k, v) => { data[k] = v; } };
};

test('1-6 페이스는 초를 먼저 반올림한다: 5km 29분 59초는 6\'00"', () => {
  assert.equal(pace(1799, 5000), '6\'00"');
  assert.equal(pace(1500, 5000), '5\'00"');
  assert.equal(pace(1798, 5000), '6\'00"');
});

test('1-5 묶음 기간은 달력 날짜로 센다', () => {
  const days = (a, b) => summarizeBatch([{}, {}], [a, b].map(t => ({ startedAt: `2027-02-${t}:00+09:00`, utcOffsetMinutes: 540 }))).days;
  assert.equal(days('09T06:30', '09T21:30'), 1);
  assert.equal(days('09T20:30', '10T07:30'), 2);
  assert.equal(days('09T23:45', '10T02:00'), 2);
});

test('1-3 묶음 반영 수에서 손 입력은 성장 대상으로 세지 않는다', () => {
  const sum = summarizeBatch([{}, {}], [
    { startedAt: '2027-02-08T21:00:00+09:00' },
    { startedAt: '2027-02-08T22:00:00+09:00', recordingMethod: 'manual' },
  ]);
  assert.equal(sum.target, 1);
  assert.equal(sum.manual, 1);
});

test('1-1 반영한 손 입력과 겹치는 실제 기록이 늦게 들어오면, 실제 기록은 반영을 기다린다', () => {
  const hand = { id: 'hand', source: 'health', recordingMethod: 'manual', startedAt: '2027-02-08T21:00:00+09:00', durationSec: 1800, distanceM: 5000, applied: true, appliedAt: '2027-02-08T22:00:00Z' };
  const real = { id: 'real', source: 'health', recordingMethod: 'active', startedAt: '2027-02-08T21:00:00+09:00', durationSec: 1800, distanceM: 5000 };
  const out = consolidate([hand, real]);
  assert.equal(out.runs.length, 1);
  assert.equal(out.runs[0].id, 'real');
  assert.ok(!out.runs[0].applied);
  assert.ok(!out.runs[0].appliedAt);
  assert.deepEqual(out.merged, [{ id: 'hand', into: 'real', manual: true }]);
  const store = mem({ runs: [hand, real], history: [{ runId: 'hand', gains: {} }], certs: [{ runId: 'hand' }] });
  consolidateInto(store);
  assert.deepEqual(store.get('history'), []);
  assert.deepEqual(store.get('certs'), [{ runId: 'real' }]);
});

test('1-1 실제 기록끼리는 예전처럼 반영 표시를 이어받는다', () => {
  const a = { id: 'a', source: 'health', recordingMethod: 'auto', startedAt: '2027-02-08T21:00:00+09:00', durationSec: 1800, distanceM: 5000, applied: true };
  const b = { id: 'b', source: 'health', recordingMethod: 'active', startedAt: '2027-02-08T21:00:00+09:00', durationSec: 1800, distanceM: 5000 };
  const out = consolidate([a, b]);
  assert.equal(out.runs[0].id, 'b');
  assert.equal(out.runs[0].applied, true);
});

test('1-2 더 늦은 기록을 반영한 뒤 옛 기록을 반영해도 모습이 내려가지 않고 첫 기록 알림도 다시 안 나온다', async () => {
  const engine = await import('../../../engine/index.js');
  const { applyRunToStore } = await import('../app.js');
  const memStore = (init = {}) => { const values = JSON.parse(JSON.stringify(init)); const api = { values, get: (k, fb = null) => (values[k] === undefined ? fb : JSON.parse(JSON.stringify(values[k]))), set: (k, v) => { if (v === undefined) delete values[k]; else values[k] = JSON.parse(JSON.stringify(v)); }, keys: () => Object.keys(values), transaction: fn => fn(api) }; return api; };
  const profile = { joinedAt: '2027-02-08T20:00:00+09:00', growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } };
  const r = (id, s, min, m) => ({ id, startedAt: s, durationSec: min * 60, distanceM: m, source: 'health', recordingMethod: 'active', utcOffsetMinutes: 540 });
  const store = memStore({ app: { onboarded: true }, profile, character: { stage: 1, name: 'x' },
    runs: [r('new', '2027-02-10T20:00:00+09:00', 30, 5000), r('old', '2027-02-08T21:00:00+09:00', 7, 1100)] });
  const now = new Date('2027-02-10T21:00:00+09:00');
  applyRunToStore(store, engine, 'new', { now });
  assert.equal(store.get('character').stage, 2);
  const res = applyRunToStore(store, engine, 'old', { now });
  assert.equal(store.get('character').stage, 2);
  assert.ok(!(res.notices ?? []).some(n => n.code === 'first-record'));
});

test('2-2 거리가 0인 기록과 같은 달리기의 워치 기록이 겹치면 워치 기록을 남긴다', () => {
  const zero = { id: 'gps', source: 'gps', recordingMethod: 'active', startedAt: '2027-02-08T21:00:00+09:00', durationSec: 0, elapsedSec: 1620, distanceM: 0, route: [{ lat: 0, lon: 0, t: 0 }, { lat: 0, lon: 0.01, t: 1620 }] };
  const watch = { id: 'watch', source: 'health', recordingMethod: 'active', startedAt: '2027-02-08T21:00:00+09:00', durationSec: 1620, distanceM: 6000 };
  const out = consolidate([zero, watch]);
  assert.equal(out.runs.length, 1);
  assert.equal(out.runs[0].id, 'watch');
});

test('2-4·2-5 헬스 거리 자료: 다른 앱의 값을 더하지 않고, 1,000개를 넘어도 다 더한다', async () => {
  const { health } = await import('../health.js');
  const samples = [
    ...Array.from({ length: 1800 }, () => ({ sourceId: 'watch', value: 5000 / 1800 })),
    { sourceId: 'otherPhoneApp', value: 5000 },
  ];
  const Health = {
    queryWorkouts: async () => ({ workouts: [{ workoutType: 'running', startDate: '2027-02-08T12:00:00Z', endDate: '2027-02-08T12:30:00Z', duration: 1800, sourceId: 'watch' }] }),
    readSamples: async ({ dataType, limit }) => ({ samples: dataType === 'distance' ? samples.slice(0, limit) : [] }),
  };
  const env = { readHeartRate: false, Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: () => Health, Plugins: { Health } } };
  const runs = await health.readRuns(env, { weeks: 1, now: Date.parse('2027-02-09T00:00:00Z') });
  assert.equal(runs.length, 1);
  assert.ok(Math.abs(runs[0].distanceM - 5000) < 1, String(runs[0].distanceM));
});

test('3-4 주간 분 목표는 실제 초로 판정한다: 29분 45초 두 번은 60분이 아니다', async () => {
  const { weekStats } = await import('../goals.js');
  const r = (id, day) => ({ id, startedAt: `2027-02-${day}T19:00:00+09:00`, utcOffsetMinutes: 540, durationSec: 29.75 * 60, distanceM: 5000, source: 'health', activity: 'run', applied: true });
  assert.equal(weekStats([r('a', '08'), r('b', '10')], '2027-02-08').minutes, 59);
});

test('4-4 라이벌과 0.05초 차이는 "같은 기록"이 아니라 0.1초 차이로 말한다', async () => {
  const { competition: c } = await import('../../copy/competition.js');
  assert.equal(c.rivalResult({ name: '가을', gapSec: 0.045 }), '라이벌 가을보다 0.1초 늦었어요');
  assert.equal(c.rivalLast('가을', -0.04), '라이벌 가을, 지난번엔 0.1초 앞섰어요');
  assert.equal(c.rivalLast('가을', 0), '라이벌 가을, 지난번엔 같이 들어왔어요');
});

test('4-1·4-6·4-8·4-12 대결 화면 고침이 남아 있다', async () => {
  const { readFileSync } = await import('node:fs');
  const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(read('game/lib/watch.js'), /replay\.frames\.indexOf\(frame\) < firstSpread \? startOrder : frame\.order/);
  assert.match(read('game/index.js'), /state\.weekOfficial >= state\.perWeek\) return copy\.weekSweatDone/);
  assert.match(read('game/index.js'), /draft\.tip\?\.key === 'late' && selected === 'closer'/);
  assert.match(read('screens/contests.js'), /\.\.\.\[posterImg\(contest\)\]\.filter\(Boolean\)/);
});

test('5-1 앱의 모든 화면·모듈 파일이 문법 오류 없이 읽힌다(설정 화면이 통째로 안 열렸다)', async () => {
  const { readdirSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const files = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'test' || entry.name === 'assets' || entry.name === 'data') continue;
      const path = dir + '/' + entry.name;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.js')) files.push(path);
    }
  };
  walk(root.replace(/[\\/]$/, ''));
  assert.ok(files.length > 50);
  const bad = files.filter(file => spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' }).status !== 0);
  assert.deepEqual(bad, []);
});

test('지난 대결 탭을 고른 채 다시 열어도 목록을 처음부터 그린다', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../screens/records.js', import.meta.url), 'utf8');
  assert.match(src, /if \(first \|\| selected !== 'battles'\) drawPanel\(runs\);/);
  assert.match(src, /\n  updateRuns\(true\);/);
});

test('1-7·1-8·1-10·1-11·1-12·1-13·2-6·3-9 고친 자리가 남아 있다', async () => {
  const { readFileSync } = await import('node:fs');
  const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(read('core/ui.js'), /document\.querySelectorAll\('dialog\[open\]'\)/);                 // 1-7 body에 붙은 창도 맨 위 창으로 본다
  assert.match(read('screens/onboarding.js'), /healthImportBody\(ctx, \{ apply: false \}\)/);        // 1-8
  assert.match(read('core/health-ui.js'), /result\.ids\.length/);                                     // 1-10
  assert.match(read('core/permissions.js'), /howApp: TEXT\.LOCATION\.howApp/);                         // 1-11
  assert.match(read('run/lib/recorder.js'), /LOCATION\.howApp/);
  assert.match(read('screens/settings.js'), /ASKABLE\.route\.howApp/);
  const settings = read('screens/settings.js');
  assert.match(settings, /name\.value\.trim\(\)\.normalize\(\)/);                                       // 1-12 글자 단위로 센다
  assert.doesNotMatch(settings, /maxlength: ?10/);
  assert.match(read('screens/onboarding.js'), /birthDate = value; saveDraft\(\);/);                     // 1-13
  assert.match(read('run/index.js'), /store\.get\('mergedRuns'\)/);                                     // 2-6 합쳐진 기록 번호를 따라간다
  assert.match(read('screens/gift-sheet.js'), /ctx\.ownedItems\?\.\(\)\.find/);                          // 3-9 가진 장비에만 입기
});
