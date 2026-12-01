// 체격 먼저(2026-11-29): 처음 설정에서 체형 앞에 남성형·여성형 체격을 고르고, 그 뒤 러너 고르기는 8명만 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as character from '../../character/index.js';
import { look as LOOK } from '../../copy/look.js';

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

test('처음 설정 단계 순서: 설문 → 체격 → 체형 → 러너 고르기 → 머리색·피부·안경 → 키 → 헬스 커넥트', () => {
  const src = read('screens/onboarding.js');
  const steps = src.slice(src.indexOf('const allSteps'));   // 처음 설정(다시 만들기가 아닌 쪽)의 단계 목록
  const at = text => steps.indexOf(text);
  assert.ok(at("id: 'q-'") < at("id: 'build'"));
  assert.ok(at("id: 'build'") < at("id: 'body'"));
  assert.ok(at("id: 'body'") < at("'look-' + i, first"));
  assert.ok(at("'look-' + i, first") < at("health: true, id: 'health'"));
  // 다시 만들기(꾸미기)도 체격이 맨 앞이다
  assert.match(src, /\.\.\.earlyGroups,\s+\.\.\.groups\.map/);
});

test('체격 고르기는 미리 고르지 않고 각 체격에 두 체형을 함께 둔다(추천 표시·미리 누름 없음), 이름은 남성형·여성형', () => {
  const src = read('screens/onboarding.js');
  const fn = src.slice(src.indexOf('function buildContent'), src.indexOf('function bodyContent'));
  assert.match(src, /let buildChosen = redo \|\| savedDraft\?\.buildChosen === true/);
  assert.match(fn, /'aria-pressed': String\(buildChosen && draft\.look\.build === option\.id\)/);
  assert.doesNotMatch(fn, /rn-onboarding__rec|추천/);
  assert.match(fn, /options\.bodyType[\s\S]+stage: 1/);
  assert.match(fn, /rn-onboarding__build-pair/);
  assert.deepEqual(LOOK.buildName, { a: '남성형', b: '여성형' });
  assert.match(src, /nextBtn\.disabled = !buildChosen/);
  assert.doesNotMatch(LOOK.pickBuildHint, /뚱뚱|삐짝/);
});

test('처음 체형은 선택해야 다음으로 간다. 설문 답은 시작 능력치 프로필에 들어간다', () => {
  const src = read('screens/onboarding.js');
  assert.doesNotMatch(src, /OB\.bodyRecommended|rn-onboarding__rec|고른 답에 어울리는 체형/);
  assert.match(src, /bodyChosen \? draft\.bodyType : null/);
  assert.match(src, /next\.disabled = !bodyChosen/);
  assert.match(src, /buildProfile\(\{ answers, bodyPick: draft\.bodyType/);
});

test('꾸미기의 모습 바꾸기도 체격 → 러너 순서이고 러너는 고른 체격의 8명이다', () => {
  const src = read('screens/wardrobe.js');
  assert.match(src, /LOOK_OPTIONS = \[\['build', LOOK\.pickBuild\], \['runner'/);
  assert.match(src, /runnersOf\?\.\(character\.bodyType, build\)/);
});
