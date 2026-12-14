// 정식 판 처음부터 끝까지 리허설에서 고친 것(2026-12-14, briefs/개발-출시판-처음부터-점검-결과.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROWTH } from '../../copy/ko.js';
import { GIFT_SUMMARY } from '../../copy/long-goals.js';
import { look as LOOK } from '../../copy/look.js';
import { giftTotals } from '../../screens/gift-sheet.js';
import { CONTESTS, ITEMS } from '../catalog.js';

test('7·9단계로 받은 것은 8단계 금빛 레이스 킷 줄과 같은 말투', () => {
  const kit = ITEMS.find(item => item.id === 'outfit-race');
  const patch = ITEMS.find(item => item.id === 'patch-race-day');
  assert.equal(kit.unlock.stage, 7);
  assert.equal(patch.unlock.stage, 9);
  assert.equal(GROWTH.stageItem(7, kit.name, GROWTH.stageItemWear.outfit), '7단계 기념으로 레이스 킷을 받았어요. 옷장에서 갈아입을 수 있어요.');
  assert.equal(GROWTH.stageItem(9, patch.name, GROWTH.stageItemWear.patch), '9단계 기념으로 레이스 기념 패치를 받았어요. 옷장에서 달 수 있어요.');
  assert.equal(GROWTH.raceGold, '8단계 기념으로 금빛 레이스 킷을 받았어요. 옷장에서 갈아입을 수 있어요.');
  const src = readFileSync(new URL('../../run/lib/growth-moment.js', import.meta.url), 'utf8');
  assert.match(src, /sort\(\(a, b\) => a\.unlock\.stage - b\.unlock\.stage\)/, '7 → 8 → 9 차례로');
  assert.equal(src.match(/\}, GROWTH\.raceGold\)/g).length, 1, '금빛 레이스 킷 줄은 한 번만(두 번 나왔다)');
  assert.match(src, /GROWTH\.stageItem\(/);
  assert.equal(LOOK.bag.where.stage, '단계 기념');
});

test('진짜 기록 기념 줄: "기록 기념으로 첫 5km 기록 기념"처럼 겹치지 않게', () => {
  assert.equal(GROWTH.newItems(['첫 5km 기록 기념', '5km 완주 패치']), '첫 5km 기록 기념과 5km 완주 패치를 받았어요');
  assert.equal(GROWTH.newItems(['넥워머 하프집']), '기록 기념으로 넥워머 하프집을 받았어요');
  assert.equal(GROWTH.newItems([]), '기록 기념을 받았어요');
});

test('오늘의 대결 보상 글은 12-12 경제 정리(주 첫 세 판 5씩)대로', () => {
  const daily = CONTESTS.find(contest => contest.id === 'daily');
  assert.equal(daily.rewards.length, 1);
  assert.match(daily.rewards[0], /세 판에 땀방울 5씩/);
  assert.doesNotMatch(daily.rewards[0], /1위 10/);
});

test('선물 모두 열기: 겹쳐서 땀방울로 받은 개수를 알려 준다, 문장 끝 마침표', () => {
  const t = giftTotals([
    { kind: 'daily', items: [{ type: 'gear', quality: 'fine', name: '헤어밴드', added: 0 }] },
    { kind: 'daily', items: [{ type: 'gear', converted: true, added: 5, name: '헤어밴드' }, { type: 'look', converted: true, added: 5, rarity: 'common' }] },
  ]);
  assert.equal(t.converted, 2);
  assert.equal(t.sweat, 10);
  assert.equal(GIFT_SUMMARY.converted(2), '이미 있는 것과 겹친 2개는 땀방울로 받았어요.');
  assert.match(GIFT_SUMMARY.looks(['a', 'b'], 3), /더 있어요\.$/);
  assert.match(GIFT_SUMMARY.looks(['안개색 신발'], 0), /\.$/);
});
