// 내 인물 꾸러미 받기 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md 5번 단위 시험).
// 목록·검사값·한꺼번에 바꾸기·끊김 뒤 다시 시도·공간 부족·실패 때 옷 유지, 그리고 "저장소 주소가 비면 지금과 같다".
// 실제 외부 주소로 요청을 보내지 않는다: 가짜 저장소(메모리의 주소 → 바이트 표)와 메모리 저장 꼴(core/native-packs.js memoryStorage)을 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as packs from '../../character/packs.js';
import { packOfFile, parsePack } from '../../character/pack-files.js';
import { memoryStorage, errorKind } from '../native-packs.js';
import * as character from '../../character/index.js';

const BASE = 'https://packs.example.test/v1';
const PEOPLE = character.WHOLE_PEOPLE;
const person = Object.keys(PEOPLE)[0];
const sha = b => createHash('sha256').update(b).digest('hex');
const bytes = (seed, n = 300) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed.length * 13 + seed.charCodeAt(seed.length - 1)) % 256);

/** 가짜 저장소: 꾸러미 id → 파일 이름 목록으로 make-packs.mjs와 같은 꼴의 packs.json·files.json·그림을 만든다 */
function fakeStore(spec, { version = 'a1b2c3d4e5f6', corrupt = null } = {}) {
  const map = new Map(), index = { format: 1, packs: {} };
  for (const [id, names] of Object.entries(spec)) {
    const files = names.map(n => { const b = bytes(id + n + version); return { n, b: b.length, h: sha(b), data: b }; });
    const list = JSON.stringify({ id, v: version, files: files.map(({ n, b, h }) => ({ n, b, h })) });
    map.set(`${BASE}/${id}/${version}/files.json`, new TextEncoder().encode(list));
    for (const f of files) map.set(`${BASE}/${id}/${version}/${f.n}`, corrupt === f.n ? bytes('broken') : f.data);
    index.packs[id] = { v: version, bytes: files.reduce((s, f) => s + f.b, 0), count: files.length, list: sha(list) };
  }
  map.set(`${BASE}/packs.json`, new TextEncoder().encode(JSON.stringify(index)));
  return { map, index };
}
function fakeFetch(map, { failAfter = Infinity, onGet } = {}) {
  const calls = [];
  const fn = async url => {
    calls.push(url);
    onGet?.(url);
    if (calls.filter(u => !u.endsWith('.json')).length > failAfter) throw new TypeError('Failed to fetch');
    const body = map.get(url);
    if (!body) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, arrayBuffer: async () => body.slice().buffer };
  };
  fn.calls = calls;
  return fn;
}
const kitFiles = (p, kit) => [1, 2].flatMap(s => ['stand', 'run'].flatMap(pose => ['', '-mask', '-cloth', '-zone'].map(x => `whole/${p}-L${s}-${pose}-${kit}${x}.webp`)));
const headFiles = (p, head) => [1, 2].flatMap(s => ['stand', 'run'].map(pose => `headwear/${p}-L${s}-${pose}-${head}.webp`));
const RACE = `${person}.race`, CAP = `${person}.head-cap-black`;
const setup = (opts = {}) => {
  const store = fakeStore({ [RACE]: kitFiles(person, 'race'), [CAP]: headFiles(person, 'cap-black') }, opts);
  const fetchImpl = fakeFetch(store.map, opts);
  const storage = memoryStorage({ fetchImpl, freeBytes: opts.free ?? null });
  packs._reset({ storage, base: BASE });
  return { ...store, fetchImpl, storage };
};
const raceCh = (extra = {}) => ({ look: { person }, bodyType: PEOPLE[person].bodyType, stage: 2, outfit: 'race', ...extra });

test('저장소 주소가 비어 있으면 지금과 같다: 모든 꾸러미가 앱 안에 있는 것으로, 그림 주소도 앱 안', () => {
  packs._reset({ base: '' });
  assert.equal(packs.enabled(), false);
  assert.equal(packs.ready(RACE), true);
  assert.equal(packs.urlOfFile(`whole/${person}-L2-stand-race.webp`), null);
  const r = character.resolve(raceCh(), 'stand');
  assert.equal(r.kit, 'race');
  assert.deepEqual(r.missing, []);
  assert.match(r.src, /assets\/character\/whole\/.+-L2-stand-race\.webp$/);
  assert.deepEqual(character.missingPacks(raceCh()), []);
  assert.deepEqual(character.packsForLook(raceCh()), []);
});

test('파일 나누기: 옷 6벌·머리 소품만 인물 × 옷 꾸러미, 기본 반팔·달리기 컷·작은 그림·번호표는 늘 앱 안', () => {
  assert.equal(packOfFile('whole/f-round-bob-1-run-jacket.webp'), 'f-round-bob.jacket');
  assert.equal(packOfFile('whole/f-round-bob-5-stand-all-black-cloth.webp'), 'f-round-bob.all-black');
  assert.equal(packOfFile('whole/f-round-bob-3-run-winter-ivory-mask.webp'), 'f-round-bob.winter-ivory');
  assert.equal(packOfFile('headwear/f-round-bob-1-run-beanie-ivory.webp'), 'f-round-bob.head-beanie-ivory');
  for (const base of ['whole/f-round-bob-1-run.webp', 'whole/f-round-bob-1-run-s.webp', 'whole/f-round-bob-1-run-mask.webp',
    'whole/f-round-bob-1-stand-glasses.webp', 'whole/f-slim-long-straight-1-run-mid.webp', 'whole/f-slim-long-straight-1-run2-cloth.webp', 'whole/bib-run.webp', 'pet/pet-dog-adult-stand.webp']) {
    assert.equal(packOfFile(base), null, base);
  }
  assert.deepEqual(parsePack('f-round-bob.head-cap-black'), { person: 'f-round-bob', kind: 'head', name: 'cap-black' });
  // 실제 그림 폴더: 꾸러미가 아닌 그림에는 옷 이름이 없고, 꾸러미 그림은 모두 아는 인물의 것이다
  const dir = fileURLToPath(new URL('../../assets/character/whole/', import.meta.url));
  let packed = 0;
  for (const name of readdirSync(dir)) {
    const id = packOfFile('whole/' + name);
    if (id) { packed++; assert.ok(PEOPLE[parsePack(id).person], name); }
    else assert.doesNotMatch(name, /-(jacket|race|halfzip|winter-ivory|charcoal-sage|all-black)(-|\.)/, name);
  }
  assert.ok(packed > 3000, `꾸러미 그림 ${packed}개`);   // 2026-12-05: 새로 그린 18명은 옷·소품 그림이 아직 없어 약 3,400개
});

test('받기 전 크기: 저장소 목록(packs.json)에서 받을 꾸러미만 더한다', async () => {
  const { index } = setup();
  const size = await packs.sizeOf([RACE, CAP, RACE]);
  assert.equal(size.bytes, index.packs[RACE].bytes + index.packs[CAP].bytes);
  assert.deepEqual(size.ids.sort(), [RACE, CAP].sort());
  assert.deepEqual((await packs.sizeOf([`${person}.jacket`])).unknown, [`${person}.jacket`]);
});

test('받기 → 검사값 확인 → 한꺼번에 바꾸기: 받는 중에는 옛 모습, 다 맞은 뒤에만 새 옷 그림 주소', async () => {
  let midReady = null;
  const { storage, fetchImpl } = setup({ onGet: url => { if (url.endsWith('-L2-run-race-zone.webp')) midReady = packs.ready(RACE); } });
  assert.equal(character.resolve(raceCh(), 'stand').kit, null, '받기 전에는 레이스 킷을 그리지 않는다');
  assert.deepEqual(character.missingPacks(raceCh()), [RACE]);
  const seen = [];
  const out = await packs.install([RACE], { onProgress: p => seen.push(p) });
  assert.deepEqual(out, { ok: [RACE], failed: [] });
  assert.equal(midReady, false, '받는 도중에는 꾸러미를 쓰지 않는다(반쯤 받은 꾸러미가 보이지 않는다)');
  assert.equal(packs.ready(RACE), true);
  assert.ok(seen.at(-1).done === seen.at(-1).total && seen.at(-1).total > 0);
  const r = character.resolve(raceCh(), 'stand');
  assert.equal(r.kit, 'race');
  assert.equal(r.src, `${BASE}/${RACE}/a1b2c3d4e5f6/whole/${person}-L2-stand-race.webp`);   // 메모리 꼴은 저장소 주소를 그대로 쓴다(폰은 기기 안 주소)
  assert.ok(![...storage.files.keys()].some(k => k.startsWith('packs/.part/')), '임시 폴더가 남지 않는다');
  assert.ok((await storage.loadIndex()).packs[RACE], '받은 목록을 저장했다');
  // 요청 주소에 이용자를 알아볼 값이 없다: 저장소/꾸러미/버전/파일 이름뿐
  for (const url of fetchImpl.calls) assert.match(url, /^https:\/\/packs\.example\.test\/v1\/(packs\.json|[a-z0-9.-]+\/[a-f0-9]+\/(files\.json|(whole|headwear)\/[a-zA-Z0-9.-]+\.webp))$/);   // 그림 이름에 9단계 토막 L1~L9(대문자)
});

test('검사값이 다른 파일: 세 번 받아 보고 그 꾸러미는 쓰지 않는다(옷은 그대로)', async () => {
  const bad = `whole/${person}-L1-run-race-cloth.webp`;
  const { fetchImpl } = setup({ corrupt: bad });
  const out = await packs.install([RACE]);
  assert.deepEqual(out.ok, []);
  assert.equal(out.failed[0].reason, 'broken');
  assert.equal(packs.ready(RACE), false);
  assert.equal(fetchImpl.calls.filter(u => u.endsWith(bad)).length, 3);
  assert.equal(character.resolve(raceCh(), 'run').kit, null);
  assert.equal(packs.urlOfFile(`whole/${person}-L1-stand-race.webp`), null);
});

test('받다 끊김 → 다시 시도: 이미 확인한 파일은 건너뛰고 남은 것만 받는다(10번 끊겨도 깨진 옷 0)', async () => {
  const { map } = setup();
  const total = kitFiles(person, 'race').length;
  // 매번 2개씩만 받고 끊기는 연결로 열 번 넘게 다시 시도
  let tries = 0, out;
  do {
    const fetchImpl = fakeFetch(map, { failAfter: 2 });
    packs._state().storage.download = async (url, path) => { const res = await fetchImpl(url); if (!res.ok) throw new Error('HTTP ' + res.status); packs._state().storage.files.set(path, new Uint8Array(await res.arrayBuffer())); };
    out = await packs.install([RACE]);
    tries++;
    if (!out.ok.length) {
      assert.equal(out.failed[0].reason, 'offline');
      assert.equal(packs.ready(RACE), false, '끊긴 동안 꾸러미는 쓰지 않는다');
      assert.equal(character.resolve(raceCh(), 'stand').kit, null);
    }
  } while (!out.ok.length && tries < 20);
  assert.deepEqual(out.ok, [RACE]);
  assert.equal(tries, Math.ceil(total / 2), `${tries}번 만에 다 받았다(파일 ${total}개, 한 번에 2개)`);
  assert.equal(character.resolve(raceCh(), 'stand').kit, 'race');
});

test('남은 공간이 모자라면 받지 않고 알린다(아무것도 받지 않음)', async () => {
  const { fetchImpl } = setup({ free: 1000 });
  const out = await packs.install([RACE, CAP]);
  assert.deepEqual(out.ok, []);
  assert.ok(out.failed.every(f => f.reason === 'space'));
  assert.equal(fetchImpl.calls.filter(u => u.endsWith('.webp')).length, 0);
  assert.equal(errorKind(new Error('ENOSPC: no space left on device')), 'space');
  assert.equal(errorKind(new TypeError('Failed to fetch')), 'offline');
});

test('연결이 없으면(목록부터 못 받음) 모두 offline, 입은 옷은 그대로 그린다', async () => {
  setup({ failAfter: -1 });
  packs._state().storage.download = async () => { throw new TypeError('Failed to fetch'); };
  const out = await packs.install([RACE, CAP]);
  assert.deepEqual(out.ok, []);
  assert.ok(out.failed.length === 2 && out.failed.every(f => f.reason === 'offline'));
  // 이미 받아 둔 다른 꾸러미가 있었다면 그대로 쓴다
});

test('그림을 고친 새 판: 새 판을 다 받은 뒤 바꾸고 옛 판 폴더는 지운다', async () => {
  const { storage } = setup();
  await packs.install([RACE]);
  const v2 = fakeStore({ [RACE]: kitFiles(person, 'race') }, { version: 'ffff00001111' });
  storage.download = async (url, path) => { const res = await fakeFetch(v2.map)(url); if (!res.ok) throw new Error('HTTP ' + res.status); storage.files.set(path, new Uint8Array(await res.arrayBuffer())); };
  const out = await packs.install([RACE]);
  assert.deepEqual(out.ok, [RACE]);
  assert.match(character.resolve(raceCh(), 'stand').src, /ffff00001111/);
  assert.ok(![...storage.files.keys()].some(k => k.includes('@a1b2c3d4e5f6')), '옛 판 폴더를 지웠다');
});

test('앱을 다시 열면 받은 목록을 기기에서 읽는다(통신 없음). 파일 목록이 사라진 꾸러미는 빼고 "받아야 보여요"로', async () => {
  const { storage } = setup();
  await packs.install([RACE, CAP]);
  const saved = await storage.loadIndex();
  // 앱을 새로 연 것처럼: 상태를 비우고 같은 저장 꼴로 init. 이번에는 연결이 없다
  storage.download = async () => { throw new TypeError('Failed to fetch'); };
  await storage.remove(saved.packs[CAP].dir + '/files.json');
  packs._reset({ storage, base: BASE });
  await packs.init();
  assert.equal(packs.ready(RACE), true, '연결 없이도 받은 옷은 보인다');
  assert.equal(packs.ready(CAP), false);
  const r = character.resolve(raceCh({ head: 'cap-black' }), 'stand');
  assert.equal(r.kit, 'race');
  assert.equal(r.head, null);
  assert.deepEqual(r.missing, [CAP]);
});

test('헤어를 바꿀 때 필요한 꾸러미: 입은 옷은 새 러너 몫으로, 가진 옷들도 함께 물을 수 있다. prune은 고른 러너 밖을 지운다', async () => {
  const other = Object.keys(PEOPLE).find(id => id !== person && PEOPLE[id].extras !== false);
  setup();
  await packs.install([RACE]);
  assert.deepEqual(character.missingPacks(raceCh(), { person: other }), [`${other}.race`]);
  assert.deepEqual(character.missingPacks(raceCh({ head: 'cap-black' }), { person: other, outfits: ['jacket', 'basic', 'river-mint'], heads: ['beanie-ivory'] }).sort(),
    [`${other}.race`, `${other}.jacket`, `${other}.head-cap-black`, `${other}.head-beanie-ivory`].sort());
  const gone = await packs.prune([other]);
  assert.deepEqual(gone, [RACE]);
  assert.equal(packs.ready(RACE), false);
});

test('figureSrc(그림 주소를 바로 쓰는 곳)도 안 받은 옷은 기본 반팔 주소를 준다', () => {
  setup();
  assert.doesNotMatch(character.figureSrc(raceCh(), 'stand'), /-race/);
  packs._reset({ base: '' });
  assert.match(character.figureSrc(raceCh(), 'stand'), /-race\.webp$/);
});

test('한 꾸러미의 그림은 여러 장을 함께 받되 6장을 넘지 않고, 함께 받다 하나가 틀려도 옷은 안 바뀐다 (2026-11-29 실기기 39초)', async () => {
  const store = fakeStore({ [RACE]: kitFiles(person, 'race') });
  let now = 0, peak = 0;
  const slow = async url => {
    const body = store.map.get(url);
    if (!url.endsWith('.json')) { now++; peak = Math.max(peak, now); await new Promise(r => setTimeout(r, 5)); now--; }
    return body ? { ok: true, status: 200, arrayBuffer: async () => body.slice().buffer } : { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  packs._reset({ storage: memoryStorage({ fetchImpl: slow }), base: BASE });
  const r = await packs.install([RACE]);
  assert.deepEqual(r.ok, [RACE]);
  assert.ok(peak > 1 && peak <= 6, `함께 받은 수 ${peak}`);
  assert.equal(packs.ready(RACE), true);

  const bad = setup({ corrupt: kitFiles(person, 'race')[9] });
  const r2 = await packs.install([RACE]);
  assert.equal(r2.failed[0]?.reason, 'broken');
  assert.equal(packs.ready(RACE), false);
  assert.ok(![...bad.storage.files.keys()].some(k => k.startsWith(`packs/${RACE}@`)), '반쯤 받은 꾸러미가 제 이름으로 놓이지 않는다');
});

// 2026-12-05 밤: 새 18명의 옷 6벌·머리 소품 3종·달리기 컷을 모두 넣었다. 옷·소품·컷은 kitsOf·extrasOf·cutsOf로 따로 본다
test('새 러너(체격별 머리 8종으로 생긴 인물)는 옷·머리 소품 꾸러미를 모두 받고, 받기 전에는 기본 반팔·소품 없이 그린다', async () => {
  const fresh = 'round-dandy';
  setup();
  assert.ok(PEOPLE[fresh]);
  assert.equal(character.kitsOf(fresh), true);
  assert.equal(character.extrasOf(fresh), true);
  assert.equal(character.cutsOf(fresh), true);
  assert.equal(character.cutsOf(person), true);
  const want = character.missingPacks(raceCh({ head: 'cap-black' }), { person: fresh, outfits: ['jacket', 'all-black'], heads: ['beanie-ivory'] });
  assert.deepEqual(want.sort(), [`${fresh}.race`, `${fresh}.jacket`, `${fresh}.all-black`, `${fresh}.head-cap-black`, `${fresh}.head-beanie-ivory`].sort());
  const ch = { ...raceCh({ head: 'cap-black' }), look: { person: fresh }, bodyType: PEOPLE[fresh].bodyType };
  const r = character.resolve(ch, 'stand');
  assert.equal(r.head, null);
  assert.equal(r.kit, null); assert.deepEqual(r.missing.sort(), [`${fresh}.race`, `${fresh}.head-cap-black`].sort());   // 받기 전에는 기본 반팔·소품 없이
  assert.match(r.src, new RegExp(`/whole/${fresh}-L2-stand\.webp$`));
});
