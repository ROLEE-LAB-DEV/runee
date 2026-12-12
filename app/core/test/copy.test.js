// app/copy: 조사 도우미와 엔진 이유 코드 → 앱 문장(D1-말투기준 4-7, 본기지 결정 5)
import test from 'node:test';
import assert from 'node:assert/strict';
import { josa } from '../../copy/josa.js';
import { noticeText, reasonText, withNoticeText, memorialName } from '../../copy/engine-text.js';
import { LIMITS, GROWTH } from '../../copy/ko.js';

test('조사 도우미는 앞 글자 받침으로 조사를 고른다', () => {
  assert.equal(josa('콩이', '이/가'), '콩이가');
  assert.equal(josa('별', '이/가'), '별이');
  assert.equal(josa('별', '이에요/예요'), '별이에요');
  assert.equal(josa('끈 묶은 러너', '이에요/예요'), '끈 묶은 러너예요');
  assert.equal(josa('주 60분', '으로/로'), '주 60분으로');
  assert.equal(josa('주 3회', '으로/로'), '주 3회로');
  assert.equal(josa('믹스견', '으로/로'), '믹스견으로');
  assert.equal(josa('웰시코기', '으로/로'), '웰시코기로');
  assert.equal(josa('코리안 숏헤어', '으로/로'), '코리안 숏헤어로');
  assert.equal(josa('야경 지도 테마', '을/를'), '야경 지도 테마를');
  assert.equal(josa('서울 지하철 약 4정거장', '이에요/예요'), '서울 지하철 약 4정거장이에요');
  assert.equal(josa('운동장 약 12바퀴', '이에요/예요'), '운동장 약 12바퀴예요');
});

test('엔진 알림·이유는 코드로 앱 문장을 고르고, 모르는 코드는 엔진 글을 쓴다', () => {
  assert.equal(noticeText({ code: 'day-cap', text: '오늘은 여기까지 자랐어요.' }), LIMITS.day);
  assert.equal(noticeText({ code: 'day_limit', key: 'day-cap', text: '옛 글' }), LIMITS.day);
  assert.match(noticeText({ code: 'stat-cap', values: { stat: 'endurance' } }), /^오늘 지구력 성장은 여기까지예요\./);
  assert.equal(noticeText({ code: 'new-code', text: '새 글' }), '새 글');
  assert.equal(reasonText({ code: 'early-cardio', text: '앞부분에서 심폐력이 자랐어요.' }), '앞부분에서 심폐력이 올랐어요.');
  assert.equal(reasonText({ code: 'unknown', text: '그대로' }), '그대로');
  assert.deepEqual(withNoticeText([{ level: 2, code: 'time_spike', values: { usualMinutes: 30, todayMinutes: 70 } }])[0].level, 2);
  for (const code of ['time_spike', 'distance_spike', 'estimated_z5', 'weekly_load_spike', 'daily_time_spike']) {
    const text = noticeText({ code, values: { usualMinutes: 30, todayMinutes: 70, ratio: 2, longestDistanceM: 5000, todayDistanceM: 8000 } });
    assert.doesNotMatch(text, /무리하지|몸 상태|부하|자라|자랐/, code);
  }
  assert.equal(memorialName('첫 우승 기념 훈장'), '첫 우승 메달');
});

test('성장 문장: 단계 오름과 능력치 오름은 한 문장씩', () => {
  assert.equal(GROWTH.stageUp(3, '강변 단골 러너'), '3단계로 성장했어요. 이제 강변 단골 러너예요');
  assert.equal(GROWTH.statUp('지구력', 0.4), '지구력이 0.4 올랐어요');
  assert.equal(GROWTH.statUp('스퍼트', 1.2), '스퍼트가 1.2 올랐어요');
});
