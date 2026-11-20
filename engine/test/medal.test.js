import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OFFICIAL_WINDOW_DAYS, officialEntry } from '../index.js';
import { BADGE_COLLECTION, GEAR_CAP, MEDALS, MEDAL_SLOT, badgeCollection, bestMedal, gearBonus, giftOdds, medalsFrom, rollGift } from '../index.js';

const r = (rank, course = 'river-5k') => ({ rank, course });

test('메달: 첫 시상대 → 첫 우승 → 같은 코스 1위 다섯 번에 그 코스의 주인. 한 번씩만 받는다', () => {
  assert.deepEqual(medalsFrom([]), []);
  assert.deepEqual(medalsFrom([r(5), r(4)]), []);
  const log = [r(4), r(3), r(2), r(1), r(1, 'hill-5k'), r(1), r(1), r(1), r(6), r(1), r(1)];
  const medals = medalsFrom(log);
  assert.deepEqual(medals.map((medal) => [medal.id, medal.at]), [['medal-podium', 1], ['medal-win', 3], ['medal-course-river-5k', 9]]);
  assert.ok(medals.every((medal) => medal.slot === MEDAL_SLOT));
  assert.deepEqual(medals.map((medal) => medal.bonus), [{ cardio: 0.05 }, { sprint: 0.1 }, { tempo: 0.15 }]);
  // 첫 판에 우승하면 시상대와 우승 메달을 함께 받는다
  assert.deepEqual(medalsFrom([r(1, 'hill-5k')]).map((medal) => medal.kind), ['podium', 'win']);
  assert.throws(() => medalsFrom([r(0)]), RangeError);
  assert.throws(() => medalsFrom([r(1, 'moon-5k')]), RangeError);
});

test('메달 칸에는 하나만 끼고, 값은 뒤로 갈수록 크되 칸의 최대 0.2를 넘지 않는다', () => {
  const sizes = [MEDALS.podium, MEDALS.win, ...Object.values(MEDALS.course)].map((medal) => Object.values(medal.bonus).reduce((a, b) => a + b, 0));
  assert.deepEqual(sizes, [0.05, 0.1, 0.15, 0.15, 0.15]);
  assert.ok(sizes.every((size) => size <= 0.2));
  const medals = medalsFrom([...Array(5).fill(r(1)), ...Array(5).fill(r(1, 'hill-5k'))]);
  assert.equal(bestMedal(medals).id, 'medal-course-hill-5k');                       // 같으면 나중에 얻은 것
  assert.equal(bestMedal(medals, { cardio: 40, tempo: 60, endurance: 50, sprint: 30, legs: 45 }).id, 'medal-course-river-5k');   // 내 몸에 맞는 것
  assert.equal(bestMedal([]), null);
  // 장비 계산에 그대로 들어가고, 두 개를 넣어도 상한 안에서만 더해진다
  const bonus = gearBonus([{ slot: 'shoes', bonus: { tempo: 0.4 } }, bestMedal(medals)]);
  assert.equal(bonus.sum, 0.55);
  assert.ok(bonus.sum <= GEAR_CAP.total);
});

test('배지 수집: 3·6·10개에서 한 번씩, 다음 문턱까지 남은 수를 알려 준다', () => {
  assert.deepEqual(BADGE_COLLECTION.map((tier) => tier.count), [3, 6, 10]);
  assert.deepEqual(badgeCollection(0), { reached: [], next: BADGE_COLLECTION[0], left: 3 });
  assert.deepEqual(badgeCollection(7).reached.map((tier) => tier.gift), ['badges-3', 'badges-6']);
  assert.equal(badgeCollection(7).left, 3);
  assert.deepEqual(badgeCollection(12), { reached: [...BADGE_COLLECTION], next: null, left: 0 });
  assert.throws(() => badgeCollection(-1), RangeError);
});

test('수집 선물: 장비 하나와 겉모습 하나. 3개는 우수 이상, 6·10개는 특선과 희귀 겉모습. 등급은 그대로다', () => {
  const pity = { noGear: 4, noSelect: 3, basicLooks: 2 };
  for (let i = 0; i < 300; i++) {
    const first = rollGift({ userId: 'c-' + i, kind: 'collection', key: 'badges-3', grades: { shoes: 1, top: 1, accessory: 1 }, pity });
    assert.deepEqual(first.items.map((item) => item.type), ['gear', 'look']);
    assert.notEqual(first.items[0].quality, 'plain');
    assert.equal(first.items[0].grade, 1);
    assert.equal(first.pity.noGear, 4);                                               // 달린 날 선물의 장비 보장은 건드리지 않는다
    for (const key of ['badges-6', 'badges-10']) {
      const gift = rollGift({ userId: 'c-' + i, kind: 'collection', key, pity });
      assert.equal(gift.items[0].quality, 'select');
      assert.equal(gift.items[1].rarity, 'rare');
      assert.deepEqual(gift.pity, { noGear: 4, noSelect: 0, basicLooks: 0 });
    }
  }
  assert.deepEqual(giftOdds('collection', undefined, 'badges-6').quality, { plain: 0, fine: 0, select: 1 });
  assert.deepEqual(rollGift({ userId: 'c', kind: 'collection', key: 'badges-3' }), rollGift({ userId: 'c', kind: 'collection', key: 'badges-3' }));
  assert.throws(() => rollGift({ userId: 'c', kind: 'collection', key: 'badges-4' }), RangeError);
  assert.throws(() => rollGift({ userId: 'c', kind: 'collection', key: '2026-01-05' }), RangeError);
  assert.throws(() => rollGift({ userId: 'c', kind: 'daily', key: 'badges-3' }), RangeError);
});

test('공식 판은 오늘을 넣어 최근 7일 안에 달린 사람에게 열린다. 걸음과 짧은 기록은 세지 않는다', () => {
  const run = (date, extra = {}) => ({ id: 'o-' + date, startedAt: date + 'T07:00:00+09:00', durationSec: 1500, distanceM: 3750,
    zones: [2, 20, 3, 0, 0], source: 'health', ...extra });
  const at = (date) => ({ now: date + 'T12:00:00+09:00' });
  assert.equal(OFFICIAL_WINDOW_DAYS, 7);
  assert.deepEqual(officialEntry([], at('2026-11-17')), { open: false, lastRunDay: null, openUntil: null });
  const runs = [run('2026-11-10')];
  assert.deepEqual(officialEntry(runs, at('2026-11-10')), { open: true, lastRunDay: '2026-11-10', openUntil: '2026-11-16' });
  assert.equal(officialEntry(runs, at('2026-11-16')).open, true);
  assert.equal(officialEntry(runs, at('2026-11-17')).open, false);
  assert.equal(officialEntry([...runs, run('2026-11-17')], at('2026-11-17')).open, true);          // 다시 달리면 바로 열린다
  for (const extra of [{ activity: 'walk' }, { runCadenceShare: 0 }, { recordingMethod: 'manual' }, { durationSec: 300, distanceM: 750, zones: [5, 0, 0, 0, 0] }]) {
    assert.equal(officialEntry([...runs, run('2026-11-17', extra)], at('2026-11-17')).open, false, JSON.stringify(extra));
  }
});
