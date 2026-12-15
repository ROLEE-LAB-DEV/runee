// "나를 닮은 러너" 받기·돌려주기 (2026-12-16, briefs/결정-2026-12-16-닮은러너.md, design/A18).
//   이용자가 사진 한 장을 문지기(server/face-gate)에 보낸다 → 운영자가 하루 한두 번 모아 머리를 그려 기존 몸·옷·9단계에 합성한다
//   → 그림 묶음(.face, character/face-pack.js)을 문지기에 올린다 → 앱을 열 때 "내 그림 나왔나" 묻고 선물함에 한 줄 → [받기]로 받아 입힌다.
//   서버가 없을 때(시범): 운영자가 카톡으로 보낸 .face 파일을 설정에서 골라 넣는다(importFile).
//
// store 'face' (백업 파일에 함께 들어간다. 그림 바이트는 백업에 넣지 않고, 되살린 폰에서는 코드로 다시 받는다)
//   {
//     key: '32자' | null,             // 내 그림 코드(face-key.js). 처음 보낼 때 만든다
//     consent: { at, v } | null,      // 마지막 동의(문구 판 v = copy/face.js CONSENT_VERSION). 만 19세·본인 사진 확인 포함
//     request: { at, person, bodyType } | null,   // 보낸 사진(사진 자체는 폰에 없다)
//     ready: { v, bytes, sha, at } | null,        // 문지기가 "그림 있음"이라고 한 판
//     art: { faceId, v, person, bodyType, names: [...], bytes, sha, at, source: 'gate'|'file', missing?: true } | null,   // sha = 묶음 전체 SHA-256   // 이 폰에 넣은 그림
//     wear: boolean, prevPerson: string|null,     // 입었는가, 입으면서 인물이 바뀌었으면 원래 고른 인물
//     pendingDelete: boolean,         // 지우기를 눌렀는데 문지기에 아직 못 알렸다(다음에 열 때 다시)
//     checkedAt: ISO | null,          // 마지막으로 물어본 때(앱을 열 때 하루 몇 번만 묻는다)
//   }
// 화면 쪽 사진 줄이기(긴 변 1024px JPEG)는 screens/face.js가 한다. 여기는 바이트만 받는다.
import { FACE_ON, FACE_GATE_URL, LOCAL_GATE } from './face-config.js';
import { RELEASE } from './release-flag.js';
import { makeKey, normalizeKey } from './face-key.js';
import { readFacePack } from '../character/face-pack.js';
import { setFaceArt } from '../character/face-art.js';
import { PEOPLE, personOf, lookForPerson } from '../character/whole.js';
import { CONSENT_VERSION } from '../copy/face.js';
import { ageOn } from './friends.js';

const KEY = 'face';
export const ADULT_AGE = 19;
export const MAX_PHOTO_BYTES = 1.5 * 1048576;
export const CHECK_EVERY_MS = 3 * 3600 * 1000;   // 앱을 자주 열어도 세 시간에 한 번만 묻는다
export const SCREEN_CHECK_EVERY_MS = 60 * 1000;   // 닮은 러너 화면을 열 때는 1분 안에 다시 묻지 않는다

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const dev = store => { try { return store?.get?.('dev') ?? {}; } catch { return {}; } };

// ── 스위치 ─────────────────────────────────────────────
/** 이 판에서 기능을 보이는가 */
export function enabled(store, release = RELEASE) {
  if (globalThis.RUNEE_FACE_ON != null) return !!globalThis.RUNEE_FACE_ON;
  return FACE_ON || (!release && dev(store).face === true);
}
/** 문지기 주소(끝 '/' 없음) 또는 '' */
export function gateUrl(store, release = RELEASE) {
  if (!enabled(store, release)) return '';
  const v = globalThis.RUNEE_FACE_GATE ?? (FACE_GATE_URL || (!release ? dev(store).faceGate : '') || '');
  return String(v).trim().replace(/\/+$/, '');
}
/** 주소의 ?face=1 / ?face=0 / ?face=local (출시 판은 듣지 않는다). 바꿨으면 true */
export function applyUrlFlag(store, search = globalThis.location?.search ?? '', hash = globalThis.location?.hash ?? '', release = RELEASE) {
  if (release) return false;
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const q = String(hash).split('?')[1];
  if (q) for (const [k, v] of new URLSearchParams(q)) if (!params.has(k)) params.set(k, v);
  const flag = params.get('face');
  if (!['0', '1', 'local'].includes(flag)) return false;
  const d = dev(store);
  const next = { ...d, face: flag !== '0', faceGate: flag === 'local' ? LOCAL_GATE : flag === '0' ? '' : d.faceGate ?? '' };
  if (next.face === d.face && next.faceGate === d.faceGate) return false;
  store.set('dev', next);
  return true;
}

// ── 저장 모양 ──────────────────────────────────────────
export function normalize(raw) {
  const f = isObj(raw) ? { ...raw } : {};
  return {
    key: normalizeKey(f.key) ?? null,
    consent: isObj(f.consent) ? f.consent : null,
    request: isObj(f.request) ? f.request : null,
    ready: isObj(f.ready) && typeof f.ready.v === 'string' ? f.ready : null,
    art: isObj(f.art) && typeof f.art.faceId === 'string' && Array.isArray(f.art.names) ? f.art : null,
    wear: f.wear === true,
    prevPerson: typeof f.prevPerson === 'string' ? f.prevPerson : null,
    pendingDelete: f.pendingDelete === true,
    checkedAt: typeof f.checkedAt === 'string' ? f.checkedAt : null,
  };
}
export const read = store => normalize(store?.get?.(KEY));
const write = (store, f) => store.set(KEY, normalize(f));
const patch = (store, change) => { const f = { ...read(store), ...change }; write(store, f); return read(store); };

/** 처음 보낼 때 코드를 만든다(이미 있으면 그대로) */
export function ensureKey(store, rand) {
  const f = read(store);
  if (f.key) return f.key;
  const key = makeKey(rand);
  patch(store, { key });
  return key;
}
/** 코드로 되찾기: 맞는 코드면 바꿔 넣는다(받을 판 표시는 지우고 다시 묻는다). → true | false */
export function setKey(store, text) {
  const key = normalizeKey(text);
  if (!key) return false;
  patch(store, { key, ready: null, checkedAt: null, pendingDelete: false });
  return true;
}

// ── 지금 상태(화면이 읽는다) ─────────────────────────────
/** 'none' 아무것도 없음 | 'sent' 보내고 기다림 | 'ready' 받을 그림 있음 | 'have' 그림 있음(안 입음) | 'wearing' 입음 */
export function status(store) {
  const f = read(store);
  if (receivable(store)) return 'ready';
  if (f.art && !f.art.missing) return f.wear ? 'wearing' : 'have';
  if (f.request) return 'sent';
  return 'none';
}
/** 선물함에 "닮은 러너 그림" 한 줄을 보일지: 문지기가 그림이 있다 했고, 이 폰에 그 판이 없다(되살린 폰 포함) */
export function receivable(store) {
  const f = read(store);
  if (!f.ready || !f.key) return false;
  return !f.art || f.art.missing === true || f.art.sha !== f.ready.sha;   // 같은 그림인지는 묶음 전체의 SHA-256으로 본다
}
/** 만 19세 이상 확인: 생년월일이 있으면 그것으로, 없으면 이용자의 확인으로 */
export function ageOk(store, now = new Date()) {
  const age = ageOn(store?.get?.('profile')?.birthDate, now);
  return age == null ? null : age >= ADULT_AGE;
}

// ── 이 폰의 그림 ────────────────────────────────────────
let files = null;
const dirOf = art => `${art.faceId}@${art.v}`;
async function fileStore() { return (files ??= await (await import('./face-files.js')).faceFiles()); }

/** 앱을 열 때 한 번: 넣어 둔 그림을 그리기 모듈에 건넨다. 파일이 없어졌으면(백업을 되살린 폰) art.missing으로 적는다 */
export async function init(store, { storage } = {}) {
  if (storage) files = storage;
  const f = read(store);
  if (!f.art) { setFaceArt(null); return; }
  let urls = null;
  try { urls = await (await fileStore()).urls(dirOf(f.art), f.art.names); } catch (e) { console.warn('[face]', e); }
  if (!urls) {
    setFaceArt(null);
    if (!f.art.missing) patch(store, { art: { ...f.art, missing: true } });
    return;
  }
  if (f.art.missing) patch(store, { art: { ...f.art, missing: false } });
  setFaceArt({ faceId: f.art.faceId, person: f.art.person, urls });
}

async function sha256(bytes) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 그림 묶음 바이트를 검사해 이 폰에 넣는다(문지기에서 받은 것·파일로 가져온 것 같은 길). 넣으면 바로 입힌다(wear: false면 안 입힘).
 * → { ok: true, faceId } | { ok: false, reason: 'format'|'broken'|'person'|'space'|'other' }
 */
export async function installBytes(store, bytes, { source = 'file', wear = true, now = new Date() } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  const pack = readFacePack(u8, PEOPLE);
  if (!pack.ok) return pack;
  const list = [];
  for (const f of pack.files) {
    const slice = u8.subarray(f.start, f.start + f.b);
    if (await sha256(slice) !== f.h) return { ok: false, reason: 'broken' };
    list.push({ n: f.n, bytes: slice.slice() });
  }
  const art = { faceId: pack.faceId, v: pack.v, person: pack.meta.person, bodyType: pack.meta.bodyType, names: list.map(f => f.n), bytes: u8.length, sha: await sha256(u8), at: now.toISOString(), source };
  const old = read(store).art;
  try {
    const fs = await fileStore();
    await fs.save(dirOf(art), list);
    const urls = await fs.urls(dirOf(art), art.names);
    if (!urls) return { ok: false, reason: 'other' };
    patch(store, { art, request: source === 'gate' ? null : read(store).request });
    setFaceArt({ faceId: art.faceId, person: art.person, urls });
    if (old && dirOf(old) !== dirOf(art)) await fs.remove(dirOf(old)).catch(() => {});
  } catch (e) {
    return { ok: false, reason: /quota|space|ENOSPC/i.test(String(e?.message ?? e)) ? 'space' : 'other' };
  }
  if (wear) wearFace(store);
  return { ok: true, faceId: art.faceId };
}

/** 입기: 캐릭터에 그림 id를 적는다. 그림의 인물이 지금 인물과 다르면 그 인물로 바꾸고 원래 인물을 적어 둔다 */
export function wearFace(store) {
  const f = read(store), ch = store.get('character');
  if (!f.art || f.art.missing || !ch) return false;
  const now = personOf(ch);
  const swap = now !== f.art.person ? lookForPerson(f.art.person) : null;
  store.transaction(draft => {
    draft.set('character', { ...ch, look: { ...(ch.look ?? {}), ...(swap ?? {}), myFace: f.art.faceId } });
    draft.set(KEY, normalize({ ...f, wear: true, prevPerson: swap ? (f.prevPerson ?? now) : f.prevPerson }));
  });
  return true;
}
/** 벗기: 처음 고른 인물로 돌아간다(그림은 남긴다) */
export function unwearFace(store) {
  const f = read(store), ch = store.get('character');
  if (!ch) return false;
  const look = { ...(ch.look ?? {}) };
  delete look.myFace;
  const back = f.prevPerson && PEOPLE[f.prevPerson] ? lookForPerson(f.prevPerson) : null;
  store.transaction(draft => {
    draft.set('character', { ...ch, look: { ...look, ...(back ?? {}) } });
    draft.set(KEY, normalize({ ...f, wear: false, prevPerson: null }));
  });
  return true;
}

// ── 문지기와 주고받기 ───────────────────────────────────
const auth = key => ({ Authorization: `Runee-Face ${key}` });
function reasonOf(error, res) {
  if (res) return res.status === 413 ? 'big' : res.status === 429 ? 'busy' : res.status === 404 || res.status === 410 ? 'gone' : 'other';
  return /network|fetch|Failed|offline|abort|timeout|Load failed/i.test(String(error?.message ?? error)) || error?.name === 'TypeError' ? 'offline' : 'other';
}
async function call(url, init, fetchImpl) {
  const f = fetchImpl ?? globalThis.fetch?.bind(globalThis);
  let res;
  try { res = await f(url, { cache: 'no-store', ...init }); } catch (error) { return { ok: false, reason: reasonOf(error) }; }
  if (!res.ok) return { ok: false, reason: reasonOf(null, res), status: res.status };
  return { ok: true, res };
}

/**
 * 사진 보내기. bytes = 줄인 JPEG. 동의·만 19세·본인 사진 확인을 마친 뒤에만 부른다(consent).
 * → { ok: true } | { ok: false, reason: 'off'|'consent'|'big'|'busy'|'offline'|'other' }
 */
export async function sendPhoto(store, bytes, { consent, fetchImpl, now = new Date() } = {}) {
  const gate = gateUrl(store);
  if (!gate) return { ok: false, reason: 'off' };
  if (!consent?.agree || !consent?.adult || !consent?.own || ageOk(store, now) === false) return { ok: false, reason: 'consent' };
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  if (u8.length < 3 || u8[0] !== 0xff || u8[1] !== 0xd8 || u8[2] !== 0xff) return { ok: false, reason: 'other' };
  if (u8.length > MAX_PHOTO_BYTES) return { ok: false, reason: 'big' };
  // 연결이 없을 때 지우기를 눌렀다면(pendingDelete) 옛 코드의 사진·그림을 먼저 마저 지운다(2026-12-16 끝까지 시험).
  //   그러지 않으면 옛 코드로 보내 "오늘은 이미 받았어요"(429)가 뜨거나, 보낸 새 사진을 다음에 열 때 지우기가 함께 지웠다.
  if (read(store).pendingDelete) {
    const d = await finishDelete(store, { fetchImpl });
    if (d.server === 'later') return { ok: false, reason: 'offline' };
  }
  const ch = store.get('character');
  const person = personOf(ch), bodyType = ch?.bodyType ?? PEOPLE[person]?.bodyType ?? '';
  const key = ensureKey(store);
  const r = await call(`${gate}/v1/photo`, {
    method: 'POST', body: u8,
    headers: { ...auth(key), 'Content-Type': 'image/jpeg', 'X-Runee-Person': person, 'X-Runee-Body': bodyType, 'X-Runee-Consent': String(CONSENT_VERSION) },
  }, fetchImpl);
  if (!r.ok) return r;
  patch(store, { consent: { at: now.toISOString(), v: CONSENT_VERSION }, request: { at: now.toISOString(), person, bodyType }, ready: null });
  return { ok: true };
}

/** "내 그림 나왔나": 문지기에 묻고 ready를 적는다. → { ok, state: 'none'|'waiting'|'ready' } (코드가 없거나 꺼졌으면 묻지 않는다) */
export async function check(store, { fetchImpl, now = new Date() } = {}) {
  const gate = gateUrl(store), f = read(store);
  if (!gate || !f.key) return { ok: false, reason: 'off' };
  const r = await call(`${gate}/v1/result`, { headers: auth(f.key) }, fetchImpl);
  if (!r.ok) return r;
  let body;
  try { body = await r.res.json(); } catch { return { ok: false, reason: 'other' }; }
  const ready = body?.state === 'ready' && typeof body.v === 'string' && /^[a-f0-9]{64}$/.test(String(body.sha)) ? { v: body.v, bytes: Number(body.bytes) || 0, sha: body.sha, at: now.toISOString() } : null;
  // 운영자가 사진을 지웠는데(7일) 그림이 없으면 보낸 표시도 거둔다(다시 보낼 수 있게)
  const request = body?.state === 'none' && !ready ? null : f.request;
  patch(store, { ready, request, checkedAt: now.toISOString() });
  return { ok: true, state: ready ? 'ready' : body?.state === 'waiting' ? 'waiting' : 'none' };
}

/** [받기]: 그림 묶음을 받아 검사하고 넣은 뒤 입힌다. → installBytes와 같은 꼴(+ reason 'offline'|'gone') */
export async function receive(store, { fetchImpl, now = new Date() } = {}) {
  const gate = gateUrl(store);
  if (!gate || !read(store).key) return { ok: false, reason: 'gone' };
  const c = await check(store, { fetchImpl, now });   // 백업에 든 옛 표시일 수 있어 받기 전에 한 번 더 묻는다
  if (!c.ok) return c;
  const f = read(store);
  if (!f.ready) return { ok: false, reason: 'gone' };
  const r = await call(`${gate}/v1/result/pack`, { headers: auth(f.key) }, fetchImpl);
  if (!r.ok) return r;
  const bytes = new Uint8Array(await r.res.arrayBuffer());
  if (await sha256(bytes) !== f.ready.sha) return { ok: false, reason: 'broken' };
  return installBytes(store, bytes, { source: 'gate', now });
}

/** 그림 파일 가져오기(시범). bytes = 고른 .face 파일 */
export const importFile = (store, bytes, opts = {}) => installBytes(store, bytes, { ...opts, source: 'file' });

/**
 * 내 얼굴 그림 지우기: 이 폰의 그림·입은 표시를 지우고, 문지기에 사진·그림 지우기를 보낸다.
 * → { ok: true, server: 'done'|'later'|'none' } ('later' = 연결이 안 돼 다음에 열 때 다시 보낸다)
 */
export async function removeFace(store, { fetchImpl } = {}) {
  const f = read(store);
  if (f.wear) unwearFace(store);
  setFaceArt(null);
  if (f.art) { try { await (await fileStore()).remove(dirOf(f.art)); } catch (e) { console.warn('[face]', e); } }
  const gate = gateUrl(store);
  const hasServer = !!(gate && f.key);
  patch(store, { art: null, ready: null, request: null, wear: false, prevPerson: null, consent: null, pendingDelete: hasServer });
  if (!hasServer) { if (!gate) patch(store, { key: null }); return { ok: true, server: 'none' }; }
  return finishDelete(store, { fetchImpl });
}
async function finishDelete(store, { fetchImpl } = {}) {
  const gate = gateUrl(store), f = read(store);
  if (!gate || !f.key) return { ok: true, server: 'none' };
  const r = await call(`${gate}/v1/me`, { method: 'DELETE', headers: auth(f.key) }, fetchImpl);
  if (!r.ok && r.reason !== 'gone') return { ok: true, server: 'later' };
  patch(store, { pendingDelete: false, key: null });   // 지운 뒤에는 새 코드로 시작한다
  return { ok: true, server: 'done' };
}

/** 앱을 열 때: 못 보낸 지우기를 마저 보내고, 기다리는 그림이 있으면(또는 되살린 폰이면) 묻는다 */
export async function onOpen(store, { fetchImpl, now = new Date(), force = false, every = CHECK_EVERY_MS } = {}) {
  if (!gateUrl(store)) return { ok: false, reason: 'off' };
  const f = read(store);
  if (f.pendingDelete) return finishDelete(store, { fetchImpl });
  if (!f.key) return { ok: false, reason: 'idle' };   // 코드가 있으면(보냈거나·되살렸거나·코드로 되찾았거나) 묻는다
  if (!force && f.checkedAt && now - Date.parse(f.checkedAt) < every) return { ok: false, reason: 'recent' };
  return check(store, { fetchImpl, now });
}

/** 시험용 */
export function _reset({ storage = null } = {}) { files = storage; setFaceArt(null); }
