import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFriendsFlag, friendsCode } from '../features.js';

test('출시판은 저장된 친구 코드와 주소의 친구 옵션을 무시한다', () => {
  const dev = { petsPhase2: true };
  const store = { get: () => dev, set: () => assert.fail('출시판에서 개발용 값에 쓰면 안 된다') };
  assert.equal(applyFriendsFlag(store, '?friends=1', '', true), false);
  assert.deepEqual(dev, { petsPhase2: true });
  dev.friendsCode = true;
  assert.equal(friendsCode(store, true), false);
  assert.equal(applyFriendsFlag(store, '', '#/home?friends=0', true), false);
  assert.deepEqual(dev, { friendsCode: true, petsPhase2: true });
});

test('개발판은 주소의 친구 옵션으로 친구 코드를 켜고 끈다', () => {
  let dev = { petsPhase2: true };
  const store = { get: () => dev, set: (_, value) => { dev = value; } };
  assert.equal(friendsCode(store, false), false);
  assert.equal(applyFriendsFlag(store, '?friends=1', '', false), true);
  assert.equal(friendsCode(store, false), true);
  assert.equal(applyFriendsFlag(store, '', '#/home?friends=0', false), true);
  assert.deepEqual(dev, { petsPhase2: true, friendsCode: false });
});
