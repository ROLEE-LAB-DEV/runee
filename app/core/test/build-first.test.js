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
// 2026-12-05: 체격마다 그 체격의 머리 8종(체격 a = sex 'm', b = sex 'f')
const HAIRS_OF = build => character.options.hair.filter(h => h.sex === character.options.hairSexOfBuild[build]).map(h => h.id);

test('체격을 고르면 러너 고르기는 시작 체형마다 8명(체격 a·b 각 8명)', () => {
  for (const bodyType of ['round', 'slim']) for (const build of ['a', 'b']) {
    const list = character.runnersOf(bodyType, build);
    assert.equal(list.length, 8, `${bodyType}/${build}`);
    assert.ok(list.every(p => p.build === build && p.bodyType === bodyType));
    assert.deepEqual(list.map(p => p.hair).sort(), [...HAIRS_OF(build)].sort());
  }
  assert.equal(character.runnersOf('round').length, 16);   // 체격을 안 주면 옛 동작(16명)
});

test('체격을 바꾸면 같은 자리의 짝 머리로 옮기고, 체형을 바꿔도 체격·헤어가 유지된다', () => {
  for (const build of ['a', 'b']) for (const hair of HAIRS_OF(build)) {
    for (const bodyType of ['round', 'slim']) {
      const here = character.nearestPerson(bodyType, hair, build);
      assert.equal(here.hair, hair); assert.equal(here.build, build);
      const otherBuild = build === 'a' ? 'b' : 'a';
      const there = character.nearestPerson(bodyType, hair, otherBuild);   // 그 체격에는 이 머리가 없다 → 짝 머리
      assert.equal(there.build, otherBuild);
      assert.ok(HAIRS_OF(otherBuild).includes(there.hair), there.hair);
      assert.equal(character.nearestPerson(bodyType, there.hair, build).hair, hair);   // 되돌리면 처음 머리
      const other = bodyType === 'round' ? 'slim' : 'round';
      const moved = character.nearestPerson(other, hair, build);
      assert.equal(moved.hair, hair); assert.equal(moved.build, build); assert.equal(moved.bodyType, other);
    }
  }
  // 같은 체격 8명은 머리가 모두 다르고, 짝은 겹치지 않는다
  for (const bodyType of ['round', 'slim']) {
    const pairs = HAIRS_OF('a').map(h => character.nearestPerson(bodyType, h, 'b').hair);
    assert.equal(new Set(pairs).size, 8);
  }
});

test('같은 헤어가 그 체격에 없으면 그 체격의 가장 가까운(첫) 인물, 체격이 없는 값이어도 인물을 준다', () => {
  const odd = character.nearestPerson('round', 'mohawk', 'b');
  assert.equal(odd.build, 'b');
  assert.equal(odd.bodyType, 'round');
  assert.ok(character.nearestPerson('slim', 'bob', 'z'));
});

test('옛 저장 자료(look.build만 있고 person 없음)는 그대로 읽힌다 — 그 체격에 없는 머리는 짝 머리로', () => {
  const a = character.personOf({ look: { hair: 'bob', build: 'a' }, bodyType: 'round' });
  assert.equal(character.WHOLE_PEOPLE[a].build, 'a');
  assert.equal(character.WHOLE_PEOPLE[a].hair, 'dandy');   // 남성형 단발 자리 → 내린 머리
  const b = character.personOf({ look: { hair: 'bob', build: 'b' }, bodyType: 'round' });
  assert.equal(character.WHOLE_PEOPLE[b].build, 'b');
  assert.equal(character.WHOLE_PEOPLE[b].hair, 'bob');
  // 저장된 look.person이 있으면 그 체격 그대로
  const saved = character.lookForPerson('f-round-bob');
  assert.equal(saved.build, 'b');
  assert.equal(character.personOf({ look: saved, bodyType: 'round' }), 'f-round-bob');
});

test('없어진 16명(체격에 안 맞는 머리)을 저장한 옛 자료는 자리를 이어받은 새 인물로 그린다', () => {
  const moved = {
    'round-ponytail': 'round-half-bun', 'slim-bob': 'slim-dandy', 'round-long-straight': 'round-as-perm', 'slim-wavy-short': 'slim-two-block',
    'f-round-short-up': 'f-round-top-bun', 'f-slim-side-part': 'f-slim-braid', 'f-round-short-curly': 'f-round-hippie-perm', 'f-slim-buzz': 'f-slim-pixie',
  };
  for (const [old, now] of Object.entries(moved)) {
    assert.equal(character.WHOLE_PEOPLE[old], undefined, old);
    const [, bodyType] = old.match(/(round|slim)/);
    assert.equal(character.personOf({ look: { person: old, hair: 'x', build: old.startsWith('f-') ? 'b' : 'a' }, bodyType }), now, old);
    const p = character.WHOLE_PEOPLE[now];
    // 2026-12-05 밤: 옷 6벌·머리 소품·달리기 컷을 모두 넣어 그림 차례 표시가 하나도 없다
    assert.ok(p.kits !== false && p.extras !== false && p.cuts !== false, now);
    assert.equal(character.kitsOf(now), true, now); assert.equal(character.extrasOf(now), true, now); assert.equal(character.cutsOf(now), true, now);
  }
  // 체격에 안 맞는 머리는 어느 인물에도 없다
  for (const p of Object.values(character.WHOLE_PEOPLE)) {
    assert.ok(HAIRS_OF(p.build).includes(p.hair), `${p.build} ${p.hair}`);
  }
});

test('꾸미기의 모습 바꾸기도 체격 → 러너 순서이고 러너는 고른 체격의 8명이다', () => {
  const src = read('screens/wardrobe.js');
  assert.match(src, /LOOK_OPTIONS = \[\['build', LOOK\.pickBuild\], \['runner'/);
  assert.match(src, /runnersOf\?\.\(character\.bodyType, build\)/);
});
