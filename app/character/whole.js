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
import { CUT_GLASSES } from './whole-cut-glasses.js';
import { CUT_HEAD, CUT_BIB } from './whole-cut-extras.js';   // 달리기 컷의 모자 옮김·번호표 자리(2026-12-06, cut_extras.py)   // 달리기 가운데·반대 걸음 컷의 안경 자리(2026-12-06, cut_glasses.py)
import { wholeAsset } from './asset-url.js';
import { KITS, kitOfId, kitNoSmall, KIT_SUFFIX_RE } from './jacket.js';
import { artToken } from './stage-art.js';
import { bodyArtStage } from './packs.js';
export { artToken, ART_LEVELS, ART_TOKENS } from './stage-art.js';

export const PEOPLE = DATA_PEOPLE;
export const WHOLE_POSES = ['stand', 'run'];

// 개발 확인용 켜고 끄기였다. 조립 그림을 없애서(2026-11-23) 전신 그림이 늘 켜져 있고, 이름만 남긴다.
export function setWholeMode(_on) { /* 늘 켜짐 */ }
export function wholeModeOf() { return true; }

// 이 캐릭터를 그린 전신 인물 id.
//  1) look.person(저장된 인물 id)이 있고 인물 목록에 있으면 그것(앞으로 사진 캐릭터·새 인물이 같은 자리를 쓴다)
//  2) 없으면 속성(헤어 × 몸 모양 × 시작 체형)으로 찾는다(옛 저장 자료 이사)
//  3) 속성이 목록에 없으면(알 수 없는 헤어 등) 가장 가까운 인물: 시작 체형·몸 모양을 먼저, 그다음 헤어
// 체격별 머리 8종(2026-12-05, briefs/그림-체격별헤어8-결과.md): 남성형에서 여성 머리 4종, 여성형에서 남성 머리 4종을 빼고
//   그 자리(얼굴·몸·수염 그대로)에 그 체격에 어울리는 새 머리를 그렸다. 짝: 남성형 머리 ↔ 같은 자리의 여성형 머리.
//   - 옛 저장 자료의 없어진 인물(look.person)은 자리를 이어받은 새 인물로 옮긴다(MOVED).
//   - 체격을 바꿀 때 지금 머리가 새 체격에 없으면 짝 머리로 옮긴다(HAIR_PAIR). 옛 저장 자료의 머리 속성도 같은 짝으로 읽는다.
export const HAIR_PAIR = {
  'short-up': 'top-bun', 'side-part': 'braid', 'short-curly': 'hippie-perm', buzz: 'pixie',
  dandy: 'bob', 'two-block': 'wavy-short', 'as-perm': 'long-straight', 'half-bun': 'ponytail',
};
for (const [a, b] of Object.entries({ ...HAIR_PAIR })) HAIR_PAIR[b] = a;
export const MOVED = {
  'round-ponytail': 'round-half-bun', 'round-bob': 'round-dandy', 'round-long-straight': 'round-as-perm', 'round-wavy-short': 'round-two-block',
  'slim-ponytail': 'slim-half-bun', 'slim-bob': 'slim-dandy', 'slim-long-straight': 'slim-as-perm', 'slim-wavy-short': 'slim-two-block',
  'f-round-short-up': 'f-round-top-bun', 'f-round-side-part': 'f-round-braid', 'f-round-short-curly': 'f-round-hippie-perm', 'f-round-buzz': 'f-round-pixie',
  'f-slim-short-up': 'f-slim-top-bun', 'f-slim-side-part': 'f-slim-braid', 'f-slim-short-curly': 'f-slim-hippie-perm', 'f-slim-buzz': 'f-slim-pixie',
};
// 이 체격에 이 머리가 있는가(없으면 짝 머리)
const hairFor = (hair, build) => (Object.values(PEOPLE).some(p => p.build === build && p.hair === hair) ? hair : HAIR_PAIR[hair] ?? hair);
// 그림 차례가 남은 인물 표시(PEOPLE 칸, 없으면 다 있음). 2026-12-05에 셋으로 나눴다:
//   kits: false → 옷 6벌 그림 없음(기본 옷으로 그린다) · extras: false → 머리 소품 그림 없음(소품 없이 그린다) · cuts: false → 달리기 컷 그림 없음
//   새 18명은 같은 날 옷 6벌·머리 소품 3종·달리기 컷을 모두 넣어 지금은 셋 다 없다(32명 모두 그림 있음). 달리기 컷은 그림이 있는 id만 쓰므로(run-cuts.js) cuts는 알림용 표시다.
export const extrasOf = person => PEOPLE[person]?.extras !== false;
export const kitsOf = person => PEOPLE[person]?.kits !== false;
export const cutsOf = person => PEOPLE[person]?.cuts !== false;

export function personOf(ch) {
  const look = (ch && ch.look) || {};
  if (look.person && PEOPLE[look.person]) return look.person;
  if (look.person && PEOPLE[MOVED[look.person]]) return MOVED[look.person];
  const build = look.build || 'a', bodyType = ch && ch.bodyType;
  const hair = hairFor(look.hair, build);
  let best = null, score = -1;
  for (const [id, p] of Object.entries(PEOPLE)) {
    const sc = (hair === p.hair ? 1 : 0) + (build === p.build ? 4 : 0) + (bodyType === p.bodyType ? 8 : 0);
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
  return use.find(p => p.hair === hair) ?? use.find(p => p.hair === HAIR_PAIR[hair]) ?? use[0] ?? null;
}
// 인물을 골랐을 때 look에 함께 적는 속성(옛 코드·옛 저장 자료와 맞추려고 hair·build·face·beard도 같이 둔다). 머리색·피부·안경은 건드리지 않는다.
export function lookForPerson(id) {
  const p = PEOPLE[id];
  return p ? { person: id, hair: p.hair, build: p.build, face: p.face, beard: p.beard ? 'stubble' : null } : null;
}

const RUN_CUT_POSES = ['run', 'run1b', 'run-mid', 'run2', 'run-mid2'];
// 외형 9단계(2026-12-09): 단계(1~9) → 그림 이름 토막은 stage-art.js(9단계 그림이 오기 전에는 가장 닮은 옛 그림)
// 몸 꾸러미(2026-12-10): L4~L9 기본 반팔을 APK에서 뺀 판에서 그 인물의 몸 꾸러미가 아직 없으면 가진 가장 가까운 아래 단계(L3) 그림으로 그린다(packs.js bodyArtStage)
// 미리보기(preview, 처음 설정 "다 큰 모습" 예시)만 앱 안에 남긴 L9 서기 그림을 쓴다(packs.js bodyArtStage). 홈·결과·달리기 본 그림은 늘 위 규칙
export const wholeId = (person, stage, pose, preview = false) => `${person}-${artToken(bodyArtStage(person, stage, RUN_CUT_POSES.includes(pose) ? pose : 'stand', preview))}-${RUN_CUT_POSES.includes(pose) ? pose : 'stand'}`;   // 상반신·쉬기는 서기 그림에서. run1b·run-mid·run2·run-mid2 = 달리기 컷(run-cuts.js)
// kit: 한 벌 옷 이름('jacket'|'race'|'halfzip'), true면 재킷. 그 옷의 그림이 없는 id면 호출하는 쪽이 먼저 걸러야 한다(index.js resolve)
export function wholeSrc(person, stage, pose, small = false, kit = false, preview = false) {
  const suffix = kit ? KITS[kit === true ? 'jacket' : kit].suffix : '';
  if (kitNoSmall(kit)) small = false;   // 작은 그림을 싣지 않은 옷은 본그림을 준다(그리는 쪽이 줄인다)
  return wholeAsset(person, `${wholeId(person, stage, pose, preview)}${suffix}${small ? '-s' : ''}.webp`);
}
export const maskSrc = id => wholeAsset(personOfId(id), `${id}-mask.webp`);
// 한 벌 옷 그림 id(<id>-jacket·-race·-halfzip)는 같은 규칙으로 파일이 붙는다. 안경은 따로 만든 안경(<이름>_GLASSES)이 있으면 그것, 없으면 기본 그림의 안경 덧그림을 쓴다
const baseOf = id => String(id).replace(KIT_SUFFIX_RE, '');
const dataOf = id => { const kit = kitOfId(id); return kit ? KITS[kit].data : null; };
export const glassesSrc = id => {
  if (dataOf(id)?.glasses[baseOf(id)]) return wholeAsset(personOfId(id), `${id}-glasses.webp`);
  return (GLASSES[baseOf(id)] || CUT_GLASSES[baseOf(id)]) ? wholeAsset(personOfId(id), `${baseOf(id)}-glasses.webp`) : null;
};
// 그림 id(<인물>-<단계>-<자세>)에서 인물 id를 뽑는다(인물 id 안에도 '-'가 있어 뒤의 두 토막을 뗀다)
const personOfId = id => baseOf(id).replace(/-(run-mid2?|run1b|run2)$/, '-run').split('-').slice(0, -2).join('-');   // run-mid는 토막이 하나 더
export const clothSrc = id => wholeAsset(personOfId(id), `${id}-cloth.webp`);
export const zoneSrc = id => wholeAsset(personOfId(id), `${id}-zone.webp`);
export const bibSrc = pose => wholeAsset('', `bib-${String(pose).startsWith('run') ? 'run' : 'stand'}.webp`);   // 달리기 컷(run-mid·run2)도 달리기 번호표
export const glassesBox = id => dataOf(id)?.glasses[baseOf(id)] || GLASSES[baseOf(id)] || CUT_GLASSES[baseOf(id)] || null;
export const statsOf = id => (dataOf(id) ? dataOf(id).stats[baseOf(id)] : STATS[id] || CUT_STATS[id]) || null;
export const clothStatsOf = id => (dataOf(id) ? dataOf(id).cloth[baseOf(id)] : CLOTH_STATS[id] || CUT_CLOTH[id]) || null;
export const bibOf = id => (dataOf(id) ? dataOf(id).bib[baseOf(id)] : BIB[id] || CUT_BIB[id]) || null;
// 달리기 컷에 첫 컷(run)의 모자 덧그림을 얹는 자리 [ox, oy, sc] (1080 틀). 첫 컷 좌표 p → p*sc + (ox, oy). 없으면 null
export const cutHeadOf = id => CUT_HEAD[id] || null;
