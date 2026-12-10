// 몸 꾸러미 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md): 기본 반팔 L4~L9를 인물마다 파일 하나로 묶어 앱 밖에서 받는다.
// 파일 꼴(body-pack.js), 파일 나누기 규칙, 받기·검사·풀기, 못 받았을 때 "가장 가까운 아래 단계(L3)"로 그리기, 몸 꾸러미를 안 쓰는 판은 지금과 같다.
// 실제 외부 주소로 요청을 보내지 않는다(가짜 저장소 + 메모리 저장 꼴).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as packs from '../../character/packs.js';
import { packOfFile, parsePack, bodyPackId, safePackId, BODY_FIRST_STAGE } from '../../character/pack-files.js';
import { encodeBody, decodeBody, BODY_FILE, BODY_MAGIC } from '../../character/body-pack.js';
import { memoryStorage } from '../native-packs.js';
import * as character from '../../character/index.js';
import { wholeId } from '../../character/whole.js';

const BASE = 'https://packs.example.test/v1';
const PEOPLE = character.WHOLE_PEOPLE;
const person = Object.keys(PEOPLE)[0];
const other = Object.keys(PEOPLE)[1];
const sha = b => createHash('sha256').update(b).digest('hex');
const bytes = (seed, n = 300) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + String(seed).length * 13 + String(seed).charCodeAt(String(seed).length - 1)) % 256);

const bodyNames = p => [4, 5, 6, 7, 8, 9].flatMap(s => ['stand', 'run', 'run-mid', 'run2'].flatMap(pose => ['', '-s', '-mask', '-cloth', '-zone', '-glasses'].map(x => `whole/${p}-L${s}-${pose}${x}.webp`)));
/** 가짜 저장소: 인물별 몸 꾸러미(make-packs.mjs와 같은 꼴)와 packs.json */
function fakeStore(people, { version = 'b0d1e2f3a4c5', corrupt = null, truncate = false } = {}) {
  const map = new Map(), index = { format: 1, packs: {} };
  for (const p of people) {
    const id = bodyPackId(p);
    const files = bodyNames(p).map(n => { const b = bytes(id + n + version); return { n, h: sha(b), bytes: b }; });
    let buf = encodeBody(id, version, files);
    index.packs[id] = { v: version, bytes: buf.length, count: files.length, list: sha(buf), format: 'body' };
    if (corrupt) { buf = buf.slice(); buf[buf.length - 5] ^= 0xff; }   // 검사값이 틀린 파일
    if (truncate) buf = buf.slice(0, buf.length - 50);
    map.set(`${BASE}/${id}/${version}/${BODY_FILE}`, buf);
  }
  map.set(`${BASE}/packs.json`, new TextEncoder().encode(JSON.stringify(index)));
  return { map, index };
}
function fakeFetch(map, { offline = false } = {}) {
  const calls = [];
  const fn = async url => {
    calls.push(url);
    if (offline) throw new TypeError('Failed to fetch');
    const body = map.get(url);
    if (!body) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, arrayBuffer: async () => body.slice().buffer };
  };
  fn.calls = calls;
  return fn;
}
const setup = (people = [person], opts = {}) => {
  const store = fakeStore(people, opts);
  const fetchImpl = fakeFetch(store.map, opts);
  const storage = memoryStorage({ fetchImpl });
  packs._reset({ storage, base: BASE });
  globalThis.RUNEE_BODY_PACKED = opts.packed ?? true;
  return { ...store, fetchImpl, storage };
};
const ch = (stage, p = person, extra = {}) => ({ look: { person: p }, bodyType: PEOPLE[p].bodyType, stage, outfit: 'basic', ...extra });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test.afterEach(() => { packs._reset({ base: '' }); globalThis.RUNEE_BODY_PACKED = undefined; });

test('파일 꼴: 묶고 풀면 그대로, 머리·크기·검사값이 틀리면 거절', () => {
  const files = ['a', 'bb', 'ccc'].map((s, i) => { const b = bytes(s, 10 + i * 5); return { n: `whole/x-L4-stand${i ? '-s' : ''}.webp`, h: sha(b), bytes: b }; });
  const buf = encodeBody('x.body', 'abcdef123456', files);
  assert.equal(new TextDecoder().decode(buf.subarray(0, 8)), BODY_MAGIC);
  const head = decodeBody(buf);
  assert.equal(head.id, 'x.body');
  assert.equal(head.v, 'abcdef123456');
  assert.equal(head.files.length, 3);
  head.files.forEach((f, i) => { assert.deepEqual([...buf.subarray(f.start, f.start + f.b)], [...files[i].bytes]); assert.equal(f.h, files[i].h); });
  assert.throws(() => decodeBody(buf.subarray(0, buf.length - 1)), /size mismatch/);   // 모자람
  assert.throws(() => decodeBody(new Uint8Array([...buf, 0])), /size mismatch/);       // 남음
  assert.throws(() => decodeBody(Uint8Array.from(buf, (b, i) => (i === 2 ? 0 : b))), /magic/);
  assert.throws(() => decodeBody(new Uint8Array(5)), /too short/);
  const bad = buf.slice(); new DataView(bad.buffer).setUint32(8, 0x7fffffff, true);
  assert.throws(() => decodeBody(bad), /header length/);
});

test('파일 나누기: L4~L9 기본 반팔은 몸 꾸러미, L1~L3·옷·머리 소품·번호표는 그대로', () => {
  assert.equal(BODY_FIRST_STAGE, 4);
  for (const s of [4, 5, 9]) for (const x of ['stand', 'run', 'run-mid', 'run2']) for (const v of ['', '-s', '-mask', '-cloth', '-zone', '-glasses']) {
    assert.equal(packOfFile(`whole/f-round-bob-L${s}-${x}${v}.webp`), 'f-round-bob.body', `L${s} ${x}${v}`);
  }
  for (const s of [1, 2, 3]) assert.equal(packOfFile(`whole/f-round-bob-L${s}-run2-cloth.webp`), null, `L${s}는 앱 안`);
  assert.equal(packOfFile('whole/f-round-bob-L5-run-race.webp'), 'f-round-bob.race', '옷 꾸러미는 그대로(낱장 형식)');
  assert.equal(packOfFile('headwear/f-round-bob-L9-stand-cap-black.webp'), 'f-round-bob.head-cap-black');
  assert.equal(packOfFile('whole/bib-run.webp'), null);
  assert.deepEqual(parsePack('m.body'), { person: 'm', kind: 'body', name: 'body' });
  assert.equal(bodyPackId('f-slim-top-bun'), 'f-slim-top-bun.body');
  assert.ok(safePackId(bodyPackId('f-slim-top-bun')));
  // 실제 그림 폴더: L4~L9 기본 반팔은 인물마다 144장이고 모두 그 인물의 몸 꾸러미에 든다. L1~L3 기본 반팔은 하나도 안 든다
  const dir = fileURLToPath(new URL('../../assets/character/whole/', import.meta.url));
  const per = new Map();
  for (const name of readdirSync(dir)) {
    const id = packOfFile('whole/' + name);
    if (id?.endsWith('.body')) per.set(id, (per.get(id) ?? 0) + 1);
    else if (/-L[4-9]-/.test(name) && !id) assert.fail(`${name}: L4~L9 그림이 어느 꾸러미에도 안 든다`);
  }
  assert.equal(per.size, Object.keys(PEOPLE).length);
  for (const [id, n] of per) assert.equal(n, 144, id);
});

test('몸 꾸러미를 안 쓰는 판(BODY_PACKED false)은 지금과 같다: 단계 그대로, 늘 준비됨, 그림 주소는 앱 안', () => {
  packs._reset({ base: BASE });
  globalThis.RUNEE_BODY_PACKED = undefined;   // 소스 기본값 false
  assert.equal(packs.bodyPacked(), false);
  assert.equal(packs.bodyReady(person), true);
  assert.equal(packs.bodyArtStage(person, 7), 7);
  assert.equal(wholeId(person, 7, 'stand'), `${person}-L7-stand`);
  assert.equal(packs.urlOfFile(`whole/${person}-L7-stand.webp`), null);
  packs._reset({ base: '' });   // 저장소 주소가 비어도 같다
  globalThis.RUNEE_BODY_PACKED = true;
  assert.equal(packs.bodyPacked(), false);
  assert.equal(wholeId(person, 7, 'stand'), `${person}-L7-stand`);
  assert.deepEqual(packs.bodyStatus(person), { state: 'ready' });
});

test('몸 꾸러미를 못 받았으면 L4 이상은 가진 가장 가까운 아래 단계(L3)로 그린다: 깨진 그림·빈칸 없음', () => {
  setup();
  assert.equal(packs.bodyPacked(), true);
  for (const s of [1, 2, 3]) assert.equal(wholeId(person, s, 'stand'), `${person}-L${s}-stand`, `L${s}는 앱 안`);
  for (const s of [4, 5, 6, 7, 8, 9]) assert.equal(wholeId(person, s, 'run-mid'), `${person}-L3-run-mid`, `L${s} → L3`);
  const r = character.resolve(ch(6), 'stand');
  assert.equal(r.baseId, `${person}-L3-stand`);
  assert.match(r.src, /whole\/.+-L3-stand\.webp$/);
  assert.match(r.srcSmall, /-L3-stand-s\.webp$/);
  assert.deepEqual(r.missing, [], '몸 꾸러미는 옷 받기 창을 부르는 "빠진 꾸러미"가 아니다');
  assert.match(character.figureSrc(ch(9), 'run'), /-L3-run\.webp$/);
  // 달리기 컷도 L3의 것(세 컷)
  assert.deepEqual(character.runCutsOf(ch(8)), character.runCutsOf(ch(3)));
  assert.equal(character.runCutsOf(ch(8)).run2, true);
  // 남의 인물(대결 상대·친구)도 같다
  assert.equal(character.resolve(ch(7, other), 'stand').baseId, `${other}-L3-stand`);
  // 능력치·단계 값은 바뀌지 않는다(그림 고르기만)
  assert.equal(character.resolve(ch(7), 'stand').character.stage, 7);
});

test('받기 → 전체 검사 → 그림마다 검사하며 풀기 → 한꺼번에 바꾸기 → L5 그림', async () => {
  const { storage, fetchImpl, index } = setup();
  assert.equal(packs.bodyReady(person), false);
  await packs.init();
  const seen = [];
  const states = [];
  packs.onChange(() => states.push(packs.bodyStatus(person).state));
  const out = await packs.ensureBody(person, { needNow: true });
  assert.deepEqual(out, { ok: true });
  assert.ok(states.includes('loading'), '받는 중 상태를 알린다');
  assert.equal(packs.bodyReady(person), true);
  assert.deepEqual(packs.bodyStatus(person), { state: 'ready' });
  assert.equal(packs.installedBytes(bodyPackId(person)), index.packs[bodyPackId(person)].bytes);
  // 요청: packs.json + 파일 하나뿐(낱장 요청 없음)
  assert.deepEqual(fetchImpl.calls.map(u => u.replace(BASE, '')), ['/packs.json', `/${person}.body/b0d1e2f3a4c5/${BODY_FILE}`]);
  // 푼 그림 144장 + files.json이 받은 꾸러미 폴더에 있고, 받은 파일 한 개와 임시 폴더는 지웠다
  const dir = `packs/${person}.body@b0d1e2f3a4c5`;
  const keys = [...storage.files.keys()];
  assert.equal(keys.filter(k => k.startsWith(dir + '/whole/')).length, 144);
  assert.ok(storage.files.has(`${dir}/files.json`));
  assert.equal(keys.filter(k => k.startsWith('packs/.part/')).length, 0);
  // 그림 고르기: L5가 되고 주소는 받은 그림(메모리 저장 꼴은 바이트로 만든 주소)
  assert.equal(wholeId(person, 5, 'stand'), `${person}-L5-stand`);
  const r = character.resolve(ch(5), 'stand');
  assert.equal(r.baseId, `${person}-L5-stand`);
  const url = packs.urlOfFile(`whole/${person}-L5-stand.webp`);
  assert.ok(url && url.startsWith('blob:'), '받은 그림 주소(메모리 저장 꼴은 바이트로 만든 주소)');
  assert.equal(r.src, url);
  // 남의 인물은 여전히 L3
  assert.equal(wholeId(other, 5, 'stand'), `${other}-L3-stand`);
  void seen;
});

test('받은 뒤 앱을 다시 열면(목록 읽기) 그대로 준비됨, 파일 목록이 사라지면 다시 못 받은 것으로', async () => {
  const { storage } = setup();
  await packs.ensureBody(person, { needNow: true });
  const keep = new Map(storage.files);
  const saved = await storage.loadIndex();
  // 다시 열기: 같은 저장 꼴로 처음부터
  packs._reset({ storage, base: BASE });
  await packs.init();
  assert.equal(packs.bodyReady(person), true);
  assert.equal(wholeId(person, 9, 'stand'), `${person}-L9-stand`);
  // 푼 폴더가 사라진 폰(지운 것)
  storage.files.delete(`packs/${person}.body@b0d1e2f3a4c5/files.json`);
  packs._reset({ storage, base: BASE });
  await packs.init();
  assert.equal(packs.bodyReady(person), false);
  assert.equal(wholeId(person, 9, 'stand'), `${person}-L3-stand`);
  void keep; void saved;
});

test('받다 실패(인터넷 없음·검사값 틀림·잘린 파일): 상태는 failed, 그림은 L3 그대로, 다시 받으면 이어서 성공', async () => {
  const off = setup([person], { offline: true });
  const a = await packs.ensureBody(person, { needNow: true });
  assert.equal(a.ok, false);
  assert.equal(a.reason, 'offline');
  assert.deepEqual(packs.bodyStatus(person), { state: 'failed', reason: 'offline' });
  assert.equal(wholeId(person, 6, 'stand'), `${person}-L3-stand`);
  assert.equal(packs.bodyReady(person), false);
  assert.equal(off.storage.files.size, 0, '받은 게 없으면 남는 것도 없다');

  const bad = setup([person], { corrupt: true });
  const b = await packs.ensureBody(person, { needNow: true });
  assert.deepEqual([b.ok, b.reason], [false, 'broken']);
  assert.equal(packs.bodyReady(person), false);
  assert.ok([...bad.storage.files.keys()].every(k => !k.endsWith('.body')), '틀린 파일은 지운다');
  assert.equal(character.resolve(ch(7), 'stand').baseId, `${person}-L3-stand`);

  const cut = setup([person], { truncate: true });
  const c = await packs.ensureBody(person, { needNow: true });
  assert.deepEqual([c.ok, c.reason], [false, 'broken']);
  assert.equal(packs.bodyReady(person), false);

  // 저장소가 아직 올라오지 않은 판(packs.json에 없음): missing
  const none = setup([other]);
  const d = await packs.ensureBody(person, { needNow: true });
  assert.deepEqual([d.ok, d.reason], [false, 'missing']);
  assert.equal(none.fetchImpl.calls.length, 1, 'packs.json 한 번만 물었다');
  // 연결이 돌아온 뒤 다시: 성공
  const again = setup([person]);
  assert.equal((await packs.ensureBody(person, { needNow: true })).ok, true);
  assert.equal(packs.bodyReady(person), true);
  void again;
});

test('받는 때: 급하지 않으면(L3 이하) 모바일 데이터에서는 와이파이를 기다리고, 4단계 이상이면 바로 받는다', async () => {
  const { fetchImpl } = setup();
  const w = await packs.ensureBody(person, { needNow: false, cellular: true });
  assert.deepEqual([w.ok, w.reason], [false, 'waiting']);
  assert.deepEqual(packs.bodyStatus(person), { state: 'waiting' });
  assert.equal(fetchImpl.calls.length, 0, '기다리는 동안 요청하지 않는다');
  const now = await packs.ensureBody(person, { needNow: true, cellular: true });
  assert.equal(now.ok, true, '이미 4단계면 모바일 데이터여도 받는다(2.5MB)');
  setup();
  assert.equal((await packs.ensureBody(person, { needNow: false, cellular: false })).ok, true, '와이파이면 미리 받는다');
  setup();
  assert.equal((await packs.ensureBody(person, { needNow: false, cellular: null })).ok, true, '알 수 없으면 받는다');
});

test('겹쳐 부르면 한 번만 받고, 이미 받았으면 요청하지 않는다', async () => {
  const { fetchImpl } = setup();
  const [a, b] = await Promise.all([packs.ensureBody(person, { needNow: true }), packs.ensureBody(person, { needNow: true })]);
  assert.deepEqual([a.ok, b.ok], [true, true]);
  const n = fetchImpl.calls.length;
  assert.equal(n, 2);
  assert.equal((await packs.ensureBody(person, { needNow: true })).ok, true);
  assert.equal(fetchImpl.calls.length, n);
  await tick();
});

test('몸 꾸러미 받기는 옷 꾸러미와 같은 줄(install)·같은 정리(prune)를 쓴다', async () => {
  const { storage } = setup([person, other]);
  const out = await packs.install([bodyPackId(person), bodyPackId(other)]);
  assert.deepEqual(out.ok.sort(), [bodyPackId(person), bodyPackId(other)].sort());
  assert.deepEqual(packs.installedIds().sort(), [bodyPackId(person), bodyPackId(other)].sort());
  const size = await packs.sizeOf([bodyPackId(person)]);
  assert.equal(size.bytes, 0, '받은 판은 크기에 넣지 않는다');
  assert.deepEqual(await packs.prune([other]), [bodyPackId(person)]);
  assert.equal(packs.bodyReady(person), false);
  assert.equal(packs.bodyReady(other), true);
  assert.ok([...storage.files.keys()].every(k => !k.startsWith(`packs/${person}.body@`)), '지운 인물의 푼 그림도 지웠다');
});

test('옷 꾸러미와 섞여도 문제없다: 몸 꾸러미를 못 받은 L6에서 옷 꾸러미 그림은 L3 이름으로 고른다', () => {
  setup();
  // 옷 꾸러미(낱장)는 L1~L9가 모두 들어 있지만, 몸이 L3로 그려지는 동안 옷도 L3 이름으로 같이 그려 한 장면 안에서 단계가 섞이지 않는다
  assert.equal(character.resolve(ch(6, person, { outfit: 'race' }), 'stand').baseId, `${person}-L3-stand`);
});
