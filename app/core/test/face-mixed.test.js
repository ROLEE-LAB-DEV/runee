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

const PEOPLE = character.WHOLE_PEOPLE;
const ME = 'round-buzz' in PEOPLE ? 'round-buzz' : Object.keys(PEOPLE)[0];
const sha = async b => createHash('sha256').update(b).digest('hex');
const fake = (seed, n = 200) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed.length * 7 + seed.charCodeAt(seed.length - 1)) % 256);
const PREVIEW_HAIRS = ['two-block', 'dandy', 'side-part', 'short-curly', 'as-perm', 'half-bun'];

/** 시험 묶음: L1·L5 서기·달리기 + 지도, 서기에만 안경 층. hair·stats·glasses·미리보기를 고를 수 있다 */
async function pack({ faceId = 'fphoto1', v = 'v0001', hair = 'photo', previews = [], stats = true, glasses = true, seed = '' } = {}) {
  const files = [], st = {}, gl = {};
  for (const s of [1, 5]) for (const p of ['stand', 'run']) {
    const id = `${ME}-L${s}-${p}`;
    files.push({ n: `whole/${id}.webp`, bytes: fake(seed + id) }, { n: `whole/${id}-mask.webp`, bytes: fake(seed + 'm' + id) });
    st[id] = [21.5, 6.1, 9.3];
    if (p === 'stand') { files.push({ n: `whole/${id}-glasses.webp`, bytes: fake(seed + 'g' + id) }); gl[id] = [100, 210, 120, 48]; }
  }
  for (const h of previews) files.push({ n: `preview/${h}.jpg`, bytes: fake(seed + 'p' + h, 120) });
  const meta = { person: ME, bodyType: PEOPLE[ME].bodyType, made: '2026-12-18', hair };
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
  assert.ok(face.artThumb(store, 'photo').endsWith(`whole/${ME}-L1-stand.webp`), '사진 머리 칸은 서기 그림');
  assert.equal(face.askHair(store, 'photo'), false, '사진 머리는 신청 대상이 아니다');
  assert.equal(face.askHair(store, 'mohawk'), false);
  assert.equal(face.askHair(store, 'bob', new Date('2026-12-18T10:00:00Z')), true);
  assert.equal(face.askHair(store, 'side-part', new Date('2026-12-18T10:01:00Z')), true, '다른 머리를 고르면 마지막 것으로');
  assert.deepEqual(face.read(store).ask, { hair: 'side-part', at: '2026-12-18T10:01:00.000Z', base: 'fphoto1' });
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

test('백업·새 폰: 머리별 묶음 목록·고른 머리·신청이 함께 가고 그림·미리보기·기준값은 안 간다. 되살린 폰은 받을 묶음을 다시 받는다', async () => {
  fresh();
  face.ensureKey(store);
  await face.importFile(store, await pack({ previews: PREVIEW_HAIRS }));
  await face.importFile(store, await pack({ faceId: 'fside01', hair: 'side-part', seed: 's' }));
  face.askHair(store, 'dandy');
  const sides = face.read(store).arts['side-part'].sha;
  const json = JSON.stringify(makeBackup(store));
  assert.ok(json.length < 20000, '그림 바이트 없음');
  assert.ok(!json.includes('faceMeta'), '기준값 표는 백업에 없다');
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
