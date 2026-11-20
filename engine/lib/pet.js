// 펫: 만나는 조건, 등급, 능력치(설계: design/A7-펫.md, 2026-11-20 밤 사용자 의견).
// 펫은 모두 정해진 조건을 채워 만난다(무작위·판매 없음). 데리고 달리는 것은 한 마리이고, 그 펫의 능력치만 펫 칸(pet)에 들어간다.
import { STAT_KEYS } from './constants.js';

const freeze = Object.freeze;
/** 등급은 만나기 어려운 정도다. full = 단짝이 됐을 때의 능력치 합. */
export const PET_TIERS = freeze({
  basic: freeze({ label: '기본', full: 0.2 }),
  special: freeze({ label: '특별', full: 0.25 }),
  rare: freeze({ label: '희귀', full: 0.3 }),
});
/** 친해지는 단계: 그 펫과 함께한 달리기 땀방울이 문턱에 닿으면 오른다. 능력치는 full × scale. */
export const PET_BOND = freeze([
  freeze({ id: 'new', label: '새 친구', at: 0, scale: 0.5 }),
  freeze({ id: 'close', label: '친한 친구', at: 220, scale: 0.75 }),
  freeze({ id: 'buddy', label: '단짝', at: 1000, scale: 1 }),
]);
/** 기본 펫은 이용자가 역할을 고른다(품종이 숫자를 정하지 않게). 특별·희귀 펫은 성격이 정해져 있다. */
export const PET_ROLES = freeze({ pace: 'tempo', cheer: 'sprint', hill: 'legs' });

const pet = (id, name, kind, tier, traits, mission, how) => freeze({ id, name, kind, tier, traits: traits && freeze(traits), mission: freeze(mission), how });
/**
 * mission: { stat, need } — 앱이 넘기는 진행 값 `progress[stat]`이 need 이상이면 만난다. group이 같은 펫은 그 조건에서 하나를 고른다.
 * 진행 값: stampDays(도장 날 누적) · goalsMet(주간 목표 달성 누적) · certDays(인증을 저장한 날 수) · officialRaces(공식 판 출전 수)
 *   · streakWeeks(이어 달린 주, 가장 길었던 값) · totalKm(달린 거리 누적) · badgeCount(모은 배지 수) · peakLeague(가장 높이 오른 리그)
 *   · hillMasters(언덕이 있는 코스의 주인 메달 수) · winterEvent(겨울 계절 행사 완주 수)
 */
export const PETS = freeze([
  pet('pet-dog', '믹스견', 'dog', 'basic', null, { stat: 'stampDays', need: 2, group: 'first' }, '둘째로 달린 날에 만나요'),
  pet('pet-corgi', '웰시코기', 'dog', 'basic', null, { stat: 'stampDays', need: 2, group: 'first' }, '둘째로 달린 날에 만나요'),
  pet('pet-cat', '코리안 숏헤어(고등어)', 'cat', 'basic', null, { stat: 'stampDays', need: 2, group: 'first' }, '둘째로 달린 날에 만나요'),
  pet('pet-maltese', '말티즈', 'dog', 'special', { cardio: 0.2, tempo: 0.05 }, { stat: 'officialRaces', need: 10 }, '공식 대결에 열 번 나가요'),
  pet('pet-cat-cheese', '코리안 숏헤어(치즈)', 'cat', 'special', { endurance: 0.2, cardio: 0.05 }, { stat: 'streakWeeks', need: 4 }, '4주를 이어 달려요'),
  pet('pet-jindo', '진돗개', 'dog', 'special', { tempo: 0.2, endurance: 0.05 }, { stat: 'stampDays', need: 40 }, '달린 날을 40일 쌓아요'),
  pet('pet-poodle', '푸들', 'dog', 'special', { cardio: 0.2, sprint: 0.05 }, { stat: 'badgeCount', need: 6 }, '배지를 6개 모아요'),
  pet('pet-shiba', '시바', 'dog', 'special', { sprint: 0.2, tempo: 0.05 }, { stat: 'peakLeague', need: 3 }, '리그 3에 올라요'),
  pet('pet-labrador', '래브라도 리트리버', 'dog', 'special', { endurance: 0.2, legs: 0.05 }, { stat: 'totalKm', need: 100 }, '달린 거리를 100km 쌓아요'),
  pet('pet-collie', '보더콜리', 'dog', 'rare', { legs: 0.2, endurance: 0.1 }, { stat: 'hillMasters', need: 2 }, '언덕이 있는 두 코스의 주인이 돼요'),
  pet('pet-russian-blue', '러시안 블루', 'cat', 'rare', { tempo: 0.2, cardio: 0.1 }, { stat: 'stampDays', need: 150 }, '달린 날을 150일 쌓아요'),
  pet('pet-greyhound', '그레이하운드', 'dog', 'rare', { sprint: 0.2, tempo: 0.1 }, { stat: 'peakLeague', need: 6 }, '리그 6에 올라요'),
  pet('pet-samoyed', '사모예드', 'dog', 'rare', { endurance: 0.2, cardio: 0.1 }, { stat: 'winterEvent', need: 1 }, '겨울 계절 행사를 완주해요(그다음 버전)'),
]);
/**
 * 기본 펫 셋을 차례로 만나는 조건(쉬운 퀘스트). 조건이 열릴 때마다 아직 없는 기본 펫 가운데 하나를 고른다.
 * 첫 만남은 둘째 도장 날이고, 가입한 지 7일이 지났으면 첫 도장 날에도 열린다(첫 주를 넘기지 않게).
 */
export const BASIC_MEETS = freeze([
  freeze({ id: 'first', stat: 'stampDays', need: 2, how: '둘째로 달린 날' }),
  freeze({ id: 'second', stat: 'goalsMet', need: 1, how: '주간 목표를 처음 채운 주' }),
  freeze({ id: 'third', stat: 'certDays', need: 3, how: '인증을 사흘 저장' }),
]);

const byId = new Map(PETS.map((entry) => [entry.id, entry]));
const amount = (value) => Number.isFinite(value) && value >= 0 ? value : 0;

/** @param {number} sweat 그 펫과 함께한 달리기 땀방울 */
export function petBond(sweat) {
  if (!Number.isFinite(sweat) || sweat < 0) throw new RangeError('Invalid pet sweat');
  const index = PET_BOND.findLastIndex((stage) => sweat >= stage.at);
  const next = PET_BOND[index + 1] ?? null;
  return { ...PET_BOND[index], index, next, left: next ? next.at - sweat : 0 };
}

/**
 * 데리고 달리는 펫을 장비 계산에 넣을 아이템으로 만든다. `gearBonus`에 그대로 넣는다.
 * @param {{petId: string, sweat?: number, role?: 'pace' | 'cheer' | 'hill'}} input role은 기본 펫에만 쓴다(없으면 pace)
 */
export function petItem(input) {
  const entry = byId.get(input?.petId);
  if (!entry) throw new RangeError('Unknown pet');
  const bond = petBond(input.sweat ?? 0);
  let traits = entry.traits;
  if (!traits) {
    const stat = PET_ROLES[input.role ?? 'pace'];
    if (!stat) throw new RangeError('Invalid pet role');
    traits = { [stat]: PET_TIERS.basic.full };
  }
  const bonus = Object.fromEntries(STAT_KEYS.filter((key) => traits[key]).map((key) => [key, Math.round(traits[key] * bond.scale * 1000) / 1000]));
  return { id: entry.id, slot: 'pet', name: entry.name, tier: entry.tier, bond: bond.id, bonus };
}

/**
 * 지금 진행 값으로 만날 수 있는 펫과 남은 양.
 * @param {Record<string, number>} progress 위 PETS 주석의 진행 값. 없는 값은 0으로 본다. daysSinceJoin을 주면 첫 만남의 예외에 쓴다.
 * @param {string[]} [owned] 이미 만난 펫의 id
 * @returns {{basic: {open: number, picks: number, choices: string[], next: {id: string, how: string, left: number} | null},
 *   pets: {id: string, name: string, kind: string, tier: string, how: string, owned: boolean, ready: boolean, have: number, need: number}[]}}
 *   basic.picks = 지금 고를 수 있는 기본 펫의 수(열린 만남 수 − 가진 기본 펫 수), choices = 고를 수 있는 기본 펫
 */
export function petMeets(progress = {}, owned = []) {
  if (!progress || typeof progress !== 'object' || !Array.isArray(owned)) throw new RangeError('Invalid pet progress');
  const have = (stat) => amount(progress[stat]);
  const basics = PETS.filter((entry) => entry.tier === 'basic');
  const ownedBasics = basics.filter((entry) => owned.includes(entry.id));
  const openMeet = (meet) => have(meet.stat) >= meet.need
    || (meet.id === 'first' && have('stampDays') >= 1 && amount(progress.daysSinceJoin) >= 7);
  const open = BASIC_MEETS.filter(openMeet).length;
  const nextMeet = BASIC_MEETS.find((meet) => !openMeet(meet)) ?? null;
  const picks = Math.max(0, Math.min(open, basics.length) - ownedBasics.length);
  return {
    basic: { open, picks, choices: picks ? basics.filter((entry) => !owned.includes(entry.id)).map((entry) => entry.id) : [],
      next: nextMeet ? { id: nextMeet.id, how: nextMeet.how, left: Math.max(0, nextMeet.need - have(nextMeet.stat)) } : null },
    pets: PETS.map((entry) => {
      const got = owned.includes(entry.id);
      const basic = entry.tier === 'basic';
      return { id: entry.id, name: entry.name, kind: entry.kind, tier: entry.tier, how: basic ? '기본 친구 만남에서 골라요' : entry.how, owned: got,
        ready: !got && (basic ? picks > 0 : have(entry.mission.stat) >= entry.mission.need),
        have: basic ? ownedBasics.length : Math.min(have(entry.mission.stat), entry.mission.need), need: basic ? basics.length : entry.mission.need };
    }),
  };
}
