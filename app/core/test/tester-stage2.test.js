import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOME_GROWTH } from '../../copy/ko.js';
import { recordClock, recordDateText, recordDay } from '../kst.js';
import { runTotals, weekCopy, weekOf, weekStamps } from '../record-summary.js';
import { isWaitingRun } from '../run-eligibility.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('견본은 반영 대기, 홈 주간 집계, 내 기록 합계와 복사 도장에 빠진다', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const sample = { source: 'sample', startedAt: '2026-11-30T16:00:00Z', distanceM: 5000, durationSec: 1800, pending: true };
  const real = { source: 'gps', startedAt: '2026-11-29T16:00:00Z', distanceM: 3000, durationSec: 1200 };
  const runs = [sample, { ...sample, applied: true }, real];
  assert.equal(isWaitingRun(sample), false);
  assert.equal(isWaitingRun(real), true);
  assert.deepEqual(weekOf(now, runs).map(({ meters }) => meters), [3000, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(runTotals(runs, now), { monthDistance: 0, monthCount: 0, totalDistance: 3000, totalSeconds: 1200 });
  const cells = weekStamps(runs, now);
  assert.deepEqual(cells, [true, false, false, false, false, false, false]);
  assert.equal(weekCopy(cells), '🟧⬜⬜⬜⬜⬜⬜ 러니 1일');
  assert.match(read('../../screens/records.js'), /sample: '견본'/);
  assert.match(read('../app.js'), /r\.pending && isWaitingRun\(r, store\.get\('settings'\)\)/);
});

test('UTC 기록의 현지 날짜와 요일은 저장 오프셋으로, 없으면 한국 시간으로 읽는다', () => {
  const startedAt = '2026-11-30T16:20:00Z';
  assert.equal(recordClock(startedAt).getUTCHours(), 1);
  assert.equal(recordDateText({ startedAt }), '12월 1일 (화)');
  assert.equal(recordClock(startedAt, 0).getUTCHours(), 16);
  assert.equal(recordDateText({ startedAt, utcOffsetMinutes: 0 }), '11월 30일 (월)');
  assert.equal(recordDay({ startedAt: '2026-12-01T01:00:00Z', utcOffsetMinutes: -480 }), '2026-11-30');
  assert.equal(recordDateText({ startedAt: '2026-12-01T01:20:00+09:00', utcOffsetMinutes: 540 }), '12월 1일 (화)');
  assert.equal(recordDateText({ startedAt: '잘못된 날짜' }), '날짜 알 수 없음');
  assert.equal(runTotals([{ startedAt, utcOffsetMinutes: 0, distanceM: 3000 }], new Date(startedAt)).monthCount, 0);
});

test('홈 성장 문구는 점수 단위와 캐릭터 기록을 설명하고 달릴 시간을 권하지 않는다', () => {
  assert.equal(HOME_GROWTH.nextLook(4), '다음 모습까지 기본기 4.0점');
  assert.equal(HOME_GROWTH.room(100), '오늘 성장 여유 100%');
  assert.doesNotMatch(HOME_GROWTH.roomHint, /분|효율/);
  assert.match(HOME_GROWTH.promotion(10.6), /강변 5km 캐릭터 기록을 약 11초 줄이면/);
  assert.doesNotMatch(read('../../screens/home.js'), /최고 효율|다음 단계까지 \$\{/);
});

test('내 기록은 도장을 그리며 복사에서만 네모와 러니 이름을 쓴다', () => {
  const records = read('../../screens/records.js');
  const copyHandler = records.slice(records.indexOf('async function copyWeek'), records.indexOf('function drawSummary'));
  assert.match(copyHandler, /ctx\.weekCopy\(\)/);
  assert.doesNotMatch(copyHandler, /weekPreview/);
  assert.match(records, /records-stamp--ran/);
  assert.match(read('../../screens/settings.js'), /러니가 쓰는 것/);
  assert.match(read('../../screens/settings.js'), /runee-백업-/);
});

test('오늘의 대결이 있으면 빈 안내를 숨기고 두 종류 대회에서 같은 접힌 줄을 쓴다', () => {
  const contests = read('../../screens/contests.js');
  assert.match(contests, /contest\.id === 'daily' && contest\.status === 'open'/);
  assert.match(contests, /daily \? null : empty\('지금 열린 대결이 없어요'/);
  assert.match(contests, /laterGroup\(soonList,/);
  assert.match(contests, /나중에 열릴 대회 \$\{contests\.length\}개/);
});

test('설정은 들어온 탭을 가리키고 설명과 옷 색 단추는 40px이다', () => {
  assert.match(read('../app.js'), /route === 'settings' \? t\.id === navigation\.tab\(\)/);
  assert.match(read('../../design/components.css'), /\.rn-info \{[^}]+width: 40px; height: 40px/);
  assert.match(read('../../screens/outfit-cards.css'), /\.rn-outfits__swatch \{ width: 40px; height: 40px/);
});
