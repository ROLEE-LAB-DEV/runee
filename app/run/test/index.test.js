import assert from 'node:assert/strict';
import { test } from 'node:test';
import { growthSummary, paceBars, runMapRoutes } from '../index.js';
import { shareRoute } from '../lib/card.js';
import { computeStats, prepareRoute } from '../lib/geo.js';
import { biggestGain, enterImmersive, growthMoment } from '../lib/growth-moment.js';

test('km별 막대는 단위 거리 페이스를 비교하고 남은 거리와 시간 없음을 표시한다', () => {
  assert.deepEqual(paceBars([
    { km: 1, paceSecPerKm: 360 },
    { km: 2, paceSecPerKm: 300 },
    { km: 3, partial: true, distM: 280, paceSecPerKm: 400 },
    { km: 4, paceSecPerKm: null },
  ]), [
    { label: '1km', pace: "6'00\"", ratio: 300 / 360, best: false },
    { label: '2km', pace: "5'00\"", ratio: 1, best: true },
    { label: '남은 0.28km', pace: "6'40\"", ratio: 0.75, best: false },
    { label: '4km', pace: '–', ratio: 0, best: false },
  ]);
  assert.deepEqual(paceBars([]), []);
});

test('50m 미만의 빠른 남은 구간은 표와 막대 비율에 영향을 주지 않는다', () => {
  const pts = [{ d: 0, t: 0 }, { d: 1000, t: 360 }, { d: 2000, t: 660 }, { d: 2049, t: 665 }];
  const { splits } = computeStats({ pts, totalM: 2049, durationSec: 665 });
  assert.deepEqual(paceBars(splits), [
    { label: '1km', pace: "6'00\"", ratio: 300 / 360, best: false },
    { label: '2km', pace: "5'00\"", ratio: 1, best: true },
  ]);
});

test('성장 요약은 두 엔진의 이유와 한도를 읽고 설정에 따라 외형 단계 문구를 뺀다', () => {
  const result = {
    gains: { cardio: 0.5, tempo: 0, unknown: 3 },
    reasons: [{ code: 'easy-run', text: '꾸준히 달렸어요.' }, '오래 이어서 달렸어요.'],
    capped: { day: true, daily: true, week: false, distance: true },
    stageUp: { from: 1, to: 2 },
    sweat: 12,
  };
  assert.deepEqual(growthSummary(result), {
    gains: [{ stat: 'cardio', label: '심폐력', value: '+0.5' }],
    reasons: ['꾸준히 달렸어요.', '오래 이어서 달렸어요.'],
    notices: [],
    batteryLine: '',
    capSaved: '',
    hasCap: false,
    capMessage: '오늘 성장은 여기까지예요. 달린 기록과 인증은 그대로 저장돼요. 성장 여유는 내일 다시 채워져요.',
    distanceLine: null,
    exclusionLine: null,
    bondLine: null,
    collectionLine: null,
    timeLine: null,
    stage: '2단계로 성장했어요!',
    sweat: 12,
  });
  assert.equal(growthSummary(result, { run: { durationSec: 1800 } }).timeLine, '30분 달렸고, 능력치는 다 합쳐 0.5 올랐어요');
  assert.equal(growthSummary(result, { bodyChangeVisible: false }).stage, '');
  assert.equal(growthSummary(result, { stats: { cardio: { name: '테스트 이름' } } }).gains[0].label, '테스트 이름');
});

test('달리기 결과는 오른 능력치 합계를 한 자리로 보여 준다', () => {
  const result = { gains: { cardio: 1.2, endurance: 1.1, tempo: 0.9, sprint: 0.7, legs: 0.4 } };
  const summary = growthSummary(result, { run: { durationSec: 1204 } });
  assert.equal(summary.timeLine, '20분 달렸고, 능력치는 다 합쳐 4.3 올랐어요');
});

test('성장 요약은 걷기 거리 비유와 제외 이유를 각각 한 줄로 만든다', () => {
  const run = { activity: 'walk', distanceM: 5_200 };
  assert.equal(growthSummary({}, { run }).distanceLine, '오늘 5.2km는 서울 지하철 약 4정거장이에요');
  const result = { reasons: [{ code: 'check-record', text: '속도 안내' }],
    notices: [{ code: 'check-record', text: '속도 안내' }] };
  const summary = growthSummary(result, { run: { distanceM: 3_000 }, recordSaved: true });
  assert.match(summary.exclusionLine, /3\.0km.*기록은 그대로 저장/);
  assert.deepEqual(summary.reasons, []);
  assert.deepEqual(summary.notices, []);
});

test('성장 알림은 문자열과 text를 읽고 상점·결제·구매·충전 안내를 제거한다', () => {
  const { notices } = growthSummary({ notices: [
    ' 평소보다\n 오래 달렸어요. ', { text: '이번 주 첫 달리기예요.' }, '이번 주 첫 달리기예요.',
    '상점에서 확인해요', { text: '결제 후 이용할 수 있어요' }, '구매하러 가기',
    { text: '재화를 충전해요' }, '유료로 다시 시작', '', null, { text: 12 },
  ] });
  assert.deepEqual(notices, [
    { level: 1, code: ' 평소보다\n 오래 달렸어요. ', text: ' 평소보다\n 오래 달렸어요. ' },
    { level: 1, code: '이번 주 첫 달리기예요.', text: '이번 주 첫 달리기예요.' },
  ]);
  assert.deepEqual(growthSummary({}).notices, []);
  assert.deepEqual(growthSummary({ notices: ['구매'] }).notices, []);
});

test('몰입 닫기와 화면 종료가 각각 한 번만 false를 호출한다', () => {
  const calls = [];
  const ctx = { setImmersive(on) { assert.equal(this, ctx); calls.push(on); } };
  const screen = new AbortController();
  const close = enterImmersive(ctx, screen.signal, () => assert.deepEqual(calls, [true]));
  close();
  close();
  enterImmersive(ctx, screen.signal);
  screen.abort();
  enterImmersive(ctx, screen.signal);
  assert.deepEqual(calls, [true, false, true, false]);
});

test('몰입을 켠 뒤 열기에 실패하거나 ctx가 켜다가 실패해도 false로 돌린다', () => {
  for (const failOpening of [true, false]) {
    const calls = [];
    const screen = new AbortController();
    const fail = () => { throw new Error('열기 오류'); };
    const ctx = { setImmersive(on) {
      calls.push(on);
      if (on && !failOpening) fail();
    } };
    assert.throws(() => enterImmersive(ctx, screen.signal, fail), /열기 오류/);
    screen.abort();
    assert.deepEqual(calls, [true, false]);
  }
});

test('훈련 지도는 전체 길을 그리며 지도 요청은 같은 기록의 기본 인증 경로에 맞춘다', () => {
  const run = { id: 'park-loop' };
  const prepared = prepareRoute([{ lat: 37.5, lon: 127 }, { lat: 37.52, lon: 127 }]);
  const hidden = runMapRoutes(run, prepared, true);
  const open = runMapRoutes(run, prepared, false);
  assert.deepEqual(hidden.route.pts, prepared.pts);
  assert.equal(hidden.route.startHidden, false);
  // 2026-11-29 2차: 서버에 보낼 범위는 늘 길 전체를 1km로 뭉갠 사각형(공유 가리기 설정과 상관없음)
  assert.deepEqual(hidden.requestPoints, []);
  assert.equal(hidden.coarsePoints, hidden.route.pts);
  assert.deepEqual(open.requestPoints, []);
  assert.deepEqual(open.coarsePoints, prepared.pts);
  assert.ok(hidden.shared.pts[0].lat > prepared.pts[0].lat);
  assert.deepEqual(hidden.shared.pts, shareRoute(run, prepared).pts);
  assert.deepEqual(open.shared.pts, open.route.pts);
});

test('성장 순간의 제목은 달린 거리와 첫 기록을 표시하고 단계가 오르면 단계 이름을 쓴다', () => {
  const result = { gains: { cardio: .35, tempo: .8, sprint: -2, unknown: 4, legs: Infinity }, stageUp: { from: 2, to: 3 } };
  assert.deepEqual(biggestGain(result.gains), { stat: 'tempo', label: '지속력', value: .8 });
  assert.equal(biggestGain({ tempo: .81, cardio: .84 }).stat, 'cardio');
  assert.equal(biggestGain({ cardio: 0, tempo: -1 }), null);
  assert.equal(growthMoment(result).title, '3단계로 성장했어요');
  assert.equal(growthMoment(result, { stages: [{ n: 3, name: '리듬' }] }).title, '3단계로 성장했어요. 이제 리듬이에요');
  assert.equal(growthMoment(result, { bodyChangeVisible: false, distanceM: 3010 }).title, '3.01km, 잘 달렸어요');
  assert.equal(growthMoment({ gains: {} }, { distanceM: 3010, firstRecord: true }).title, '첫 기록 3.01km, 잘 달렸어요');
  assert.equal(growthMoment(result, { distanceM: 3010, firstRecord: true }).title, '3단계로 성장했어요');
  assert.equal(growthMoment({ gains: {} }).title, '달리기를 성장에 반영했어요');
});
