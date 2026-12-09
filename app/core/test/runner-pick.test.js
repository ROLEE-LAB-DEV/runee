// 방향 점검 고침(2026-11-23): 러너 고르기·look.person·그림 주소 한 함수·선글라스·옛 조립 그림 정리·내 모습 고정·이름
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as character from '../../character/index.js';
import { assetUrl } from '../../character/asset-url.js';
import { shownCharacter } from '../appearance.js';
import { artToken } from '../../character/stage-art.js';
import { ITEMS } from '../catalog.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const PEOPLE = character.WHOLE_PEOPLE;

function memory(seed = {}) {
  const data = new Map(Object.entries(seed));
  return { get: (key, fallback = null) => (data.has(key) ? structuredClone(data.get(key)) : fallback), has: key => data.has(key), set: (key, value) => data.set(key, value) };
}

test('러너 고르기: 시작 체형마다 16명, 모두 합쳐 32명이고 id가 겹치지 않는다', () => {
  const round = character.runnersOf('round'), slim = character.runnersOf('slim');
  assert.equal(round.length, 16);
  assert.equal(slim.length, 16);
  assert.equal(new Set([...round, ...slim].map(p => p.id)).size, 32);
  assert.equal(Object.keys(PEOPLE).length, 32);
});

test('인물 찾기: look.person이 먼저, 없으면 속성(옛 저장 자료), 모르는 헤어도 그림이 있는 인물로 간다', () => {
  const old = { look: { hair: 'bob', build: 'b' }, bodyType: 'slim' };   // person 없는 옛 자료
  assert.equal(character.personOf(old), 'f-slim-bob');
  assert.equal(character.personOf({ ...old, look: { ...old.look, person: 'round-buzz' } }), 'round-buzz');   // 저장된 인물이 먼저
  assert.equal(character.personOf({ ...old, look: { ...old.look, person: '없는-인물' } }), 'f-slim-bob');       // 모르는 id는 속성으로
  const odd = character.personOf({ look: { hair: 'mohawk', build: 'b' }, bodyType: 'round' });
  assert.ok(PEOPLE[odd], '알 수 없는 헤어도 null이 아니다');
  assert.equal(PEOPLE[odd].bodyType, 'round');
  assert.equal(PEOPLE[odd].build, 'b');
  assert.ok(PEOPLE[character.personOf({})]);
});

test('lookForPerson: 골랐을 때 person과 옛 속성(헤어·몸 모양·얼굴·수염)을 함께 적고 머리색·피부·안경은 건드리지 않는다', () => {
  const picked = character.lookForPerson('round-side-part');
  assert.equal(picked.person, 'round-side-part');
  assert.equal(picked.hair, 'side-part');
  assert.equal(picked.build, 'a');
  assert.equal(character.lookForPerson('없는-인물'), null);
  for (const key of ['hairColor', 'skin', 'eyewear']) assert.ok(!(key in picked));
  // 고른 look으로 다시 찾으면 같은 인물
  assert.equal(character.personOf({ look: picked, bodyType: 'round' }), 'round-side-part');
});

test('그림 파일: 모든 인물의 1~9단계 서기·달리기 큰 그림·작은 그림이 앱 안에 있다(옛 저장 캐릭터가 깨지지 않는다)', () => {
  const missing = [];
  for (const person of Object.keys(PEOPLE)) for (let stage = 1; stage <= 9; stage++) for (const pose of ['stand', 'run']) for (const small of [false, true]) {
    const url = new URL(character.resolve({ look: { person }, bodyType: PEOPLE[person].bodyType, stage }, pose).src);
    const file = small ? fileURLToPath(url).replace('.webp', '-s.webp') : fileURLToPath(url);
    if (!existsSync(file)) missing.push(file);
  }
  assert.deepEqual(missing, []);
});

test('그림 주소는 한 함수(assetUrl)에서 나오고 인물 묶음은 기본 묶음이다', () => {
  const url = assetUrl('whole/m-L1-stand.webp');
  assert.ok(url.endsWith('/assets/character/whole/m-L1-stand.webp'));
  assert.equal(assetUrl('whole/m-L1-stand.webp', 'base'), url);
  assert.equal(assetUrl('whole/m-L1-stand.webp', '없는-묶음'), url);   // 모르는 묶음은 기본 묶음으로
  assert.equal(character.figureSrc({ look: { person: 'm' }, bodyType: 'round', stage: 1 }, 'stand'), url);
  assert.ok(character.petImageSrc('pet-dog', { pose: 'stand' }).includes('/assets/character/pet/'));
});

test('선글라스를 껴도 안경은 그대로 그려진다(안경 덧그림이 있는 그림에서)', () => {
  const base = { look: { person: 'm', eyewear: 'glasses' }, bodyType: 'round', stage: 1, equipped: {} };
  const plain = character.resolve(base, 'stand');
  assert.equal(plain.glasses, true);
  const sun = character.resolve({ ...base, equipped: { accessory: 'acc-sunglasses' } }, 'stand');
  assert.equal(sun.glasses, true);
  assert.equal(character.resolve({ ...base, look: { ...base.look, eyewear: null }, equipped: { accessory: 'acc-sunglasses' } }, 'stand').glasses, false);
});

test('내 모습 고정 2~9단계: 고른 단계의 그림이 되고, 고정이 없으면 실제 단계', () => {
  const ch = { look: { person: 'm' }, bodyType: 'round', stage: 9, equipped: {}, bodyChangeVisible: false };
  for (const lock of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const shown = shownCharacter(memory({ appearance: { lockStage: lock } }), ch);
    assert.equal(shown.stage, lock);
    const token = artToken(lock);   // 9단계 그림이 오기 전에는 가장 닮은 옛 그림
    assert.ok(character.resolve(shown, 'stand').id.endsWith(`-${token}-stand`));
    assert.ok(character.resolve(shown, 'run').id.endsWith(`-${token}-run`));
  }
  assert.equal(shownCharacter(memory({}), { ...ch, bodyChangeVisible: true }).stage, 9);
});

test('내 모습 고정이 닿는 화면: 인증 러너·대기 러너·대결·성장 화면 모두 shownCharacter를 거친다', () => {
  const read = file => readFileSync(join(APP, file), 'utf8');
  assert.match(read('run/index.js'), /function runnerLook[\s\S]*?ctx\.shownCharacter/);
  assert.match(read('run/index.js'), /async function waitingRunner[\s\S]*?ctx\.shownCharacter/);
  assert.match(read('game/lib/data.js'), /ctx\.shownCharacter\(actualLook\)/);
  assert.match(read('run/lib/growth-moment.js'), /ctx\.shownCharacter/);
  assert.match(read('screens/home.js'), /ctx\.shownCharacter\(character\)/);
  assert.match(read('screens/wardrobe.js'), /ctx\.shownCharacter\(/);
});

test('이름: 반팔·반바지인 옷에 "겨울"을 쓰지 않는다', () => {
  const winter = ITEMS.find(item => item.id === 'outfit-winter');
  assert.ok(winter);
  assert.ok(!winter.name.includes('겨울'));
  assert.equal(winter.name, '밤길 배색 러닝복');
});

test('옛 조립 그림(head·body·full·preset)과 조립 코드가 앱에 없고 어느 코드도 가리키지 않는다', () => {
  for (const dir of ['head', 'body', 'full', 'preset']) assert.equal(existsSync(join(APP, 'assets/character', dir)), false, dir);
  for (const file of ['assemble.js', 'full.js', 'parts.js', 'parts.json']) assert.equal(existsSync(join(APP, 'character', file)), false, file);
  const stale = [];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (name === 'node_modules' || name === 'assets') continue;
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.(js|html|css)$/.test(name) || name.endsWith('.test.js')) continue;
      const text = readFileSync(path, 'utf8');
      if (/character\/(head|body|full|preset)\/|assemble\.js|from '\.\/parts\.js'/.test(text)) stale.push(path.slice(APP.length));
    }
  };
  walk(APP);
  assert.deepEqual(stale, []);
});

test('머리 그림(headImage)은 전신 그림을 잘라 쓴다 — 옛 머리 조립 함수를 부르지 않는다', () => {
  assert.equal(typeof character.headImage, 'function');
  const source = readFileSync(join(APP, 'character/index.js'), 'utf8');
  assert.doesNotMatch(source, /headCanvas|assemble\(/);
});
