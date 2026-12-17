// runee 닮은 러너 문지기 (Cloudflare Workers, 2026-12-16, design/A18 6장). 아직 올리지 않았다(대표 허락 뒤 본기지가 올린다).
//   R2 비공개 칸(binding FACES) 하나를 앞에서 지킨다. 칸은 공개 주소를 켜지 않는다. 사진·그림은 이 문지기로만 드나든다.
//
// 이용자 길(앱이 부른다). 머리 칸 Authorization: "Runee-Face <내 그림 코드 32자>"
//   POST   /v1/photo         사진 올리기(JPEG, 1.5MB까지, 같은 코드는 20시간에 한 번). 머리 칸 X-Runee-Person·X-Runee-Body·X-Runee-Consent
//   GET    /v1/result        { state: 'none'|'waiting'|'ready', v?, bytes?, sha? }
//   GET    /v1/result/pack   그림 묶음(.face) 바이트
//   DELETE /v1/me            그 코드의 사진·그림·머리 신청을 모두 지운다(없어도 200). 운영자가 이 PC의 그림 얼굴을 지울 수 있게 "지움" 표시를 남긴다
//   POST   /v1/hair          (12-18 섞은 안) 고른 머리 그려 달라는 신청 { hair, base }. 한 사람에 하나, 새 신청이 앞 것을 바꾼다. 그림(또는 사진)이 있어야 받는다
//   DELETE /v1/hair          신청 거두기(없어도 200)
// 운영자 길(이 PC의 tools/face/face.mjs가 부른다). 머리 칸 Authorization: "Bearer <ADMIN_TOKEN>"(환경 비밀값, 코드에 없다)
//   GET    /v1/admin/photos            들어온 사진 목록 [{ id, at, bytes, person, body, consent, result, hair, base }] (hair·base: 머리 신청이 있으면)
//   GET    /v1/admin/people            사람 목록 [{ id, photo, result, ask: { hair, base, at }|null, gone: 지운 때|null }]
//                                         그림이 남은 사람(result)·머리 신청(ask)·지운 사람(gone)을 한 번에 본다(사진을 지운 뒤에도 보인다)
//   DELETE /v1/admin/hair/<id>          머리 신청 지우기(그 머리 묶음을 올린 뒤)
//   DELETE /v1/admin/gone/<id>          "지움" 표시 지우기(이 PC의 처리 폴더를 지운 뒤)
//   GET    /v1/admin/photo/<id>        사진 바이트
//   DELETE /v1/admin/photo/<id>        사진 지우기(그림을 만든 뒤)
//   PUT    /v1/admin/result/<id>       그림 묶음 올리기(머리 칸 X-Runee-Version). 'RNBODY1' 꼴·40MB까지
//   DELETE /v1/admin/result/<id>       그림 지우기
//   (지운 사람에게 PUT result 는 409 'gone')
//
// 보관함 이름: 코드 원문은 어디에도 적지 않는다. id = SHA-256("runee-face:" + 코드) 16진수 64자.
//   photo/<id>.jpg   사진. 7일 뒤 자동 삭제(R2 수명 규칙 lifecycle.json + 아래 scheduled가 한 번 더)
//   result/<id>.face 그림 묶음. 이용자가 지우기 전까지 둔다(백업을 되살린 폰이 코드로 다시 받는다)
//   hair/<id>        머리 신청(내용 없음, customMetadata { hair, base, at })
//   gone/<id>        이용자가 지웠다는 표시(내용 없음, customMetadata { at }). 운영자가 처리 폴더를 지우면 거둔다. 코드·사진·그림은 없다
// 넣지 않는 것: 이름·연락처·기기 값·위치·달린 기록. 사진 메타데이터는 앱이 그림을 다시 그려(EXIF 없음) 보낸다.
import { normalizeKey, keyHash } from '../../../app/core/face-key.js';
import { hair as HAIRS } from '../../../app/character/options.js';

const MAX_PHOTO = 1.5 * 1048576;
const MAX_PACK = 40 * 1048576;
const PHOTO_GAP_MS = 20 * 3600 * 1000;
export const PHOTO_KEEP_MS = 7 * 24 * 3600 * 1000;
const ID_RE = /^[a-f0-9]{64}$/;
const MAGIC = [0x52, 0x4e, 0x42, 0x4f, 0x44, 0x59, 0x31, 0x0a];   // 'RNBODY1\n'

const photoKey = id => `photo/${id}.jpg`;
const resultKey = id => `result/${id}.face`;
const hairKey = id => `hair/${id}`;
const seenKey = id => `seen/${id}`;   // 운영자가 사진을 내려받은 사람(사진이 7일 뒤 지워져도 운영자 PC에 처리 폴더가 남을 수 있다)
const goneKey = id => `gone/${id}`;
const HAIR_IDS = new Set([...HAIRS.map(h => h.id), 'photo']);   // 'photo' = 사진 머리 판을 다시 보내 달라(되살린 폰 등)
const FACE_ID_RE = /^[a-z0-9][a-z0-9-]{3,39}$/;
const MAX_HAIR_BODY = 1024;

function cors(env, request) {
  const origin = request.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin, Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Runee-Person, X-Runee-Body, X-Runee-Consent',
    'Access-Control-Max-Age': '86400',
  };
}
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
const fail = (status, error, extra) => json({ ok: false, error }, status, extra);

async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** 길이가 같은지 먼저 보지 않고, 해시끼리 끝까지 견준다(시간으로 새지 않게) */
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

async function userId(request) {
  const m = /^Runee-Face\s+([A-Za-z0-9-]{20,60})$/.exec(request.headers.get('Authorization') ?? '');
  const key = m && normalizeKey(m[1]);
  return key ? keyHash(key) : null;
}

async function readBody(request, max) {
  const len = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(len) && len > max) return { tooBig: true };
  const buf = new Uint8Array(await request.arrayBuffer());
  if (buf.length > max) return { tooBig: true };
  return { buf };
}

async function limited(env, binding, key) {
  const rl = env[binding];
  if (!rl?.limit) return false;   // 묶음이 없으면(시험) 거르지 않는다
  try { return !(await rl.limit({ key })).success; } catch { return false; }
}

async function userRoutes(request, env, url, headers) {
  const id = await userId(request);
  if (!id) return fail(401, 'key', headers);
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  if (await limited(env, 'API_LIMIT', ip || id)) return fail(429, 'slow', headers);
  const { pathname } = url, method = request.method;

  if (method === 'POST' && pathname === '/v1/photo') {
    if (await limited(env, 'PHOTO_LIMIT', ip || id)) return fail(429, 'busy', headers);
    if (!/^image\/jpeg\b/i.test(request.headers.get('Content-Type') ?? '')) return fail(415, 'type', headers);
    const person = request.headers.get('X-Runee-Person') ?? '', body = request.headers.get('X-Runee-Body') ?? '';
    const consent = request.headers.get('X-Runee-Consent') ?? '';
    if (!/^[a-z0-9-]{1,40}$/.test(person) || !/^(round|slim)$/.test(body) || !/^\d{1,3}$/.test(consent)) return fail(400, 'meta', headers);
    const old = await env.FACES.head(photoKey(id));
    if (old && Date.now() - old.uploaded.getTime() < PHOTO_GAP_MS) return fail(429, 'busy', headers);
    const { buf, tooBig } = await readBody(request, MAX_PHOTO);
    if (tooBig) return fail(413, 'big', headers);
    if (buf.length < 1024 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return fail(400, 'photo', headers);
    await env.FACES.put(photoKey(id), buf, { httpMetadata: { contentType: 'image/jpeg' }, customMetadata: { person, body, consent, at: new Date().toISOString() } });
    // 지웠던 코드로 다시 보내도 "지움" 표시는 운영자가 옛 처리 폴더를 지울 때(forget)까지 남긴다(옛 그림 얼굴로 다시 그리지 않게).
    //   운영자 도구 pull 이 "지움" 표시가 있는 사람은 옛 폴더를 먼저 지우고 표시를 거둔 뒤 새 사진을 받는다
    return json({ ok: true }, 200, headers);
  }
  if (method === 'GET' && pathname === '/v1/result') {
    if (await env.FACES.head(goneKey(id))) return json({ ok: true, state: (await env.FACES.head(photoKey(id))) ? 'waiting' : 'none' }, 200, headers);   // 지운 사람: 그림은 없는 것으로
    const r = await env.FACES.head(resultKey(id));
    if (r) return json({ ok: true, state: 'ready', v: r.customMetadata?.v ?? '', bytes: r.size, sha: r.customMetadata?.sha ?? '' }, 200, headers);
    const p = await env.FACES.head(photoKey(id));
    return json({ ok: true, state: p ? 'waiting' : 'none' }, 200, headers);
  }
  if (method === 'GET' && pathname === '/v1/result/pack') {
    if (await env.FACES.head(goneKey(id))) return fail(404, 'none', headers);
    const r = await env.FACES.get(resultKey(id));
    if (!r) return fail(404, 'none', headers);
    return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', ...headers } });
  }
  if (method === 'DELETE' && pathname === '/v1/me') {
    // 운영자 PC에 그림 얼굴이 남아 있을 수 있다 → 운영자가 지울 수 있게 표시를 먼저 남기고 지운다. 아무것도 없던 코드(다시 누름 등)는 표시하지 않는다.
    //   seen = 운영자가 사진을 내려받은 적이 있음(사진이 7일 뒤 지워졌어도 처리 폴더가 남을 수 있다)
    const had = (await Promise.all([photoKey(id), resultKey(id), hairKey(id), seenKey(id), goneKey(id)].map(k => env.FACES.head(k)))).some(Boolean);
    if (had) await env.FACES.put(goneKey(id), new Uint8Array(0), { customMetadata: { at: new Date().toISOString() } });
    await env.FACES.delete([photoKey(id), resultKey(id), hairKey(id), seenKey(id)]);
    return json({ ok: true }, 200, headers);
  }
  if (method === 'POST' && pathname === '/v1/hair') {
    const { buf, tooBig } = await readBody(request, MAX_HAIR_BODY);
    if (tooBig) return fail(413, 'big', headers);
    let body;
    try { body = JSON.parse(new TextDecoder().decode(buf)); } catch { return fail(400, 'json', headers); }
    const hair = body?.hair, base = body?.base ?? null;
    if (typeof hair !== 'string' || !HAIR_IDS.has(hair) || (base !== null && (typeof base !== 'string' || !FACE_ID_RE.test(base)))) return fail(400, 'meta', headers);
    if (!(await env.FACES.head(resultKey(id))) && !(await env.FACES.head(photoKey(id)))) return fail(409, 'none', headers);   // 그릴 얼굴이 없는 코드
    await env.FACES.put(hairKey(id), new Uint8Array(0), { customMetadata: { hair, base: base ?? '', at: new Date().toISOString() } });
    return json({ ok: true, hair }, 200, headers);
  }
  if (method === 'DELETE' && pathname === '/v1/hair') {
    await env.FACES.delete(hairKey(id));
    return json({ ok: true }, 200, headers);
  }
  return fail(404, 'path', headers);
}

async function listAll(env, prefix) {
  const out = [];
  let cursor;
  do {
    const page = await env.FACES.list({ prefix, cursor, include: ['customMetadata'] });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

const askOf = o => { const md = o.customMetadata ?? {}; return { hair: md.hair ?? '', base: md.base || null, at: md.at ?? null }; };

async function adminRoutes(request, env, url) {
  const m = /^Bearer\s+(.+)$/.exec(request.headers.get('Authorization') ?? '');
  if (!env.ADMIN_TOKEN || String(env.ADMIN_TOKEN).length < 32 || !m || !(await sameSecret(m[1], env.ADMIN_TOKEN))) return fail(401, 'admin');
  const parts = url.pathname.split('/').filter(Boolean);   // v1 admin <what> <id>
  const [, , what, id] = parts, method = request.method;
  if (method === 'GET' && what === 'photos' && !id) {
    const [photos, results, hairs] = await Promise.all([listAll(env, 'photo/'), listAll(env, 'result/'), listAll(env, 'hair/')]);
    const done = new Set(results.map(o => o.key.slice(7, -5)));
    const asks = new Map(hairs.map(o => [o.key.slice(5), askOf(o)]));
    return json({ ok: true, photos: photos.map(o => {
      const pid = o.key.slice(6, -4), md = o.customMetadata ?? {};
      return { id: pid, at: md.at ?? o.uploaded?.toISOString?.() ?? null, bytes: o.size, person: md.person ?? '', body: md.body ?? '', consent: md.consent ?? '', result: done.has(pid),
        hair: asks.get(pid)?.hair ?? null, base: asks.get(pid)?.base ?? null };
    }) });
  }
  if (method === 'GET' && what === 'people' && !id) {
    const [photos, results, hairs, gones] = await Promise.all(['photo/', 'result/', 'hair/', 'gone/'].map(p => listAll(env, p)));
    const people = new Map();
    const at = pid => { if (!people.has(pid)) people.set(pid, { id: pid, photo: false, result: false, ask: null, gone: null }); return people.get(pid); };
    for (const o of photos) at(o.key.slice(6, -4)).photo = true;
    for (const o of results) at(o.key.slice(7, -5)).result = true;
    for (const o of hairs) at(o.key.slice(5)).ask = askOf(o);
    for (const o of gones) at(o.key.slice(5)).gone = o.customMetadata?.at ?? o.uploaded?.toISOString?.() ?? '';
    return json({ ok: true, people: [...people.values()].filter(p => ID_RE.test(p.id)) });
  }
  if (!ID_RE.test(id ?? '')) return fail(400, 'id');
  if (what === 'photo' && method === 'GET') {
    const o = await env.FACES.get(photoKey(id));
    if (o) await env.FACES.put(seenKey(id), new Uint8Array(0), { customMetadata: { at: new Date().toISOString() } });
    return o ? new Response(o.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } }) : fail(404, 'none');
  }
  if (what === 'photo' && method === 'DELETE') { await env.FACES.delete(photoKey(id)); return json({ ok: true }); }
  if (what === 'result' && method === 'PUT') {
    const v = request.headers.get('X-Runee-Version') ?? '';
    if (!/^[a-z0-9]{4,40}$/.test(v)) return fail(400, 'version');
    const { buf, tooBig } = await readBody(request, MAX_PACK);
    if (tooBig) return fail(413, 'big');
    if (buf.length < 16 || MAGIC.some((b, i) => buf[i] !== b)) return fail(400, 'pack');
    if (await env.FACES.head(goneKey(id))) return fail(409, 'gone');   // 이용자가 지운 사람: 그림을 다시 올리지 않는다(처리 폴더를 지우라는 뜻)
    const sha = await sha256Hex(buf);
    await env.FACES.put(resultKey(id), buf, { httpMetadata: { contentType: 'application/octet-stream' }, customMetadata: { v, sha, at: new Date().toISOString() } });
    // 올리는 사이에 이용자가 지웠으면(표시가 생김) 방금 올린 그림을 거둔다. 받기·묻기도 표시가 있으면 그림을 내주지 않는다
    if (await env.FACES.head(goneKey(id))) { await env.FACES.delete(resultKey(id)); return fail(409, 'gone'); }
    return json({ ok: true, v, sha, bytes: buf.length });
  }
  if (what === 'result' && method === 'DELETE') { await env.FACES.delete(resultKey(id)); return json({ ok: true }); }
  if (what === 'hair' && method === 'DELETE') { await env.FACES.delete(hairKey(id)); return json({ ok: true }); }
  if (what === 'gone' && method === 'DELETE') { await env.FACES.delete([goneKey(id), seenKey(id)]); return json({ ok: true }); }
  return fail(404, 'path');
}

/** 7일이 지난 사진을 지운다(수명 규칙이 놓친 것까지). 하루 한 번(wrangler.toml의 crons) */
export async function sweep(env, now = Date.now()) {
  const old = (await listAll(env, 'photo/')).filter(o => now - o.uploaded.getTime() >= PHOTO_KEEP_MS).map(o => o.key);
  for (let i = 0; i < old.length; i += 1000) await env.FACES.delete(old.slice(i, i + 1000));
  return old.length;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = cors(env, request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      if (url.pathname.startsWith('/v1/admin/')) return await adminRoutes(request, env, url);
      if (url.pathname.startsWith('/v1/')) return await userRoutes(request, env, url, headers);
      return fail(404, 'path', headers);
    } catch (e) {
      console.error('face-gate', e?.message);   // 코드·사진 내용은 남기지 않는다
      return fail(500, 'server', headers);
    }
  },
  async scheduled(_event, env, ctx) { ctx.waitUntil(sweep(env)); },
};
