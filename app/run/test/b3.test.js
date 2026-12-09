import test from 'node:test';
import assert from 'node:assert/strict';
import { leanOf, bodyRecommended, goalHint, buildProfile } from '../../core/onboarding-data.js';
import { formOf, validName, countsWith, canChangeRole } from '../../core/pet.js';
import { longestWeekStreak, weekdaysCovered, totalKm } from '../../core/badges.js';
import { summarize, toLogEntry, rankText } from '../../core/contest-log.js';
import { GRADES, STAGES } from '../../core/labels.js';

test('이름 체계: 등급 표지와 단계 이름', () => {
  assert.deepEqual(GRADES, ['입문', '데일리', '템포', '레이스', '한정']);
  assert.equal(STAGES[0].name, '끈 묶은 러너');
  assert.equal(STAGES.length, 9);   // 외형 9단계(2026-12-09): 옛 다섯 이름은 1·3·5·7·9단계에 그대로
  assert.deepEqual([0, 2, 4, 6, 8].map(i => STAGES[i].name), ['끈 묶은 러너', '동네 한 바퀴 러너', '강변 단골 러너', '주말 대회 러너', '어디든 러너']);
});

test('설문 성향: 합 1, 각 칸 0.15~0.3, 모두 모르면 고른 배분', () => {
  for (const likes of ['long', 'fast', 'hill', 'unknown']) for (const tiresFirst of ['breath', 'legs', 'late', 'unknown']) {
    const lean = leanOf({ likes, tiresFirst });
    const vals = Object.values(lean);
    assert.ok(Math.abs(vals.reduce((a, b) => a + b, 0) - 1) < 0.001, JSON.stringify(lean));
    assert.ok(vals.every(v => v >= 0.15 - 1e-9 && v <= 0.3 + 1e-9), JSON.stringify(lean));
  }
  assert.deepEqual(Object.values(leanOf({})), [0.2, 0.2, 0.2, 0.2, 0.2]);
  assert.equal(bodyRecommended({ likes: 'fast' }), 'slim');
  assert.equal(bodyRecommended({ likes: 'unknown', freq: 'weekly-3plus' }), null);
  assert.deepEqual(goalHint({ freq: 'weekly-3plus', duration: 'unknown' }), { type: 'days', n: 4 });
  const p = buildProfile({ answers: { likes: 'hill' }, bodyPick: 'round', now: new Date('2026-11-19T00:00:00Z') });
  assert.equal(p.version, 1); assert.equal(p.redoUsed, false);
});

test('펫: 그림 모습 단계와 이름 규칙, 함께 달린 기록(7차: 달리기가 시작될 때 데리고 있던 펫)', () => {
  assert.equal(formOf(0).name, '아기'); assert.equal(formOf(220).name, '어린'); assert.equal(formOf(1000).name, '어른');
  assert.equal(formOf(0, 'rare').name, '어른');
  assert.equal(validName('콩이'), null); assert.ok(validName('')); assert.ok(validName('이름이너무길어요아주'));
  const pets = { v: 2, active: 'pet-dog', owned: { 'pet-dog': { roleChangedAt: null } }, log: [{ id: 'pet-dog', since: '2026-11-01T00:00:00Z' }] };
  assert.ok(countsWith(pets, { startedAt: '2026-11-02T07:00:00Z' })); assert.ok(!countsWith(pets, { startedAt: '2026-10-30T07:00:00Z' }));
  assert.ok(canChangeRole({ roleChangedAt: null })); assert.ok(!canChangeRole({ roleChangedAt: new Date().toISOString() }));
});

test('배지: 기록 전체로 다시 셈한 값', () => {
  const run = (d, min, km = 5) => ({ startedAt: `2026-0${d[0]}-${d[1]}T07:00:00`, durationSec: min * 60, distanceM: km * 1000, applied: true, source: 'health' });
  const runs = [run([1, '05'], 30), run([1, '12'], 30), run([1, '19'], 30), run([1, '26'], 30), run([3, '02'], 30)];
  assert.equal(longestWeekStreak(runs), 4);
  assert.equal(Math.floor(totalKm(runs)), 25);
  assert.equal(weekdaysCovered(runs) >= 1, true);
  // 직접 입력은 세지 않는다, 10분 미만 날도 세지 않는다
  assert.equal(longestWeekStreak([{ ...run([1, '05'], 30), source: 'manual' }]), 0);
  assert.equal(longestWeekStreak([run([1, '05'], 5)]), 0);
});

test('대회 기록장: 첫 시상대·첫 우승·코스의 주인, 연습 판은 센다 안 함', () => {
  const b = (i, place, official = true) => toLogEntry({ id: 'b' + i, at: `2026-11-${10 + i}T20:00:00`, contestId: 'daily', course: { id: 'river-5k' }, place, of: 8, official, seed: i }, null);
  const log = [b(1, 5), b(2, 3), b(3, 1), b(4, 1), b(5, 1), b(6, 1), b(7, 1), b(8, 1, false)];
  const sum = summarize(log);
  assert.deepEqual(sum.medals.map(m => m.id), ['first-podium', 'first-win', 'course-master']);
  assert.equal(sum.races, 7); assert.equal(sum.wins, 5);
  assert.equal(rankText(log[0]), '8명 중 5위');
});
