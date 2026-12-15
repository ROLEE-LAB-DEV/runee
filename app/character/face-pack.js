// "닮은 러너 그림 묶음" 파일 꼴 (2026-12-16, design/A18 4장). 몸 꾸러미(body-pack.js, 'RNBODY1')와 같은 꼴을 그대로 쓴다.
//   머리 글의 id = 'face.<그림 id>'. 그림 id는 운영자 도구가 정한다(영소문자·숫자·줄표 4~40자).
//   파일:
//     face.json   { "format": 1, "person": "<기본 인물 id>", "bodyType": "round"|"slim", "made": "YYYY-MM-DD" }
//                 person = 얼굴을 얹은 몸의 기본 인물(whole-data.js PEOPLE). 앱은 이 인물의 그림 이름 자리에 이 묶음의 그림을 끼운다.
//     whole/<person>-L<1~9>-<자세>[-<옷>][-s|-mask|-cloth|-zone|-glasses].webp
//                 자세: stand | run | run1b | run-mid | run2 | run-mid2. 옷: 한 벌 옷 이름(jacket·race·halfzip …)
//   지킬 것: 본그림(뒤 토막 없음)마다 같은 이름의 -mask가 있어야 한다(머리·피부 자리 지도. 운영자 합성 도구가 함께 만든다).
//            stand·run 본그림이 적어도 하나씩 있어야 한다. 빠진 단계는 앱이 가장 가까운 단계 그림으로 그린다(face-art.js).
//   카톡 등으로 주고받는 파일 이름은 '<아무 이름>.face'. 앱의 "그림 파일 가져오기"와 문지기 돌려주기가 같은 바이트를 쓴다.
// DOM·저장소에 기대지 않는다(앱·운영자 도구·시험이 같이 쓴다).
import { decodeBody, encodeBody } from './body-pack.js';
import { KITS } from './jacket.js';

export const FACE_FORMAT = 1;
export const FACE_EXT = '.face';
export const MAX_FACE_BYTES = 40 * 1048576;   // 한 사람 몫(9단계 × 자세 × 옷)이 넉넉히 들어가는 크기. 이보다 크면 받지 않는다
export const POSES = ['stand', 'run', 'run1b', 'run-mid', 'run2', 'run-mid2'];
const KIT_SUFFIXES = Object.values(KITS).map(k => k.suffix.replace(/^-/, ''));
const LAYERS = ['s', 'mask', 'cloth', 'zone', 'glasses'];
export const safeFaceId = id => /^[a-z0-9][a-z0-9-]{3,39}$/.test(String(id ?? ''));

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
 * → { ok: true, id, v, faceId, meta, files: [{ n, b, h, start }] } | { ok: false, reason: 'format'|'broken'|'person' }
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
  const art = pack.files.filter(f => f.n !== 'face.json');
  const names = new Set(art.map(f => f.n));
  if (names.size !== art.length) return { ok: false, reason: 'broken' };
  const parsed = art.map(f => parseFaceFile(f.n, meta.person));
  if (parsed.some(p => !p)) return { ok: false, reason: 'format' };
  const mains = art.filter((f, i) => !parsed[i].layer);
  if (!mains.length || mains.some(f => !names.has(f.n.replace(/\.webp$/, '-mask.webp')))) return { ok: false, reason: 'format' };
  const basePoses = new Set(parsed.filter(p => !p.layer && !p.kit).map(p => p.pose));
  if (!basePoses.has('stand') || !basePoses.has('run')) return { ok: false, reason: 'format' };
  return { ok: true, id: pack.id, v: pack.v, faceId: pack.id.slice(5), meta: { person: meta.person, bodyType: meta.bodyType ?? people[meta.person].bodyType ?? null, made: typeof meta.made === 'string' ? meta.made.slice(0, 10) : null }, files: art };
}

/** 묶음 만들기(운영자 도구·시험). files = [{ n, bytes }] (face.json은 meta로 만든다), sha = async bytes → 16진수 */
export async function makeFacePack(faceId, v, meta, files, sha) {
  const metaBytes = new TextEncoder().encode(JSON.stringify({ format: FACE_FORMAT, ...meta }));
  const all = [{ n: 'face.json', bytes: metaBytes }, ...files];
  return encodeBody(`face.${faceId}`, v, await Promise.all(all.map(async f => ({ n: f.n, bytes: f.bytes, h: await sha(f.bytes) }))));
}
