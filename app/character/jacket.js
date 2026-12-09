// 높은 깃 러닝 재킷(첫 모양 옷, 2026-11-23) 그림 자료를 앱에 연결하는 한 곳.
//   그림과 자료 파일(whole/<id>-jacket*.webp, character/whole-jacket.js)은 그림 방이 만든다. 이 파일은 그 자료를 읽기만 한다.
//   whole-jacket.js가 아직 없거나 일부만 있어도 앱은 깨지지 않는다: 재킷 그림이 없는 id는 기본 옷(배색 없음)으로 그린다.
//   whole-jacket.js가 내보내는 것: JACKET_IDS · JACKET_STATS · JACKET_CLOTH_STATS · JACKET_BIB · JACKET_GLASSES (키는 기본 그림 id 또는 "<id>-jacket" 둘 다 받는다)
import { PEOPLE } from './whole-data.js';
import { ART_TOKENS } from './stage-art.js';

export const JACKET_OUTFIT = 'jacket';          // 카탈로그 outfit-jacket 의 key = character.outfit 값
export const JACKET_SUFFIX = '-jacket';
// 재킷의 배색은 'jacket-<이름>'(tint.js OUTFIT_PALETTES에 그 이름이 있어야 칠한다). 이름만 'jacket'이면 기본 남색 그림 그대로.
export const isJacketOutfit = outfit => outfit === JACKET_OUTFIT || String(outfit).startsWith(JACKET_OUTFIT + '-');

const strip = key => String(key).replace(KIT_SUFFIX_RE, '');
const mapKeys = obj => Object.fromEntries(Object.entries(obj || {}).map(([key, value]) => [strip(key), value]));
const emptyData = () => ({ ids: new Set(), stats: {}, cloth: {}, bib: {}, glasses: {} });

// 한 벌 옷(kit) 세 가지(2026-11-24 5차): 재킷(첫날 선물) · 레이스 킷(4단계 첫 달성) · 하프집(첫 주간 목표). 모두 같은 방식(그림 <id>-<접미사>*.webp + 자료 파일)으로 쓴다.
//  자료 파일(whole-jacket.js · whole-race.js · whole-halfzip.js)이 내보내는 이름은 <대문자 이름>_IDS · _STATS · _CLOTH_STATS · _BIB · _GLASSES.
export const KITS = {
  // 2026-11-26: 세 벌 모두 작은 그림(-s)을 앱에서 뺐다(noSmall, A9 5장. 원본은 git·art/에 있다)
  jacket: { outfit: JACKET_OUTFIT, suffix: JACKET_SUFFIX, prefix: 'JACKET', data: emptyData(), noSmall: true },
  race: { outfit: 'race', suffix: '-race', prefix: 'RACE', data: emptyData(), noSmall: true },
  halfzip: { outfit: 'halfzip', suffix: '-halfzip', prefix: 'HALFZIP', data: emptyData(), noSmall: true },
  // 출시 새 옷 3벌(2026-11-26 사용자 결정, design/A11): 겨울 아이보리·올블랙(돈으로만 사는 완성 코디 세트)·차콜 세이지(땀방울 400).
  //   noSmall: 작은 그림(-s)을 싣지 않는다(A9 5장 "작은 그림 빼기", 앱이 본그림을 줄여 쓴다). 그림 복사는 mobile/scripts/copy-coordi-art.py
  'winter-ivory': { outfit: 'winter-ivory', suffix: '-winter-ivory', prefix: 'WINTER_IVORY', data: emptyData(), noSmall: true },
  'charcoal-sage': { outfit: 'charcoal-sage', suffix: '-charcoal-sage', prefix: 'CHARCOAL_SAGE', data: emptyData(), noSmall: true },
  'all-black': { outfit: 'all-black', suffix: '-all-black', prefix: 'ALL_BLACK', data: emptyData(), noSmall: true },
};
export const KIT_SUFFIX_RE = new RegExp(`-(${Object.keys(KITS).join('|')})$`);
// 지금 연결된 재킷 자료 (키는 모두 기본 그림 id: <인물>-<단계>-<stand|run>)
export const JK = KITS.jacket.data;

function setKitData(kit, mod = {}) {
  const k = KITS[kit], p = k.prefix, d = k.data;
  d.ids = new Set((mod[p + '_IDS'] || []).map(strip));
  d.stats = mapKeys(mod[p + '_STATS']);
  d.cloth = mapKeys(mod[p + '_CLOTH_STATS']);
  d.bib = mapKeys(mod[p + '_BIB']);
  d.glasses = mapKeys(mod[p + '_GLASSES']);
}
export const setJacketData = (mod = {}) => setKitData('jacket', mod);
export const setRaceData = (mod = {}) => setKitData('race', mod);
export const setHalfzipData = (mod = {}) => setKitData('halfzip', mod);

let loaded = {};
try { loaded = await import('./whole-jacket.js'); } catch { loaded = {}; }   // 파일이 아직 없으면 재킷은 꺼진 채로 돈다
setJacketData(loaded);
try { setRaceData(await import('./whole-race.js')); } catch { setRaceData({}); }
try { setHalfzipData(await import('./whole-halfzip.js')); } catch { setHalfzipData({}); }
try { setKitData('winter-ivory', await import('./whole-winter-ivory.js')); } catch { setKitData('winter-ivory', {}); }
try { setKitData('charcoal-sage', await import('./whole-charcoal-sage.js')); } catch { setKitData('charcoal-sage', {}); }
try { setKitData('all-black', await import('./whole-all-black.js')); } catch { setKitData('all-black', {}); }
export { setKitData };
// 작은 그림을 싣지 않은 한 벌 옷인가(그 옷은 작은 크기에서도 본그림을 줄여 쓴다)
export const kitNoSmall = kit => !!(kit && KITS[kit === true ? 'jacket' : kit]?.noSmall);
// 이 한 벌 옷이 모든 인물·단계·자세에 그림이 있는가(돈으로 파는 세트는 한 장이라도 빠지면 팔지 않는다, A11 2장 규칙 6)
//   2026-12-05: 옷 그림이 아직 없는 인물(PEOPLE의 kits: false)은 이 검사에서 뺀다. 그 인물은 한 벌 옷을 입어도 기본 옷으로 그린다
//   (index.js resolve, hasKit). 빠진 인물은 kitMissingPeople로 알 수 있다. 같은 날 저녁 새 18명의 옷 6벌을 넣어 지금은 모두 들어간다.
const drawnPeople = () => Object.keys(PEOPLE).filter(person => PEOPLE[person]?.kits !== false);
export function kitReady(kit) {
  for (const person of drawnPeople()) for (const stage of ART_TOKENS) for (const pose of ['stand', 'run']) {
    if (!hasKit(kit, `${person}-${stage}-${pose}`)) return false;
  }
  return true;
}
// 이 한 벌 옷 그림이 하나라도 빠진 인물 id (옷 그림 차례가 끝나면 [])
export function kitMissingPeople(kit) {
  return Object.keys(PEOPLE).filter(person => ART_TOKENS.some(stage => ['stand', 'run'].some(pose => !hasKit(kit, `${person}-${stage}-${pose}`))));
}

// 이 옷 이름(ch.outfit)이 어느 한 벌 옷인가: 'race' · 'race-<배색>' → 'race'. 한 벌 옷이 아니면 null
export function kitOfOutfit(outfit) {
  const name = String(outfit || '');
  for (const [kit, k] of Object.entries(KITS)) if (name === k.outfit || name.startsWith(k.outfit + '-')) return kit;
  return null;
}
// 그림 id 끝의 접미사로 어느 한 벌 옷인지 알아본다(<기본 id>-race → 'race')
export const kitOfId = id => { const m = String(id).match(KIT_SUFFIX_RE); return m ? m[1] : null; };
export const isKitBase = outfit => Object.values(KITS).some(k => k.outfit === outfit);   // 배색 이름이 붙지 않은 한 벌 옷 이름
export const hasKit = (kit, baseId) => !!kit && !!KITS[kit] && KITS[kit].data.ids.has(baseId) && !!KITS[kit].data.stats[baseId];

// 이 그림 id(기본)에 재킷 그림이 있는가. 칠하기 자료(머리 값)까지 있어야 쓴다 → 반쪽짜리 그림이 화면에 나가지 않는다
export const hasJacket = baseId => hasKit('jacket', baseId);

// 모든 인물 × 모든 단계 그림(ART_TOKENS) × 서기·달리기에 재킷 그림이 있는가 ("유료 옷은 모든 인물·단계·자세에서 보여야 판다", research/51 3장)
export function jacketReady() {
  for (const person of drawnPeople()) for (const stage of ART_TOKENS) for (const pose of ['stand', 'run']) {
    if (!hasJacket(`${person}-${stage}-${pose}`)) return false;
  }
  return true;
}
