// 닮은 러너 운영자 도구 (2026-12-16, design/A18 7장). 이 PC에서 본기지가 하루 한두 번 쓴다.
//   주소와 운영자 비밀값은 환경 변수로만 받는다(파일·코드에 적지 않는다):
//     $env:RUNEE_FACE_URL   = 'https://<문지기 주소>'
//     $env:RUNEE_FACE_ADMIN = '<운영자 비밀값>'   (wrangler secret put ADMIN_TOKEN 으로 넣은 값)
//   처리 폴더는 tools/face/work/ (git 밖, .gitignore). 사진은 그림을 만든 뒤 반드시 지운다(drop).
//
//   node tools/face/face.mjs list                       들어온 사진 목록
//   node tools/face/face.mjs pull                       그림이 아직 없는 사진을 work/<id>/photo.jpg 로 내려받기(+ order.json: 인물·체형)
//   (그림 그리기: 그림 방 도구. work/<id>/out/ 에 whole/<인물>-L<n>-<자세>[...].webp 와 -mask.webp 를 둔다)
//   node tools/face/face.mjs pack <id> [--face-id <이름>] work/<id>/out 을 묶어 work/<id>/<그림 id>.face 만들기
//   node tools/face/face.mjs push <id> [파일.face] [--force]  그림 묶음 검사 뒤 올리기(이용자 앱이 다음에 열 때 선물함에 뜬다).
//                                                       잘렸거나 그 사람이 고른 몸과 다른 묶음은 막는다(--force: 몸이 달라도 올림)
//   node tools/face/face.mjs drop <id>                  문지기의 사진 지우기 + 이 PC의 work/<id>/photo.jpg 지우기
//   node tools/face/face.mjs clean <id>                 이 PC의 work/<id> 폴더와 그 사람의 고른 머리 폴더(work/<id>-h-*)를 통째로 지우기
//                                                       (12-18 섞은 안: 그림 얼굴을 이용자가 닮은 러너를 지울 때까지 남기므로, 올린 뒤에는 drop만 한다)
//   (12-18 섞은 안)
//   node tools/face/face.mjs preview <폴더> [파일.face]  work/<폴더>/preview/ 의 머리 미리보기(preview.json의 머리, <머리>.jpg)를 묶음에 싣는다.
//                                                       push가 사진 머리 묶음에 미리보기가 없으면 저절로 싣는다
//   node tools/face/face.mjs fill <id> <머리>            고른 머리 판 준비: work/<id>-h-<머리>/ 에 그림 얼굴(face-t5.png)과 주문서(hair·base)를 둔다.
//                                                       → python -I art/전신/도구/face_draw.py all <id>-h-<머리> --hair <머리>
//                                                       → node tools/face/face.mjs push <id> work/<id>-h-<머리>/<묶음>.face
//   node tools/face/face.mjs people                     사람 목록(그림 있음·머리 신청·지운 사람)
//   node tools/face/face.mjs forget                     닮은 러너를 지운 사람의 처리 폴더(그림 얼굴 포함, work/<id>·<id>-h-*)를 지우고 문지기의 "지움" 표시를 거둔다
//   주문서 order.json: { id, person, bodyType, consent, at, hair: 'photo'|<머리>, base: <사진 머리 묶음 id>|null }
import { mkdir, readFile, writeFile, readdir, rm, stat, copyFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join, dirname, relative, resolve, sep } from 'node:path';
import { tmpdir, homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { makeFacePack, readFacePack, parsePreviewFile, isFaceHair, PHOTO_HAIR } from '../../app/character/face-pack.js';
import { decodeBody } from '../../app/character/body-pack.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const WORK = process.env.RUNEE_FACE_WORK || join(HERE, 'work');
const sha = async b => createHash('sha256').update(b).digest('hex');
const ID_RE = /^[a-f0-9]{64}$/;

function conf(env = process.env) {
  const url = String(env.RUNEE_FACE_URL ?? '').replace(/\/+$/, ''), token = env.RUNEE_FACE_ADMIN ?? '';
  if (!url || !token) throw new Error('RUNEE_FACE_URL 과 RUNEE_FACE_ADMIN 환경 변수를 먼저 넣어 주세요.');
  return { url, token };
}
async function api(path, init = {}, env) {
  const { url, token } = conf(env);
  const res = await fetch(url + path, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${await res.text().catch(() => '')}`);
  return res;
}
const checkId = id => { if (!ID_RE.test(id ?? '')) throw new Error('사진 id(64자)를 넣어 주세요. list 로 볼 수 있어요.'); return id; };
// 처리 폴더 이름: 사진 id(64자), 고른 머리 폴더(<id>-h-<머리>), 시험 폴더(friend1 같은 영소문자·숫자·줄표)
const checkDir = name => { if (!/^[a-z0-9][a-z0-9-]{1,100}$/.test(name ?? '')) throw new Error('처리 폴더 이름이 이상해요: ' + name); return name; };
/** 주문서의 머리 칸: 'photo' 또는 앱 머리 id. 모르는 값은 'photo' */
export const orderHair = order => (isFaceHair(order?.hair) ? order.hair : PHOTO_HAIR);

export async function list(env) { return (await (await api('/v1/admin/photos', {}, env)).json()).photos; }

export async function pull(env) {
  const todo = (await list(env)).filter(p => !p.result);
  const gone = new Set((await people_(env).catch(() => [])).filter(p => p.gone).map(p => p.id));
  for (const p of todo) {
    const dir = join(WORK, p.id);
    // 지웠던 코드로 새 사진을 보낸 사람: 옛 처리 폴더(옛 그림 얼굴)를 먼저 지우고 "지움" 표시를 거둔 뒤 새로 받는다
    if (gone.has(p.id)) { await clean(p.id); await api(`/v1/admin/gone/${p.id}`, { method: 'DELETE' }, env); }
    await mkdir(join(dir, 'out', 'whole'), { recursive: true });
    const bytes = new Uint8Array(await (await api(`/v1/admin/photo/${p.id}`, {}, env)).arrayBuffer());
    await writeFile(join(dir, 'photo.jpg'), bytes);
    // hair·base: 문지기 사진 목록의 머리 신청(없으면 사진 머리)
    await writeFile(join(dir, 'order.json'), JSON.stringify({ id: p.id, person: p.person, bodyType: p.body, consent: p.consent, at: p.at, hair: orderHair(p), base: p.base ?? null }, null, 2));
  }
  return todo;
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p)); else out.push(p);
  }
  return out;
}

/** work/<id>/out 의 webp를 묶는다. people = 앱 인물 목록(검사용) */
export async function pack(id, { faceId, people, work = WORK } = {}) {
  const dir = join(work, checkId(id));
  const order = JSON.parse(await readFile(join(dir, 'order.json'), 'utf8'));
  const out = join(dir, 'out');
  const files = [];
  for (const p of await walk(out)) {
    if (!p.endsWith('.webp')) continue;
    files.push({ n: relative(out, p).replace(/\\/g, '/'), bytes: new Uint8Array(await readFile(p)) });
  }
  const fid = faceId ?? `f${randomBytes(5).toString('hex')}`;
  const v = randomBytes(4).toString('hex');
  const hair = orderHair(order);
  const extra = { hair };
  if (hair !== PHOTO_HAIR && order.base) extra.base = order.base;   // 고른 머리 묶음: 어느 얼굴(사진 머리 묶음 id)로 그렸는지. 앱·push 가 지금 얼굴과 대조한다
  for (const [k, fn] of [['stats', 'stats.json'], ['glasses', 'glasses.json']]) {
    const t = await readFile(join(out, fn), 'utf8').then(JSON.parse, () => null);
    if (t) extra[k] = t;
  }
  if (hair === PHOTO_HAIR) files.push(...await previewFiles(dir));
  const bytes = await makeFacePack(fid, v, { person: order.person, bodyType: order.bodyType, made: new Date().toISOString().slice(0, 10), ...extra }, files, sha);
  if (people) { const chk = readFacePack(bytes, people); if (!chk.ok) throw new Error('묶음 검사에 걸렸어요: ' + chk.reason); }
  const file = join(dir, `${fid}.face`);
  await writeFile(file, bytes);
  return { file, faceId: fid, v, bytes: bytes.length, count: files.length };
}

/** work/<폴더>/preview/ 의 미리보기 → [{ n: 'preview/<머리>.jpg', bytes }] (preview.json에 적힌 머리만. 격자 원본 grid.png는 싣지 않는다) */
export async function previewFiles(dir) {
  const info = await readFile(join(dir, 'preview', 'preview.json'), 'utf8').then(JSON.parse, () => null);
  const out = [];
  for (const h of info?.hairs ?? []) {
    const n = `preview/${h}.jpg`;
    if (!parsePreviewFile(n)) continue;
    const bytes = await readFile(join(dir, 'preview', `${h}.jpg`)).catch(() => null);
    if (bytes) out.push({ n, bytes: new Uint8Array(bytes) });
  }
  return out;
}

/** 묶음에 미리보기를 싣는다(이미 있으면 바꾼다). 같은 그림 id, 새 판. → 새 바이트 | null(실을 미리보기가 없음) */
export async function addPreviews(bytes, dir, people) {
  const pv = await previewFiles(dir);
  if (!pv.length) return null;
  if (people) await checkPack(bytes, { people });   // 원래 그림이 깨졌으면 새 검사값으로 덮기 전에 막는다
  const pack = decodeBody(bytes);
  const pick = f => bytes.subarray(f.start, f.start + f.b);
  const metaFile = pack.files.find(f => f.n === 'face.json');
  const { format, ...meta } = JSON.parse(new TextDecoder().decode(pick(metaFile)));
  const files = pack.files.filter(f => f.n !== 'face.json' && !f.n.startsWith('preview/')).map(f => ({ n: f.n, bytes: pick(f) }));
  const out = await makeFacePack(pack.id.slice(5), randomBytes(4).toString('hex'), meta, [...files, ...pv], sha);
  if (people) { const chk = readFacePack(out, people); if (!chk.ok) throw new Error('묶음 검사에 걸렸어요: ' + chk.reason); }
  return out;
}

/** 고른 머리 판 준비: work/<id>-h-<머리>/ 에 그림 얼굴과 주문서를 둔다(그림 얼굴이 없으면 그릴 수 없다) */
export async function fill(id, hair, { work = WORK } = {}) {
  checkDir(id);
  if (!isFaceHair(hair) || hair === PHOTO_HAIR) throw new Error('앱 머리 id를 넣어 주세요(예: bob, side-part).');
  const src = join(work, id), dst = join(work, `${id}-h-${hair}`);
  const order = JSON.parse(await readFile(join(src, 'order.json'), 'utf8'));
  await stat(join(src, 'face-t5.png')).catch(() => { throw new Error('그림 얼굴(face-t5.png)이 없어요. 사진 머리 판을 먼저 그려야 해요.'); });
  const base = (await readdir(src)).find(n => n.endsWith('.face'))?.slice(0, -5) ?? null;
  // 같은 머리를 다시 준비하면 앞 판(옛 얼굴로 그린 머리 그림 raw·raw-g 등)을 남기지 않는다. 그림 도구는 있는 판을 건너뛰기 때문이다
  await rm(dst, { recursive: true, force: true });
  await mkdir(dst, { recursive: true });
  await copyFile(join(src, 'face-t5.png'), join(dst, 'face-t5.png'));
  await writeFile(join(dst, 'order.json'), JSON.stringify({ ...order, hair, base }, null, 2));
  return { dir: dst, hair, base };
}

/**
 * 올리기 전에 묶음을 검사한다(2026-12-16 끝까지 시험: 잘린 파일·남의 묶음이 그대로 올라가던 것을 막음).
 *   people = 앱 인물 목록. 꼴·그림마다의 SHA-256을 맞추고, 주문서(order.json)가 있으면 인물이 같은지 본다(force면 건너뜀).
 */
export async function checkPack(bytes, { people, order, force = false } = {}) {
  if (!people) throw new Error('검사할 인물 목록(people)이 없어요.');
  const r = readFacePack(bytes, people);
  if (!r.ok) throw new Error('묶음 검사에 걸렸어요: ' + r.reason);
  for (const f of [...r.files, ...r.previews]) if (await sha(bytes.subarray(f.start, f.start + f.b)) !== f.h) throw new Error(`묶음 검사에 걸렸어요: broken (${f.n})`);
  // 그림 도구는 고른 인물이 아니라 같은 체형·체격의 "받는 몸"(짧은 머리 인물)에 그린다 → 체형·체격이 같으면 맞는 몸이다
  const P = people, same = (a, b) => a === b || (P[a] && P[b] && P[a].bodyType === P[b].bodyType && (P[a].build ?? null) === (P[b].build ?? null));
  if (order && !force && (!same(order.person, r.meta.person) || (order.bodyType && order.bodyType !== r.meta.bodyType))) {
    throw new Error(`이 사람이 고른 몸(${order.person}/${order.bodyType})과 묶음의 몸(${r.meta.person}/${r.meta.bodyType})이 달라요. 맞는 묶음인지 보고, 일부러 올리려면 --force`);
  }
  return r;
}

/** 이 사람의 처리 폴더(work/<id>, work/<id>-h-*) 안의 파일인가: 남의 묶음을 잘못 올리지 않게 */
function ownFile(id, path) {
  const p = resolve(path), root = resolve(WORK);
  const rel = relative(root, p);
  const top = rel.split(sep)[0];
  return !rel.startsWith('..') && (top === id || top.startsWith(id + '-h-'));
}

export async function push(id, file, env, { people, force = false } = {}) {
  checkId(id);
  const path = file ?? (await readdir(join(WORK, id)).catch(() => [])).filter(n => n.endsWith('.face')).map(n => join(WORK, id, n))[0];
  if (!path) throw new Error('올릴 .face 파일이 없어요. 먼저 pack 을 해 주세요.');
  if (!ownFile(id, path)) throw new Error(`이 사람의 처리 폴더(work/${id.slice(0, 12)}… 또는 그 고른 머리 폴더) 밖의 묶음은 올리지 않아요: ${path}`);
  const people0 = people ?? (await import('../../app/character/whole-data.js')).PEOPLE;
  let bytes = new Uint8Array(await readFile(path));
  // 주문서: pull 한 폴더의 order.json, 없으면(clean 한 뒤 다시 올림 등) 문지기 사진 목록의 인물·체형
  let order = await readFile(join(WORK, id, 'order.json'), 'utf8').then(JSON.parse, () => null);
  if (!order) { const p = (await list(env)).find(x => x.id === id); order = p?.person ? { person: p.person, bodyType: p.body } : null; }
  const head = await checkPack(bytes, { people: people0, order, force });   // 미리보기를 싣기 전에 원래 묶음부터 검사
  // 고른 머리 묶음: 그 폴더 주문서의 base(준비할 때의 사진 머리 묶음 id)가 지금 사진 머리 묶음과 같아야 한다(옛 얼굴로 그린 머리를 막음)
  if (head.meta.hair !== PHOTO_HAIR && !force) {
    const hOrder = await readFile(join(dirname(resolve(path)), 'order.json'), 'utf8').then(JSON.parse, () => null);
    const photoNow = (await readdir(join(WORK, id)).catch(() => [])).find(n => n.endsWith('.face'))?.slice(0, -5) ?? null;
    const base = head.meta.base ?? hOrder?.base ?? null;
    if (!base || !photoNow) throw new Error('이 머리 묶음이 어느 얼굴로 그린 것인지 확인할 수 없어요(주문서 base·사진 머리 묶음). fill 부터 다시 하거나 일부러 올리려면 --force');
    if (base !== photoNow) throw new Error(`이 머리 묶음은 다른 얼굴(${base})로 준비한 거예요. 지금 얼굴은 ${photoNow}. fill 부터 다시 하거나 일부러 올리려면 --force`);
  }
  // (12-18 섞은 안) 사진 머리 묶음에 미리보기가 없고 처리 폴더에 있으면 싣는다(이용자가 받기 한 번으로 머리를 고를 수 있게)
  if (head.meta.hair === PHOTO_HAIR && !head.previews.length && resolve(dirname(path)) === resolve(WORK, id)) {
    const withPv = await addPreviews(bytes, join(WORK, id), people0);
    if (withPv) { await checkPack(withPv, { people: people0, order, force }); bytes = withPv; await writeFile(path, bytes); }
  }
  const v = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  const out = await (await api(`/v1/admin/result/${id}`, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'application/octet-stream', 'X-Runee-Version': v } }, env)).json();
  // 그 머리 신청을 채웠으면 신청을 거둔다(사진 머리 다시 보내기 신청 포함)
  const ask = (await people_(env).catch(() => [])).find(p => p.id === id)?.ask;
  if (ask?.hair === head.meta.hair) await api(`/v1/admin/hair/${id}`, { method: 'DELETE' }, env).catch(() => {});
  return out;
}

/**
 * 그 처리 폴더를 그린 Codex 실행의 원본 그림 폴더(~/.codex/generated_images/<session id>/)를 지운다.
 *   그림 도구가 원본을 복사한 뒤 바로 지우지만(pin_output --drop, 12-18), 그 전에 그린 것·중간에 끊긴 실행이 남을 수 있다.
 *   이 폴더의 log/*.txt 에 적힌 session id 와 *.src.txt 의 원본 경로만 본다(다른 실행·프로젝트의 그림은 건드리지 않는다).
 * → 지운 실행 폴더 수
 */
export async function dropCodexOriginals(dir, { root = join(homedir(), '.codex', 'generated_images') } = {}) {
  const sessions = new Set();
  const files = await walk(dir).catch(() => []);
  for (const f of files) {
    if (!/[\\/]log[\\/][^\\/]+\.txt$/.test(f) && !f.endsWith('.src.txt')) continue;
    const t = await readFile(f, 'utf8').catch(() => '');
    for (const m of t.matchAll(/session id:\s*([0-9a-f]{8}-[0-9a-f-]{20,})/gi)) sessions.add(m[1]);
    for (const m of t.matchAll(/generated_images[\\/]([0-9a-f]{8}-[0-9a-f-]{20,})[\\/]/gi)) sessions.add(m[1]);
  }
  let n = 0;
  for (const s of sessions) {
    const p = join(root, s);
    if (await stat(p).then(x => x.isDirectory(), () => false)) { await rm(p, { recursive: true, force: true }); n++; }
  }
  return n;
}

/** 이 PC의 사진과 사진에서 나온 것(줄인 사본·특징 글·그 기록·그림 도구 임시 사본)을 지운다. 그림 얼굴(face-t5.png)은 남긴다 */
export async function wipePhoto(dir) {
  for (const n of ['photo.jpg', 'photo-1024.jpg', 'desc.txt', join('log', 'describe.txt')]) await rm(join(dir, n), { force: true });
  const tmp = join(process.env.TEMP || tmpdir(), 'facedraw'), pre = dir.split(/[\\/]/).pop() + '-';
  for (const n of await readdir(tmp).catch(() => [])) if (n.startsWith(pre)) await rm(join(tmp, n), { force: true });
}
export async function drop(id, env) {
  checkId(id);
  await api(`/v1/admin/photo/${id}`, { method: 'DELETE' }, env);
  await wipePhoto(join(WORK, id));
  return true;
}

/** 사람 목록: [{ id, photo, result, ask: { hair, base, at }|null, gone: 지운 때|null }] */
export async function people_(env) { return (await (await api('/v1/admin/people', {}, env)).json()).people; }
export { people_ as people };
/**
 * 닮은 러너를 지운 사람(gone)의 처리 폴더를 지우고 "지움" 표시를 거둔다.
 * → { forgot: [id], strays: [폴더] } strays = 문지기에 아무 기록이 없는 처리 폴더(지우지 않고 알리기만, 시험 폴더일 수 있다)
 */
export async function forget(env) {
  const list = await people_(env), known = new Set(list.map(p => p.id)), forgot = [];
  for (const p of list.filter(x => x.gone)) {
    await clean(p.id);
    await api(`/v1/admin/gone/${p.id}`, { method: 'DELETE' }, env);
    forgot.push(p.id);
  }
  const strays = (await readdir(WORK).catch(() => [])).filter(n => /^[a-f0-9]{64}(-h-.+)?$/.test(n) && !known.has(n.slice(0, 64)));
  return { forgot, strays };
}
export async function clean(id) {
  checkId(id);
  // 처리 폴더 목록을 못 읽으면(없는 경우 말고) 오류로 둔다: forget 이 "지움" 표시를 거두지 않고 다음에 다시 지운다
  const names = await readdir(WORK).catch(e => { if (e?.code === 'ENOENT') return []; throw e; });
  for (const n of names) if (n === id || n.startsWith(id + '-h-')) { await wipePhoto(join(WORK, n)); await dropCodexOriginals(join(WORK, n)); await rm(join(WORK, n), { recursive: true, force: true }); }
  return true;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/face/face.mjs')) {
  const [cmd, id, ...rest] = process.argv.slice(2);
  const flag = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
  try {
    if (cmd === 'list') for (const p of await list()) console.log(`${p.id.slice(0, 12)}…  ${p.at}  ${p.person}/${p.body}  ${(p.bytes / 1024).toFixed(0)}KB  ${p.result ? '그림 있음' : '기다림'}  ${p.id}`);
    else if (cmd === 'pull') { const t = await pull(); console.log(`내려받음 ${t.length}장 → ${WORK}`); }
    else if (cmd === 'pack') { const { PEOPLE } = await import('../../app/character/whole-data.js'); const r = await pack(id, { faceId: flag('--face-id'), people: PEOPLE }); console.log(`묶음 ${r.file} (${r.count}장, ${(r.bytes / 1048576).toFixed(1)}MB)`); }
    else if (cmd === 'push') console.log(await push(id, rest.find(a => !a.startsWith('--')), undefined, { force: rest.includes('--force') }));
    else if (cmd === 'drop') { await drop(id); console.log('사진을 지웠어요.'); }
    else if (cmd === 'clean') { await clean(id); console.log('처리 폴더를 지웠어요.'); }
    else if (cmd === 'preview') {
      const dir = join(WORK, checkDir(id));
      const file = rest.find(a => !a.startsWith('--')) ?? (await readdir(dir)).filter(n => n.endsWith('.face')).map(n => join(dir, n))[0];
      if (!file) throw new Error('묶음(.face)이 없어요.');
      if (relative(resolve(dir), resolve(file)).startsWith('..') || resolve(dirname(resolve(file))) !== resolve(dir)) throw new Error('그 폴더 안의 묶음만 고쳐요(남의 묶음에 미리보기를 넣지 않게).');
      const { PEOPLE } = await import('../../app/character/whole-data.js');
      const out = await addPreviews(new Uint8Array(await readFile(file)), dir, PEOPLE);
      if (!out) throw new Error('실을 미리보기가 없어요(work/<폴더>/preview/preview.json).');
      await writeFile(file, out);
      console.log(`미리보기를 실었어요 → ${file} (${(out.length / 1048576).toFixed(1)}MB)`);
    }
    else if (cmd === 'people') for (const p of await people_()) console.log(`${p.id.slice(0, 12)}…  사진 ${p.photo ? 'O' : '-'}  그림 ${p.result ? 'O' : '-'}  신청 ${p.ask ? p.ask.hair : '-'}  ${p.gone ? '지움 ' + p.gone : ''}  ${p.id}`);
    else if (cmd === 'forget') { const r = await forget(); console.log(`지운 사람 ${r.forgot.length}명의 처리 폴더를 지웠어요.`); if (r.strays.length) console.log('문지기에 기록이 없는 처리 폴더(지우지 않음):\n  ' + r.strays.join('\n  ')); }
    else if (cmd === 'fill') { const hair = rest[0] ?? (await people_()).find(p => p.id === id)?.ask?.hair; if (hair === PHOTO_HAIR) throw new Error('사진 머리 신청은 work/<id>의 묶음을 다시 push 하면 돼요.'); const r = await fill(id, hair); console.log(`준비했어요 → ${r.dir}\n  python -I art/전신/도구/face_draw.py all ${id}-h-${r.hair} --hair ${r.hair}`); }
    else console.log('쓰는 법: list | pull | pack <id> | push <id> [파일] | drop <id> | clean <id> | preview <폴더> [파일] | fill <id> [머리] | people | forget  (자세한 것은 tools/face/README.md)');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
