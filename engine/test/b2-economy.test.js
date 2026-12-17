import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BATTLE_SWEAT, battle, battleReward, COURSES, expectedTime, gearBonus, gearTimeDelta,
  makeOpponents, STAT_KEYS, VERSION } from '../index.js';
import { reconcileBattleRewards, recordBattle } from '../../app/game/lib/data.js';

const course = COURSES[0];
const stats = Object.fromEntries(STAT_KEYS.map((key) => [key, 50]));
const shoes = { id: 'shoes-1', slot: 'shoes', bonus: { tempo: 0.5 } };
const player = { id: 'me', name: '내 러너', stats, strategy: 'even', gear: [shoes], isMe: true };
const rival = { id: 'rival', name: '상대', stats, strategy: 'even' };

// 2026-12-12 경제 정리 1차: 순위 차등·셋째 판 보너스를 없애고 그 주 첫 공식 세 판에 5씩(주 15), 최근 7일 달린 날이 있을 때만
test('대결 땀방울: 순위와 상관없이 그 주 첫 공식 세 판에 5씩, 넷째 판부터 0, 연습은 0', () => {
  assert.equal(VERSION, 'runee-engine/3.5');
  assert.deepEqual(BATTLE_SWEAT, { perBattle: 5, perWeek: 3 });
  const result = { course, places: Array.from({ length: 8 }, (_, i) => ({ id: String(i), rank: i + 1 })) };
  for (let i = 0; i < 8; i++) {
    for (const weekPaid of [0, 1, 2, 3, 7]) {
      for (const todayCount of [0, 1, 2, 3]) {
        const reward = battleReward({ result, meId: String(i), todayCount, weekPaid, ranRecently: true });
        const official = todayCount < 3;
        assert.equal(reward.official, official);
        assert.equal(reward.sweat, official && weekPaid < 3 ? 5 : 0);
        assert.deepEqual(reward.items, []);
        assert.deepEqual(reward.bonus, {});
        assert.deepEqual(reward.breakdown, { weekly: reward.sweat });
        assert.equal(reward.sweatNote, !official ? null : weekPaid < 3 ? 'paid' : 'week-done');
        assert.equal(reward.weekPaid, weekPaid + (reward.sweat ? 1 : 0));
      }
    }
  }
});

test('대결 땀방울: 최근 7일 안에 달린 날이 없으면 공식 판은 그대로 열리고 칭호·기념도 주지만 땀방울만 0', () => {
  const result = { course, places: [{ id: player.id, rank: 1 }, { id: rival.id, rank: 2 }] };
  const rested = battleReward({ result, meId: player.id, todayCount: 0, weekPaid: 0, ranRecently: false });
  assert.equal(rested.official, true);
  assert.equal(rested.sweat, 0);
  assert.equal(rested.sweatNote, 'rest');
  assert.equal(rested.title, '첫 우승');
  assert.equal(rested.keepsake.id, 'medal-win');
  assert.throws(() => battleReward({ result, meId: player.id, todayCount: 0, weekPaid: -1 }), RangeError);
  assert.throws(() => battleReward({ result, meId: player.id, todayCount: 0, ranRecently: 'yes' }), RangeError);
  // 주 2회 러너가 한 주에 공식 대결을 몇 판 하든 대결 땀방울은 15를 넘지 않는다
  let paid = 0, total = 0;
  for (let n = 0; n < 9; n++) {
    const reward = battleReward({ result, meId: player.id, todayCount: n % 3, weekPaid: paid, ranRecently: true });
    paid = reward.weekPaid; total += reward.sweat;
  }
  assert.equal(total, 15);
});

test('B2 commemorative medals accompany the original milestone titles', () => {
  const result = { course, places: [{ id: player.id, rank: 1 }] };
  const reward = (history, todayCount = 1) => battleReward({ result, meId: player.id, history, todayCount });
  assert.deepEqual(reward([{ ...result, official: false }]).keepsake, {
    id: 'medal-win', name: '첫 우승 기념 훈장', slot: 'medal', bonus: {}, keepsake: true,
  });
  assert.equal(reward([result]).keepsake, null);
  assert.equal(reward([], 3).keepsake, null);
  const fifth = reward(Array(4).fill(result));
  assert.equal(fifth.title, course.name + '의 주인');
  assert.deepEqual(fifth.keepsake, { id: 'keepsake-course-' + course.id,
    name: fifth.title + ' 기념 훈장', slot: 'medal', bonus: {}, keepsake: true });
  assert.equal(reward(Array(5).fill(result)).keepsake, null);
});

test('the gear comparison reruns the same race without changing the real places', (t) => {
  const input = { entrants: [player, rival], course, seed: 9 };
  const actual = battle(input);
  const bare = battle({ ...input, entrants: [{ ...player, gear: [] }, rival] });
  const hiddenPerspective = battle({ ...input, entrants: [{ ...player, isMe: false }, rival] });
  const me = actual.places.find(({ id }) => id === player.id);
  const { rank, timeSec } = bare.places.find(({ id }) => id === player.id);
  assert.deepEqual(actual.places, hiddenPerspective.places);
  assert.deepEqual(actual.withoutGear, { rank, timeSec, gapSec: timeSec - me.timeSec });
  assert.equal(bare.withoutGear, null);
  assert.equal(hiddenPerspective.withoutGear, null);
  t.diagnostic(`actual #${me.rank} ${me.timeSec.toFixed(3)} s; bare #${rank} ${timeSec.toFixed(3)} s; gap ${actual.withoutGear.gapSec.toFixed(3)} s`);
});

test('gear time deltas recompute capped gear after each item removal', (t) => {
  const items = [shoes, { id: 'top-1', slot: 'top', bonus: { tempo: 0.4 } },
    { id: 'tattoo-bolt', slot: 'tattoo', bonus: { tempo: 0.4 } }, null];
  const withGear = expectedTime(stats, gearBonus(items).total, course);
  const actual = gearTimeDelta(stats, items, course);
  assert.equal(actual.seconds, withGear - expectedTime(stats, undefined, course));
  assert.ok(actual.seconds < 0);
  assert.deepEqual(actual.perItem, items.slice(0, 3).map(({ id, slot }, i) => ({
    id, slot, seconds: expectedTime(stats, gearBonus(items.filter((_, j) => j !== i)).total, course) - withGear,
  })));
  assert.deepEqual(gearTimeDelta(stats, [], course), { seconds: 0, perItem: [] });
  t.diagnostic(`total ${actual.seconds.toFixed(3)} s; removals ${actual.perItem.map(({ seconds }) => seconds.toFixed(3)).join(', ')} s`);
});

test('seeded practice gear follows the B2 slot shapes and stays within the player band', (t) => {
  const caps = { shoes: 0.5, top: 0.4, accessory: 0.3, medal: 0.2, tattoo: 0.2, charm: 0.2, pet: 0.2 };
  const allowed = { shoes: ['tempo', 'sprint', 'legs'], top: ['endurance', 'tempo'], accessory: ['cardio'] };
  const strong = [{ slot: 'shoes', bonus: { legs: 1, cardio: 0.9 } }];
  for (const [gear, low, high] of [[[], 0, 0.3], [strong, 1.6, 2]]) {
    const samples = [];
    for (let seed = 0; seed < 20; seed++) {
      const input = { me: { ...player, gear }, course, seed, count: 8 };
      const opponents = makeOpponents(input);
      assert.deepEqual(opponents, makeOpponents(input));
      for (const bot of opponents) {
        const bonus = gearBonus(bot.gear);
        assert.ok(bonus.sum >= low && bonus.sum <= high, String(bonus.sum));
        assert.deepEqual(bonus.cut, {});
        assert.deepEqual(bot.gear.map(({ slot }) => slot), Object.keys(caps).slice(0, bot.gear.length));
        samples.push(bonus.sum);
        bot.gear.forEach((item, i) => {
          const entries = Object.entries(item.bonus);
          assert.equal(entries.length, 1);
          const [key, value] = entries[0];
          assert.ok((allowed[item.slot] ?? STAT_KEYS).includes(key));
          assert.ok(value > 0 && value <= caps[item.slot]);
          if (i < bot.gear.length - 1) assert.equal(value, caps[item.slot]);
        });
      }
    }
    t.diagnostic(`allowed ${low}–${high}: sampled ${Math.min(...samples).toFixed(4)}–${Math.max(...samples).toFixed(4)}`);
  }
});

test('a saved official battle is recovered once after a failed wallet write', () => {
  const wallet = { sweat: 20, sweatRun: 15, sweatBattle: 5, battleSweat: 2, materials: { sole: 1 },
    appliedRewardIds: Array.from({ length: 300 }, (_, i) => String(i)) };
  const storage = new Map([['wallet', structuredClone(wallet)]]);
  const writes = [];
  let fail = true;
  const store = {
    get: (key) => structuredClone(storage.get(key)),
    set(key, value) {
      writes.push(key);
      if (key === 'wallet' && fail) throw new Error('interrupted');
      storage.set(key, structuredClone(value));
    },
  };
  const entrants = [player, rival];
  const result = battle({ entrants, course, seed: 9 });
  const rewards = battleReward({ result, meId: player.id, todayCount: 2 });
  const at = '2026-11-18T16:00:00Z';
  const input = { store, engine: { VERSION, gearBonus }, draft: { me: player, entrants, seed: 9 },
    result, rewards, history: [], at, contestId: 'daily', strategy: player.strategy, todayCount: 2 };
  assert.throws(() => recordBattle(input), /interrupted/);
  assert.deepEqual(writes, ['battles', 'wallet']);
  assert.deepEqual(store.get('wallet'), wallet);
  const [saved] = store.get('battles');
  const rewardId = JSON.stringify(['2026-11-19', 3, player.id]);
  assert.equal(saved.rewardId, rewardId);
  assert.deepEqual(saved.rewards, rewards);
  assert.deepEqual(saved.withoutGear, result.withoutGear);
  fail = false;
  reconcileBattleRewards(store);
  reconcileBattleRewards(store);
  recordBattle({ ...input, history: [saved] });
  assert.equal(writes.filter((key) => key === 'wallet').length, 2);
  assert.deepEqual(store.get('wallet'), { ...wallet, runSweatEarned: wallet.sweatRun,
    sweat: wallet.sweat + rewards.sweat, sweatBattle: wallet.sweatBattle + rewards.sweat,
    battleSweat: wallet.battleSweat + rewards.sweat,
    appliedRewardIds: [...wallet.appliedRewardIds.slice(1), rewardId],
  });
});
