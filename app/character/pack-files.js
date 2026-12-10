// "내 인물 꾸러미" 파일 나누기 규칙 (개발 방, 2026-11-28, briefs/개발-인물꾸러미-내려받기.md, design/A13 4장 1단계).
//   그림 파일 하나가 어느 꾸러미에 드는지를 정하는 한 곳. 앱(packs.js·asset-url.js)과 꾸러미 만들기·APK 복사 스크립트
//   (mobile/scripts/make-packs.mjs·sync-web.mjs)가 같이 쓴다. DOM·저장소에 기대지 않는다(node에서도 불러진다).
//
//   꾸러미 = 인물 × 옷 하나:
//     <인물>.<옷>        whole/<인물>-<단계>-<stand|run>-<옷>[-s|-mask|-cloth|-zone|-glasses].webp   (옷 6벌: jacket·race·halfzip·winter-ivory·charcoal-sage·all-black)
//     <인물>.head-<소품>  headwear/<인물>-<단계>-<stand|run>-<소품>.webp                           (머리 소품: beanie-ivory·cap-black·cap-cream …)
//     <인물>.body        whole/<인물>-L<4~9>-<stand|run|run-mid|run2>[-s|-mask|-cloth|-zone|-glasses].webp   (몸 꾸러미, 2026-12-10: 기본 반팔 L4~L9를 파일 하나로 묶은 것. 형식은 body-pack.js. 단 L9 서기의 작은 그림·겹 그림 5장은 처음 설정 예시용으로 앱 안에 남긴다)
//   그 밖의 그림(기본 반팔의 L1~L3, 번호표, 펫)은 꾸러미가 아니다 = 늘 앱 안.
import { KITS } from './jacket.js';

export const KIT_NAMES = Object.keys(KITS);
const KIT_RE = new RegExp(`^whole/(.+)-([1-5]|L[1-9])-(stand|run)-(${KIT_NAMES.join('|')})(?:-(?:s|mask|cloth|zone|glasses))?\\.webp$`);
const HEAD_RE = /^headwear\/(.+)-([1-5]|L[1-9])-(stand|run)-([a-z0-9-]+)\.webp$/;   // 단계 토막: 옛 1~5 또는 9단계 L1~L9(2026-12-09)
/** 몸 꾸러미에 드는 가장 낮은 단계. 그보다 낮은 단계(L1~L3) 기본 반팔은 늘 앱 안이다 */
export const BODY_FIRST_STAGE = 4;
const BODY_RE = /^whole\/(.+)-L([4-9])-(?:stand|run|run1b|run-mid|run-mid2|run2)(?:-(?:s|mask|cloth|zone|glasses))?\.webp$/;
/** 앱 안에 남기는 "다 큰 모습" 미리보기 그림(2026-12-10): 기본 반팔 L9 서기의 작은 그림(-s, 예시가 52px로 그리는 그림)과 그 겹 그림(칠할 자리·옷 자리·신발 자리·안경) 5장.
 *  몸 꾸러미에는 넣지 않는다(같은 그림이 두 곳에 있지 않게). 미리보기(처음 설정 예시)에만 쓴다. 큰 본 그림(L9-stand.webp)은 예시가 쓰지 않으므로(작은 크기는 늘 -s) 몸 꾸러미에 둔다 */
export const BODY_PREVIEW_STAGE = 9;
const PREVIEW_RE = /^whole\/(.+)-L9-stand-(?:s|mask|cloth|zone|glasses)\.webp$/;
export const isBodyPreviewFile = rel => PREVIEW_RE.test(String(rel || '').replace(/^\.?\//, ''));

/** 그림 경로(assets/character/ 아래, 예: 'whole/m-L1-stand-race.webp') → 꾸러미 id 또는 null(앱 안 그림) */
export function packOfFile(rel) {
  const path = String(rel || '').replace(/^\.?\//, '');
  let m = path.match(KIT_RE);
  if (m) return `${m[1]}.${m[4]}`;
  m = path.match(HEAD_RE);
  if (m) return `${m[1]}.head-${m[4]}`;
  if (PREVIEW_RE.test(path)) return null;   // L9 서기 미리보기 그림(작은 그림·겹 그림)은 앱 안(KIT_RE에 걸리는 옷 그림은 위에서 이미 걸러졌다)
  m = path.match(BODY_RE);
  if (m) return `${m[1]}.body`;
  return null;
}

/** 꾸러미 id → { person, kind: 'kit'|'head'|'body', name } */
export function parsePack(id) {
  const s = String(id || ''), dot = s.lastIndexOf('.');
  if (dot < 1) return null;
  const person = s.slice(0, dot), rest = s.slice(dot + 1);
  if (rest.startsWith('head-')) return { person, kind: 'head', name: rest.slice(5) };
  if (rest === 'body') return { person, kind: 'body', name: 'body' };
  return KIT_NAMES.includes(rest) ? { person, kind: 'kit', name: rest } : null;
}

export const kitPackId = (person, kit) => `${person}.${kit}`;
export const headPackId = (person, head) => `${person}.head-${head}`;
export const bodyPackId = person => `${person}.body`;

/** 꾸러미 id로 쓸 수 있는 글자만(파일 경로·주소에 그대로 넣는다) */
export const safePackId = id => /^[a-z0-9][a-z0-9.-]{0,80}$/.test(String(id || '')) && !String(id).includes('..');
