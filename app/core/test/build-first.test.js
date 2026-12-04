// 체격 먼저(2026-11-29): 처음 설정에서 체형 앞에 남성형·여성형 체격을 고르고, 그 뒤 러너 고르기는 8명만 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as character from '../../character/index.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const read = file => readFileSync(join(APP, file), 'utf8').replace(/\r\n/g, '\n');
const HAIRS = character.options.hair.map(h => h.id);

test('체격을 고르면 러너 고르기는 시작 체형마다 8명(체격 a·b 각 8명)', () => {
  for (const bodyType of ['round', 'slim']) for (const build of ['a', 'b']) {
    const list = character.runnersOf(bodyType, build);
    assert.equal(list.length, 8, `${bodyType}/${build}`);
    assert.ok(list.every(p => p.build === build && p.bodyType === bodyType));
    assert.deepEqual(list.map(p => p.hair).sort(), [...HAIRS].sort());
  }
  assert.equal(character.runnersOf('round').length, 16);   // 체격을 안 주면 옛 동작(16명)
});

test('체격을 바꿔도 헤어는 유지되고, 체형을 바꿔도 체격·헤어가 유지된다', () => {
  for (const hair of HAIRS) {
    for (const bodyType of ['round', 'slim']) {
      const a = character.nearestPerson(bodyType, hair, 'a');
      const b = character.nearestPerson(bodyType, hair, 'b');
      assert.equal(a.hair, hair); assert.equal(a.build, 'a');
      assert.equal(b.hair, hair); assert.equal(b.build, 'b');
      assert.notEqual(a.id, b.id);
      const other = bodyType === 'round' ? 'slim' : 'round';
      const moved = character.nearestPerson(other, a.hair, a.build);
      assert.equal(moved.hair, hair); assert.equal(moved.build, 'a'); assert.equal(moved.bodyType, other);
    }
  }
});

test('같은 헤어가 그 체격에 없으면 그 체격의 가장 가까운(첫) 인물, 체격이 없는 값이어도 인물을 준다', () => {
  const odd = character.nearestPerson('round', 'mohawk', 'b');
  assert.equal(odd.build, 'b');
  assert.equal(odd.bodyType, 'round');
  assert.ok(character.nearestPerson('slim', 'bob', 'z'));
});

test('옛 저장 자료(look.build만 있고 person 없음)는 그대로 읽힌다 — 자료 옮김 없이', () => {
  for (const build of ['a', 'b']) {
    const person = character.personOf({ look: { hair: 'bob', build }, bodyType: 'round' });
    assert.equal(character.WHOLE_PEOPLE[person].build, build);
    assert.equal(character.WHOLE_PEOPLE[person].hair, 'bob');
  }
  // 저장된 look.person이 있으면 그 체격 그대로
  const saved = character.lookForPerson('f-round-bob');
  assert.equal(saved.build, 'b');
  assert.equal(character.personOf({ look: saved, bodyType: 'round' }), 'f-round-bob');
});

test('꾸미기의 모습 바꾸기도 체격 → 러너 순서이고 러너는 고른 체격의 8명이다', () => {
  const src = read('screens/wardrobe.js');
  assert.match(src, /LOOK_OPTIONS = \[\['build', LOOK\.pickBuild\], \['runner'/);
  assert.match(src, /runnersOf\?\.\(character\.bodyType, build\)/);
});
