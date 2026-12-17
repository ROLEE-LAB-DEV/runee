// 닮은 러너 그림 끼우기 (2026-12-16, design/A18 5장). 받은 그림 묶음(face-pack.js)을 내 러너에게만 입힌다.
//   app/core/face.js가 기기에 저장한 그림의 주소 표를 setFaceArt로 건넨다. 여기는 동기로만 답한다(그리기 중에 기다리지 않는다).
//   누구에게 입히나: 캐릭터 자료의 look.myFace가 지금 묶음의 그림 id와 같고, 그 캐릭터의 인물(personOf)이 묶음의 인물과 같을 때만.
//     대결 상대·친구 러너 코드에는 myFace가 없다(러너 코드는 인물 id·머리색·안경만 싣는다) → 늘 기본 인물로 보인다.
//   빠진 그림: 그 단계가 없으면 같은 자세의 가장 가까운 단계, 달리기 컷(run1b·run-mid·run2·run-mid2)이 없으면 첫 달리기 그림(run),
//     한 벌 옷 그림이 없으면 기본 옷. 작은 그림(-s)이 없으면 큰 그림을 줄여 쓴다. 칠할 자리 지도(-mask)는 묶음에 늘 있다.
//     옷 자리 지도(-cloth·-zone)는 묶음에 없으면 기본 인물 것을 쓴다(몸은 같은 그림이다).
import { personOf } from './whole.js';

//   (12-18 섞은 안) 머리색·안경은 이용자가 고른 대로 입힌다. 머리색 칠하기 기준값(stats)과 안경 자리(glasses)는 묶음 face.json 값을 쓴다
//     (받는 몸의 값은 얼굴·머리색이 달라 맞지 않는다). 그 그림 값이 없으면 같은 자세 기본 옷 그림 값, 그것도 없으면 받는 몸 값(index.js).
let active = null;   // { faceId, person, hair, urls: Map<'whole/<파일>', 주소>, stats: { 그림 id: [L,a,b] }, glasses: { 그림 id: [x,y,w,h] } }
const listeners = new Set();
const table = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** entry = { faceId, person, hair?, urls: Map 또는 { 이름: 주소 }, stats?, glasses? } | null */
export function setFaceArt(entry) {
  active = entry && entry.faceId && entry.person
    ? { faceId: entry.faceId, person: entry.person, hair: entry.hair ?? 'photo', urls: entry.urls instanceof Map ? entry.urls : new Map(Object.entries(entry.urls || {})),
      stats: table(entry.stats), glasses: table(entry.glasses) }
    : null;
  for (const fn of listeners) { try { fn(active); } catch (e) { console.warn('[face-art]', e); } }
}
export const faceArt = () => active;
export function onFaceArt(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** 이 캐릭터에 입힐 묶음 또는 null */
export function faceFor(ch) {
  if (!active || !ch?.look?.myFace || ch.look.myFace !== active.faceId) return null;
  try { return personOf(ch) === active.person ? active : null; } catch { return null; }
}

const has = (face, name) => face.urls.has(`whole/${name}`);
const mainName = (face, stage, pose, kit) => `${face.person}-L${stage}-${pose}${kit ? '-' + kit : ''}.webp`;
const CUTS = ['run1b', 'run-mid', 'run2', 'run-mid2'];

/** 그릴 자세: 서기에서 뜬 것(상반신·쉬기)은 stand, 묶음에 없는 달리기 컷은 run */
export function facePose(face, pose) {
  if (pose === 'portrait' || pose === 'rest' || !pose) return 'stand';
  if (CUTS.includes(pose)) return [1, 2, 3, 4, 5, 6, 7, 8, 9].some(s => has(face, mainName(face, s, pose))) ? pose : 'run';
  return pose === 'run' ? 'run' : 'stand';
}

/** 그 자세(·옷)의 본그림이 있는 가장 가까운 단계. 없으면 null. 같은 거리면 낮은 단계 */
export function faceStage(face, stage, pose, kit = null) {
  const s0 = Math.min(9, Math.max(1, Math.round(Number(stage) || 1)));
  for (let d = 0; d <= 8; d++) {
    for (const s of [s0 - d, s0 + d]) if (s >= 1 && s <= 9 && has(face, mainName(face, s, pose, kit))) return s;
  }
  return null;
}

/** 그림 주소(기본 인물 그림의 주소)를 묶음의 주소로. 묶음에 없으면 null */
export function faceSwap(face, url) {
  if (!face || !url) return null;
  const base = String(url).split(/[?#]/)[0].split('/').pop();
  return face.urls.get(`whole/${base}`) ?? (base.endsWith('-s.webp') ? face.urls.get(`whole/${base.replace(/-s\.webp$/, '.webp')}`) : null) ?? null;
}
/** 이 그림 id(<인물>-L<n>-<자세>[-옷])의 본그림이 묶음에 있는가 */
export const faceHasId = (face, id) => !!face && has(face, `${id}.webp`);

/** 머리색 칠하기 기준값: 그 그림 → 같은 자세 기본 옷 그림 → null(받는 몸 값을 쓴다) */
export const faceStats = (face, rid, baseId) => (face && (face.stats[rid] || face.stats[baseId])) || null;
/** 안경 층: 그 그림의 층과 자리가 둘 다 있을 때만 { src, box }. 없으면 null(안경 없이 그린다. 받는 몸의 안경은 얼굴에서 어긋난다) */
export function faceGlasses(face, rid) {
  if (!face) return null;
  const src = face.urls.get(`whole/${rid}-glasses.webp`), box = face.glasses[rid];
  return src && box ? { src, box } : null;
}
