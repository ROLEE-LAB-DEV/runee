// "닮은 러너 그림 묶음" 파일 꼴 (2026-12-16, design/A18 4장). 몸 꾸러미(body-pack.js, 'RNBODY1')와 같은 꼴을 그대로 쓴다.
//   머리 글의 id = 'face.<그림 id>'. 그림 id는 운영자 도구가 정한다(영소문자·숫자·줄표 4~40자).
//   파일:
//     face.json   { "format": 1, "person": "<기본 인물 id>", "bodyType": "round"|"slim", "made": "YYYY-MM-DD" }
//                 person = 얼굴을 얹은 몸의 기본 인물(whole-data.js PEOPLE). 앱은 이 인물의 그림 이름 자리에 이 묶음의 그림을 끼운다.
//     whole/<person>-L<1~9>-<자세>[-<옷>][-s|-mask|-cloth|-zone|-glasses].webp
//                 자세: stand | run | run1b | run-mid | run2 | run-mid2. 옷: 한 벌 옷 이름(jacket·race·halfzip …)
//     (12-18 섞은 안, 모두 없어도 된다. 값 하나가 틀리면 그 값만 버리고 묶음은 받는다)
//       face.json "hair": 'photo'(사진 머리) | 앱 머리 id(options.js hair, 고른 머리로 그린 판). 사람마다 머리별 묶음을 여럿 갖는다.
//       face.json "stats": { 그림 id(<인물>-L<n>-<자세>[-옷]): [L, a, b] }  그 그림 머리의 가운데 색. 머리색 칠하기 기준(tint.js)
//       face.json "glasses": { 그림 id: [x, y, w, h] }  안경 층(-glasses.webp)을 얹을 자리, 그림 높이 1080 기준
//       preview/<머리 id>.jpg  머리 미리보기(머리·어깨, 한 장 약 14KB). 첫 묶음(사진 머리)에 실어 보낸다
//   지킬 것: 본그림(뒤 토막 없음)마다 같은 이름의 -mask가 있어야 한다(머리·피부 자리 지도. 운영자 합성 도구가 함께 만든다).
//            stand·run 본그림이 적어도 하나씩 있어야 한다. 빠진 단계는 앱이 가장 가까운 단계 그림으로 그린다(face-art.js).
//   카톡 등으로 주고받는 파일 이름은 '<아무 이름>.face'. 앱의 "그림 파일 가져오기"와 문지기 돌려주기가 같은 바이트를 쓴다.
// DOM·저장소에 기대지 않는다(앱·운영자 도구·시험이 같이 쓴다).
import { decodeBody, encodeBody } from './body-pack.js';
import { KITS } from './jacket.js';
import { hair as HAIRS } from './options.js';

export const FACE_FORMAT = 1;
export const FACE_EXT = '.face';
export const MAX_FACE_BYTES = 40 * 1048576;   // 한 사람 몫(9단계 × 자세 × 옷)이 넉넉히 들어가는 크기. 이보다 크면 받지 않는다
export const POSES = ['stand', 'run', 'run1b', 'run-mid', 'run2', 'run-mid2'];
const KIT_SUFFIXES = Object.values(KITS).map(k => k.suffix.replace(/^-/, ''));
const LAYERS = ['s', 'mask', 'cloth', 'zone', 'glasses'];
export const safeFaceId = id => /^[a-z0-9][a-z0-9-]{3,39}$/.test(String(id ?? ''));
export const PHOTO_HAIR = 'photo';
export const HAIR_IDS = HAIRS.map(h => h.id);
/** 묶음에 적을 수 있는 머리 이름인가('photo' 또는 앱 머리 id) */
export const isFaceHair = id => id === PHOTO_HAIR || HAIR_IDS.includes(id);
export const MAX_PREVIEW_BYTES = 256 * 1024;   // 미리보기 한 장. 384px JPEG가 약 14KB라 넉넉하다
/** 'preview/bob.jpg' → 'bob' | null */
export function parsePreviewFile(name) {
  const m = /^preview\/([a-z0-9-]{2,24})\.jpg$/.exec(String(name ?? ''));
  return m && HAIR_IDS.includes(m[1]) ? m[1] : null;
}
const nums = (v, n) => Array.isArray(v) && v.length === n && v.every(x => typeof x === 'number' && Number.isFinite(x));
/** face.json의 그림별 값 표에서 이 인물 그림 id이고 꼴이 맞는 것만 남긴다 */
function cleanTable(raw, person, n, ok) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) if (k.startsWith(person + '-L') && k.length < 80 && nums(v, n) && ok(v)) out[k] = v.map(x => Math.round(x * 100) / 100);
  return out;
}

/** 'whole/<person>-L3-run-mid-jacket-mask.webp' → { person, stage: 3, pose: 'run-mid', kit: 'jacket'|null, layer: 'mask'|null } (person을 알아야 나눌 수 있다) */
export function parseFaceFile(name, person) {
  const pre = `whole/${person}-L`;
  if (typeof name !== 'string' || !name.startsWith(pre) || !name.endsWith('.webp')) return null;
  let rest = name.slice(pre.length, -5);
  const stage = Number(rest[0]);
  if (!(stage >= 1 && stage <= 9) || rest[1] !== '-') return null;
  rest = rest.slice(2);
  const pose = [...POSES].sort((a, b) => b.length - a.length).find(p => rest === p || rest.startsWith(p + '-'));
  if (!pose) return null;
  rest = rest.slice(pose.length).replace(/^-/, '');
  let kit = null, layer = null;
  for (const k of KIT_SUFFIXES) if (rest === k || rest.startsWith(k + '-')) { kit = k; rest = rest.slice(k.length).replace(/^-/, ''); break; }
  if (rest) { if (!LAYERS.includes(rest)) return null; layer = rest; }
  return { person, stage, pose, kit, layer };
}

/**
 * 묶음 바이트를 읽고 검사한다. people = 앱의 인물 목록(PEOPLE).
 * → { ok: true, id, v, faceId, meta: { person, bodyType, made, hair, base, stats, glasses }, files: [{ n, b, h, start }] (whole/ 그림), previews: [{ n, b, h, start, hair }] }
 *   | { ok: false, reason: 'format'|'broken'|'person' }
 * 그림마다의 SHA-256(h)은 여기서 맞추지 않는다(비동기라 face.js가 저장하면서 맞춘다).
 */
export function readFacePack(bytes, people) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  if (!u8.length || u8.length > MAX_FACE_BYTES) return { ok: false, reason: 'format' };
  let pack;
  try { pack = decodeBody(u8); } catch (e) { return { ok: false, reason: /magic|too short/.test(String(e?.message)) ? 'format' : 'broken' }; }
  if (!pack.id.startsWith('face.') || !safeFaceId(pack.id.slice(5)) || !/^[a-z0-9]{4,40}$/.test(pack.v)) return { ok: false, reason: 'format' };
  const metaFile = pack.files.find(f => f.n === 'face.json');
  if (!metaFile) return { ok: false, reason: 'format' };
  let meta;
  try { meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(u8.subarray(metaFile.start, metaFile.start + metaFile.b))); } catch { return { ok: false, reason: 'broken' }; }
  if (!meta || meta.format !== FACE_FORMAT || typeof meta.person !== 'string') return { ok: false, reason: 'format' };
  if (!people?.[meta.person]) return { ok: false, reason: 'person' };
  const previews = [];
  for (const f of pack.files) {
    if (!f.n.startsWith('preview/')) continue;
    const hair = parsePreviewFile(f.n);
    if (!hair || f.b > MAX_PREVIEW_BYTES) return { ok: false, reason: 'format' };
    previews.push({ ...f, hair });
  }
  const art = pack.files.filter(f => f.n !== 'face.json' && !f.n.startsWith('preview/'));
  const names = new Set(art.map(f => f.n));
  if (names.size !== art.length) return { ok: false, reason: 'broken' };
  const parsed = art.map(f => parseFaceFile(f.n, meta.person));
  if (parsed.some(p => !p)) return { ok: false, reason: 'format' };
  const mains = art.filter((f, i) => !parsed[i].layer);
  if (!mains.length || mains.some(f => !names.has(f.n.replace(/\.webp$/, '-mask.webp')))) return { ok: false, reason: 'format' };
  const basePoses = new Set(parsed.filter(p => !p.layer && !p.kit).map(p => p.pose));
  if (!basePoses.has('stand') || !basePoses.has('run')) return { ok: false, reason: 'format' };
  if (new Set(previews.map(p => p.hair)).size !== previews.length) return { ok: false, reason: 'broken' };
  const person = meta.person;
  return { ok: true, id: pack.id, v: pack.v, faceId: pack.id.slice(5), files: art, previews,
    meta: { person, bodyType: meta.bodyType ?? people[person].bodyType ?? null, made: typeof meta.made === 'string' ? meta.made.slice(0, 10) : null,
      hair: isFaceHair(meta.hair) ? meta.hair : PHOTO_HAIR,
      base: typeof meta.base === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(meta.base) ? meta.base : null,   // 고른 머리 묶음: 어느 얼굴(사진 머리 묶음 id)로 그렸는지
      stats: cleanTable(meta.stats, person, 3, ([L]) => L >= 0 && L <= 100),
      glasses: cleanTable(meta.glasses, person, 4, ([x, y, w, h]) => w > 0 && h > 0 && x > -2000 && y > -2000 && x < 4000 && y < 4000) } };
}

/** 묶음 만들기(운영자 도구·시험). files = [{ n, bytes }] (face.json은 meta로 만든다), sha = async bytes → 16진수 */
export async function makeFacePack(faceId, v, meta, files, sha) {
  const metaBytes = new TextEncoder().encode(JSON.stringify({ format: FACE_FORMAT, ...meta }));
  const all = [{ n: 'face.json', bytes: metaBytes }, ...files];
  return encodeBody(`face.${faceId}`, v, await Promise.all(all.map(async f => ({ n: f.n, bytes: f.bytes, h: await sha(f.bytes) }))));
}
