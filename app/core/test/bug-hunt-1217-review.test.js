// 2026-12-17 밤 버그 사냥 뒤 Codex 반박 검사(⑩~⑳ 가운데 이 방이 고친 것)를 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeBatch } from '../growth-batch.js';
import { growthFeedback } from '../../run/lib/notices.js';
import { healthCopy } from '../../copy/health.js';
const HEALTH_COPY = healthCopy('헬스 커넥트');
import { competition } from '../../copy/competition.js';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('묶음 기간 글은 기록의 달력 날짜(fromDay·toDay)로 쓴다', () => {
  const sum = summarizeBatch([{}, {}], [
    { startedAt: '2026-12-14T21:30:00+09:00', utcOffsetMinutes: 540 },
    { startedAt: '2026-12-15T00:05:00+09:00', utcOffsetMinutes: 540 },
  ]);
  assert.equal(sum.fromDay, '2026-12-14');
  assert.equal(sum.toDay, '2026-12-15');
  assert.equal(sum.days, 2);
  assert.match(read('screens/home.js'), /copy\.period\(dateText\(sum\.fromDay \+ 'T12:00:00'\)/);
});

test('⑬ 하루 한도에 닿으면 "이제부터는 조금씩 올라요"를 함께 내지 않는다', () => {
  const notices = [{ code: 'growth-enough', key: 'daily_time_soft', level: 2 }, { code: 'day-cap', key: 'day-cap', level: 2 }];
  const out = growthFeedback({ notices }, null, {}, '2025-01-01T00:00:00+09:00');
  const texts = out.notices.map(n => n.text).join(' ');
  assert.ok(!texts.includes('조금씩 올라요'), texts);
  assert.ok(texts.includes('오늘 성장은 여기까지예요'), texts);
  // 한도가 아니면 그대로 남는다
  const soft = growthFeedback({ notices: [notices[0]] }, null, {}, '2025-01-01T00:00:00+09:00');
  assert.ok(soft.notices.some(n => n.text.includes('조금씩 올라요')));
});

test('가져온 수와 반영할 수가 다르면 둘 다 말한다', () => {
  assert.equal(HEALTH_COPY.addedPending(2, 1), '달린 기록 2개를 가져왔어요. 1개는 홈에서 성장에 반영할 수 있어요.');
  assert.equal(HEALTH_COPY.addedPending(1), '달린 기록 1개를 가져왔어요. 홈에서 성장에 반영할 수 있어요.');
});

test('⑯·⑰ 대결 안내 문구가 실제 기준과 맞다', () => {
  assert.equal(competition.weekSweatRest, '10분 이상 달리고 나서 대결해야 땀방울을 받아요.');
  assert.doesNotMatch(read('game/lib/ui.js'), /같은 리그 러너 7명/);
});

test('⑩·⑪·⑱·⑲·⑳ 고친 자리가 남아 있다', () => {
  const home = read('screens/home.js');
  assert.match(home, /filter\(run => growthCategory\(run\) === 'applied'\)/);        // ⑩ 걷기 판정 기록으로 인증을 만들지 않는다
  assert.match(home, /goalRow\(store\.get\('runs'\) \?\? \[\], showGoalLink\)/);      // ⑪ 목표 숫자는 목표 화면과 같은 기준
  assert.match(read('game/index.js'), /lastTips\.every\(key => key === draft\.tip\.key\)/);   // ⑱ 같은 조언 세 번째는 쉰다
  assert.match(read('screens/growth.js'), /kstDateKo\(e\.endedAt\)/);                 // ⑲ 대결 날짜는 한국 날짜
  const walk = readFileSync(new URL('../../../tools/smoke/release-walk.mjs', import.meta.url), 'utf8');
  const duel = readFileSync(new URL('../../../tools/smoke/duel-screens.mjs', import.meta.url), 'utf8');
  for (const src of [walk, duel]) assert.doesNotMatch(src, /미리 달려 보는 중|리그 안 내 위치/);   // ⑳ 뺀 문구를 기다리지 않는다
  assert.match(walk, /lastPlace > 1 &&/);
});

test('"10분 넘게"는 실제 기준인 "10분 이상"으로 쓴다', () => {
  for (const p of ['copy/ko.js', 'screens/goals.js']) assert.doesNotMatch(read(p), /10분 넘게/);
});
