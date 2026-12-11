// 2026-12-11 첫 주 점검(briefs/개발-첫주경험-다듬기.md)에서 고친 것
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importHealthRuns } from '../health-import.js';
import { growthSummary } from '../../run/index.js';
import { GROWTH, HOME_GROWTH } from '../../copy/ko.js';
import { LINES } from '../../copy/lines.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

function memoryStore() {
  let data = new Map();
  return {
    get: key => structuredClone(data.get(key)),
    set(key, value) { data.set(key, structuredClone(value)); },
    transaction(change) {
      const draft = new Map(data);
      const result = change({ get: key => structuredClone(draft.get(key)), set(key, value) { draft.set(key, structuredClone(value)); } });
      data = draft;
      return result;
    },
  };
}

const watch = (startDate, minutes, meters) => ({
  readHeartRate: false,
  Capacitor: {
    isNativePlatform: () => true, getPlatform: () => 'android',
    registerPlugin: () => ({
      queryWorkouts: async () => ({ workouts: [{ platformId: 'w-' + startDate, workoutType: 'running', startDate,
        endDate: new Date(Date.parse(startDate) + minutes * 60000).toISOString(), duration: minutes * 60, totalDistance: meters, recordingMethod: 'active' }] }),
      readSamples: async () => ({ samples: [] }),
    }),
  },
});

test('워치 기록을 반영하지 않고 받으면(달리기 탭) 새 기록은 반영 대기로 남고 id를 돌려준다', async () => {
  const store = memoryStore();
  store.set('app', { onboarded: true });
  store.set('profile', { joinedAt: '2027-02-08T03:00:00Z' });
  let applied = 0;
  const ctx = { store, applyRun: () => { applied++; return {}; } };
  const now = Date.parse('2027-02-09T12:30:00Z');
  const result = await importHealthRuns(ctx, { env: watch('2027-02-09T11:10:00Z', 26, 4000), apply: false, now });
  assert.equal(result.added, 1);
  assert.equal(result.ids.length, 1);
  assert.equal(result.applied, 0);
  assert.equal(applied, 0, '조용히 반영하지 않는다(결과 장면은 기록 화면에서)');
  assert.equal(store.get('runs')[0].applied, false);
});

test('달리기 탭의 워치 기록 가져오기는 반영하지 않고 받아 새 기록 화면이나 홈 요약으로 보낸다', () => {
  const run = read('run/index.js');
  assert.match(run, /healthImportBody\(ctx, \{[^}]*apply: false, onImported: result =>/);
  assert.match(run, /result\.ids\.length > 1\) \{ ctx\.navigate\('home'\)/);
  assert.match(run, /if \(record\) openRun\(record, ''\)/);
  const ui = read('core/health-ui.js');
  assert.match(ui, /importHealthRuns\(ctx, \{ apply \}\)/);
  assert.match(ui, /onImported\?\.\(result\)/);
});

test('홈 결과 창 제목은 달린 거리부터, 성장 여유는 그대로면 "아직 넉넉해요"', () => {
  const home = read('screens/home.js');
  assert.match(home, /GROWTH\.runTitle\(labels\.km\(appliedRun\.distanceM\)\.replace\(\/km\$\/, ''\), false\)/);
  assert.match(home, /GROWTH\.battery\(Math\.round\(battery\.before\), Math\.round\(battery\.after\)\)/);
  assert.equal(GROWTH.runTitle('5.1', false), '5.1km, 잘 달렸어요');
  assert.equal(GROWTH.battery(100, 100), '성장 여유 100% · 아직 넉넉해요');
});

test('지난 날 기록의 거리 비유에는 "오늘"을 붙이지 않는다', () => {
  const past = { distanceM: 4_800, startedAt: '2027-02-02T11:05:00Z' };
  assert.equal(growthSummary({}, { run: past }).distanceLine, '4.8km는 서울 지하철 약 4정거장이에요');
  const today = { distanceM: 4_800, startedAt: new Date().toISOString() };
  assert.equal(growthSummary({}, { run: today }).distanceLine, '오늘 4.8km는 서울 지하철 약 4정거장이에요');
});

test('첫 달리기 전 성장 화면도 "0.0점 남았어요" 대신 첫 기록 안내, 첫날에 어색한 혼잣말 없음', () => {
  assert.match(read('screens/growth.js'), /HOME_GROWTH\.firstLook : BODY_LOOK\.nextPoints\(toNext\)/);
  assert.equal(HOME_GROWTH.firstLook, '첫 기록이 들어오면 다음 모습으로 바뀌어요');
  assert.ok(!LINES.some(line => /길이 잘 들었어요/.test(line.s)));
});

test('주간 목표를 이번 주에 채웠는데 아직 정산 전이면 "0번 달성 · 1번 남았어요" 대신 주가 끝나면 받는다고 쓴다', () => {
  const goals = read('screens/goals.js');
  assert.match(goals, /rewardsCard\(state\?\.achieved \?\? 0, Boolean\(status\.met && !state\?\.settled\?\.includes\(status\.weekStart\)\)\)/);
  assert.match(goals, /next - achieved - \(metNow \? 1 : 0\)/);
  assert.match(goals, /left > 0 \? `다음 장비 보상까지 \$\{left\}번 남았어요\.` : GOAL_SETTLE\.thisWeek/);
  assert.doesNotMatch(goals, /GOAL_SETTLE = \{[^}]*(까지|마감|놓치)/, '기한·재촉 말 없음');
});

test('닫자마자 만남 창이 열리는 결과에서는 결과 안의 "친구가 기다려요" 카드를 빼서 두 번 보이지 않는다', () => {
  assert.match(read('screens/home.js'), /growthResult\(result, notice, restLine\(regainBefore, gapBefore\), runId, \{ petCard: !meeting \}\)/);
  assert.match(read('screens/home.js'), /petCard \? ctx\.pets\.card\(\{ compact: true \}\) : null/);
  assert.match(read('run/index.js'), /petCard: !meeting, onClose/);
  assert.match(read('run/lib/growth-moment.js'), /petCard \? ctx\.pets\?\.card\?\.\(\{ compact: true \}\) : null/);
});

// 후속(12-11 본기지): 행사 조건을 채운 그 달리기의 결과 화면에 조용한 한 줄
test('출시 기념 행사를 채운 그 달리기의 반영 결과에만 eventsDone이 오고, 문구에 기한·재촉 말이 없다', async t => {
  const engine = await import('../../../engine/index.js');
  const { applyRunToStore } = await import('../app.js');
  const { EVENTS } = await import('../../copy/inbox.js');
  const values = {
    app: { onboarded: true }, profile: { joinedAt: '2027-02-08T10:00:00+09:00' },
    character: { id: 'me', name: '가', bodyType: 'round', stage: 1, equipped: {} },
    body: engine.newBody(), wallet: { sweat: 0 }, inventory: [],
    runs: ['2027-02-08', '2027-02-09', '2027-02-11', '2027-02-14'].map((day, i) => ({ id: 'e' + i, startedAt: `${day}T19:40:00+09:00`, durationSec: 1800, distanceM: 5000, source: 'health' })),
  };
  const store = {
    get: (k, fb = null) => (values[k] === undefined ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) { return fn(this); },
  };
  const done = [];
  for (const [i, at] of ['2027-02-08T21:00:00+09:00', '2027-02-09T21:00:00+09:00', '2027-02-11T21:00:00+09:00', '2027-02-14T21:00:00+09:00'].entries()) {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(at) });
    done.push(applyRunToStore(store, engine, 'e' + i).eventsDone ?? []);
    t.mock.timers.reset();
  }
  assert.deepEqual(done.map(list => list.length), [0, 0, 1, 0], '셋째 날(조건을 채운 그 달리기)에만, 한 번만');
  assert.equal(done[2][0].ref, 'launch-2027');
  const line = EVENTS.doneInResult(done[2][0].note);
  assert.equal(line, '출시 기념 「첫 세 번」 행사를 채웠어요. 선물함에서 받을 수 있어요.');
  assert.doesNotMatch(line, /까지|남았|마감|놓치|서둘/);
});

test('결과 화면 두 벌(홈 창·달리기 탭 장면·한 장 요약)이 같은 한 줄과 선물함 단추를 쓴다', () => {
  const home = read('screens/home.js');
  assert.match(home, /eventDoneNote\(result, \(\) => navigate\('inbox'\)\)/);
  assert.match(home, /eventDoneNote\(\{ eventsDone: results\.flatMap\(r => r\.eventsDone \?\? \[\]\) \}, \(\) => navigate\('inbox'\)\)/);
  const moment = read('run/lib/growth-moment.js');
  assert.match(moment, /eventDoneNote\(result, \(\) => go\('inbox'\)\)/);
  assert.match(moment, /EVENTS\.doneInResult\(entry\.note\)/);
  assert.match(read('core/app.js'), /eventsDone = \(events\.sync\(store\)\.added \?\? \[\]\)\.filter\(entry => entry\.from === 'event'\)/);
  assert.match(read('run/index.js'), /return \{ \.\.\.result, stageUp, sweat, eventsDone \}/);
});

// 후속(12-11 본기지, 결정 1번): 가입 뒤 첫 2주는 평소보다 많이·주간 한도 알림을 창 대신 결과 아래 조용한 한 줄로
test('가입한 날 포함 14일째까지는 평소보다 많이·주간 한도 알림이 조용한 한 줄, 15일째부터는 예전처럼 창', async () => {
  const { inEarlyWeeks } = await import('../../run/lib/notices.js');
  const { createGrowthSequence } = await import('../../run/lib/growth-moment.js');
  const joinedAt = '2027-02-08T10:00:00+09:00';
  const notices = [
    { level: 3, code: 'weekly_load_spike', key: 'week-over', values: { ratio: 3.8 } },
    { level: 2, code: 'time_spike', key: 'over-usual', values: { usualMinutes: 30, todayMinutes: 55 } },
  ];
  const summaryOn = (now, settings) => growthSummary({ gains: { cardio: 1 }, notices }, { joinedAt, settings, now }).notices;
  // 날짜 판정: 가입한 날이 1일째, 2027-02-21(한국 날짜)이 14일째, 02-22가 15일째
  assert.equal(inEarlyWeeks(joinedAt, new Date('2027-02-08T00:30:00+09:00')), true);
  assert.equal(inEarlyWeeks(joinedAt, new Date('2027-02-21T23:59:00+09:00')), true, '14일째');
  assert.equal(inEarlyWeeks(joinedAt, new Date('2027-02-22T00:00:00+09:00')), false, '15일째');
  assert.equal(inEarlyWeeks(undefined, new Date('2027-02-10T00:00:00+09:00')), false, '가입일을 모르면 예전처럼');

  const realDate = Date;
  const at = iso => class extends realDate { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new realDate(iso).getTime(); } };
  try {
    globalThis.Date = at('2027-02-21T21:00:00+09:00');
    const day14 = summaryOn();
    assert.deepEqual(day14.map(n => [n.level, n.quietEarly]), [[1, true], [1, true]], '14일째: 둘 다 조용한 한 줄');
    assert.match(day14[0].text, /주간 한도까지예요/, '문구는 그대로');
    assert.match(day14[1].text, /평소보다 오래 달렸어요/);
    const seq14 = createGrowthSequence(day14);
    assert.equal(seq14.phase, 'celebration', '결과 장면 앞의 알림 창 없음');
    assert.equal(seq14.quiet.length, 2, '결과 아래 조용한 줄로 남는다');
    assert.equal(summaryOn(undefined, { hideLevel1Notices: true }).length, 2, '작은 알림 숨기기를 켜도 없어지지 않는다');

    globalThis.Date = at('2027-02-22T21:00:00+09:00');
    const day15 = summaryOn();
    assert.deepEqual(day15.map(n => n.level), [3, 2], '15일째: 원래 단계');
    assert.ok(day15.every(n => !n.quietEarly));
    assert.equal(createGrowthSequence(day15).phase, 'notice', '15일째부터는 결과 앞에 창');
  } finally { globalThis.Date = realDate; }
});

test('첫 2주 낮춤은 화면만: 엔진 알림·판정은 그대로, 홈 결과 창은 위 상자 대신 아래 한 줄, 홈 알림 상자도 다시 띄우지 않는다', () => {
  const home = read('screens/home.js');
  assert.match(home, /softenEarlyNotices\(selectNotices\(result\.notices, store\.get\('settings'\)\), store\.get\('profile'\)\?\.joinedAt\)/);
  assert.match(home, /quietEarly\.forEach\(item => content\.append\(h\('p', \{ class: 'rn-sub', 'data-early-quiet': 'true' \}, item\.text\)\)\)/);
  assert.match(home, /\(early && isSpikeNotice\(activeNotice\.item\)\)/);
  assert.match(read('run/index.js'), /joinedAt: ctx\.store\.get\('profile'\)\?\.joinedAt/);
  assert.match(read('run/lib/notices.js'), /softenEarlyNotices\(levelOneEnabled\(settings\)/);
  assert.match(read('core/app.js'), /lastNotice: \{ at: new Date\(\)\.toISOString\(\), runId, items: notices \}/, '저장하는 알림은 엔진 그대로');
});
