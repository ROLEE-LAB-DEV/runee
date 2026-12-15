// runee 닮은 러너 문지기 (Cloudflare Workers, 2026-12-16, design/A18 6장). 아직 올리지 않았다(대표 허락 뒤 본기지가 올린다).
//   R2 비공개 칸(binding FACES) 하나를 앞에서 지킨다. 칸은 공개 주소를 켜지 않는다. 사진·그림은 이 문지기로만 드나든다.
//
// 이용자 길(앱이 부른다). 머리 칸 Authorization: "Runee-Face <내 그림 코드 32자>"
//   POST   /v1/photo         사진 올리기(JPEG, 1.5MB까지, 같은 코드는 20시간에 한 번). 머리 칸 X-Runee-Person·X-Runee-Body·X-Runee-Consent
//   GET    /v1/result        { state: 'none'|'waiting'|'ready', v?, bytes?, sha? }
//   GET    /v1/result/pack   그림 묶음(.face) 바이트
//   DELETE /v1/me            그 코드의 사진·그림을 모두 지운다(없어도 200)
// 운영자 길(이 PC의 tools/face/face.mjs가 부른다). 머리 칸 Authorization: "Bearer <ADMIN_TOKEN>"(환경 비밀값, 코드에 없다)
//   GET    /v1/admin/photos            들어온 사진 목록 [{ id, at, bytes, person, body, consent, result }]
//   GET    /v1/admin/photo/<id>        사진 바이트
//   DELETE /v1/admin/photo/<id>        사진 지우기(그림을 만든 뒤)
//   PUT    /v1/admin/result/<id>       그림 묶음 올리기(머리 칸 X-Runee-Version). 'RNBODY1' 꼴·40MB까지
//   DELETE /v1/admin/result/<id>       그림 지우기
//
// 보관함 이름: 코드 원문은 어디에도 적지 않는다. id = SHA-256("runee-face:" + 코드) 16진수 64자.
//   photo/<id>.jpg   사진. 7일 뒤 자동 삭제(R2 수명 규칙 lifecycle.json + 아래 scheduled가 한 번 더)
//   result/<id>.face 그림 묶음. 이용자가 지우기 전까지 둔다(백업을 되살린 폰이 코드로 다시 받는다)
// 넣지 않는 것: 이름·연락처·기기 값·위치·달린 기록. 사진 메타데이터는 앱이 그림을 다시 그려(EXIF 없음) 보낸다.
import { normalizeKey, keyHash } from '../../../app/core/face-key.js';

const MAX_PHOTO = 1.5 * 1048576;
const MAX_PACK = 40 * 1048576;
const PHOTO_GAP_MS = 20 * 3600 * 1000;
export const PHOTO_KEEP_MS = 7 * 24 * 3600 * 1000;
const ID_RE = /^[a-f0-9]{64}$/;
const MAGIC = [0x52, 0x4e, 0x42, 0x4f, 0x44, 0x59, 0x31, 0x0a];   // 'RNBODY1\n'

const photoKey = id => `photo/${id}.jpg`;
const resultKey = id => `result/${id}.face`;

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
    return json({ ok: true }, 200, headers);
  }
  if (method === 'GET' && pathname === '/v1/result') {
    const r = await env.FACES.head(resultKey(id));
    if (r) return json({ ok: true, state: 'ready', v: r.customMetadata?.v ?? '', bytes: r.size, sha: r.customMetadata?.sha ?? '' }, 200, headers);
    const p = await env.FACES.head(photoKey(id));
    return json({ ok: true, state: p ? 'waiting' : 'none' }, 200, headers);
  }
  if (method === 'GET' && pathname === '/v1/result/pack') {
    const r = await env.FACES.get(resultKey(id));
    if (!r) return fail(404, 'none', headers);
    return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', ...headers } });
  }
  if (method === 'DELETE' && pathname === '/v1/me') {
    await env.FACES.delete([photoKey(id), resultKey(id)]);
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

async function adminRoutes(request, env, url) {
  const m = /^Bearer\s+(.+)$/.exec(request.headers.get('Authorization') ?? '');
  if (!env.ADMIN_TOKEN || String(env.ADMIN_TOKEN).length < 32 || !m || !(await sameSecret(m[1], env.ADMIN_TOKEN))) return fail(401, 'admin');
  const parts = url.pathname.split('/').filter(Boolean);   // v1 admin <what> <id>
  const [, , what, id] = parts, method = request.method;
  if (method === 'GET' && what === 'photos' && !id) {
    const [photos, results] = await Promise.all([listAll(env, 'photo/'), listAll(env, 'result/')]);
    const done = new Set(results.map(o => o.key.slice(7, -5)));
    return json({ ok: true, photos: photos.map(o => {
      const pid = o.key.slice(6, -4), md = o.customMetadata ?? {};
      return { id: pid, at: md.at ?? o.uploaded?.toISOString?.() ?? null, bytes: o.size, person: md.person ?? '', body: md.body ?? '', consent: md.consent ?? '', result: done.has(pid) };
    }) });
  }
  if (!ID_RE.test(id ?? '')) return fail(400, 'id');
  if (what === 'photo' && method === 'GET') {
    const o = await env.FACES.get(photoKey(id));
    return o ? new Response(o.body, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } }) : fail(404, 'none');
  }
  if (what === 'photo' && method === 'DELETE') { await env.FACES.delete(photoKey(id)); return json({ ok: true }); }
  if (what === 'result' && method === 'PUT') {
    const v = request.headers.get('X-Runee-Version') ?? '';
    if (!/^[a-z0-9]{4,40}$/.test(v)) return fail(400, 'version');
    const { buf, tooBig } = await readBody(request, MAX_PACK);
    if (tooBig) return fail(413, 'big');
    if (buf.length < 16 || MAGIC.some((b, i) => buf[i] !== b)) return fail(400, 'pack');
    const sha = await sha256Hex(buf);
    await env.FACES.put(resultKey(id), buf, { httpMetadata: { contentType: 'application/octet-stream' }, customMetadata: { v, sha, at: new Date().toISOString() } });
    return json({ ok: true, v, sha, bytes: buf.length });
  }
  if (what === 'result' && method === 'DELETE') { await env.FACES.delete(resultKey(id)); return json({ ok: true }); }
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
