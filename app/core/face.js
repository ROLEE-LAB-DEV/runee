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
//     arts: { <머리>: { faceId, v, person, bodyType, hair, names: [...], bytes, sha, at, source: 'gate'|'file', missing?: true } },   // sha = 묶음 전체 SHA-256
//                                     // 이 폰에 넣은 그림 묶음. (12-18 섞은 안) 머리마다 하나: 'photo'(사진 머리) + 고른 머리들
//     hair: '<머리>' | null,           // 지금 고른(입는) 머리. read()가 주는 art = arts[hair] (옛 꼴 art 하나는 읽을 때 arts.photo로 옮긴다)
//     previews: { dir, hairs: [...], at, missing?: true } | null,   // 머리 미리보기(첫 묶음에 실려 온다). 그림 바이트는 파일 저장소
//     ask: { hair, at, base, sent? } | null,  // 뒤에서 채우기 신청(고른 머리 하나. 다른 머리를 고르면 마지막 것으로 바뀐다). base = 그 얼굴의 사진 머리 묶음 id
//                                     // sent = 문지기에 보냈음(문지기가 없으면 늘 false, 앱을 열 때 못 보낸 것을 다시 보낸다)
//     base: '<사진 머리 묶음 id>' | null,   // 지금 얼굴. 사진 머리 묶음을 지운 뒤에도 남겨, 다른 얼굴 묶음이 오면 옛 머리와 섞지 않는다
//     skip: [sha...],                  // 이용자가 지운 묶음(문지기에 남아 있어도 다시 받으라고 띄우지 않는다, 최근 8개)
//     leftovers: [폴더...],             // 지우다 실패한 기기 폴더(앱을 열 때 다시 지운다)
//     wear: boolean, prevPerson: string|null,     // 입었는가, 입으면서 인물이 바뀌었으면 원래 고른 인물
//     pendingDelete: boolean,         // 지우기를 눌렀는데 문지기에 아직 못 알렸다(다음에 열 때 다시)
//     checkedAt: ISO | null,          // 마지막으로 물어본 때(앱을 열 때 하루 몇 번만 묻는다)
//   }
// store 'faceMeta' (백업에 넣지 않는다. 묶음을 다시 받으면 다시 생긴다): { '<그림 id>@<판>': { stats, glasses } }  묶음 face.json의 머리색 기준값·안경 자리
// 화면 쪽 사진 줄이기(긴 변 1024px JPEG)는 screens/face.js가 한다. 여기는 바이트만 받는다.
import { FACE_ON, FACE_GATE_URL, LOCAL_GATE } from './face-config.js';
import { RELEASE } from './release-flag.js';
import { makeKey, normalizeKey } from './face-key.js';
import { readFacePack, isFaceHair, PHOTO_HAIR } from '../character/face-pack.js';
import { setFaceArt } from '../character/face-art.js';
import { PEOPLE, personOf, lookForPerson } from '../character/whole.js';
import { CONSENT_VERSION } from '../copy/face.js';
import { ageOn } from './friends.js';

const KEY = 'face', META = 'faceMeta';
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
const artOk = a => isObj(a) && typeof a.faceId === 'string' && Array.isArray(a.names);
function normArts(f) {
  const out = {};
  if (isObj(f.arts)) { for (const [h, a] of Object.entries(f.arts)) if (isFaceHair(h) && artOk(a)) out[h] = { ...a, hair: h }; }
  else if (artOk(f.art)) { const h = isFaceHair(f.art.hair) ? f.art.hair : PHOTO_HAIR; out[h] = { ...f.art, hair: h }; }   // 옛 꼴(12-16): 묶음 하나
  return out;
}
const HAIR_ORDER = arts => Object.keys(arts).sort((a, b) => (a === PHOTO_HAIR ? -1 : b === PHOTO_HAIR ? 1 : 0));
export function normalize(raw) {
  const f = isObj(raw) ? { ...raw } : {};
  const arts = normArts(f);
  const hair = arts[f.hair] ? f.hair : HAIR_ORDER(arts)[0] ?? null;
  return {
    key: normalizeKey(f.key) ?? null,
    consent: isObj(f.consent) ? f.consent : null,
    request: isObj(f.request) ? f.request : null,
    ready: isObj(f.ready) && typeof f.ready.v === 'string' ? f.ready : null,
    arts, hair,
    art: hair ? arts[hair] : null,   // 지금 고른 머리의 묶음(읽기 전용. 쓸 때는 arts를 바꾼다)
    previews: isObj(f.previews) && typeof f.previews.dir === 'string' && Array.isArray(f.previews.hairs) ? { ...f.previews, hairs: f.previews.hairs.filter(h => isFaceHair(h) && h !== PHOTO_HAIR) } : null,
    ask: isObj(f.ask) && isFaceHair(f.ask.hair) ? f.ask : null,
    base: typeof f.base === 'string' ? f.base : (arts[PHOTO_HAIR]?.faceId ?? null),
    skip: Array.isArray(f.skip) ? f.skip.filter(x => typeof x === 'string').slice(-8) : [],
    leftovers: Array.isArray(f.leftovers) ? f.leftovers.filter(x => typeof x === 'string' && /^(pv-)?[A-Za-z0-9._-]{1,64}@[A-Za-z0-9._-]{1,64}$/.test(x)).slice(-20) : [],
    wear: f.wear === true,
    prevPerson: typeof f.prevPerson === 'string' ? f.prevPerson : null,
    pendingDelete: f.pendingDelete === true,
    checkedAt: typeof f.checkedAt === 'string' ? f.checkedAt : null,
  };
}
export const read = store => normalize(store?.get?.(KEY));
const write = (store, f) => { const { art, ...rest } = normalize(f); store.set(KEY, rest); };   // art는 arts에서 다시 나온다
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
  gen++;   // 받는 중이던 묶음(옛 코드의 것)은 넣지 않는다
  patch(store, { key, ready: null, checkedAt: null, pendingDelete: false, skip: [], ask: null });   // 다른 코드의 신청을 새 코드로 보내지 않는다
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
  if (f.skip.includes(f.ready.sha)) return false;   // 이용자가 지운 머리 묶음(문지기에는 마지막에 올린 것이 남아 있다)
  return !Object.values(f.arts).some(a => !a.missing && a.sha === f.ready.sha);   // 같은 그림인지는 묶음 전체의 SHA-256으로 본다(머리별 묶음 가운데 하나라도)
}
/** 만 19세 이상 확인: 생년월일이 있으면 그것으로, 없으면 이용자의 확인으로 */
export function ageOk(store, now = new Date()) {
  const age = ageOn(store?.get?.('profile')?.birthDate, now);
  return age == null ? null : age >= ADULT_AGE;
}

// ── 이 폰의 그림 ────────────────────────────────────────
let files = null;
let gen = 0;   // 지우기·코드 바꾸기마다 하나씩 오른다. 받기·넣기는 시작할 때 값과 끝낼 때 값이 다르면 넣지 않는다(지운 그림이 늦게 다시 들어오지 않게)
const dirOf = art => `${art.faceId}@${art.v}`;
const urlsByDir = new Map();   // 묶음 폴더 → 그림 주소 표(앱을 연 동안)
let previewUrls = new Map();   // 머리 → 미리보기 주소
async function fileStore() { return (files ??= await (await import('./face-files.js')).faceFiles()); }
const metaOf = (store, art) => { try { return store.get(META)?.[dirOf(art)] ?? {}; } catch { return {}; } };
function setMeta(store, change) {
  const cur = isObj(store.get(META)) ? store.get(META) : {};
  const next = { ...cur };
  for (const [k, v] of Object.entries(change)) { if (v == null) delete next[k]; else next[k] = v; }
  store.set(META, next);
}
/** 그리기 모듈에 이 묶음을 건넨다(null이면 뗀다) */
function activate(store, art) {
  const urls = art && urlsByDir.get(dirOf(art));
  if (!art || !urls) { setFaceArt(null); return false; }
  const m = metaOf(store, art);
  setFaceArt({ faceId: art.faceId, person: art.person, hair: art.hair, urls, stats: m.stats, glasses: m.glasses });
  return true;
}
/** 머리 미리보기 주소(없으면 null). 화면이 그린다 */
export const previewUrl = hair => previewUrls.get(hair) ?? null;

/** 앱을 열 때 한 번: 넣어 둔 그림을 그리기 모듈에 건넨다. 파일이 없어졌으면(백업을 되살린 폰) missing으로 적는다 */
export async function init(store, { storage } = {}) {
  if (storage) files = storage;
  if (read(store).leftovers.length) {
    const f0 = read(store), used = new Set([...Object.values(f0.arts).map(dirOf), f0.previews?.dir].filter(Boolean));
    const fs = await fileStore().catch(() => null), left = [];
    for (const dir of f0.leftovers) { if (used.has(dir)) continue; try { await fs.remove(dir); } catch { left.push(dir); } }   // 쓰는 묶음은 지우지 않는다(백업에서 온 목록 등)
    patch(store, { leftovers: left });
  }
  const f = read(store);
  const arts = { ...f.arts };
  let changed = false;
  for (const [h, art] of Object.entries(arts)) {
    let urls = null;
    try { urls = await (await fileStore()).urls(dirOf(art), art.names); } catch (e) { console.warn('[face]', e); }
    if (urls) urlsByDir.set(dirOf(art), urls); else urlsByDir.delete(dirOf(art));
    if (!!art.missing !== !urls) { arts[h] = { ...art, missing: !urls }; changed = true; }
  }
  let previews = f.previews;
  previewUrls = new Map();
  if (previews) {
    let urls = null;
    try { urls = await (await fileStore()).urls(previews.dir, previews.hairs.map(h => `preview/${h}.jpg`)); } catch (e) { console.warn('[face]', e); }
    if (urls) for (const h of previews.hairs) previewUrls.set(h, urls.get(`preview/${h}.jpg`));
    if (!!previews.missing !== !urls) { previews = { ...previews, missing: !urls }; changed = true; }
  }
  // 고른 머리 그림이 이 폰에 없고(되살린 폰) 다른 머리 그림이 있으면 그 머리로
  let hair = f.hair;
  if (hair && arts[hair]?.missing) hair = HAIR_ORDER(arts).find(h => !arts[h].missing) ?? hair;
  if (changed || hair !== f.hair) patch(store, { arts, previews, hair });
  const now = read(store);
  activate(store, now.art && !now.art.missing ? now.art : null);
  if (hair !== f.hair && now.wear) wearFace(store);
}

async function sha256(bytes) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 그림 묶음 바이트를 검사해 이 폰에 넣는다(문지기에서 받은 것·파일로 가져온 것 같은 길). 넣으면 바로 입힌다(wear: false면 안 입힘).
 *   (12-18 섞은 안) 묶음의 머리(face.json hair) 칸에 넣는다. 같은 머리 묶음이 있으면 바꾼다.
 *   새 사진 머리 묶음(전과 다른 판)은 새 얼굴이라 다른 머리 묶음·미리보기를 함께 비운다. 미리보기가 실려 있으면 미리보기도 바꾼다.
 *   신청해 둔 머리 묶음이 오면 신청을 거두고 그 머리로 입힌다.
 * → { ok: true, faceId, hair } | { ok: false, reason: 'format'|'broken'|'person'|'space'|'other' }
 */
export async function installBytes(store, bytes, { source = 'file', wear = true, now = new Date(), gen0 = gen } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  const pack = readFacePack(u8, PEOPLE);
  if (!pack.ok) return pack;
  const slice = f => u8.subarray(f.start, f.start + f.b);
  const list = [], pv = [];
  for (const f of [...pack.files, ...pack.previews]) {
    if (await sha256(slice(f)) !== f.h) return { ok: false, reason: 'broken' };
    (f.hair ? pv : list).push({ n: f.n, bytes: slice(f).slice() });
  }
  const hair = pack.meta.hair;
  const art = { faceId: pack.faceId, v: pack.v, person: pack.meta.person, bodyType: pack.meta.bodyType, hair, names: list.map(f => f.n), bytes: u8.length, sha: await sha256(u8), at: now.toISOString(), source };
  const g0 = gen0;
  if (gen !== g0) return { ok: false, reason: 'gone' };
  const f0 = read(store);
  // 고른 머리 묶음은 지금 얼굴로 그린 것이어야 한다(옛 얼굴의 머리 묶음을 새 얼굴 옆에 두지 않는다)
  if (pack.meta.hair !== PHOTO_HAIR && pack.meta.base && f0.base && pack.meta.base !== f0.base) return { ok: false, reason: 'face' };
  // 새 얼굴 = 다른 그림 id의 사진 머리 묶음(운영자가 다시 그리면 새 id). 같은 id에 미리보기만 더한 판은 같은 얼굴이다.
  //   사진 머리 묶음을 지운 뒤에도 지금 얼굴 id(base)로 견준다
  const newFace = hair === PHOTO_HAIR && !!f0.base && f0.base !== art.faceId;
  const pvDir = pv.length ? `pv-${art.faceId}@${art.v}` : null;
  let fs = null, wrote = [];
  const undo = async () => { for (const d of wrote) { urlsByDir.delete(d); await fs?.remove(d).catch(() => {}); } };
  try {
    fs = await fileStore();
    wrote.push(dirOf(art));
    await fs.save(dirOf(art), list);
    if (pvDir) { wrote.push(pvDir); await fs.save(pvDir, pv); }
    const urls = await fs.urls(dirOf(art), art.names);
    const pu = pvDir ? await fs.urls(pvDir, pv.map(x => x.n)) : null;
    if (!urls || gen !== g0) { await undo(); return { ok: false, reason: gen !== g0 ? 'gone' : 'other' }; }   // 마지막 기다림 뒤에 본다(그 사이 지우기·코드 바꾸기)
    const f = read(store);   // 저장하는 동안 바뀌었을 수 있다(머리 바꾸기·다른 받기)
    if (Object.values(f.arts).some(a => dirOf(a) === dirOf(art))) wrote = wrote.filter(d => d !== dirOf(art));   // 같은 묶음을 다시 넣음: 실패해도 지우지 않는다
    const drop = Object.values(f.arts).filter(a => dirOf(a) !== dirOf(art) && (a.hair === hair || newFace));
    const dropPv = f.previews && (pvDir || newFace) && f.previews.dir !== pvDir ? f.previews.dir : null;
    urlsByDir.set(dirOf(art), urls);
    let previews = newFace ? null : f.previews;
    if (pvDir) {
      if (pu) { previews = { dir: pvDir, hairs: pack.previews.map(x => x.hair), at: now.toISOString() }; previewUrls = new Map(pack.previews.map(x => [x.hair, pu.get(x.n)])); }
    } else if (newFace) previewUrls = new Map();
    const arts = { ...f.arts, [hair]: art };
    for (const a of drop) delete arts[a.hair === hair ? '' : a.hair];
    setMeta(store, { [dirOf(art)]: { stats: pack.meta.stats, glasses: pack.meta.glasses }, ...Object.fromEntries(drop.map(a => [dirOf(a), null])) });
    patch(store, { arts, previews, hair: wear || !f.hair || !arts[f.hair] ? hair : f.hair, base: hair === PHOTO_HAIR ? art.faceId : f.base ?? pack.meta.base ?? null,   // 코드로 되찾은 폰: 머리 묶음의 base 로 지금 얼굴을 안다
      skip: f.skip.filter(x => x !== art.sha),
      ask: f.ask && (f.ask.hair === hair || newFace) ? null : f.ask, request: source === 'gate' ? null : f.request });
    wrote = [];
    for (const a of drop) { urlsByDir.delete(dirOf(a)); await fs.remove(dirOf(a)).catch(() => {}); }
    if (dropPv) await fs.remove(dropPv).catch(() => {});
    activate(store, read(store).art);
  } catch (e) {
    await undo();   // 반쯤 쓴 그림을 기기에 남기지 않는다
    return { ok: false, reason: /quota|space|ENOSPC/i.test(String(e?.message ?? e)) ? 'space' : 'other' };
  }
  if (wear) wearFace(store);
  return { ok: true, faceId: art.faceId, hair };
}

// ── 머리 고르기(12-18 섞은 안) ───────────────────────────
/**
 * 고르는 칸: 사진 머리 + 미리보기 머리들(+ 미리보기에 없지만 그려 둔 머리).
 * → [{ hair, drawn: 이 폰에 그림 있음, current: 지금 고른 머리, asked: 그리는 중, preview: 주소|null }]
 */
export function hairChoices(store) {
  const f = read(store);
  if (!Object.keys(f.arts).length) return [];
  const hairs = [PHOTO_HAIR, ...(f.previews?.hairs ?? [])];
  for (const h of HAIR_ORDER(f.arts)) if (!hairs.includes(h)) hairs.push(h);
  return hairs.map(h => ({ hair: h, drawn: !!f.arts[h] && !f.arts[h].missing, current: h === f.hair, asked: f.ask?.hair === h, preview: previewUrl(h) }));
}
/** 그 머리 묶음의 서기 그림(가장 낮은 단계) 주소: 미리보기가 없는 칸(사진 머리·되살린 폰)에 쓴다 */
export function artThumb(store, hair) {
  const art = read(store).arts[hair], urls = art && urlsByDir.get(dirOf(art));
  if (!urls) return null;
  const glasses = store.get(META)?.[dirOf(art)]?.glasses ?? {};
  for (let s = 1; s <= 9; s++) for (const n of [`whole/${art.person}-L${s}-stand.webp`, `whole/${art.person}-L${s}-stand-s.webp`]) {
    if (!urls.has(n)) continue;
    const box = glasses[`${art.person}-L${s}-stand`];   // 안경 자리(높이 1080 기준) = 눈 둘레. 화면이 이 둘레로 얼굴을 잘라 보인다
    return { src: urls.get(n), box: Array.isArray(box) && box.length === 4 ? box : null };
  }
  return null;
}
/** 그려 둔 머리로 바꾼다(입고 있으면 바로 그 머리로). → true | false(그 머리 그림이 이 폰에 없음) */
export async function chooseHair(store, hair) {
  const f = read(store), art = f.arts[hair];
  if (!art || art.missing) return false;
  if (!urlsByDir.has(dirOf(art))) {
    let urls = null;
    try { urls = await (await fileStore()).urls(dirOf(art), art.names); } catch { /* 아래에서 없음 */ }
    if (!urls) { patch(store, { arts: { ...f.arts, [hair]: { ...art, missing: true } } }); return false; }
    urlsByDir.set(dirOf(art), urls);
  }
  patch(store, { hair });
  activate(store, art);
  if (f.wear || !f.art) wearFace(store);
  return true;
}
/**
 * 아직 안 그린 머리를 그려 달라고 신청한다(하나만. 다른 머리를 고르면 마지막 것으로). → true | false
 *   사진 머리도 이 폰에 없으면(되살린 폰·지운 뒤) 다시 보내 달라고 신청할 수 있다. 문지기가 있으면 sendAsk로 보낸다(화면이 부른다).
 */
export function askHair(store, hair, now = new Date()) {
  const f = read(store);
  if (!isFaceHair(hair) || (f.arts[hair] && !f.arts[hair].missing) || !Object.keys(f.arts).length) return false;
  const base = f.base ?? (f.arts[PHOTO_HAIR] ?? f.art)?.faceId ?? Object.values(f.arts)[0]?.base ?? null;
  if (hair === PHOTO_HAIR && !base) return false;
  patch(store, { ask: { hair, at: now.toISOString(), base, sent: false }, skip: [] });   // 다시 신청하면 지웠던 판도 다시 받을 수 있게
  return true;
}
/** 신청을 문지기에 보낸다. → { ok: true } | { ok: false, reason: 'off'|'offline'|'gone'|'other'|... } (실패하면 앱을 열 때 다시) */
export async function sendAsk(store, { fetchImpl } = {}) {
  const gate = gateUrl(store), f = read(store);
  if (!gate || !f.key || !f.ask) return { ok: false, reason: 'off' };
  if (f.ask.sent) return { ok: true };
  const ask = f.ask;
  const r = await call(`${gate}/v1/hair`, { method: 'POST', headers: { ...auth(f.key), 'Content-Type': 'application/json' }, body: JSON.stringify({ hair: ask.hair, base: ask.base }) }, fetchImpl);
  if (!r.ok) return r;
  const now = read(store).ask;
  if (now && now.hair === ask.hair && now.at === ask.at) patch(store, { ask: { ...now, sent: true } });   // 보내는 동안 다른 머리로 바꿨으면 그것은 다음에 보낸다
  return { ok: true };
}
/** 신청 거두기(문지기에 보냈으면 거두기도 보낸다. 연결이 없으면 앱에서만 거둔다) */
export async function cancelAsk(store, { fetchImpl } = {}) {
  const f = read(store), gate = gateUrl(store);
  patch(store, { ask: null });
  if (gate && f.key && f.ask) await call(`${gate}/v1/hair`, { method: 'DELETE', headers: auth(f.key) }, fetchImpl);   // 보내는 중이었을 수도 있어 늘 거둔다
}

/** 머리 하나의 그림만 지운다. 마지막 하나면 닮은 러너 전체 지우기(removeFace)와 같다. → removeFace와 같은 꼴 */
export async function removeHair(store, hair, opts = {}) {
  const f = read(store), art = f.arts[hair];
  if (!art) return { ok: false };
  if (Object.keys(f.arts).length <= 1) return removeFace(store, opts);
  const arts = { ...f.arts };
  delete arts[hair];
  const next = hair === f.hair ? HAIR_ORDER(arts).find(h => !arts[h].missing) ?? HAIR_ORDER(arts)[0] : f.hair;
  urlsByDir.delete(dirOf(art));
  setMeta(store, { [dirOf(art)]: null });
  patch(store, { arts, hair: next, skip: [...f.skip, art.sha].slice(-8) });
  try { await (await fileStore()).remove(dirOf(art)); } catch (e) { console.warn('[face]', e); patch(store, { leftovers: [...read(store).leftovers, dirOf(art)] }); }
  if (hair === f.hair) {
    const now = read(store);
    if (now.art && !now.art.missing && activate(store, now.art)) { if (f.wear) wearFace(store); }
    else { setFaceArt(null); if (f.wear) unwearFace(store); }
  }
  return { ok: true, server: 'none' };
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
  const gate = gateUrl(store), g0 = gen;
  if (!gate || !read(store).key) return { ok: false, reason: 'gone' };
  const c = await check(store, { fetchImpl, now });   // 백업에 든 옛 표시일 수 있어 받기 전에 한 번 더 묻는다
  if (!c.ok) return c;
  const f = read(store);
  if (!f.ready) return { ok: false, reason: 'gone' };
  const r = await call(`${gate}/v1/result/pack`, { headers: auth(f.key) }, fetchImpl);
  if (!r.ok) return r;
  const bytes = new Uint8Array(await r.res.arrayBuffer());
  if (gen !== g0) return { ok: false, reason: 'gone' };   // 받는 동안 지웠거나 코드를 바꿨다
  if (await sha256(bytes) !== f.ready.sha) return { ok: false, reason: 'broken' };
  return installBytes(store, bytes, { source: 'gate', now, gen0: g0 });   // 받기를 시작한 때의 세대로 끝까지 본다
}

/** 그림 파일 가져오기(시범). bytes = 고른 .face 파일 */
export const importFile = (store, bytes, opts = {}) => installBytes(store, bytes, { ...opts, source: 'file' });

/**
 * 내 얼굴 그림 지우기: 이 폰의 그림(머리별 묶음 모두·미리보기)·입은 표시·머리 신청을 지우고, 문지기에 사진·그림 지우기를 보낸다.
 *   (12-18 섞은 안) 운영자가 남겨 둔 그림 얼굴(다른 머리를 그릴 때 쓰는 것)도 이 지우기로 함께 지운다(동의 문구).
 * → { ok: true, server: 'done'|'later'|'none' } ('later' = 연결이 안 돼 다음에 열 때 다시 보낸다)
 */
/**
 * 이 폰의 그림 파일만 지운다(설정 "자료 지우기": 기기 자료만 지운다고 묻는 곳). 문지기의 그림은 그대로 둬서,
 *   백업 파일(코드가 들어 있다)을 되살리면 다시 받을 수 있다. → { ok, left: 못 지운 폴더 수 }
 */
export async function wipeDevice(store) {
  gen++;
  const f = read(store);
  setFaceArt(null);
  const fs = await fileStore().catch(() => null);
  let left = 0;
  for (const dir of [...Object.values(f.arts).map(dirOf), f.previews?.dir, ...f.leftovers].filter(Boolean)) {
    urlsByDir.delete(dir);
    try { if (!fs) throw new Error('no store'); await fs.remove(dir); } catch (e) { console.warn('[face]', e); left++; }
  }
  previewUrls = new Map();
  return { ok: left === 0, left };
}

export async function removeFace(store, { fetchImpl } = {}) {
  gen++;   // 받는 중이던 묶음은 넣지 않는다
  const f = read(store);
  if (f.wear) unwearFace(store);
  setFaceArt(null);
  const fs = await fileStore().catch(() => null);
  const left = [];
  for (const dir of [...Object.values(f.arts).map(dirOf), f.previews?.dir, ...f.leftovers].filter(Boolean)) {
    urlsByDir.delete(dir);
    try { if (!fs) throw new Error('no store'); await fs.remove(dir); } catch (e) { console.warn('[face]', e); left.push(dir); }
  }
  previewUrls = new Map();
  store.set(META, {});
  const gate = gateUrl(store);
  const hasServer = !!(gate && f.key);
  patch(store, { arts: {}, hair: null, base: null, skip: [], leftovers: left, previews: null, ask: null, ready: null, request: null, wear: false, prevPerson: null, consent: null, pendingDelete: hasServer });
  if (!hasServer) { if (!gate) patch(store, { key: null }); return { ok: true, server: 'none' }; }
  return finishDelete(store, { fetchImpl });
}
async function finishDelete(store, { fetchImpl } = {}) {
  const gate = gateUrl(store), f = read(store);
  if (!gate || !f.key) return { ok: true, server: 'none' };
  const r = await call(`${gate}/v1/me`, { method: 'DELETE', headers: auth(f.key) }, fetchImpl);
  if (!r.ok && r.reason !== 'gone') return { ok: true, server: 'later' };
  if (read(store).key !== f.key) return { ok: true, server: 'done' };   // 지우는 동안 코드를 바꿨다: 새 코드는 그대로 둔다
  patch(store, { pendingDelete: false, key: null });   // 지운 뒤에는 새 코드로 시작한다
  return { ok: true, server: 'done' };
}

/** 앱을 열 때: 못 보낸 지우기를 마저 보내고, 기다리는 그림이 있으면(또는 되살린 폰이면) 묻는다 */
export async function onOpen(store, { fetchImpl, now = new Date(), force = false, every = CHECK_EVERY_MS } = {}) {
  if (!gateUrl(store)) return { ok: false, reason: 'off' };
  const f = read(store);
  if (f.pendingDelete) return finishDelete(store, { fetchImpl });
  if (!f.key) return { ok: false, reason: 'idle' };   // 코드가 있으면(보냈거나·되살렸거나·코드로 되찾았거나) 묻는다
  if (f.ask && !f.ask.sent) await sendAsk(store, { fetchImpl }).catch(() => {});   // 못 보낸 머리 신청
  if (!force && f.checkedAt && now - Date.parse(f.checkedAt) < every) return { ok: false, reason: 'recent' };
  return check(store, { fetchImpl, now });
}

/** 시험용 */
export function _reset({ storage = null } = {}) { files = storage; urlsByDir.clear(); previewUrls = new Map(); setFaceArt(null); }
