// 전신 완성 그림 (아트 디렉터 방, 2026-11-22 사용자 결정: 머리·몸을 실행 중에 붙이지 않고 한 번에 그린 전신 그림을 쓴다).
// 기준: design/G4-그림결-기준표.md. 그림: app/assets/character/whole/<인물>-<단계>-<stand|run>[-s].webp
//   틀: 높이 1080(작은 것 -s 360), 가로는 몸 폭 + 양옆 4%. 발바닥이 아래에서 1.5%, 몸 높이는 틀의 85%(달리기 82%).
//   배경 투명(초록 단색 배경에서 지움, art/전신/도구/key.py). 몸 아래 그림자는 그림에 없다(index.js가 그린다).
// 인물(person)은 "헤어 × 몸 모양(build) × 시작 체형(bodyType)" 묶음이다(32명, 2026-11-23). 얼굴 3종·수염은 인물에 나눠 그렸다.
// 머리색·피부색은 그림마다 미리 만든 칠할 자리 지도(<id>-mask.webp)로 앱이 칠하고(tint.js), 안경은 얼굴 둘레 덧그림(<id>-glasses.webp)을 얹는다.
//   인물 목록·머리 가운데 값·안경 덧그림 자리는 whole-data.js(art/전신/도구/recolor.py --app 이 만든다)

import { PEOPLE as DATA_PEOPLE, STATS, GLASSES } from './whole-data.js';
import { CLOTH_STATS, BIB } from './whole-cloth.js';
import { STATS as CUT_STATS, CLOTH_STATS as CUT_CLOTH } from './whole-runcuts.js';   // 달리기 가운데·둘째 컷 자료(run-cuts-import.mjs)
import { wholeAsset } from './asset-url.js';
import { KITS, kitOfId, kitNoSmall, KIT_SUFFIX_RE } from './jacket.js';

export const PEOPLE = DATA_PEOPLE;
export const WHOLE_POSES = ['stand', 'run'];

// 개발 확인용 켜고 끄기였다. 조립 그림을 없애서(2026-11-23) 전신 그림이 늘 켜져 있고, 이름만 남긴다.
export function setWholeMode(_on) { /* 늘 켜짐 */ }
export function wholeModeOf() { return true; }

// 이 캐릭터를 그린 전신 인물 id.
//  1) look.person(저장된 인물 id)이 있고 인물 목록에 있으면 그것(앞으로 사진 캐릭터·새 인물이 같은 자리를 쓴다)
//  2) 없으면 속성(헤어 × 몸 모양 × 시작 체형)으로 찾는다(옛 저장 자료 이사)
//  3) 속성이 목록에 없으면(알 수 없는 헤어 등) 가장 가까운 인물: 시작 체형·몸 모양을 먼저, 그다음 헤어
export function personOf(ch) {
  const look = (ch && ch.look) || {};
  if (look.person && PEOPLE[look.person]) return look.person;
  const build = look.build || 'a', bodyType = ch && ch.bodyType;
  let best = null, score = -1;
  for (const [id, p] of Object.entries(PEOPLE)) {
    const sc = (look.hair === p.hair ? 1 : 0) + (build === p.build ? 4 : 0) + (bodyType === p.bodyType ? 8 : 0);
    if (sc === 13) return id;
    if (sc > score) { score = sc; best = id; }
  }
  return best;
}

// 처음 설정·꾸미기에서 보여 줄 러너 목록: 시작 체형(bodyType)이 같은 인물. [{ id, hair, build, ... }]
// build(체격 'a' 남성형·'b' 여성형)를 주면 그 체격의 인물만(시작 체형마다 8명). 체격은 겉모습이고 성별 정보가 아니다.
export function runnersOf(bodyType, build) {
  return Object.entries(PEOPLE).filter(([, p]) => (!bodyType || p.bodyType === bodyType) && (!build || p.build === build)).map(([id, p]) => ({ id, ...p }));
}
// 시작 체형·체격 안에서 헤어가 같은 인물, 그 헤어가 없으면 그 체격의 첫 인물. 체격·체형을 바꿀 때 고른 헤어를 될 수 있는 대로 지킨다.
export function nearestPerson(bodyType, hair, build) {
  const list = runnersOf(bodyType);
  const pool = list.filter(p => p.build === build);
  const use = pool.length ? pool : list;
  return use.find(p => p.hair === hair) ?? use[0] ?? null;
}
// 인물을 골랐을 때 look에 함께 적는 속성(옛 코드·옛 저장 자료와 맞추려고 hair·build·face·beard도 같이 둔다). 머리색·피부·안경은 건드리지 않는다.
export function lookForPerson(id) {
  const p = PEOPLE[id];
  return p ? { person: id, hair: p.hair, build: p.build, face: p.face, beard: p.beard ? 'stubble' : null } : null;
}

const RUN_CUT_POSES = ['run', 'run1b', 'run-mid', 'run2', 'run-mid2'];
export const wholeId = (person, stage, pose) => `${person}-${Math.min(5, Math.max(1, Math.round(stage || 1)))}-${RUN_CUT_POSES.includes(pose) ? pose : 'stand'}`;   // 상반신·쉬기는 서기 그림에서. run1b·run-mid·run2·run-mid2 = 달리기 컷(run-cuts.js)
// kit: 한 벌 옷 이름('jacket'|'race'|'halfzip'), true면 재킷. 그 옷의 그림이 없는 id면 호출하는 쪽이 먼저 걸러야 한다(index.js resolve)
export function wholeSrc(person, stage, pose, small = false, kit = false) {
  const suffix = kit ? KITS[kit === true ? 'jacket' : kit].suffix : '';
  if (kitNoSmall(kit)) small = false;   // 작은 그림을 싣지 않은 옷은 본그림을 준다(그리는 쪽이 줄인다)
  return wholeAsset(person, `${wholeId(person, stage, pose)}${suffix}${small ? '-s' : ''}.webp`);
}
export const maskSrc = id => wholeAsset(personOfId(id), `${id}-mask.webp`);
// 한 벌 옷 그림 id(<id>-jacket·-race·-halfzip)는 같은 규칙으로 파일이 붙는다. 안경은 따로 만든 안경(<이름>_GLASSES)이 있으면 그것, 없으면 기본 그림의 안경 덧그림을 쓴다
const baseOf = id => String(id).replace(KIT_SUFFIX_RE, '');
const dataOf = id => { const kit = kitOfId(id); return kit ? KITS[kit].data : null; };
export const glassesSrc = id => {
  if (dataOf(id)?.glasses[baseOf(id)]) return wholeAsset(personOfId(id), `${id}-glasses.webp`);
  return GLASSES[baseOf(id)] ? wholeAsset(personOfId(id), `${baseOf(id)}-glasses.webp`) : null;
};
// 그림 id(<인물>-<단계>-<자세>)에서 인물 id를 뽑는다(인물 id 안에도 '-'가 있어 뒤의 두 토막을 뗀다)
const personOfId = id => baseOf(id).replace(/-(run-mid2?|run1b|run2)$/, '-run').split('-').slice(0, -2).join('-');   // run-mid는 토막이 하나 더
export const clothSrc = id => wholeAsset(personOfId(id), `${id}-cloth.webp`);
export const zoneSrc = id => wholeAsset(personOfId(id), `${id}-zone.webp`);
export const bibSrc = pose => wholeAsset('', `bib-${pose === 'run' ? 'run' : 'stand'}.webp`);
export const glassesBox = id => dataOf(id)?.glasses[baseOf(id)] || GLASSES[baseOf(id)] || null;
export const statsOf = id => (dataOf(id) ? dataOf(id).stats[baseOf(id)] : STATS[id] || CUT_STATS[id]) || null;
export const clothStatsOf = id => (dataOf(id) ? dataOf(id).cloth[baseOf(id)] : CLOTH_STATS[id] || CUT_CLOTH[id]) || null;
export const bibOf = id => (dataOf(id) ? dataOf(id).bib[baseOf(id)] : BIB[id]) || null;
