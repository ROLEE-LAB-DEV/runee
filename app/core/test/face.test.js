// 나를 닮은 러너 받기·돌려주기 (2026-12-16, design/A18): 코드 만들기, 백업 포함·되살리기, 그림 파일 가져오기, 입기·벗기,
// 지우기(폰·문지기 양쪽), 스위치 꺼짐, 친구·대결 상대는 기본 인물, 문지기·운영자 도구까지 끝까지 한 바퀴.
// 진짜 사진은 쓰지 않는다(JPEG 머리만 붙인 빈 바이트). 실제 외부 주소로 요청을 보내지 않는다(이 PC 안 시험 문지기 127.0.0.1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, mkdir, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import * as engine from '../../../engine/index.js';
import { store } from '../store.js';
import * as face from '../face.js';
import { makeKey, normalizeKey, formatKey, keyHash, isKey, KEY_CHARS } from '../face-key.js';
import { memoryFaceFiles } from '../face-files.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { makeCode, parseCode } from '../runner-code.js';
import { makeFacePack, readFacePack, parseFaceFile } from '../../character/face-pack.js';
import * as character from '../../character/index.js';
import { FACE, CONSENT_VERSION } from '../../copy/face.js';
import { startLocalGate } from '../../../tools/face/local-gate.mjs';

const PEOPLE = character.WHOLE_PEOPLE;
const ME = 'round-buzz' in PEOPLE ? 'round-buzz' : Object.keys(PEOPLE)[0];
// 고른 몸과 다른 몸: 체형은 같고 체격이 다른 인물(같은 체형·체격이면 "받는 몸"으로 보고 통과시킨다, 12-18)
const OTHER = Object.keys(PEOPLE).find(id => id !== ME && PEOPLE[id].bodyType === PEOPLE[ME].bodyType && PEOPLE[id].build !== PEOPLE[ME].build);
const sha = async b => createHash('sha256').update(b).digest('hex');
const fake = (seed, n = 200) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed.length * 7 + seed.charCodeAt(0)) % 256);
const jpeg = () => { const b = fake('photo', 4000); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const CONSENT = { agree: true, adult: true, own: true };

/** 시험용 묶음: 그 인물의 L1·L5·L9 서기·달리기 + 칠할 자리 지도 */
async function pack(person = ME, { faceId = 'ftest01', v = 'v0001', stages = [1, 5, 9], poses = ['stand', 'run'], extra = [] } = {}) {
  const files = [];
  for (const s of stages) for (const p of poses) {
    files.push({ n: `whole/${person}-L${s}-${p}.webp`, bytes: fake(`${person}${s}${p}`) });
    files.push({ n: `whole/${person}-L${s}-${p}-mask.webp`, bytes: fake(`m${person}${s}${p}`) });
  }
  return makeFacePack(faceId, v, { person, bodyType: PEOPLE[person]?.bodyType ?? 'round', made: '2026-12-16' }, [...files, ...extra], sha);
}
const meChar = (over = {}) => ({ id: 'me', name: '새벽바람', bodyType: PEOPLE[ME].bodyType, stage: 3, outfit: 'basic',
  look: { ...character.lookForPerson(ME), hairColor: 'brown', skin: 's2', eyewear: null }, equipped: {}, ...over });
function fresh(over = {}) {
  store.clearAll();
  store.set('app', { onboarded: true, storeVersion: store.get('app')?.storeVersion });
  store.set('character', meChar());
  store.set('runs', []);
  for (const [k, v] of Object.entries(over)) store.set(k, v);
  face._reset({ storage: memoryFaceFiles() });
  globalThis.RUNEE_FACE_ON = true;
  globalThis.RUNEE_FACE_GATE = undefined;
}
test.afterEach(() => { delete globalThis.RUNEE_FACE_ON; delete globalThis.RUNEE_FACE_GATE; face._reset(); store.clearAll(); });

test('내 그림 코드: 128비트 넘는 무작위, 4자씩 보이고, 적을 때 섞인 글자·오타를 가린다', async () => {
  const a = makeKey(), b = makeKey();
  assert.equal(a.length, KEY_CHARS);
  assert.notEqual(a, b);
  assert.ok(28 * 5 >= 128, '무작위 몫 140비트');
  assert.ok(isKey(a));
  const shown = formatKey(a);
  assert.match(shown, /^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
  assert.equal(normalizeKey(shown.toLowerCase().replace(/-/g, ' ')), a, '소문자·띄어쓰기로 적어도 읽는다');
  const typo = a.slice(0, 5) + (a[5] === '0' ? '1' : '0') + a.slice(6);
  assert.equal(normalizeKey(typo), null, '한 글자 틀리면 확인 글자로 걸러진다');
  assert.match(await keyHash(a), /^[a-f0-9]{64}$/);
  assert.notEqual(await keyHash(a), await keyHash(b));
});

test('스위치: 기본은 꺼짐(정식·시험 판에 입구 없음), 출시 판은 주소 깃발을 듣지 않는다', () => {
  fresh();
  delete globalThis.RUNEE_FACE_ON;
  assert.equal(face.enabled(store), false, 'FACE_ON 기본값 false');
  assert.equal(face.gateUrl(store), '');
  assert.equal(face.applyUrlFlag(store, '?face=local', '', true), false, '출시 판은 ?face 를 무시');
  assert.equal(face.enabled(store, true), false);
  assert.equal(face.applyUrlFlag(store, '?face=local', '', false), true);
  assert.equal(face.enabled(store, false), true);
  assert.equal(face.gateUrl(store, false), 'http://127.0.0.1:8790');
  assert.equal(face.enabled(store, true), false, '개발 깃발이 저장돼 있어도 출시 판은 꺼짐');
  assert.equal(face.gateUrl(store, true), '');
  face.applyUrlFlag(store, '', '#/home?face=0', false);
  assert.equal(face.enabled(store, false), false);
  // 설정 파일의 기본값
  const conf = readFileSync(new URL('../face-config.js', import.meta.url), 'utf8');
  assert.match(conf, /export const FACE_ON = false;/);
  assert.match(conf, /export const FACE_GATE_URL = '';/);
});

test('묶음 꼴: 지도 없는 본그림·서기/달리기 빠짐·없는 인물·깨진 바이트는 받지 않는다', async () => {
  const ok = readFacePack(await pack(), PEOPLE);
  assert.equal(ok.ok, true);
  assert.equal(ok.meta.person, ME);
  assert.equal(readFacePack(await pack(ME, { poses: ['stand'] }), PEOPLE).reason, 'format');
  assert.equal(readFacePack(await pack('nobody-x', {}), { ...PEOPLE, 'nobody-x': PEOPLE[ME] }).ok, true);
  assert.equal(readFacePack(await pack('nobody-x', {}), PEOPLE).reason, 'person');
  const noMask = await makeFacePack('ftest02', 'v0001', { person: ME }, [{ n: `whole/${ME}-L1-stand.webp`, bytes: fake('a') }, { n: `whole/${ME}-L1-run.webp`, bytes: fake('b') }, { n: `whole/${ME}-L1-run-mask.webp`, bytes: fake('c') }], sha);
  assert.equal(readFacePack(noMask, PEOPLE).reason, 'format');
  assert.equal(readFacePack(new TextEncoder().encode('PK\u0003\u0004 zip'), PEOPLE).reason, 'format');
  const bad = await pack(); bad[bad.length - 1] ^= 0xff;
  assert.deepEqual(parseFaceFile(`whole/${ME}-L3-run-mid-jacket-mask.webp`, ME), { person: ME, stage: 3, pose: 'run-mid', kit: 'jacket', layer: 'mask' });
  fresh();
  assert.equal((await face.importFile(store, bad)).reason, 'broken', '그림 하나라도 검사값이 틀리면 넣지 않는다');
  assert.equal(face.read(store).art, null);
});

test('그림 파일 가져오기(시범): 넣고 바로 입힌다. 내 러너만 닮은 그림, 친구 코드·대결 상대는 기본 인물', async () => {
  fresh();
  const r = await face.importFile(store, await pack());
  assert.equal(r.ok, true);
  assert.equal(face.status(store), 'wearing');
  const ch = store.get('character');
  assert.equal(ch.look.myFace, 'ftest01');
  const mine = character.resolve(ch, 'stand');
  assert.ok(mine.face, '내 러너에 묶음이 붙는다');
  assert.match(mine.src, /^mem:\/\/face\/ftest01@v0001\/whole\/.+-L1-stand\.webp$/, '3단계 그림이 없으면 가장 가까운 단계(1·5가 같은 거리면 낮은 쪽)');
  assert.match(character.resolve({ ...ch, stage: 4 }, 'stand').src, /-L5-stand\.webp$/);
  assert.equal(mine.hairColor, 'brown', '(12-18 섞은 안) 닮은 러너도 고른 머리색으로 칠한다');
  assert.equal(character.resolve({ ...ch, stage: 1 }, 'run').src.endsWith(`${ME}-L1-run.webp`), true);
  assert.equal(character.resolve(ch, 'run-mid').src.includes('-run.webp'), true, '묶음에 없는 달리기 컷은 첫 달리기 그림');
  assert.equal(character.resolve(ch, 'portrait').src.includes('-stand'), true);
  assert.deepEqual(character.runCutsOf(ch), { first: false, mid: false, run2: false, mid2: false }, '컷 그림이 없으면 한 장');
  // 같은 인물의 대결 상대(코드에서 만든 러너)는 기본 그림
  const code = makeCode({ kind: 'd', name: ch.name, look: ch.look, outfit: ch.outfit, bodyType: ch.bodyType, stage: ch.stage, stats: {}, gear: {} });
  const parsed = parseCode(code);
  assert.equal(parsed.ok, true);
  assert.ok(!JSON.stringify(parsed.data).includes('ftest01'), '러너 코드에 그림 id가 없다');
  assert.equal(parsed.data.person, ME, '친구에게는 고른 기본 인물(헤어·체격·체형)이 간다');
  const rival = { id: 'rival', name: '상대', bodyType: parsed.data.bodyType, stage: parsed.data.stage, outfit: 'basic', look: { person: parsed.data.person, hairColor: parsed.data.hairColor } };
  const theirs = character.resolve(rival, 'stand');
  assert.equal(theirs.face, undefined);
  assert.ok(!theirs.src.startsWith('mem://'), '상대는 앱 안 기본 그림');
  // 다른 사람이 myFace를 흉내 내도 인물이 다르면 붙지 않는다
  assert.equal(character.resolve({ ...rival, look: { ...character.lookForPerson(OTHER), myFace: 'ftest01' } }).face, undefined);
  // 벗기 → 기본, 다시 입기
  face.unwearFace(store);
  assert.equal(store.get('character').look.myFace, undefined);
  assert.equal(character.resolve(store.get('character')).face, undefined);
  assert.equal(face.status(store), 'have');
  face.wearFace(store);
  assert.equal(face.status(store), 'wearing');
});

test('다른 인물 몸에 그린 묶음: 입으면 그 인물로, 벗거나 지우면 처음 고른 인물로 돌아간다', async () => {
  fresh();
  await face.importFile(store, await pack(OTHER, { faceId: 'fother1' }));
  assert.equal(character.personOf(store.get('character')), OTHER);
  assert.equal(face.read(store).prevPerson, ME);
  await face.removeFace(store);
  assert.equal(character.personOf(store.get('character')), ME);
  assert.equal(store.get('character').look.hairColor, 'brown', '머리색은 그대로');
  assert.equal(face.read(store).art, null);
});

test('백업: 코드와 받은 판이 들어가고 그림 바이트는 안 들어간다. 되살린 폰은 그림 없음으로 보고 코드로 다시 받을 줄을 띄운다', async () => {
  fresh();
  face.ensureKey(store);
  await face.importFile(store, await pack());
  const key = face.read(store).key;
  const json = JSON.stringify(makeBackup(store));
  assert.ok(json.includes(key), '코드가 백업에 들어간다');
  assert.ok(json.length < 20000, '그림 바이트는 백업에 없다');
  // 다른 폰(그림 파일 없음)에 되살리기
  store.clearAll();
  face._reset({ storage: memoryFaceFiles() });
  restoreBackup(store, engine, readBackup(json));
  assert.equal(face.read(store).key, key);
  await face.init(store);
  assert.equal(face.read(store).art.missing, true);
  assert.equal(face.status(store), 'none', '문지기에 묻기 전에는 받을 줄이 없다');
  assert.equal(character.resolve(store.get('character')).face, undefined, '그림이 올 때까지 기본 인물');
  // 문지기가 "있음"이라고 하면 받을 줄
  face.read(store);
  store.set('face', { ...store.get('face'), ready: { v: 'x', bytes: 1, sha: 'a'.repeat(64), at: new Date().toISOString() } });
  assert.equal(face.receivable(store), true);
  assert.equal(face.status(store), 'ready');
  // 옛 백업 검사: face 칸이 객체가 아니면 백업 파일을 거절
  const broken = JSON.parse(json); broken.data.face = 'x';
  assert.throws(() => readBackup(JSON.stringify(broken)));
});

test('만 19세: 생년월일로 19세 아래면 보내지 않는다. 동의 셋을 다 해야 보낸다', async () => {
  fresh({ profile: { birthDate: '2010-01-01' } });
  globalThis.RUNEE_FACE_GATE = 'http://127.0.0.1:9';
  const r = await face.sendPhoto(store, jpeg(), { consent: CONSENT, fetchImpl: () => { throw new Error('보내면 안 됨'); }, now: new Date('2026-12-16') });
  assert.equal(r.reason, 'consent');
  store.set('profile', { birthDate: '1995-05-05' });
  assert.equal((await face.sendPhoto(store, jpeg(), { consent: { agree: true, adult: true }, fetchImpl: () => { throw new Error('x'); } })).reason, 'consent');
  assert.equal((await face.sendPhoto(store, new Uint8Array(100), { consent: CONSENT, fetchImpl: () => { throw new Error('x'); } })).reason, 'other', 'JPEG가 아니면 보내지 않는다');
  globalThis.RUNEE_FACE_GATE = undefined;
  assert.equal((await face.sendPhoto(store, jpeg(), { consent: CONSENT })).reason, 'off', '문지기 주소가 없으면 보내기 없음');
});

test('끝까지 한 바퀴: 보내기 → 운영자 목록·내려받기·묶기·올리기·사진 지우기 → 앱이 묻고 받기·입기 → 지우기(양쪽)', async t => {
  const gate = await startLocalGate({ port: 0 });
  const work = await mkdtemp(join(tmpdir(), 'runee-face-'));
  t.after(async () => { await gate.close(); await rm(work, { recursive: true, force: true }); });
  process.env.RUNEE_FACE_WORK = work;
  const tool = await import('../../../tools/face/face.mjs?' + Date.now());
  const env = { RUNEE_FACE_URL: gate.url, RUNEE_FACE_ADMIN: gate.adminToken };
  fresh({ profile: { birthDate: '1994-03-03' } });
  globalThis.RUNEE_FACE_GATE = gate.url;

  assert.equal(face.read(store).key, null, '보내기 전에는 코드가 없다');
  const sent = await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  assert.equal(sent.ok, true);
  const key = face.read(store).key;
  assert.ok(isKey(key), '처음 보낼 때 코드를 만든다');
  assert.equal(face.status(store), 'sent');
  assert.equal((await face.sendPhoto(store, jpeg(), { consent: CONSENT })).reason, 'busy', '하루 한 장');
  assert.equal((await face.check(store)).state, 'waiting');

  // 운영자
  const list = await tool.list(env);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, await keyHash(key));
  assert.equal(list[0].person, ME);
  const pulled = await tool.pull(env);
  assert.equal(pulled.length, 1);
  const dir = join(work, list[0].id);
  assert.deepEqual((await readdir(dir)).sort(), ['order.json', 'out', 'photo.jpg']);
  // (그림 방 자리) 합성 결과를 out/whole 에 둔다
  for (const s of [1, 9]) for (const p of ['stand', 'run']) {
    await writeFile(join(dir, 'out', 'whole', `${ME}-L${s}-${p}.webp`), fake(`${s}${p}`));
    await writeFile(join(dir, 'out', 'whole', `${ME}-L${s}-${p}-mask.webp`), fake(`m${s}${p}`));
  }
  const made = await tool.pack(list[0].id, { faceId: 'fe2e001', people: PEOPLE });
  assert.equal(made.count, 8);
  const up = await tool.push(list[0].id, made.file, env);
  assert.equal(up.ok, true);
  await tool.drop(list[0].id, env);
  assert.deepEqual((await readdir(dir)).sort(), ['fe2e001.face', 'order.json', 'out'], '이 PC의 사진도 지웠다');

  // 앱: 열 때 묻기 → 선물함 한 줄 → 받기
  const opened = await face.onOpen(store, { force: true });
  assert.equal(opened.state, 'ready');
  assert.equal(face.receivable(store), true);
  const got = await face.receive(store);
  assert.equal(got.ok, true);
  assert.equal(face.status(store), 'wearing');
  assert.equal(face.read(store).request, null);
  assert.ok(character.resolve(store.get('character'), 'stand').src.startsWith('mem://face/fe2e001@'));
  assert.equal(face.receivable(store), false, '받은 뒤에는 줄이 사라진다');

  // 되살린 폰: 코드로 다시 받는다
  const json = JSON.stringify(makeBackup(store));
  store.clearAll(); face._reset({ storage: memoryFaceFiles() });
  restoreBackup(store, engine, readBackup(json));
  await face.init(store);
  assert.equal(face.read(store).art.missing, true);
  await face.onOpen(store, { force: true });
  assert.equal(face.status(store), 'ready');
  assert.equal((await face.receive(store)).ok, true);
  assert.equal(face.status(store), 'wearing');

  // 코드로 되찾기(백업 없이): 새 폰에서 코드만 넣기
  store.clearAll(); face._reset({ storage: memoryFaceFiles() });
  store.set('app', { onboarded: true }); store.set('character', meChar());
  assert.equal(face.setKey(store, formatKey(key).toLowerCase()), true);
  await face.onOpen(store, { force: true });
  assert.equal(face.status(store), 'ready');
  assert.equal((await face.receive(store)).ok, true);

  // 지우기: 폰과 문지기 양쪽
  const del = await face.removeFace(store);
  assert.equal(del.server, 'done');
  assert.deepEqual([...gate.env.FACES.map.keys()], [`gone/${await keyHash(key)}`], '문지기 칸이 비었다("지운 사람" 표시만 남아 운영자가 처리 폴더를 지운다)');
  assert.equal(face.read(store).key, null, '지운 뒤에는 새 코드로 시작');
  assert.equal(store.get('character').look.myFace, undefined);
  assert.equal(face.status(store), 'none');
});

test('지우기를 눌렀는데 연결이 안 되면 폰에서는 지우고, 다음에 열 때 문지기에 마저 보낸다', async t => {
  const gate = await startLocalGate({ port: 0 });
  t.after(() => gate.close());
  fresh({ profile: { birthDate: '1990-01-01' } });
  globalThis.RUNEE_FACE_GATE = gate.url;
  await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  assert.equal(gate.env.FACES.map.size, 1);
  const off = () => Promise.reject(new TypeError('Failed to fetch'));
  const r = await face.removeFace(store, { fetchImpl: off });
  assert.equal(r.server, 'later');
  assert.equal(face.read(store).pendingDelete, true);
  assert.equal(face.status(store), 'none');
  await face.onOpen(store);
  assert.equal(face.read(store).pendingDelete, false);
  assert.deepEqual([...gate.env.FACES.map.keys()].filter(k => !k.startsWith('gone/')), []);
});

test('연결 없이 지운 뒤 다시 열기 전에 새 사진을 보내면: 옛 코드를 먼저 마저 지우고 새 코드로 보낸다(새 사진이 지워지지 않는다)', async t => {
  const gate = await startLocalGate({ port: 0 });
  t.after(() => gate.close());
  fresh({ profile: { birthDate: '1990-01-01' } });
  globalThis.RUNEE_FACE_GATE = gate.url;
  await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  const oldKey = face.read(store).key;
  const off = () => Promise.reject(new TypeError('Failed to fetch'));
  await face.removeFace(store, { fetchImpl: off });
  assert.equal(face.read(store).pendingDelete, true);
  assert.equal((await face.sendPhoto(store, jpeg(), { consent: CONSENT, fetchImpl: off })).reason, 'offline', '아직 연결이 없으면 보내지 않는다');
  const r = await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  assert.equal(r.ok, true, '옛 사진 때문에 "오늘은 이미"가 뜨지 않는다');
  const f = face.read(store);
  assert.notEqual(f.key, oldKey, '새 코드');
  assert.equal(f.pendingDelete, false);
  assert.deepEqual([...gate.env.FACES.map.keys()].filter(k => !k.startsWith('gone/')), [`photo/${await keyHash(f.key)}.jpg`], '옛 사진은 지워지고 새 사진만');
  assert.ok(gate.env.FACES.map.has(`gone/${await keyHash(oldKey)}`), '옛 코드는 "지운 사람"으로 남아 운영자가 처리 폴더를 지운다');
  await face.onOpen(store, { force: true });
  assert.equal(face.status(store), 'sent', '다시 열어도 새 사진은 그대로');
  assert.equal(gate.env.FACES.map.size, 2, '새 사진 + 옛 코드의 "지운 사람" 표시');
});

test('운영자 올리기 검사(12-16 끝까지 시험): 잘린 묶음·그림 바이트가 바뀐 묶음·고른 몸과 다른 묶음은 막고, --force는 몸만 건너뛴다', async t => {
  const gate = await startLocalGate({ port: 0 });
  const work = await mkdtemp(join(tmpdir(), 'runee-face-'));
  t.after(async () => { await gate.close(); await rm(work, { recursive: true, force: true }); });
  process.env.RUNEE_FACE_WORK = work;
  const tool = await import('../../../tools/face/face.mjs?push' + Date.now());
  const env = { RUNEE_FACE_URL: gate.url, RUNEE_FACE_ADMIN: gate.adminToken };
  fresh({ profile: { birthDate: '1994-03-03' } });
  globalThis.RUNEE_FACE_GATE = gate.url;
  await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  const [p] = await tool.pull(env);
  const good = await pack(ME, { faceId: 'fpush01' });
  const put = async (name, bytes) => { await mkdir(join(work, p.id), { recursive: true }); const f = join(work, p.id, name); await writeFile(f, bytes); return f; };   // 이 사람의 처리 폴더 안(밖의 묶음은 push가 막는다)
  await assert.rejects(tool.push(p.id, await put('cut.face', good.subarray(0, Math.floor(good.length * 0.7))), env, { people: PEOPLE }), /묶음 검사/);
  const flipped = good.slice(); flipped[flipped.length - 3] ^= 0xff;
  await assert.rejects(tool.push(p.id, await put('flip.face', flipped), env, { people: PEOPLE }), /broken/);
  const other = await pack(OTHER ?? ME, { faceId: 'fpush02' });
  if (OTHER) {
    await assert.rejects(tool.push(p.id, await put('other.face', other), env, { people: PEOPLE }), /달라요/);
    // 처리 폴더를 지운 뒤(clean)에도 문지기 사진 목록의 인물로 견준다
    await tool.clean(p.id);
    await assert.rejects(tool.push(p.id, await put('other2.face', other), env, { people: PEOPLE }), /달라요/);
    assert.equal((await tool.push(p.id, join(work, p.id, 'other2.face'), env, { people: PEOPLE, force: true })).ok, true, '--force는 몸이 달라도 올린다');
  }
  assert.equal((await tool.push(p.id, await put('good.face', good), env, { people: PEOPLE })).ok, true);
  assert.equal([...gate.env.FACES.map.keys()].filter(k => k.startsWith('result/')).length, 1);
  await assert.rejects(tool.push(p.id, await put('../x.face', good), env, { people: PEOPLE }), /밖의 묶음/, '처리 폴더 밖(남의 묶음)은 막는다');
});

test('시험 문지기도 사진 7일 자동 삭제를 흉내 낸다(그림은 남긴다)', async t => {
  const gate = await startLocalGate({ port: 0 });
  t.after(() => gate.close());
  fresh({ profile: { birthDate: '1990-01-01' } });
  globalThis.RUNEE_FACE_GATE = gate.url;
  await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  const id = await keyHash(face.read(store).key);
  const up = await fetch(`${gate.url}/v1/admin/result/${id}`, { method: 'PUT', body: await pack(), headers: { Authorization: `Bearer ${gate.adminToken}`, 'X-Runee-Version': 'v0001' } });
  assert.equal(up.status, 200);
  assert.equal(await gate.sweep(), 0, '7일 전에는 지우지 않는다');
  assert.equal(await gate.sweep(Date.now() + 7 * 86400_000 + 1000), 1, '7일이 지나면 사진을 지운다');
  assert.deepEqual([...gate.env.FACES.map.keys()], [`result/${id}.face`]);
  assert.equal((await face.check(store)).state, 'ready', '그림은 그대로 받을 수 있다');
});

test('화면 글: 겁주는 말·재촉·결제 안내가 없고, 동의에 꼭 들어갈 것이 다 있다', () => {
  const all = JSON.stringify(FACE);
  for (const bad of [/측정|근력|부상/, /벌칙|패널티|실패한/, /결제|구매|유료/, /서둘러|지금 바로|마감/, /축하합니다|획득/]) assert.doesNotMatch(all, bad);
  const consent = FACE.consent.join(' ');
  for (const must of [/그림을 만드는 데만/, /OpenAI/, /미국/, /운영자는 보통 사진을 열어 보지 않아요/, /7일/, /그대로 쓸 수 있어요/, /언제든 지울 수/]) assert.match(consent, must);
  assert.match(FACE.adultCheck, /만 19세/);
  assert.match(FACE.aiLine, /생성형 AI/);
  assert.doesNotMatch(all, /문지기|해시|R2|Cloudflare|보관함 이름/, '만드는 사람 말이 화면에 없다');
});

test('닮은 러너 화면을 열 때: 3시간 안이어도 그림이 왔는지 묻고, 같은 화면에서 1분 안에는 다시 묻지 않는다', async t => {
  const gate = await startLocalGate({ port: 0 });
  t.after(() => gate.close());
  fresh({ profile: { birthDate: '1990-01-01' } });
  globalThis.RUNEE_FACE_GATE = gate.url;
  await face.sendPhoto(store, jpeg(), { consent: CONSENT });
  let asks = 0;
  const counted = (u, i) => { if (String(u).includes('/v1/result') && !String(u).includes('/pack')) asks++; return fetch(u, i); };
  const t0 = new Date('2026-12-16T09:00:00Z');
  await face.onOpen(store, { fetchImpl: counted, now: t0 });                       // 앱을 열 때(처음이라 물음)
  assert.equal(asks, 1);
  await face.onOpen(store, { fetchImpl: counted, now: new Date(+t0 + 30 * 60_000) });   // 3시간 규칙: 막힘
  assert.equal(asks, 1, '앱을 열 때는 3시간에 한 번만');
  const screen = { fetchImpl: counted, every: face.SCREEN_CHECK_EVERY_MS };
  await face.onOpen(store, { ...screen, now: new Date(+t0 + 30 * 60_000 + 10_000) });  // 화면 열기: 바로 물음(마지막 물음에서 30분 지남)
  assert.equal(asks, 2, '화면을 열면 3시간이 안 됐어도 묻는다');
  const r = await face.onOpen(store, { ...screen, now: new Date(+t0 + 30 * 60_000 + 40_000) });  // 30초 뒤
  assert.equal(r.reason, 'recent');
  assert.equal(asks, 2, '1분 안에는 다시 묻지 않는다');
  await face.onOpen(store, { ...screen, now: new Date(+t0 + 30 * 60_000 + 80_000) });   // 70초 뒤
  assert.equal(asks, 3);
});

test('화면 글: 동의에 "사진은 OpenAI만 받고 운영자는 보통 열지 않는다"가 있고, 옛 "직접 봐요"는 없다. 와이파이 안내도 있다', () => {
  const consent = FACE.consent.join(' ');
  assert.match(consent, /OpenAI/);
  assert.match(consent, /운영자는 보통 사진을 열어 보지 않아요/);
  assert.match(consent, /꼭 필요할 때만/);
  assert.doesNotMatch(consent, /직접 봐요/);
  assert.match(FACE.wifiNote, /와이파이/);
  assert.match(FACE.wifiNote, /10MB/);
  assert.ok(CONSENT_VERSION >= 2, '문구를 바꿨으니 동의 판을 올렸다');
});
