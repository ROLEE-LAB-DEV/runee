// 몸 꾸러미 (개발 방, 2026-12-10, briefs/개발-run2넣기-몸꾸러미.md): 기본 반팔 L4~L9를 인물마다 파일 하나로 묶어 앱 밖에서 받는다.
// 파일 꼴(body-pack.js), 파일 나누기 규칙, 받기·검사·풀기, 못 받았을 때 "가장 가까운 아래 단계(L3)"로 그리기, 몸 꾸러미를 안 쓰는 판은 지금과 같다.
// 실제 외부 주소로 요청을 보내지 않는다(가짜 저장소 + 메모리 저장 꼴).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as packs from '../../character/packs.js';
import { packOfFile, parsePack, bodyPackId, safePackId, isBodyPreviewFile, BODY_FIRST_STAGE, BODY_PREVIEW_STAGE } from '../../character/pack-files.js';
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

// 몸 꾸러미에 드는 그림: L4~L9 × 4자세 × 6종 − L9 서기의 작은 그림·겹 그림(그 5장은 처음 설정 예시용으로 앱 안에 남긴다) = 144 − 5 = 139장
const bodyNames = p => [4, 5, 6, 7, 8, 9].flatMap(s => ['stand', 'run', 'run-mid', 'run2'].flatMap(pose => ['', '-s', '-mask', '-cloth', '-zone', '-glasses'].map(x => `whole/${p}-L${s}-${pose}${x}.webp`))).filter(n => !isBodyPreviewFile(n));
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
    if (s === 9 && x === 'stand' && v !== '') continue;   // L9 서기의 작은 그림·겹 그림은 몸 꾸러미 밖(아래 시험). 큰 본 그림은 꾸러미
    assert.equal(packOfFile(`whole/f-round-bob-L${s}-${x}${v}.webp`), 'f-round-bob.body', `L${s} ${x}${v}`);
  }
  for (const s of [1, 2, 3]) assert.equal(packOfFile(`whole/f-round-bob-L${s}-run2-cloth.webp`), null, `L${s}는 앱 안`);
  assert.equal(packOfFile('whole/f-round-bob-L5-run-race.webp'), 'f-round-bob.race', '옷 꾸러미는 그대로(낱장 형식)');
  assert.equal(packOfFile('headwear/f-round-bob-L9-stand-cap-black.webp'), 'f-round-bob.head-cap-black');
  assert.equal(packOfFile('whole/bib-run.webp'), null);
  assert.deepEqual(parsePack('m.body'), { person: 'm', kind: 'body', name: 'body' });
  assert.equal(bodyPackId('f-slim-top-bun'), 'f-slim-top-bun.body');
  assert.ok(safePackId(bodyPackId('f-slim-top-bun')));
  // 실제 그림 폴더: L4~L9 기본 반팔은 인물마다 144장이고, 그 가운데 L9 서기의 작은 그림·겹 그림 5장(미리보기용)을 뺀 139장이 그 인물의 몸 꾸러미에 든다. L1~L3 기본 반팔은 하나도 안 든다
  const dir = fileURLToPath(new URL('../../assets/character/whole/', import.meta.url));
  const per = new Map();
  for (const name of readdirSync(dir)) {
    const id = packOfFile('whole/' + name);
    if (id?.endsWith('.body')) per.set(id, (per.get(id) ?? 0) + 1);
    else if (/-L[4-9]-/.test(name) && !id && !isBodyPreviewFile('whole/' + name)) assert.fail(`${name}: L4~L9 그림이 어느 꾸러미에도 안 든다`);
  }
  assert.equal(per.size, Object.keys(PEOPLE).length);
  for (const [id, n] of per) assert.equal(n, 139, id);
});

test('L9 서기의 작은 그림·겹 그림 5장은 몸 꾸러미 밖: 앱 안에 남고, 같은 그림이 두 곳에 없다(큰 본 그림은 꾸러미)', () => {
  assert.equal(BODY_PREVIEW_STAGE, 9);
  for (const v of ['-s', '-mask', '-cloth', '-zone', '-glasses']) {
    const rel = `whole/f-round-bob-L9-stand${v}.webp`;
    assert.equal(packOfFile(rel), null, rel);
    assert.equal(isBodyPreviewFile(rel), true, rel);
  }
  // 큰 본 그림(예시가 쓰지 않는다)·달리기·다른 단계·옷 그림은 그대로
  assert.equal(packOfFile('whole/f-round-bob-L9-stand.webp'), 'f-round-bob.body');
  assert.equal(isBodyPreviewFile('whole/f-round-bob-L9-stand.webp'), false);
  assert.equal(packOfFile('whole/f-round-bob-L9-run.webp'), 'f-round-bob.body');
  assert.equal(packOfFile('whole/f-round-bob-L8-stand.webp'), 'f-round-bob.body');
  assert.equal(packOfFile('whole/f-round-bob-L9-stand-race.webp'), 'f-round-bob.race');
  assert.equal(isBodyPreviewFile('whole/f-round-bob-L9-run.webp'), false);
  // 실제 그림 폴더: 32명 모두 5장이 앱 안에 있고, 그 그림은 어느 꾸러미에도 안 든다. 합계 크기(2~4MB 어림)를 확인한다
  const dir = fileURLToPath(new URL('../../assets/character/whole/', import.meta.url));
  let n = 0, total = 0;
  for (const name of readdirSync(dir)) {
    if (!isBodyPreviewFile('whole/' + name)) continue;
    n += 1; total += statSync(dir + name).size;
    assert.equal(packOfFile('whole/' + name), null, name);
  }
  assert.equal(n, Object.keys(PEOPLE).length * 5);
  assert.ok(total > 0.8e6 && total < 5e6, `미리보기용 L9 서기 그림 ${n}장 ${total}바이트`);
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
  // 푼 그림 139장 + files.json이 받은 꾸러미 폴더에 있고, 받은 파일 한 개와 임시 폴더는 지웠다
  const dir = `packs/${person}.body@b0d1e2f3a4c5`;
  const keys = [...storage.files.keys()];
  assert.equal(keys.filter(k => k.startsWith(dir + '/whole/')).length, 139);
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

// ───── 뒷정리(2026-12-10, briefs/개발-몸꾸러미-뒷정리.md) ─────
test('미리보기만 L9 서기: 처음 설정 예시(artPreview)는 L9, 내 러너 본 그림은 꾸러미를 받기 전까지 L3', () => {
  setup();   // 몸 꾸러미를 쓰는 판 + 아직 못 받음
  const grown = { ...ch(9), artPreview: true };
  const r = character.resolve(grown, 'stand');
  assert.equal(r.baseId, `${person}-L9-stand`);
  assert.match(r.src, /whole\/.+-L9-stand\.webp$/);
  assert.match(r.srcSmall, /-L9-stand-s\.webp$/);
  assert.equal(packs.urlOfFile(`whole/${person}-L9-stand.webp`), null, 'L9 서기는 꾸러미가 아니라 앱 안 그림');
  // 같은 단계의 본 그림(미리보기 표시 없음)은 L3
  assert.equal(character.resolve(ch(9), 'stand').baseId, `${person}-L3-stand`);
  assert.equal(wholeId(person, 9, 'stand'), `${person}-L3-stand`);
  // 서기·달리기 단계가 섞이지 않는다: 미리보기여도 달리기 컷은 L3, 9단계 아닌 단계도 L3
  for (const pose of ['run', 'run-mid', 'run2']) assert.equal(wholeId(person, 9, pose, true), `${person}-L3-${pose}`, pose);
  assert.equal(wholeId(person, 6, 'stand', true), `${person}-L3-stand`);
  assert.equal(character.resolve({ ...ch(6), artPreview: true }, 'stand').baseId, `${person}-L3-stand`);
  assert.equal(character.resolve({ ...ch(9), artPreview: true }, 'run').baseId, `${person}-L3-run`);
  // 몸 꾸러미를 받은 뒤에는 미리보기도 본 그림도 L9(서기는 앱 안 그림 그대로)
  packs._reset({ storage: memoryStorage({ fetchImpl: fakeFetch(fakeStore([person]).map) }), base: BASE });
});

test('처음 설정 "다 큰 모습" 예시는 9단계(L9)로 만든다(소스 확인)', () => {
  const src = readFileSync(fileURLToPath(new URL('../../screens/onboarding.js', import.meta.url)), 'utf8');
  assert.match(src, /const grown = \{ \.\.\.draft, stage: 9, artPreview: true \};/);
  assert.doesNotMatch(src, /bodyReady\(person\) \? 3 : 9/, '꾸러미를 못 받았다고 3단계로 낮추지 않는다');
});

test('자동 받기를 끄면 ensureBody가 받지 않는다. 이용자가 누른 "다시 받기"(manual)는 받는다', async () => {
  const { fetchImpl } = setup();
  let auto = false;
  packs.setBodyAutoSource(() => auto);
  assert.equal(packs.bodyAuto(), false);
  assert.deepEqual(packs.bodyStatus(person), { state: 'off' });
  // 앱을 열 때·단계가 오를 때의 자동 받기: 4단계 이상이어도 받지 않고 요청도 0
  const a = await packs.ensureBody(person, { needNow: true });
  assert.deepEqual([a.ok, a.reason], [false, 'off']);
  const b = await packs.ensureBody(person, { needNow: false, cellular: false });
  assert.deepEqual([b.ok, b.reason], [false, 'off']);
  assert.equal(fetchImpl.calls.length, 0, '꺼져 있으면 저장소에 아무것도 묻지 않는다');
  assert.equal(packs.bodyReady(person), false);
  assert.equal(wholeId(person, 7, 'stand'), `${person}-L3-stand`, '못 받은 동안은 L3 그림');
  // 끈 채로 직접 누른 "다시 받기": 그 한 번은 받는다(모바일 데이터여도 기다리지 않는다)
  const c = await packs.ensureBody(person, { needNow: true, manual: true, cellular: true });
  assert.equal(c.ok, true);
  assert.equal(packs.bodyReady(person), true);
  assert.deepEqual(packs.bodyStatus(person), { state: 'ready' });
  assert.equal(packs.bodyAuto(), false, '설정은 꺼진 채 그대로');
  assert.equal(fetchImpl.calls.length, 2, 'packs.json + 몸 꾸러미 한 개');
  // 직접 누른 받기가 실패하면 그 실패를 보여 준다(꺼짐 표시로 덮지 않는다)
  const off = setup([person], { offline: true });
  packs.setBodyAutoSource(() => false);
  const d = await packs.ensureBody(person, { needNow: true, manual: true });
  assert.deepEqual([d.ok, d.reason], [false, 'offline']);
  assert.deepEqual(packs.bodyStatus(person), { state: 'failed', reason: 'offline' });
  void off;
  // 다시 켜면 자동으로 받는다. 기다리던 표시는 설정을 바꿀 때 거둔다
  setup();
  auto = true;
  packs.setBodyAutoSource(() => auto);
  const w = await packs.ensureBody(person, { needNow: false, cellular: true });
  assert.equal(w.reason, 'waiting');
  auto = false;
  packs.bodyAutoChanged();
  assert.deepEqual(packs.bodyStatus(person), { state: 'off' });
  auto = true;
  assert.equal((await packs.ensureBody(person, { needNow: true })).ok, true);
});

test('자동 받기 설정 쪽: 기본 켜짐(설정이 없으면 켜짐), 설정 화면·안내·앱이 같은 키(settings.bodyPackAuto)를 쓴다', () => {
  packs._reset({ base: BASE });
  assert.equal(packs.bodyAuto(), true, '원본 기본: 켜짐');
  packs.setBodyAutoSource(() => { throw new Error('읽기 실패'); });
  assert.equal(packs.bodyAuto(), true, '설정을 못 읽으면 켜짐');
  const read = f => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');
  assert.match(read('../app.js'), /bodyPackAuto !== false/);
  const ps = read('../../screens/pack-settings.js');
  assert.match(ps, /bodyPackAuto: input\.checked/);
  assert.match(ps, /prefs\?\.bodyPackAuto !== false/);
  assert.match(ps, /ensureBody\(p, \{ needNow: true, manual: true \}\)/, '설정의 받기 단추는 직접 누른 받기');
  assert.match(read('../../run/lib/body-notice.js'), /ensureBody\(person, \{ needNow: true, manual: true \}\)/, '안내의 다시 받기도');
});

// 성장 화면 미리보기(2026-12-10, briefs/개발-출시다듬기-3.md): 그림이 없는 단계는 다른 단계 그림으로 대신하지 않는다
test('newLookGap: 몸 꾸러미 전에는 4단계 이상이 "그림 없음", 3단계 이하·L9 미리보기·받은 뒤·꾸러미를 안 쓰는 판은 있음', async () => {
  const { newLookGap } = await import('../../run/lib/body-notice.js');
  setup();
  const raw = ch(5);
  const ctx = { store: { get: key => (key === 'character' ? raw : null) }, character: { packs, personOf: character.personOf } };
  assert.deepEqual([4, 6, 8, 9].map(n => newLookGap(ctx, n).missing), [true, true, true, true], '꾸러미 전: 4~9단계 모두 없음(고르기용)');
  assert.deepEqual([1, 2, 3].map(n => newLookGap(ctx, n).missing), [false, false, false], '3단계 이하는 앱 안에 늘 있음');
  assert.equal(newLookGap(ctx, 9, { preview: true }).missing, false, '미리보기의 L9는 앱 안에 남긴 서기 그림');
  assert.equal(newLookGap(ctx, 7, { preview: true }).missing, true, '미리보기여도 L9 밖은 없음');
  assert.equal(newLookGap(ctx, 6).person, person);
  // 다른 단계 그림으로 대신하지 않는다는 것은 화면 쪽 약속: 그림 자리를 비우고 다시 그리지 않는다(growth.js)
  const src = readFileSync(fileURLToPath(new URL('../../screens/growth.js', import.meta.url)), 'utf8');
  assert.match(src, /if \(preview && !gap\.missing\) thumbnails\.push\(drawCharacter\(preview/, '다음 모습: 그림이 없으면 그리지 않는다');
  assert.match(src, /if \(art && !blocked\) artHosts\.push/, '내 모습 고정: 막힌 칸은 그리지 않는다');
  assert.match(src, /disabled: blocked \|\| null/, '내 모습 고정: 그림 없는 단계는 고를 수 없다');
  assert.match(src, /const blocked = gap\.missing && !active;/, '이미 그 단계로 고정한 사람은 풀지 않는다');
  // 받은 뒤: 모두 있음
  await packs.ensureBody(person, { needNow: true });
  assert.deepEqual([4, 9].map(n => newLookGap(ctx, n).missing), [false, false]);
  // 꾸러미를 안 쓰는 판(그림이 앱 안에 다 있음)
  setup([person], { packed: false });
  assert.equal(newLookGap(ctx, 6).missing, false);
});

test('"받기"는 이용자가 누른 것(manual): 자동 받기가 꺼져 있어도 받고, 설정은 꺼진 채 그대로', async () => {
  const { fetchImpl } = setup();
  packs.setBodyAutoSource(() => false);
  const src = readFileSync(fileURLToPath(new URL('../../run/lib/body-notice.js', import.meta.url)), 'utf8');
  assert.match(src, /const get = \(\) => \{ P\.ensureBody\(person, \{ needNow: true, manual: true \}\)/, '성장 화면의 받기 단추는 직접 누른 받기');
  assert.equal((await packs.ensureBody(person, { needNow: true })).ok, false, '자동은 받지 않음');
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal((await packs.ensureBody(person, { needNow: true, manual: true })).ok, true, '누르면 받음');
  assert.equal(packs.bodyReady(person), true);
  assert.equal(packs.bodyAuto(), false);
  packs.setBodyAutoSource(() => true);
});

test('다음 모습 카드: 본 그림 안내(다시 받기)가 같이 보이면 다음 모습 칸에 받기 단추가 없다(단추는 카드에 하나)', () => {
  const read = f => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');
  const growth = read('../../screens/growth.js');
  // 단추를 뺄지는 본 그림 안내가 실제로 떴는지로 정한다("내 모습 고정"으로 보이는 단계가 성장 단계와 달라도 단추가 둘이거나 없지 않게)
  assert.match(growth, /const notice = bodyNotice\(ctx\);/, '본 그림 안내를 먼저 만든다');
  assert.match(growth, /lookGetBox\(ctx, gap\.person, \{ onReady: renderAppearance, button: !notice \}\)/, '안내가 있으면 단추 없이 안내만');
  const notice = read('../../run/lib/body-notice.js');
  assert.match(notice, /\{ onReady, note, button = true \} = \{\}/, '옵션 기본은 단추 있음(3단계 사람의 다음 모습 4단계)');
  assert.match(notice, /st\.state === 'loading' \|\| !button \? \[\] : \[h\('button'/, 'button:false면 단추를 그리지 않는다');
  // bodyNotice가 보이는 조건: 보이는 단계 4 이상 + 꾸러미 전
  assert.match(notice, /\(shown\.stage \|\| 1\) < 4 \|\| P\.bodyReady\(person\)\) return null/);
});

test('자동으로 시작한 일이 도는 중에 이용자가 받기를 눌러도 눌린 받기는 받는다(자동 받기 꺼짐)', async () => {
  const { fetchImpl } = setup();
  packs.setBodyAutoSource(() => false);
  const auto = packs.ensureBody(person, { needNow: true });          // 자동: 꺼져 있어 받지 않고 끝난다
  const click = packs.ensureBody(person, { needNow: true, manual: true });   // 같은 순간 이용자가 누름
  assert.equal((await auto).reason, 'off');
  assert.equal((await click).ok, true, '눌렀는데 아무 일도 없으면 안 된다');
  assert.equal(packs.bodyReady(person), true);
  assert.equal(fetchImpl.calls.length, 2);
  packs.setBodyAutoSource(() => true);
});
