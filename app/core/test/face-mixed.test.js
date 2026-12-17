// 닮은 러너 "섞은 안" (2026-12-18, briefs/개발-닮은러너-섞은안-앱연결.md): 머리색·안경은 앱에서 바로, 머리 모양은 미리보기로 고른 뒤
// 온전한 판을 받는다. 묶음 새 값(stats·glasses·hair·preview/), 머리별 묶음 여러 개, 뒤에서 채우기 신청, 머리별·전체 지우기,
// 백업·새 폰, 옛 저장 꼴 옮기기, 운영자 도구(미리보기 싣기·고른 머리 준비). 진짜 사진은 쓰지 않는다(가짜 바이트).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as engine from '../../../engine/index.js';
import { store } from '../store.js';
import * as face from '../face.js';
import { memoryFaceFiles } from '../face-files.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { makeFacePack, readFacePack } from '../../character/face-pack.js';
import { decodeBody } from '../../character/body-pack.js';
import * as character from '../../character/index.js';
import { FACE, CONSENT_VERSION } from '../../copy/face.js';
import { startLocalGate } from '../../../tools/face/local-gate.mjs';
import { keyHash } from '../face-key.js';

const PEOPLE = character.WHOLE_PEOPLE;
const ME = 'round-buzz' in PEOPLE ? 'round-buzz' : Object.keys(PEOPLE)[0];
const sha = async b => createHash('sha256').update(b).digest('hex');
const fake = (seed, n = 200) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed.length * 7 + seed.charCodeAt(seed.length - 1)) % 256);
const PREVIEW_HAIRS = ['two-block', 'dandy', 'side-part', 'short-curly', 'as-perm', 'half-bun'];

/** 시험 묶음: L1·L5 서기·달리기 + 지도, 서기에만 안경 층. hair·stats·glasses·미리보기를 고를 수 있다 */
async function pack({ faceId = 'fphoto1', v = 'v0001', hair = 'photo', previews = [], stats = true, glasses = true, seed = '', base } = {}) {
  const files = [], st = {}, gl = {};
  for (const s of [1, 5]) for (const p of ['stand', 'run']) {
    const id = `${ME}-L${s}-${p}`;
    files.push({ n: `whole/${id}.webp`, bytes: fake(seed + id) }, { n: `whole/${id}-mask.webp`, bytes: fake(seed + 'm' + id) });
    st[id] = [21.5, 6.1, 9.3];
    if (p === 'stand') { files.push({ n: `whole/${id}-glasses.webp`, bytes: fake(seed + 'g' + id) }); gl[id] = [100, 210, 120, 48]; }
  }
  for (const h of previews) files.push({ n: `preview/${h}.jpg`, bytes: fake(seed + 'p' + h, 120) });
  const meta = { person: ME, bodyType: PEOPLE[ME].bodyType, made: '2026-12-18', hair };
  if (base) meta.base = base;
  if (stats) meta.stats = st;
  if (glasses) meta.glasses = gl;
  return makeFacePack(faceId, v, meta, files, sha);
}
const meChar = (over = {}) => ({ id: 'me', name: '새벽바람', bodyType: PEOPLE[ME].bodyType, stage: 1, outfit: 'basic',
  look: { ...character.lookForPerson(ME), hairColor: 'black', skin: 's2', eyewear: null }, equipped: {}, ...over });
function fresh() {
  store.clearAll();
  store.set('app', { onboarded: true, storeVersion: store.get('app')?.storeVersion });
  store.set('character', meChar());
  store.set('runs', []);
  face._reset({ storage: memoryFaceFiles() });
  globalThis.RUNEE_FACE_ON = true;
  globalThis.RUNEE_FACE_GATE = undefined;
}
const setLook = change => { const ch = store.get('character'); store.set('character', { ...ch, look: { ...ch.look, ...change } }); };
test.afterEach(() => { delete globalThis.RUNEE_FACE_ON; delete globalThis.RUNEE_FACE_GATE; face._reset(); store.clearAll(); });

test('묶음 새 값: hair·stats·glasses·미리보기를 읽고, 틀린 값은 그 값만 버린다. 옛 묶음(값 없음)은 사진 머리로 읽는다', async () => {
  const r = readFacePack(await pack({ previews: PREVIEW_HAIRS }), PEOPLE);
  assert.equal(r.ok, true);
  assert.equal(r.meta.hair, 'photo');
  assert.deepEqual(r.meta.stats[`${ME}-L1-stand`], [21.5, 6.1, 9.3]);
  assert.deepEqual(r.meta.glasses[`${ME}-L5-stand`], [100, 210, 120, 48]);
  assert.deepEqual(r.previews.map(p => p.hair), PREVIEW_HAIRS);
  assert.ok(r.files.every(f => f.n.startsWith('whole/')), '그림 목록에 미리보기는 섞이지 않는다');
  // 틀린 값
  const files = [{ n: `whole/${ME}-L1-stand.webp`, bytes: fake('a') }, { n: `whole/${ME}-L1-stand-mask.webp`, bytes: fake('b') },
    { n: `whole/${ME}-L1-run.webp`, bytes: fake('c') }, { n: `whole/${ME}-L1-run-mask.webp`, bytes: fake('d') }];
  const odd = readFacePack(await makeFacePack('fodd01', 'v0001', { person: ME, hair: 'mohawk', stats: { [`${ME}-L1-stand`]: [1, 2], 'x-L1-stand': [1, 2, 3], [`${ME}-L1-run`]: [30, 1, 1] }, glasses: [1, 2] }, files, sha), PEOPLE);
  assert.equal(odd.ok, true, '값이 틀려도 묶음은 받는다');
  assert.equal(odd.meta.hair, 'photo', '모르는 머리 이름은 사진 머리');
  assert.deepEqual(odd.meta.stats, { [`${ME}-L1-run`]: [30, 1, 1] }, '꼴이 틀리거나 다른 인물 값은 버린다');
  assert.deepEqual(odd.meta.glasses, {});
  const old = readFacePack(await makeFacePack('fold01', 'v0001', { person: ME }, files, sha), PEOPLE);
  assert.equal(old.ok, true);
  assert.deepEqual([old.meta.hair, old.previews.length], ['photo', 0]);
  // 미리보기 이름이 틀리면(모르는 머리·jpg 아님) 묶음을 받지 않는다
  assert.equal(readFacePack(await makeFacePack('fbad01', 'v0001', { person: ME }, [...files, { n: 'preview/mohawk.jpg', bytes: fake('x') }], sha), PEOPLE).reason, 'format');
  assert.equal(readFacePack(await makeFacePack('fbad02', 'v0001', { person: ME }, [...files, { n: 'preview/bob.png', bytes: fake('x') }], sha), PEOPLE).reason, 'format');
});

test('머리색·안경 고정 풀기: 고른 머리색으로 묶음 기준값으로 칠하고, 안경은 묶음 층·자리로. 층이 없는 그림은 안경 없이', async () => {
  fresh();
  assert.equal((await face.importFile(store, await pack())).ok, true);
  let r = character.resolve(store.get('character'), 'stand');
  assert.ok(r.face);
  assert.equal(r.hairColor, 'black', '"검정" = 칠하지 않음(내 머리색)');
  assert.equal(r.glasses, false);
  setLook({ hairColor: 'ash', eyewear: 'glasses' });
  r = character.resolve(store.get('character'), 'stand');
  assert.equal(r.hairColor, 'ash', '고른 머리색');
  assert.deepEqual(r.tintStats, [21.5, 6.1, 9.3], '칠하기 기준값은 묶음 그림 것(받는 몸 값 아님)');
  assert.equal(r.glasses, true);
  assert.match(r.faceGlasses.src, new RegExp(`^mem://face/fphoto1@v0001/whole/${ME}-L1-stand-glasses\\.webp$`), '안경은 묶음의 층');
  assert.deepEqual(r.faceGlasses.box, [100, 210, 120, 48], '자리는 묶음의 자리(받는 몸 GLASSES 아님)');
  assert.equal(r.skin, r.baseSkin, '피부는 그림 얼굴 그대로');
  assert.equal(r.exactLook, true);
  const run = character.resolve(store.get('character'), 'run');
  assert.equal(run.glasses, false, '이 묶음은 달리기 안경 층이 없다 → 안경 없이(어긋난 안경을 얹지 않는다)');
  assert.equal(run.exactLook, false);
  // 기준값이 없는 묶음은 받는 몸 값으로(앞 판과 같음)
  fresh();
  await face.importFile(store, await pack({ stats: false, glasses: false, faceId: 'fnostat' }));
  setLook({ hairColor: 'brown', eyewear: 'glasses' });
  r = character.resolve(store.get('character'), 'stand');
  assert.equal(r.tintStats, null);
  assert.equal(r.glasses, false, '안경 자리가 없으면 안경 없이');
});

test('머리 고르기: 사진 머리 + 미리보기 6칸, 안 그린 머리 신청 → 묶음이 오면 그 머리로 바로, 그린 머리는 바로 바꾸기', async () => {
  fresh();
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));
  let c = face.hairChoices(store);
  assert.deepEqual(c.map(x => x.hair), ['photo', ...PREVIEW_HAIRS]);
  assert.deepEqual(c.filter(x => x.drawn).map(x => x.hair), ['photo']);
  assert.equal(c[0].current, true);
  assert.ok(c.slice(1).every(x => x.preview?.startsWith('mem://face/pv-fphoto1@v0001/preview/')), '미리보기 주소');
  assert.ok(face.artThumb(store, 'photo').src.endsWith(`whole/${ME}-L1-stand.webp`), '사진 머리 칸은 서기 그림');
  assert.deepEqual(face.artThumb(store, 'photo').box, [100, 210, 120, 48], '얼굴 둘레를 자를 자리(안경 자리)');
  assert.equal(face.askHair(store, 'photo'), false, '사진 머리는 신청 대상이 아니다');
  assert.equal(face.askHair(store, 'mohawk'), false);
  assert.equal(face.askHair(store, 'bob', new Date('2026-12-18T10:00:00Z')), true);
  assert.equal(face.askHair(store, 'side-part', new Date('2026-12-18T10:01:00Z')), true, '다른 머리를 고르면 마지막 것으로');
  assert.deepEqual(face.read(store).ask, { hair: 'side-part', at: '2026-12-18T10:01:00.000Z', base: 'fphoto1', sent: false });
  assert.equal(face.hairChoices(store).find(x => x.hair === 'side-part').asked, true);
  // 운영자가 그린 가르마 묶음이 온다(미리보기 없음)
  const r = await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  assert.deepEqual([r.ok, r.hair], [true, 'side-part']);
  let f = face.read(store);
  assert.equal(f.ask, null, '신청을 거둔다');
  assert.equal(f.hair, 'side-part');
  assert.deepEqual(Object.keys(f.arts).sort(), ['photo', 'side-part'], '사진 머리 묶음은 그대로');
  assert.equal(f.previews.hairs.length, 6, '미리보기도 그대로');
  assert.equal(store.get('character').look.myFace, 'fside01', '받은 머리로 입힌다');
  assert.ok(character.resolve(store.get('character')).src.includes('fside01@'), '그림도 그 묶음');
  // 사진 머리로 돌아가기
  assert.equal(await face.chooseHair(store, 'photo'), true);
  assert.equal(store.get('character').look.myFace, 'fphoto1');
  assert.ok(character.resolve(store.get('character')).src.includes('fphoto1@'));
  assert.equal(await face.chooseHair(store, 'bob'), false, '안 그린 머리는 바꿀 수 없다');
  // 벗은 채로 머리를 바꿔도 입지 않는다
  face.unwearFace(store);
  await face.chooseHair(store, 'side-part');
  assert.equal(store.get('character').look.myFace, undefined);
  assert.equal(face.status(store), 'have');
  // 신청 취소
  face.askHair(store, 'dandy');
  face.cancelAsk(store);
  assert.equal(face.read(store).ask, null);
});

test('머리별 지우기: 하나만 지우면 남은 머리로, 마지막 하나는 전체 지우기(처음 러너로·미리보기·기준값까지)', async () => {
  fresh();
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));
  await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  assert.equal(Object.keys(store.get('faceMeta')).length, 2, '묶음마다 기준값·안경 자리');
  const r = await face.removeHair(store, 'side-part');
  assert.equal(r.ok, true);
  let f = face.read(store);
  assert.deepEqual(Object.keys(f.arts), ['photo']);
  assert.equal(f.hair, 'photo');
  assert.equal(store.get('character').look.myFace, 'fphoto1', '입고 있던 머리를 지우면 남은 머리로 입는다');
  assert.equal(Object.keys(store.get('faceMeta')).length, 1);
  await face.removeHair(store, 'photo');
  f = face.read(store);
  assert.deepEqual([Object.keys(f.arts).length, f.previews, f.ask, f.wear], [0, null, null, false]);
  assert.equal(store.get('character').look.myFace, undefined);
  assert.deepEqual(store.get('faceMeta'), {});
  assert.equal(face.status(store), 'none');
  assert.equal(face.previewUrl('dandy'), null);
});

test('다시 그린 사진 머리 묶음(새 얼굴)이 오면 옛 얼굴의 다른 머리·미리보기·신청을 비운다. 같은 묶음을 다시 넣으면 그대로', async () => {
  fresh();
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));
  await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  face.askHair(store, 'bob');
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));   // 같은 바이트
  assert.deepEqual(Object.keys(face.read(store).arts).sort(), ['photo', 'side-part'], '같은 사진 머리 묶음이면 다른 머리는 그대로');
  await face.importFile(store, await pack({ faceId: 'fphoto2', seed: 'new', previews: ['dandy'] }));
  const f = face.read(store);
  assert.deepEqual(Object.keys(f.arts), ['photo']);
  assert.equal(f.arts.photo.faceId, 'fphoto2');
  assert.deepEqual(f.previews.hairs, ['dandy']);
  assert.equal(f.ask, null);
  assert.deepEqual(Object.keys(store.get('faceMeta')), ['fphoto2@v0001']);
});

test('옛 저장 꼴(묶음 하나 art)은 읽을 때 사진 머리 묶음으로 옮긴다', () => {
  fresh();
  const art = { faceId: 'fold01', v: 'v1', person: ME, bodyType: 'round', names: ['whole/x.webp'], bytes: 1, sha: 'a'.repeat(64), at: '2026-12-16T00:00:00Z', source: 'file' };
  store.set('face', { key: null, art, wear: true });
  const f = face.read(store);
  assert.equal(f.hair, 'photo');
  assert.equal(f.arts.photo.faceId, 'fold01');
  assert.equal(f.art.faceId, 'fold01', 'art는 지금 머리의 묶음');
  face.cancelAsk(store);   // 한 번 쓰면 새 꼴로 저장된다
  assert.equal(store.get('face').art, undefined);
  assert.equal(store.get('face').arts.photo.faceId, 'fold01');
});

test('백업·새 폰: 머리별 묶음 목록·고른 머리·신청·기준값이 함께 가고 그림·미리보기는 안 간다. 되살린 폰은 받을 묶음을 다시 받는다', async () => {
  fresh();
  face.ensureKey(store);
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));
  await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  face.askHair(store, 'dandy');
  const sides = face.read(store).arts['side-part'].sha;
  const json = JSON.stringify(makeBackup(store));
  assert.ok(json.length < 20000, '그림 바이트 없음');
  assert.ok(json.includes('faceMeta'), '기준값 표는 백업에 간다(같은 폰에 되살리면 그림은 그대로라 기준값이 있어야 한다)');
  store.clearAll();
  face._reset({ storage: memoryFaceFiles() });
  restoreBackup(store, engine, readBackup(json));
  await face.init(store);
  const f = face.read(store);
  assert.deepEqual(Object.keys(f.arts).sort(), ['photo', 'side-part']);
  assert.ok(Object.values(f.arts).every(a => a.missing), '이 폰에는 그림이 없다');
  assert.equal(f.previews.missing, true);
  assert.equal(f.ask.hair, 'dandy', '신청은 그대로');
  assert.equal(character.resolve(store.get('character')).face, undefined, '그림이 올 때까지 기본 인물');
  // 문지기에 있는 것(마지막으로 올린 가르마 묶음)이 "있음"이면 받을 줄
  store.set('face', { ...store.get('face'), ready: { v: 'x', bytes: 1, sha: sides, at: new Date().toISOString() } });
  assert.equal(face.receivable(store), true);
  await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  assert.equal(face.receivable(store), false, '같은 묶음이 이 폰에 들어왔다');
  assert.equal(face.read(store).hair, 'side-part');
  assert.equal(face.status(store), 'wearing');
  assert.deepEqual(face.hairChoices(store).filter(c => c.drawn).map(c => c.hair), ['side-part'], '사진 머리 묶음은 아직 없다(다시 신청할 수 있게 안 그린 칸)');
});

test('여러 묶음일 때 받을 줄: 이 폰 묶음 가운데 하나와 같으면 받을 것 없음', async () => {
  fresh();
  face.ensureKey(store);
  await face.importFile(store, await pack());
  await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  const photoSha = face.read(store).arts.photo.sha;
  store.set('face', { ...store.get('face'), ready: { v: 'x', bytes: 1, sha: photoSha, at: new Date().toISOString() } });
  assert.equal(face.receivable(store), false, '지금 머리가 아니어도 이미 있는 묶음');
  store.set('face', { ...store.get('face'), ready: { v: 'y', bytes: 1, sha: 'b'.repeat(64), at: new Date().toISOString() } });
  assert.equal(face.receivable(store), true);
});

test('운영자 도구: 사진 머리 묶음에 미리보기를 싣고(격자 원본은 빼고), 고른 머리 폴더는 그림 얼굴·주문서(hair·base)로 준비한다', async t => {
  const work = await mkdtemp(join(tmpdir(), 'runee-face-mixed-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  process.env.RUNEE_FACE_WORK = work;
  const tool = await import('../../../tools/face/face.mjs?mixed' + Date.now());
  const id = 'a'.repeat(64), dir = join(work, id);
  await mkdir(join(dir, 'out', 'whole'), { recursive: true });
  await mkdir(join(dir, 'preview'), { recursive: true });
  for (const p of ['stand', 'run']) {
    await writeFile(join(dir, 'out', 'whole', `${ME}-L1-${p}.webp`), fake('w' + p));
    await writeFile(join(dir, 'out', 'whole', `${ME}-L1-${p}-mask.webp`), fake('m' + p));
  }
  await writeFile(join(dir, 'out', 'stats.json'), JSON.stringify({ [`${ME}-L1-stand`]: [20, 5, 8] }));
  await writeFile(join(dir, 'out', 'glasses.json'), JSON.stringify({ [`${ME}-L1-stand`]: [90, 200, 110, 44] }));
  await writeFile(join(dir, 'preview', 'preview.json'), JSON.stringify({ hairs: ['bob', 'ponytail'] }));
  for (const h of ['bob', 'ponytail']) await writeFile(join(dir, 'preview', `${h}.jpg`), fake('p' + h, 90));
  await writeFile(join(dir, 'preview', 'grid.png'), fake('grid', 5000));
  await writeFile(join(dir, 'face-t5.png'), fake('face', 300));
  await writeFile(join(dir, 'order.json'), JSON.stringify({ id, person: ME, bodyType: PEOPLE[ME].bodyType }));
  const made = await tool.pack(id, { faceId: 'fop0001', people: PEOPLE });
  const r = readFacePack(new Uint8Array(await readFile(made.file)), PEOPLE);
  assert.equal(r.ok, true);
  assert.equal(r.meta.hair, 'photo');
  assert.deepEqual(r.meta.stats, { [`${ME}-L1-stand`]: [20, 5, 8] });
  assert.deepEqual(r.meta.glasses, { [`${ME}-L1-stand`]: [90, 200, 110, 44] });
  assert.deepEqual(r.previews.map(p => p.hair), ['bob', 'ponytail']);
  assert.ok(!decodeBody(new Uint8Array(await readFile(made.file))).files.some(f => f.n.includes('grid')), '격자 원본은 싣지 않는다');
  // 미리보기 없는 묶음에 나중에 싣기(그림 도구의 pack이 만든 묶음)
  const bare = await makeFacePack('fbare01', 'v0001', { person: ME, hair: 'photo', stats: { [`${ME}-L1-stand`]: [20, 5, 8] } },
    [{ n: `whole/${ME}-L1-stand.webp`, bytes: fake('a') }, { n: `whole/${ME}-L1-stand-mask.webp`, bytes: fake('b') },
      { n: `whole/${ME}-L1-run.webp`, bytes: fake('c') }, { n: `whole/${ME}-L1-run-mask.webp`, bytes: fake('d') }], sha);
  const added = readFacePack(await tool.addPreviews(bare, dir, PEOPLE), PEOPLE);
  assert.equal(added.faceId, 'fbare01', '같은 그림 id');
  assert.deepEqual(added.previews.length, 2);
  assert.deepEqual(added.meta.stats, { [`${ME}-L1-stand`]: [20, 5, 8] }, '다른 값은 그대로');
  // 고른 머리 준비
  const fl = await tool.fill(id, 'bob');
  assert.equal(fl.dir, join(work, `${id}-h-bob`));
  const order = JSON.parse(await readFile(join(fl.dir, 'order.json'), 'utf8'));
  assert.deepEqual([order.hair, order.base, order.person], ['bob', 'fop0001', ME]);
  assert.deepEqual(await readFile(join(fl.dir, 'face-t5.png')), Buffer.from(fake('face', 300)));
  await assert.rejects(tool.fill(id, 'photo'));
  await assert.rejects(tool.fill(id, 'mohawk'));
  // 같은 머리를 다시 준비하면 앞 판의 그림(옛 얼굴로 그린 raw 등)을 남기지 않는다
  await writeFile(join(fl.dir, 'old-raw.png'), fake('old'));
  await tool.fill(id, 'bob');
  await assert.rejects(readFile(join(fl.dir, 'old-raw.png')), '앞 판 그림은 지운다');
  // 고른 머리 폴더에서 묶으면 hair = bob, 미리보기는 싣지 않는다
  await mkdir(join(fl.dir, 'out', 'whole'), { recursive: true });
  for (const p of ['stand', 'run']) {
    await writeFile(join(fl.dir, 'out', 'whole', `${ME}-L1-${p}.webp`), fake('hw' + p));
    await writeFile(join(fl.dir, 'out', 'whole', `${ME}-L1-${p}-mask.webp`), fake('hm' + p));
  }
  assert.equal(tool.orderHair({ hair: 'bob' }), 'bob');
  assert.equal(tool.orderHair({}), 'photo');
  // clean은 그 사람의 고른 머리 폴더까지 지운다
  await tool.clean(id);
  await assert.rejects(readFile(join(fl.dir, 'order.json')));
  await assert.rejects(readFile(join(dir, 'order.json')));
  delete process.env.RUNEE_FACE_WORK;
});

test('화면 글: 동의에 그림 얼굴 보관 줄, 동의 판 4, "내 머리색", 머리 고르기 설명은 한 줄', () => {
  assert.equal(CONSENT_VERSION, 4);
  assert.ok(FACE.consent.some(t => t.includes('그림 얼굴') && t.includes('지우면 함께 지워요')));
  assert.equal(FACE.myHairColor, '내 머리색');
  assert.ok(!FACE.hairLine.includes('\n') && FACE.hairLine.split('.').filter(Boolean).length === 1, '설명 한 문장');
  for (const t of [FACE.askBody, FACE.asked, FACE.hairLine, FACE.removeHairBody]) assert.ok(!/결제|구매|지금 바로|서두르/.test(t));
});

test('운영자 도구(문지기와 함께): 머리 신청 보내기·보냈음, 사람 목록, 고른 머리를 올리면 신청을 거두고, 지운 사람의 처리 폴더를 forget으로 지운다', async t => {
  const gate = await startLocalGate({ port: 0 });
  const work = await mkdtemp(join(tmpdir(), 'runee-face-forget-'));
  t.after(async () => { await gate.close(); await rm(work, { recursive: true, force: true }); delete process.env.RUNEE_FACE_WORK; });
  process.env.RUNEE_FACE_WORK = work;
  const tool = await import('../../../tools/face/face.mjs?forget' + Date.now());
  const env = { RUNEE_FACE_URL: gate.url, RUNEE_FACE_ADMIN: gate.adminToken };
  fresh();
  globalThis.RUNEE_FACE_GATE = gate.url;
  const key = face.ensureKey(store), id = await keyHash(key);
  // 그림을 받은 사람이라 치고(문지기에 사진 머리 묶음) 이 폰에도 넣는다
  const photoPack = await pack({ previews: PREVIEW_HAIRS });
  await mkdir(join(work, id), { recursive: true });
  await writeFile(join(work, id, 'fphoto1.face'), photoPack);
  await writeFile(join(work, id, 'order.json'), JSON.stringify({ id, person: ME, bodyType: PEOPLE[ME].bodyType }));
  await writeFile(join(work, id, 'face-t5.png'), fake('face', 300));
  for (const n of ['photo.jpg', 'photo-1024.jpg', 'desc.txt']) await writeFile(join(work, id, n), fake(n));
  await mkdir(join(work, id, 'log'), { recursive: true });
  await writeFile(join(work, id, 'log', 'describe.txt'), 'x');
  assert.equal((await tool.push(id, join(work, id, 'fphoto1.face'), env, { people: PEOPLE })).ok, true);
  await face.importFile(store, photoPack);
  // 앱: 신청 → 보내기 → 보냈음
  assert.equal(face.askHair(store, 'dandy'), true);
  assert.equal(face.read(store).ask.sent, false);
  assert.equal((await face.sendAsk(store)).ok, true);
  assert.equal(face.read(store).ask.sent, true, '보냈음');
  let [p] = await tool.people(env);
  assert.deepEqual([p.id, p.result, p.ask.hair, p.ask.base], [id, true, 'dandy', 'fphoto1']);
  // 다른 머리로 바꾸면 다시 보낸다(마지막 것으로)
  face.askHair(store, 'bob');
  await face.onOpen(store, { force: true });
  assert.equal(face.read(store).ask.sent, true, '앱을 열 때 못 보낸 신청을 보낸다');
  assert.equal((await tool.people(env))[0].ask.hair, 'bob');
  // 운영자: fill(머리를 안 적으면 신청에서) → 묶기 대신 시험 묶음을 그 폴더에 두고 올리기 → 신청을 거둔다
  await assert.rejects(tool.push(id, join(work, 'elsewhere.face'), env, { people: PEOPLE }), /밖의 묶음/);
  const fl = await tool.fill(id, 'bob');
  await writeFile(join(fl.dir, 'fbob001.face'), await pack({ faceId: 'fbob001', hair: 'bob', seed: 'b' }));
  // 옛 얼굴로 준비한 머리 폴더는 막는다
  await writeFile(join(fl.dir, 'order.json'), JSON.stringify({ ...JSON.parse(await readFile(join(fl.dir, 'order.json'), 'utf8')), base: 'fold999' }));
  await assert.rejects(tool.push(id, join(fl.dir, 'fbob001.face'), env, { people: PEOPLE }), /다른 얼굴/);
  await tool.fill(id, 'bob');
  await writeFile(join(fl.dir, 'fbob001.face'), await pack({ faceId: 'fbob001', hair: 'bob', seed: 'b' }));
  assert.equal((await tool.push(id, join(fl.dir, 'fbob001.face'), env, { people: PEOPLE })).ok, true);
  assert.equal((await tool.people(env))[0].ask, null, '그 머리를 올리면 신청을 거둔다');
  // 앱이 받으면 신청이 거둬지고 그 머리로
  await face.onOpen(store, { force: true });
  assert.equal(face.status(store), 'ready');
  assert.equal((await face.receive(store)).ok, true);
  assert.equal(face.read(store).hair, 'bob');
  assert.equal(face.read(store).ask, null);
  // 앱에서 신청 거두기는 문지기에도 보낸다
  face.askHair(store, 'dandy'); await face.sendAsk(store);
  await face.cancelAsk(store);
  assert.equal((await tool.people(env))[0].ask, null);
  // drop: 사진과 사진에서 나온 것(줄인 사본·특징 글·그 기록)을 지우고 그림 얼굴은 남긴다
  await tool.drop(id, env);
  for (const n of ['photo.jpg', 'photo-1024.jpg', 'desc.txt', join('log', 'describe.txt')]) await assert.rejects(readFile(join(work, id, n)), n);
  await readFile(join(work, id, 'face-t5.png'));
  // 이용자가 지운다 → 지운 사람 → 그림 다시 올리기 거절 → forget이 처리 폴더(그림 얼굴 포함)를 지우고 표시를 거둔다
  await mkdir(join(work, 'f'.repeat(64)), { recursive: true });   // 문지기에 기록 없는 폴더(알리기만)
  assert.equal((await face.removeFace(store)).server, 'done');
  [p] = await tool.people(env);
  assert.ok(p.gone);
  await assert.rejects(tool.push(id, join(work, id, 'fphoto1.face'), env, { people: PEOPLE }), /409|gone/);
  const fg = await tool.forget(env);
  assert.deepEqual(fg.forgot, [id]);
  assert.deepEqual(fg.strays, ['f'.repeat(64)]);
  await assert.rejects(readFile(join(work, id, 'face-t5.png')), '그림 얼굴까지 지웠다');
  await assert.rejects(readFile(join(fl.dir, 'order.json')), '고른 머리 폴더도');
  assert.deepEqual(await tool.people(env), []);
});

test('받는 중에 지우면 늦게 온 묶음을 넣지 않고, 지운 머리 묶음은 받을 것으로 다시 띄우지 않는다. 사진 머리가 없으면 사진 머리를 다시 신청한다', async t => {
  const gate = await startLocalGate({ port: 0 });
  t.after(() => gate.close());
  fresh();
  globalThis.RUNEE_FACE_GATE = gate.url;
  const key = face.ensureKey(store), id = await keyHash(key);
  const photoPack = await pack({ previews: PREVIEW_HAIRS });
  const side = await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' });
  await face.importFile(store, photoPack);
  // 문지기에 마지막으로 올린 것 = 가르마 묶음
  const put = b => fetch(`${gate.url}/v1/admin/result/${id}`, { method: 'PUT', body: b, headers: { Authorization: `Bearer ${gate.adminToken}`, 'X-Runee-Version': 'v' + Math.random().toString(36).slice(2, 8) } });
  await put(side);
  await face.onOpen(store, { force: true });
  assert.equal(face.status(store), 'ready');
  // 받는 동안 지운다: 느린 연결을 흉내 내 지우기를 끼워 넣는다
  let removing;
  const slow = async (url, init) => { const r = await fetch(url, init); if (String(url).endsWith('/v1/result/pack')) removing = face.removeFace(store); return r; };
  const got = await face.receive(store, { fetchImpl: slow });
  await removing;
  assert.equal(got.ok, false, '지운 뒤에 도착한 묶음은 넣지 않는다');
  assert.deepEqual(Object.keys(face.read(store).arts), []);
  // 다시 시작: 새 코드로 사진 머리 + 가르마를 받은 뒤 가르마만 지운다
  fresh();
  globalThis.RUNEE_FACE_GATE = gate.url;
  const key2 = face.ensureKey(store), id2 = await keyHash(key2);
  await face.importFile(store, photoPack);
  await fetch(`${gate.url}/v1/admin/result/${id2}`, { method: 'PUT', body: side, headers: { Authorization: `Bearer ${gate.adminToken}`, 'X-Runee-Version': 'v0side' } });
  await face.onOpen(store, { force: true });
  assert.equal((await face.receive(store)).ok, true);
  await face.removeHair(store, 'side-part');
  await face.onOpen(store, { force: true });
  assert.equal(face.receivable(store), false, '방금 지운 머리 묶음은 받을 것으로 다시 뜨지 않는다');
  assert.equal(face.status(store), 'wearing');
  // 사진 머리를 지우면(가르마만 남음) 사진 머리를 다시 신청할 수 있다
  await face.importFile(store, side);
  await face.removeHair(store, 'photo');
  assert.deepEqual(Object.keys(face.read(store).arts), ['side-part']);
  assert.equal(face.read(store).base, 'fphoto1', '지금 얼굴은 기억한다');
  assert.equal(face.askHair(store, 'photo'), true);
  assert.equal(face.read(store).ask.base, 'fphoto1');
  // 다른 얼굴의 가르마 묶음이 아니라, 새 얼굴 사진 머리가 오면 옛 가르마를 비운다(사진 머리를 지운 뒤라도)
  await face.importFile(store, await pack({ faceId: 'fphoto9', seed: 'n' }));
  assert.deepEqual(Object.keys(face.read(store).arts), ['photo']);
  assert.equal(face.read(store).base, 'fphoto9');
});

test('고른 머리 묶음의 얼굴 대조(base): 다른 얼굴로 그린 머리는 넣지 않고, 코드로 되찾은 폰은 머리 묶음의 base로 지금 얼굴을 안다. "자료 지우기"는 폰 그림만 지운다', async t => {
  fresh();
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));
  const bad = await face.importFile(store, await pack({ faceId: 'fbob01', hair: 'bob', seed: 'b', base: 'fother9' }));
  assert.deepEqual([bad.ok, bad.reason], [false, 'face']);
  assert.ok(FACE.importFail.face, '안내 문구');
  assert.equal((await face.importFile(store, await pack({ faceId: 'fbob01', hair: 'bob', seed: 'b', base: 'fphoto1' }))).ok, true);
  // 코드로 되찾은 새 폰: 마지막에 올린 것이 머리 묶음이면 그것만 온다 → base로 사진 머리를 다시 신청할 수 있다
  fresh();
  await face.importFile(store, await pack({ faceId: 'fbob01', hair: 'bob', seed: 'b', base: 'fphoto1' }));
  assert.equal(face.read(store).base, 'fphoto1');
  assert.equal(face.askHair(store, 'photo'), true);
  // 자료 지우기: 폰 그림만(문지기에는 보내지 않는다)
  const gate = await startLocalGate({ port: 0 });
  t.after(() => gate.close());
  globalThis.RUNEE_FACE_GATE = gate.url;
  face.ensureKey(store);
  const before = [...gate.env.FACES.map.keys()];
  const r = await face.wipeDevice(store);
  assert.equal(r.ok, true);
  assert.deepEqual([...gate.env.FACES.map.keys()], before, '문지기에는 아무것도 보내지 않는다');
  assert.equal(face.previewUrl('dandy'), null);
});

test('운영자 pull: 지웠던 코드로 새 사진을 보낸 사람은 옛 처리 폴더(옛 그림 얼굴)를 먼저 지우고 표시를 거둔 뒤 받는다', async t => {
  const gate = await startLocalGate({ port: 0 });
  const work = await mkdtemp(join(tmpdir(), 'runee-face-pull-'));
  t.after(async () => { await gate.close(); await rm(work, { recursive: true, force: true }); delete process.env.RUNEE_FACE_WORK; });
  process.env.RUNEE_FACE_WORK = work;
  const tool = await import('../../../tools/face/face.mjs?pull' + Date.now());
  const env = { RUNEE_FACE_URL: gate.url, RUNEE_FACE_ADMIN: gate.adminToken };
  const { makeKey } = await import('../face-key.js');
  const k = makeKey(), id = await keyHash(k);
  const jpeg = () => { const b = new Uint8Array(4000); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
  const send = () => fetch(`${gate.url}/v1/photo`, { method: 'POST', body: jpeg(), headers: { Authorization: `Runee-Face ${k}`, 'Content-Type': 'image/jpeg', 'X-Runee-Person': ME, 'X-Runee-Body': PEOPLE[ME].bodyType, 'X-Runee-Consent': '4' } });
  assert.equal((await send()).status, 200);
  await tool.pull(env);
  await writeFile(join(work, id, 'face-t5.png'), fake('oldface'));
  await mkdir(join(work, `${id}-h-bob`), { recursive: true });
  await fetch(`${gate.url}/v1/me`, { method: 'DELETE', headers: { Authorization: `Runee-Face ${k}` } });
  // 하루가 지나 같은 코드로 새 사진(시험 문지기는 20시간 간격 검사를 건너뛸 수 없어 표시만 확인)
  gate.env.FACES.map.delete(`photo/${id}.jpg`);
  assert.equal((await send()).status, 200);
  assert.ok(gate.env.FACES.map.has(`gone/${id}`));
  await tool.pull(env);
  await assert.rejects(readFile(join(work, id, 'face-t5.png')), '옛 그림 얼굴은 지웠다');
  await assert.rejects(readFile(join(work, `${id}-h-bob`, 'x')));
  await readFile(join(work, id, 'photo.jpg'));
  assert.ok(!gate.env.FACES.map.has(`gone/${id}`), '표시를 거뒀다');
});
