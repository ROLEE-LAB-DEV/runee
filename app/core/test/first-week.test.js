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
