import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRun, checkRun } from '../../../engine/index.js';
import { describeDistance, describeExcluded, runExclusionLine } from '../lib/run-descriptions.js';
import { resolveRunnerType, shortenRunnerType } from '../lib/runner-type.js';

test('거리 비유는 구간마다 하나만 고르고 같은 거리에 같은 말을 쓴다', () => {
  for (const [distance, expected] of [
    [0, null], [399.99, null], [400, '운동장 약 1바퀴'], [2_000, '운동장 약 5바퀴'],
    [2_999, '운동장 약 7바퀴'], [3_000, '서울 지하철 약 3정거장'], [5_200, '서울 지하철 약 4정거장'],
    [9_999, '서울 지하철 약 8정거장'], [10_000, '풀코스 마라톤의 약 24%'],
    [10_549, '풀코스 마라톤의 약 25%'], [42_000, '풀코스 마라톤의 약 100%'], [42_001, null], [42_195, null],
  ]) {
    assert.equal(describeDistance(distance), expected);
    assert.equal(describeDistance(distance), expected);
  }
});

test('거리 비유의 모든 반환 형식은 거리 표현만 사용한다', () => {
  for (let m = -100; m <= 50_000; m++) {
    const line = describeDistance(m);
    if (line === null) continue;
    assert.match(line, /^(운동장 약 \d+바퀴|서울 지하철 약 \d+정거장|풀코스 마라톤의 약 \d+%)$/);
    assert.doesNotMatch(line, /칼로리|kcal|음식|몸무게|체중|체지방|측정|부상 위험|근력/i);
  }
  for (const input of [NaN, Infinity, null, undefined, '5200', {}, -400]) {
    assert.equal(describeDistance(input), null);
  }
});

test('제외 거리는 100m부터 표시하며 소수 한 자리와 저장 확인을 반영한다', () => {
  for (const m of [undefined, NaN, 0, 99.99]) assert.equal(describeExcluded(m), null);
  assert.match(describeExcluded(100), /0\.1km/);
  assert.match(describeExcluded(150), /0\.2km/);
  assert.equal(describeExcluded(2_044, { recordSaved: true }),
    '이동 속도가 달리기보다 빨랐던 2.0km 구간은 성장에서 뺐어요. 나머지는 반영했어요. 기록은 그대로 저장돼요.');
  assert.doesNotMatch(describeExcluded(2_050), /당신|잘못|부정|위반|대회|저장/);
  assert.match(describeExcluded(2_050), /2\.1km/);
  assert.doesNotMatch(describeExcluded(2_050, { hasRemainder: false }), /나머지/);
});

function point(metres, t, extras) {
  return { lat: 0, lon: metres / 111_195, t, ...extras };
}

const run = { id: 'run', source: 'gps', startedAt: '2026-11-19T07:00:00+09:00',
  distanceM: 2_200, durationSec: 605,
  route: [point(0, 0), point(1_000, 300), point(1_200, 305), point(2_200, 605)] };

test('실제 엔진 결과의 성장 요약은 GPS 튐 구간만 합산하며 저장된 기록과 경로를 그대로 둔다', () => {
  const before = structuredClone(run);
  const applied = applyRun(null, run);
  const preview = checkRun(run);
  assert.equal(applied.capped.distance, false);
  assert.ok(!preview.notices.some(notice => notice.code === 'check-record'));
  assert.match(runExclusionLine(run, applied, preview, true), /0\.2km.*나머지는 반영.*기록은 그대로 저장/);
  assert.deepEqual(run, before);
  assert.equal(runExclusionLine(run, { capped: { duplicate: true } }, preview), null);
  assert.equal(runExclusionLine({ ...run, source: 'manual' }, applied, preview), null);
  assert.equal(runExclusionLine({ ...run, route: run.route.map(({ t, ...point }) => point) }, applied, preview), null);
});

test('거리 알림과 경로의 끊김만으로 성장 제외를 표시하지 않는다', () => {
  const continuous = [point(0, 0), point(1_000, 300), point(2_200, 605)];
  const broken = run.route.map((entry, i) => i === 2 ? { ...entry, segBreak: true } : entry);
  for (const route of [continuous, broken]) {
    assert.equal(runExclusionLine({ ...run, route }, {
      capped: { distance: true }, reasons: [{ code: 'daily-curve' }], notices: [{ code: 'distance_spike' }],
    }), null);
  }
});

test('성장 그래프와 일치하는 100m 이상의 연속 빠른 구간과 엔진이 통째로 제외한 기록을 구분한다', () => {
  const route = [point(0, 0), point(70, 10), point(140, 20), point(1_000, 400)];
  const graph = { curve: { perMinute: [0, .6, .6, .6, .6, .6, .6] } };
  assert.match(runExclusionLine({ ...run, route }, {}, graph), /0\.1km.*나머지는 반영/);
  assert.equal(runExclusionLine({ ...run, route }, {}, { curve: { perMinute: [.6] } }), null);
  const fast = { ...run, route: null, distanceM: 3_000, durationSec: 300 };
  const preview = checkRun(fast);
  assert.ok(preview.notices.some(notice => notice.code === 'check-record'));
  const line = runExclusionLine(fast, {}, preview);
  assert.match(line, /3\.0km 구간은 성장에서 뺐어요/);
  assert.doesNotMatch(line, /나머지|저장/);
});

test('러너 유형은 문자열, 객체, 함수와 대체 이름을 읽는다', () => {
  const label = '한결같은 장거리형';
  for (const runnerType of [label, { label }, { title: label }, () => label, () => ({ label })]) {
    assert.equal(resolveRunnerType({ runnerType, runnerTitle: '다른 유형' }), label);
  }
  assert.equal(resolveRunnerType({ runnerType: { label: ' ', title: label } }), label);
  assert.equal(resolveRunnerType({ runnerType: '', runnerTitle() { return this.title; }, title: { title: label } }), label);
  assert.equal(resolveRunnerType({ runnerType() { throw Error('unavailable'); }, runnerTitle: label }), label);
  for (const ctx of [undefined, {}, { runnerType: ' ', runnerTitle: {} }, { runnerType: () => null }]) {
    assert.equal(resolveRunnerType(ctx), null);
  }
  assert.equal(shortenRunnerType('가나다라마바사아자차카타'), '가나다라마바사아자차카타');
  assert.equal(shortenRunnerType('가나다라마바사아자차카타파'), '가나다라마바사아자차카…');
  assert.equal(shortenRunnerType(null), null);
});
