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
//   node tools/face/face.mjs clean <id>                 이 PC의 work/<id> 폴더 통째로 지우기(묶음을 올린 뒤)
import { mkdir, readFile, writeFile, readdir, rm, stat } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFacePack, readFacePack } from '../../app/character/face-pack.js';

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

export async function list(env) { return (await (await api('/v1/admin/photos', {}, env)).json()).photos; }

export async function pull(env) {
  const todo = (await list(env)).filter(p => !p.result);
  for (const p of todo) {
    const dir = join(WORK, p.id);
    await mkdir(join(dir, 'out', 'whole'), { recursive: true });
    const bytes = new Uint8Array(await (await api(`/v1/admin/photo/${p.id}`, {}, env)).arrayBuffer());
    await writeFile(join(dir, 'photo.jpg'), bytes);
    await writeFile(join(dir, 'order.json'), JSON.stringify({ id: p.id, person: p.person, bodyType: p.body, consent: p.consent, at: p.at }, null, 2));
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
  const bytes = await makeFacePack(fid, v, { person: order.person, bodyType: order.bodyType, made: new Date().toISOString().slice(0, 10) }, files, sha);
  if (people) { const chk = readFacePack(bytes, people); if (!chk.ok) throw new Error('묶음 검사에 걸렸어요: ' + chk.reason); }
  const file = join(dir, `${fid}.face`);
  await writeFile(file, bytes);
  return { file, faceId: fid, v, bytes: bytes.length, count: files.length };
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
  const bytes = new Uint8Array(await readFile(path));
  // 주문서: pull 한 폴더의 order.json, 없으면(clean 한 뒤 다시 올림 등) 문지기 사진 목록의 인물·체형
  let order = await readFile(join(WORK, id, 'order.json'), 'utf8').then(JSON.parse, () => null);
  if (!order) { const p = (await list(env)).find(x => x.id === id); order = p?.person ? { person: p.person, bodyType: p.body } : null; }
  await checkPack(bytes, { people: people ?? (await import('../../app/character/whole-data.js')).PEOPLE, order, force });
  const v = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return (await api(`/v1/admin/result/${id}`, { method: 'PUT', body: bytes, headers: { 'Content-Type': 'application/octet-stream', 'X-Runee-Version': v } }, env)).json();
}

export async function drop(id, env) {
  checkId(id);
  await api(`/v1/admin/photo/${id}`, { method: 'DELETE' }, env);
  await rm(join(WORK, id, 'photo.jpg'), { force: true });
  return true;
}
export async function clean(id) { await rm(join(WORK, checkId(id)), { recursive: true, force: true }); return true; }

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
    else console.log('쓰는 법: list | pull | pack <id> | push <id> [파일] | drop <id> | clean <id>  (자세한 것은 tools/face/README.md)');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
