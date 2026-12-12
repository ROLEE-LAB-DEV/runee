import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GIFT, giftDays, giftOdds, newGiftPity, rollGift } from '../index.js';

const day = (i) => new Date(Date.UTC(2026, 0, 5) + i * 86_400_000).toISOString().slice(0, 10);
const roll = (i, extra = {}) => rollGift({ userId: 'u-1', kind: 'daily', key: day(i), ...extra });

test('같은 입력이면 늘 같은 선물이고, 사람·날짜·종류가 다르면 따로 정해진다', () => {
  assert.deepEqual(roll(3), roll(3));
  const keys = new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(roll(i).items)));
  assert.ok(keys.size > 5);
  assert.equal(roll(3).version, GIFT.version);
  assert.notDeepEqual(Array.from({ length: 30 }, (_, i) => roll(i).items),
    Array.from({ length: 30 }, (_, i) => roll(i, { userId: 'u-2' }).items));
});

test('달린 날의 선물: 하나가 나오고 비율이 확률표와 맞는다', () => {
  const tally = { gear: 0, look: 0, sweat: 0 };
  const quality = { plain: 0, fine: 0, select: 0 };
  const N = 20_000;
  for (let i = 0; i < N; i++) {
    const { items } = roll(0, { userId: 'u-' + i });
    assert.equal(items.length, 1);
    tally[items[0].type]++;
    if (items[0].type === 'gear') quality[items[0].quality]++;
    if (items[0].type === 'sweat') assert.ok(items[0].amount >= 5 && items[0].amount <= 15 && Number.isInteger(items[0].amount));
  }
  for (const [name, chance] of Object.entries(GIFT.daily)) assert.ok(Math.abs(tally[name] / N - chance) < 0.015, name);
  for (const [name, chance] of Object.entries(GIFT.quality)) assert.ok(Math.abs(quality[name] / tally.gear - chance) < 0.02, name);
});

test('장비의 등급은 내가 연 등급이고, 품질은 덤만 얹는다(다음 등급을 넘지 않는다)', () => {
  const seen = new Set();
  for (let i = 0; i < 3000; i++) {
    const item = roll(0, { userId: 'g-' + i, grades: { shoes: 1, top: 2, accessory: 0 }, pity: { noGear: 5, noSelect: 0, basicLooks: 0 } }).items[0];
    assert.equal(item.type, 'gear');                                   // 다섯 번 못 받았으면 여섯째는 장비
    const grade = { shoes: 1, top: 2, accessory: 0 }[item.slot];
    assert.equal(item.grade, grade);
    assert.ok(GIFT.variants[item.slot].includes(item.stat));
    const [value] = Object.values(item.bonus);
    assert.equal(value, Math.round((GIFT.base[item.slot][grade] + GIFT.qualityBonus[item.slot][item.quality]) * 100) / 100);
    assert.ok(value < GIFT.base[item.slot][grade + 1]);
    seen.add(item.slot + '/' + item.stat + '/' + item.quality);
  }
  assert.equal(seen.size, 5 * 3);                                      // 종류 다섯 × 품질 셋이 모두 나온다
  assert.throws(() => roll(0, { grades: { shoes: 4 } }), RangeError);
});

test('보장: 장비 여섯째, 특선 열한째, 희귀 넷째. 횟수는 돌려받은 pity로 이어 간다', () => {
  for (const userId of ['p-1', 'p-2', 'p-3', 'p-4']) {
    let pity = newGiftPity();
    let noGear = 0, noSelect = 0, basic = 0;
    for (let i = 0; i < 400; i++) {
      const before = giftOdds('daily', pity);
      const gift = rollGift({ userId, kind: 'daily', key: day(i), pity });
      assert.deepEqual(gift.odds, before);
      const [item] = gift.items;
      if (noGear >= 5) assert.equal(item.type, 'gear');
      noGear = item.type === 'gear' ? 0 : noGear + 1;
      if (item.type === 'gear') {
        if (noSelect >= 10) assert.equal(item.quality, 'select');
        noSelect = item.quality === 'select' ? 0 : noSelect + 1;
      }
      if (item.type === 'look') {
        if (basic >= 3) assert.equal(item.rarity, 'rare');
        basic = item.rarity === 'rare' ? 0 : basic + 1;
      }
      pity = gift.pity;
      assert.deepEqual(pity, { noGear, noSelect, basicLooks: basic });
    }
  }
  assert.deepEqual(giftOdds('daily', { noGear: 5, noSelect: 10, basicLooks: 3 }),
    { category: { gear: 1, look: 0, sweat: 0 }, quality: { plain: 0, fine: 0, select: 1 }, look: { basic: 0, rare: 1 },
      slot: { shoes: 0.4, top: 0.4, accessory: 0.2 }, left: { gear: 0, select: 0, rare: 0 } });
  assert.throws(() => roll(0, { pity: { noGear: -1, noSelect: 0, basicLooks: 0 } }), RangeError);
});

test('주간 목표 선물: 장비 하나(우수 이상)와 겉모습 조각 하나, 장비 보장 횟수는 건드리지 않는다', () => {
  const quality = { fine: 0, select: 0 };
  for (let i = 0; i < 4000; i++) {
    const gift = rollGift({ userId: 'w-' + i, kind: 'weekly', key: '2026-01-05', pity: { noGear: 3, noSelect: 2, basicLooks: 1 } });
    assert.deepEqual(gift.items.map((item) => item.type), ['gear', 'look']);
    assert.notEqual(gift.items[0].quality, 'plain');
    quality[gift.items[0].quality]++;
    assert.equal(gift.pity.noGear, 3);
  }
  assert.ok(Math.abs(quality.select / 4000 - 0.3) < 0.03);
  assert.throws(() => rollGift({ userId: 'w', kind: 'monthly', key: '2026-01-05' }), RangeError);
  assert.throws(() => rollGift({ userId: '', kind: 'weekly', key: '2026-01-05' }), RangeError);
  assert.throws(() => rollGift({ userId: 'w', kind: 'weekly', key: '1월 5일' }), RangeError);
});

test('선물을 받는 날: 10분 이상 달린 날, 한 주에 앞의 사흘까지. 걸음과 짧은 기록은 세지 않는다', () => {
  const run = (date, extra = {}) => ({ id: 'r-' + date + (extra.id ?? ''), startedAt: date + 'T07:00:00+09:00', durationSec: 1500, distanceM: 3750,
    zones: [2, 20, 3, 0, 0], source: 'health', ...extra });
  const runs = [
    run('2026-11-09'), run('2026-11-10', { durationSec: 300, distanceM: 750, zones: [5, 0, 0, 0, 0] }),   // 5분은 도장이 아니다
    run('2026-11-11', { activity: 'walk' }), run('2026-11-12', { runCadenceShare: 0.05 }),                  // 걸음
    run('2026-11-13'), run('2026-11-14'), run('2026-11-15'),                                                // 넷째 도장 날은 선물이 없다
    run('2026-11-16'), run('2026-11-16', { id: 'b', startedAt: '2026-11-16T19:00:00+09:00' }),              // 하루에 하나
  ];
  assert.deepEqual(giftDays(runs, { now: '2026-11-17T09:00:00+09:00' }), ['2026-11-09', '2026-11-13', '2026-11-14', '2026-11-16']);
  assert.deepEqual(giftDays([], { now: '2026-11-17T09:00:00+09:00' }), []);
});
