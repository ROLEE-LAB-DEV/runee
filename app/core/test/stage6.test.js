// 6차 화면 묶음(2026-11-20): 메달 칸, 배지 수집 보상, 키 저장, 효과음.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import * as medals from '../medals.js';
import * as sfx from '../sfx.js';
import * as gifts from '../gifts.js';
import { makeBackup, readBackup } from '../backup.js';
import { heightScale, height as heightOptions, defaultCharacter } from '../../character/options.js';

function fakeStore(init = {}) {
  let values = structuredClone(init);
  const read = (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k]));
  return {
    get: read,
    set(k, v) { if (v === undefined) delete values[k]; else values[k] = structuredClone(v); return v; },
    keys: () => Object.keys(values),
    transaction(fn) { const draft = structuredClone(values); const r = fn({ get: (k, fb = null) => (draft[k] === undefined || draft[k] === null ? fb : structuredClone(draft[k])), set: (k, v) => { if (v === undefined) delete draft[k]; else draft[k] = structuredClone(v); return v; } }); values = draft; return r; },
  };
}
const race = (n, rank, courseId = 'river-5k') => ({ raceId: 'r' + n, endedAt: `2026-11-${String(n).padStart(2, '0')}T20:00:00+09:00`, rewardEligible: true, rank, courseId });
const base = (log, extra = {}) => ({
  character: { id: 'me', equipped: { shoes: 'shoes-1', charm: null } },
  body: engine.newBody?.() ?? {}, contestLog: log, ...extra,
});

test('1. 메달: 공식 경기 기록장에서 엔진으로 다시 센다(첫 시상대 → 첫 우승 → 코스의 주인), 연습은 세지 않는다', () => {
  const s = fakeStore(base([race(1, 3), race(2, 1), { ...race(3, 1), rewardEligible: false }, race(4, 1), race(5, 1), race(6, 1)]));
  const got = medals.earned(s, engine).map(m => m.id);
  assert.deepEqual(got, ['medal-podium', 'medal-win']);   // 연습 1승은 빼서 공식 1위가 4번(2·4·5·6) → 아직 주인 아님
  s.set('contestLog', [...s.get('contestLog'), race(7, 1)]);
  assert.ok(medals.earned(s, engine).some(m => m.id === 'medal-course-river-5k'));
  assert.equal(medals.courseWins(s)['river-5k'], 5);
});

test('2. 메달 칸: 처음에는 엔진 추천이 자동으로 끼워지고, 이용자가 바꾼 선택은 새 메달이 와도 지킨다', () => {
  const s = fakeStore(base([race(1, 3), race(2, 1)]));
  let r = medals.sync(s, engine);
  assert.equal(r.equipped, 'medal-win');                    // 값이 더 큰 첫 우승(스퍼트 +0.1)
  assert.equal(s.get('character').equipped.charm, 'medal-win');
  assert.equal(r.newMedals.length, 0, '처음 한 번은 이미 딴 메달을 본 것으로 둔다');
  // 이용자가 첫 시상대로 바꿔 낌
  s.set('character', { ...s.get('character'), equipped: { ...s.get('character').equipped, charm: 'medal-podium' } });
  r = medals.sync(s, engine);
  assert.equal(r.equipped, 'medal-podium');
  // 새 메달(코스의 주인)을 따도 고른 선택이 유지된다
  s.set('contestLog', [...s.get('contestLog'), race(3, 1), race(4, 1), race(5, 1), race(6, 1)]);
  r = medals.sync(s, engine);
  assert.equal(r.equipped, 'medal-podium');
  assert.deepEqual(r.newMedals.map(m => m.id), ['medal-course-river-5k']);
  medals.markSeen(s, r.newMedals.map(m => m.id));
  assert.equal(medals.sync(s, engine).newMedals.length, 0);
  // 칸을 비우면 비운 채로, "자동으로 끼우기"로 되돌리면 추천 메달
  s.set('character', { ...s.get('character'), equipped: { ...s.get('character').equipped, charm: null } });
  assert.equal(medals.sync(s, engine).equipped, null);
  medals.resetPick(s);
  assert.equal(medals.sync(s, engine).equipped, 'medal-course-river-5k');
  // 메달 능력치는 엔진 gearBonus에 그대로 들어간다(칸 charm)
  const item = medals.earned(s, engine).find(m => m.id === 'medal-course-river-5k');
  assert.equal(engine.gearBonus([item]).total.tempo, 0.15);
});

test('3. 배지 수집 보상: 3개째에 칭호·선물이 한 번만 들어가고 다시 열어도 또 주지 않는다. 달린 날 선물의 보장은 건드리지 않는다', () => {
  const earned = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['b' + i, { at: '2026-11-01T00:00:00Z' }]));
  const s = fakeStore({
    app: { onboarded: true }, profile: { joinedAt: '2026-10-01T00:00:00.000Z', userId: 'u1' }, gifts: { since: '2026-10-01T00:00:00.000Z', entries: [] },
    inventory: [], wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0 }, badges: { earned: earned(2), revealed: [] },
  });
  assert.equal(medals.grantCollection(s, engine).length, 0);
  s.set('badges', { earned: earned(3), revealed: [] });
  const first = medals.grantCollection(s, engine);
  assert.equal(first.length, 1);
  assert.equal(first[0].tier.title, '배지 수집가');
  assert.ok(first[0].gift && first[0].gift.kind === 'collection' && first[0].gift.key === 'badges-3');
  assert.equal(medals.grantCollection(s, engine).length, 0, '같은 단계는 다시 주지 않는다');
  assert.equal(gifts.read(s).filter(e => e.kind === 'collection').length, 1);
  assert.equal(gifts.lastPity(gifts.read(s)), null, '수집 선물은 달린 날 선물의 pity를 바꾸지 않는다');
  assert.equal(medals.collectionStatus(s, engine).title, '배지 수집가');
  // 6개: 동 테두리 + 칭호, 10개: 은 테두리
  s.set('badges', { earned: earned(10), revealed: [] });
  const more = medals.grantCollection(s, engine);
  assert.deepEqual(more.map(entry => entry.tier.count), [6, 10]);
  assert.equal(medals.collectionStatus(s, engine).frame, 'silver');
  assert.match(medals.collectionLine(more), /배지 10개를 모았어요/);
});

test('4. 키: 겉모습 전용 배율(큰 편 +5%, 작은 편 −5%), 기본은 보통, 백업에 따라간다', () => {
  assert.equal(defaultCharacter.height, 'mid');
  assert.deepEqual(heightOptions.map(o => o.id), ['tall', 'mid', 'short']);
  assert.equal(heightScale({ height: 'tall' }), 1.05);
  assert.equal(heightScale({ height: 'short' }), 0.95);
  assert.equal(heightScale({}), 1);
  const s = fakeStore({ app: { onboarded: true, storeVersion: 2 }, character: { id: 'me', name: 'a', height: 'tall' }, runs: [] });
  const backup = makeBackup(s, { now: new Date('2026-11-20T00:00:00Z') });
  assert.equal(readBackup(JSON.stringify(backup)).data.character.height, 'tall');
});

test('5. 효과음: 설정이 꺼져 있거나 기록 중이거나 첫 누름 전이면 소리를 내지 않는다', () => {
  assert.equal(sfx.play('growth', { sound: false }), false);
  assert.equal(sfx.play('growth', {}), false, '첫 누름 전(오디오가 깨어나기 전)');
  sfx.hold(true);
  assert.equal(sfx.play('medal', {}), false);
  sfx.hold(false);
  assert.ok(sfx.SOUND_KINDS.includes('gift-select') && sfx.SOUND_KINDS.includes('collection') && sfx.SOUND_KINDS.includes('medal'));
  assert.equal(sfx.giftKind('select'), 'gift-select');
  assert.equal(sfx.giftKind('fine'), 'gift-fine');
  assert.equal(sfx.giftKind('plain'), 'gift');
});
