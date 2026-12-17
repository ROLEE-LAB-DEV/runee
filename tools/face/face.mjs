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
//   주문서 order.json: { id, person, bodyType, consent, at, hair: 'photo'|<머리>, base: <사진 머리 묶음 id>|null }
import { mkdir, readFile, writeFile, readdir, rm, stat, copyFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join, dirname, relative } from 'node:path';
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
  for (const p of todo) {
    const dir = join(WORK, p.id);
    await mkdir(join(dir, 'out', 'whole'), { recursive: true });
    const bytes = new Uint8Array(await (await api(`/v1/admin/photo/${p.id}`, {}, env)).arrayBuffer());
    await writeFile(join(dir, 'photo.jpg'), bytes);
    // hair·base: 문지기가 고른 머리 신청을 받게 되면 함께 온다(지금 문지기는 사진만 받아 늘 사진 머리)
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
  for (const f of r.files) if (await sha(bytes.subarray(f.start, f.start + f.b)) !== f.h) throw new Error(`묶음 검사에 걸렸어요: broken (${f.n})`);
  if (order && !force && (order.person !== r.meta.person || (order.bodyType && order.bodyType !== r.meta.bodyType))) {
    throw new Error(`이 사람이 고른 몸(${order.person}/${order.bodyType})과 묶음의 몸(${r.meta.person}/${r.meta.bodyType})이 달라요. 맞는 묶음인지 보고, 일부러 올리려면 --force`);
  }
  return r;
}

export async function push(id, file, env, { people, force = false } = {}) {
  checkId(id);
  const path = file ?? (await readdir(join(WORK, id)).catch(() => [])).filter(n => n.endsWith('.face')).map(n => join(WORK, id, n))[0];
  if (!path) throw new Error('올릴 .face 파일이 없어요. 먼저 pack 을 해 주세요.');
  let bytes = new Uint8Array(await readFile(path));
  // (12-18 섞은 안) 사진 머리 묶음에 미리보기가 없고 처리 폴더에 있으면 싣는다(이용자가 받기 한 번으로 머리를 고를 수 있게)
  const people0 = people ?? (await import('../../app/character/whole-data.js')).PEOPLE;
  const head = readFacePack(bytes, people0);
  if (head.ok && head.meta.hair === PHOTO_HAIR && !head.previews.length) {
    const withPv = await addPreviews(bytes, join(WORK, id), people0);
    if (withPv) { bytes = withPv; await writeFile(path, bytes); }
  }
  // 주문서: pull 한 폴더의 order.json, 없으면(clean 한 뒤 다시 올림 등) 문지기 사진 목록의 인물·체형
  let order = await readFile(join(WORK, id, 'order.json'), 'utf8').then(JSON.parse, () => null);
  if (!order) { const p = (await list(env)).find(x => x.id === id); order = p?.person ? { person: p.person, bodyType: p.body } : null; }
  await checkPack(bytes, { people: people0, order, force });
  const v = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return (await api(`/v1/admin/result/${id}`, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'application/octet-stream', 'X-Runee-Version': v } }, env)).json();
}

export async function drop(id, env) {
  checkId(id);
  await api(`/v1/admin/photo/${id}`, { method: 'DELETE' }, env);
  await rm(join(WORK, id, 'photo.jpg'), { force: true });
  return true;
}
export async function clean(id) {
  checkId(id);
  for (const n of await readdir(WORK).catch(() => [])) if (n === id || n.startsWith(id + '-h-')) await rm(join(WORK, n), { recursive: true, force: true });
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
      const { PEOPLE } = await import('../../app/character/whole-data.js');
      const out = await addPreviews(new Uint8Array(await readFile(file)), dir, PEOPLE);
      if (!out) throw new Error('실을 미리보기가 없어요(work/<폴더>/preview/preview.json).');
      await writeFile(file, out);
      console.log(`미리보기를 실었어요 → ${file} (${(out.length / 1048576).toFixed(1)}MB)`);
    }
    else if (cmd === 'fill') { const r = await fill(id, rest[0]); console.log(`준비했어요 → ${r.dir}\n  python -I art/전신/도구/face_draw.py all ${id}-h-${r.hair} --hair ${r.hair}`); }
    else console.log('쓰는 법: list | pull | pack <id> | push <id> [파일] | drop <id> | clean <id> | preview <폴더> [파일] | fill <id> <머리>  (자세한 것은 tools/face/README.md)');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
