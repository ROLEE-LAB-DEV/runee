import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { stampDates, longestWeekStreak, shareDays } from '../../core/badges.js';
import { weekStats } from '../../core/goals.js';
import { addTogether, normalize, repickLegacy, sync } from '../../core/pet.js';
import * as character from '../../character/index.js';
import { catEndImages, logCard } from '../index.js';
import { recentLevelThree, selectNotices } from '../lib/notices.js';

function memory(initial) {
  const state = structuredClone(initial);
  return { get: key => state[key], set: (key, value) => { state[key] = value; } };
}

test('목표와 배지는 각 기록의 오프셋으로 서로 다른 날과 주를 센다', () => {
  const runs = [-420, 540].map((offset, i) => ({
    id: String(i), startedAt: '2026-11-16T02:30:00Z', utcOffsetMinutes: offset,
    durationSec: 600, distanceM: 1800, applied: true,
  }));
  assert.deepEqual(stampDates(runs).map(date => date.day), ['2026-11-15', '2026-11-16']);
  for (const week of ['2026-11-09', '2026-11-16']) {
    assert.deepEqual(weekStats(runs, week), { days: 1, minutes: 10 });
  }
});

test('달성한 첫 주와 인증을 저장한 셋째 날에 즉시 새 만남을 대기열에 넣는다', () => {
  const store = memory({
    goals: { startedWeek: '2026-11-16', target: { type: 'days', n: 2 }, achieved: 0 },
    pets: { v: 2, owned: { 'pet-dog': { name: '콩이' } } },
    runs: [16, 17].map(day => ({ startedAt: '2026-11-' + day + 'T10:00:00Z', durationSec: 600, applied: true })),
  });
  const deps = { stampDates, longestWeekStreak, shareDays, earnedMedals: () => [], badgeCount: () => 0 };
  assert.equal(sync(store, engine, deps).added.length, 1);
  assert.equal(store.get('goals').achieved, 0);
  assert.equal(store.get('goals').firstMetWeek, '2026-11-16');
  store.set('certs', [16, 17, 18].map(day => ({ at: '2026-11-' + day + 'T10:00:00Z' })));
  assert.equal(sync(store, engine, deps).added.length, 1);
  assert.equal(sync(store, engine, deps).added.length, 0);
});

test('작은 새의 품종을 한 번 바꿀 때 이름과 동행 이력을 이어 간다', () => {
  const since = '2026-11-01T09:00:00+09:00';
  const store = memory({
    pets: normalize({ kind: 'pet-bird', companionSince: since, name: '보리', role: 'hill', togetherSweat: 23 }),
    character: { equipped: { pet: 'pet-dog' } },
  });
  assert.equal(repickLegacy(store, 'pet-corgi', engine, () => true), true);
  assert.equal(repickLegacy(store, 'pet-dog', engine, () => true), false);
  assert.equal(store.get('character').equipped.pet, 'pet-corgi');
  assert.deepEqual(store.get('pets').log, [{ id: 'pet-corgi', since }]);
  const { name, role, sweat } = store.get('pets').owned['pet-corgi'];
  assert.deepEqual({ name, role, sweat }, { name: '보리', role: 'hill', sweat: 23 });
});

test('심박 없이 주간 한도에 도달해도 펫의 동행 몫을 늦게 들어온 기록에 맞춰 다시 나눈다', () => {
  const at = day => `2026-11-${String(day).padStart(2, '0')}T06:00:00+09:00`;
  const run = day => ({ id: `r${day}`, startedAt: at(day), durationSec: 5400, distanceM: 13500, applied: true, source: 'health' });
  const previousWeeks = [2, 4, 6, 8, 10, 13].map(run);
  const meetingWeek = [16, 18, 19, 20, 21, 22].map(run);
  const last = meetingWeek.at(-1);
  const metAt = at(20);
  const store = memory({ runs: [...previousWeeks, ...meetingWeek], pets: {
    v: 2, active: 'pet-dog', log: [{ id: 'pet-dog', since: metAt }],
    owned: { 'pet-dog': { name: '콩이', metAt, sweat: 0 } },
  } });
  const result = engine.applyRun(null, last, [...previousWeeks, ...meetingWeek.slice(0, -1)]);
  assert.equal(result.capped.week, true);
  assert.equal(result.rewards.sweat, 0);
  const sweat = () => store.get('pets').owned['pet-dog'].sweat;
  addTogether(store, last, result.rewards.sweat, engine);
  const firstShare = sweat();
  assert.ok(firstShare > 0);
  const late = run(17);
  store.set('runs', [...store.get('runs'), late]);
  addTogether(store, late, 0, engine);
  assert.equal(sweat(), Math.round(firstShare * 6 / 7 * 100) / 100);
  const adjusted = sweat();
  addTogether(store, last, result.rewards.sweat, engine);
  assert.equal(sweat(), adjusted);
});

test('인증은 같은 날 같은 기록과 형식의 저장을 한 번만 남긴다', () => {
  const store = memory({});
  const run = { id: 'one' };
  const first = new Date('2026-11-16T12:00:00Z');
  const second = new Date('2026-11-17T12:00:00Z');
  logCard(store, run, 'GIF', first);
  logCard(store, run, 'GIF', first);
  logCard(store, run, 'GIF', second);
  assert.equal(store.get('certs').length, 2);
  assert.equal(shareDays(store.get('certs')), 2);
  assert.equal(store.get('certs')[0].utcOffsetMinutes, -first.getTimezoneOffset());
});

test('새 고양이 품종의 마중 컷과 집에서 쓰는 말티즈 낮잠 그림이 있다', async t => {
  const previousImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: class {
    set src(value) {
      this.url = new URL(value);
      access(this.url).then(() => this.onload(), () => this.onerror());
    }
  } });
  t.after(() => {
    if (previousImage) Object.defineProperty(globalThis, 'Image', previousImage);
    else delete globalThis.Image;
  });
  for (const id of ['pet-cat-cheese', 'pet-russian-blue']) {
    const cuts = await catEndImages({ character }, id);
    assert.match(cuts.sit.url.pathname, new RegExp(`${id}-adult-sit\\.webp$`));
    assert.match(cuts.rise.url.pathname, new RegExp(`${id}-adult-greet-1\\.webp$`));
    assert.match(cuts.greet.url.pathname, new RegExp(`${id}-adult-greet-2\\.webp$`));
  }
  await access(new URL(character.petNapSrc('pet-maltese')));
});

test('예전 설정을 읽고 2·3단계는 1단계 설정과 무관하게 남긴다', () => {
  const items = [1, 2, 3].map(level => ({ level, code: 'example-' + level, text: '알림 ' + level }));
  for (const prefs of [{ loadNotices: false }, { hideLevel1Notices: true }]) {
    assert.deepEqual(selectNotices(items, prefs).map(item => item.level), [3, 2]);
  }
  const app = { lastNotice: { at: '2026-11-20T00:00:00Z', items } };
  assert.equal(recentLevelThree(app, new Date('2026-11-22T00:00:00Z')).item.level, 3);
  assert.equal(recentLevelThree(app, new Date('2026-11-23T00:00:00Z')), null);
});
