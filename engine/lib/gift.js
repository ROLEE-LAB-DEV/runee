// 달려서 받는 무료 선물(설계: design/A5-다섯쟁점.md 3장). 돈·재화와 닿지 않고, 같은 입력이면 늘 같은 결과다.
// 달린 날의 선물(daily): 도장 날에 하나, 주 3개까지. 주간 목표 선물(weekly): 목표를 채운 주에 하나.
// 배지 수집 선물(collection): 배지를 3·6·10개 모았을 때 한 번씩(lib/medal.js의 BADGE_COLLECTION).
// 무작위인 것은 장비의 칸·종류·품질, 겉모습 조각의 희귀, 땀방울의 양. 등급은 무작위가 아니다(내가 이미 연 등급).
import { seededRandom } from './rng.js';

const freeze = Object.freeze;
export const GIFT = freeze({
  // gift-2(2026-12-12 경제 정리 1차): 칸 확률을 40/40/20으로, 품질 덤을 절반으로(운 ±0.3% 대결에서 다시 잼, sim/a4/s21-gear-luck.mjs)
  version: 'gift-2',
  dailyPerWeek: 3,
  daily: freeze({ gear: 0.35, look: 0.45, sweat: 0.20 }),
  sweat: freeze([5, 15]),
  quality: freeze({ plain: 0.6, fine: 0.3, select: 0.1 }),        // 일반 · 우수 · 특선
  weeklyQuality: freeze({ plain: 0, fine: 0.7, select: 0.3 }),
  // 배지 수집 선물의 열쇠. 첫 단계는 주간 선물과 같은 확률, 그 뒤는 특선과 희귀 겉모습이 정해져 있다.
  collection: freeze({ 'badges-3': false, 'badges-6': true, 'badges-10': true }),
  // 품질의 덤. 어떤 특선도 같은 칸의 다음 등급 일반을 넘지 않게 잡았다(액세서리는 등급 사이가 0.05라 덤이 작다).
  // 2026-12-12: 운의 폭을 ±0.3%로 줄인 대결에서 일반~특선 1위 확률 차가 평균 0.77%p(기준 0.5%p)라 절반으로 줄였다(옛 +0.03/+0.06, 액세서리 +0.02/+0.04).
  // 2026-12-17: 기준을 "평균 1%p 안팎"으로 바꿨다(이용자가 실제로 겪는 차 0.7~0.85%p, briefs/조사-낮은칸-머무는기간-결과.md). 덤은 그대로.
  qualityBonus: freeze({ shoes: freeze({ plain: 0, fine: 0.02, select: 0.04 }), top: freeze({ plain: 0, fine: 0.02, select: 0.04 }),
    accessory: freeze({ plain: 0, fine: 0.01, select: 0.02 }) }),
  // 장비가 나올 때 칸의 확률. 액세서리는 종류가 하나(심폐력)뿐이라 같은 장비가 쌓이지 않게 덜 나온다(옛: 셋이 1/3씩).
  slot: freeze({ shoes: 0.4, top: 0.4, accessory: 0.2 }),
  look: freeze({ basic: 0.8, rare: 0.2 }),
  // 보장: 장비가 다섯 번 이어서 안 나오면 여섯째는 장비 / 장비 열 개 안에 특선이 없으면 다음은 특선 / 겉모습 기본이 세 번 이어지면 다음은 희귀
  pity: freeze({ gear: 5, select: 10, rare: 3 }),
  variants: freeze({ shoes: freeze(['tempo', 'sprint']), top: freeze(['endurance', 'tempo']), accessory: freeze(['cardio']) }),
  // 등급 0 입문 · 1 데일리 · 2 템포 · 3 레이스 (B3 1-2)
  base: freeze({ shoes: freeze([0.2, 0.3, 0.4, 0.5]), top: freeze([0.1, 0.2, 0.3, 0.4]), accessory: freeze([0.1, 0.15, 0.2, 0.3]) }),
});

const SLOTS = Object.keys(GIFT.variants);
const round = (value) => Math.round(value * 100) / 100;
const count = (value) => Number.isSafeInteger(value) && value >= 0;

/** @typedef {{noGear: number, noSelect: number, basicLooks: number}} Pity 보장까지 센 횟수. 원장의 지급 순서로 이어 간다. */
/** @returns {Pity} */
export const newGiftPity = () => ({ noGear: 0, noSelect: 0, basicLooks: 0 });

/** @param {Pity} [pity] @returns {Pity} */
function readPity(pity = newGiftPity()) {
  if (!pity || !count(pity.noGear) || !count(pity.noSelect) || !count(pity.basicLooks)) throw new RangeError('Invalid gift pity');
  return { noGear: pity.noGear, noSelect: pity.noSelect, basicLooks: pity.basicLooks };
}

/** @param {'daily' | 'weekly' | 'collection'} kind */
function readKind(kind) {
  if (kind !== 'daily' && kind !== 'weekly' && kind !== 'collection') throw new RangeError('Invalid gift kind');
  return kind;
}

/** 열쇠: 달린 날·주간은 날짜, 수집은 'badges-3' 같은 단계 이름. @param {string} kind @param {unknown} key */
function readKey(kind, key) {
  const ok = typeof key === 'string' && (kind === 'collection' ? Object.hasOwn(GIFT.collection, key) : /^\d{4}-\d\d-\d\d$/.test(key));
  if (!ok) throw new RangeError('Invalid gift key');
  return key;
}

/**
 * 이번 선물의 실제 확률(보장을 넣은 값). 화면에 그대로 보여 준다.
 * @param {'daily' | 'weekly' | 'collection'} kind @param {Pity} [pity] @param {string} [key] 수집 선물의 단계(없으면 첫 단계)
 */
export function giftOdds(kind, pity, key) {
  const p = readPity(pity);
  const fixed = readKind(kind) === 'collection' && GIFT.collection[readKey(kind, key ?? 'badges-3')];
  const weekly = kind !== 'daily';
  const category = weekly ? { gear: 1, look: 1, sweat: 0 } : p.noGear >= GIFT.pity.gear ? { gear: 1, look: 0, sweat: 0 } : { ...GIFT.daily };
  const quality = fixed || p.noSelect >= GIFT.pity.select ? { plain: 0, fine: 0, select: 1 } : { ...(weekly ? GIFT.weeklyQuality : GIFT.quality) };
  const look = fixed || p.basicLooks >= GIFT.pity.rare ? { basic: 0, rare: 1 } : { ...GIFT.look };
  return { category, quality, look, slot: { ...GIFT.slot },
    left: { gear: Math.max(0, GIFT.pity.gear - p.noGear), select: Math.max(0, GIFT.pity.select - p.noSelect), rare: Math.max(0, GIFT.pity.rare - p.basicLooks) } };
}

/** @param {Record<string, number>} odds @param {number} roll */
function pick(odds, roll) {
  let edge = 0;
  let last;
  for (const [name, chance] of Object.entries(odds)) {
    if (chance <= 0) continue;
    last = name;
    edge += chance;
    if (roll < edge) return name;
  }
  return last;
}

/**
 * 선물 하나를 연다. 결과는 `이용자 번호 + 종류 + 날짜(주간은 주의 월요일) + 확률표 버전`으로 정해진다(다시 굴릴 수 없다).
 * 받은 결과와 돌려받은 `pity`를 원장에 잠그고, 다음 선물에 그 `pity`를 넘긴다.
 * @param {{userId: string, kind: 'daily' | 'weekly' | 'collection', key: string, grades?: {shoes?: number, top?: number, accessory?: number}, pity?: Pity}} input
 *   key: 달린 날은 'YYYY-MM-DD', 주간은 그 주 월요일, 수집은 'badges-3'·'badges-6'·'badges-10'. grades: 칸마다 내가 연 등급(0 입문 ~ 3 레이스, 없으면 0).
 */
export function rollGift(input) {
  if (!input || typeof input.userId !== 'string' || !input.userId) throw new RangeError('Invalid gift input');
  const kind = readKind(input.kind);
  readKey(kind, input.key);
  const pity = readPity(input.pity);
  const grades = Object.fromEntries(SLOTS.map((slot) => {
    const grade = input.grades?.[slot] ?? 0;
    if (!Number.isInteger(grade) || grade < 0 || grade >= GIFT.base[slot].length) throw new RangeError('Invalid gift grade');
    return [slot, grade];
  }));
  const odds = giftOdds(kind, pity, kind === 'collection' ? input.key : undefined);
  const random = seededRandom(['gift', input.userId, kind, input.key, GIFT.version].join('|'));
  // 어떤 것이 나오든 같은 순서로 같은 개수를 뽑는다(확률표가 같으면 결과가 흔들리지 않게).
  const rolls = { category: random(), slot: random(), variant: random(), quality: random(), look: random(), sweat: random() };

  const gear = () => {
    const slot = /** @type {'shoes' | 'top' | 'accessory'} */ (pick(GIFT.slot, rolls.slot));
    const kinds = GIFT.variants[slot];
    const stat = kinds[Math.floor(rolls.variant * kinds.length)];
    const quality = pick(odds.quality, rolls.quality);
    pity.noSelect = quality === 'select' ? 0 : pity.noSelect + 1;
    return { type: 'gear', slot, stat, grade: grades[slot], quality,
      bonus: { [stat]: round(GIFT.base[slot][grades[slot]] + GIFT.qualityBonus[slot][quality]) } };
  };
  const look = () => {
    const rarity = pick(odds.look, rolls.look);
    pity.basicLooks = rarity === 'rare' ? 0 : pity.basicLooks + 1;
    return { type: 'look', rarity };
  };

  let items;
  if (kind !== 'daily') {
    items = [gear(), look()];
  } else {
    const category = pick(odds.category, rolls.category);
    pity.noGear = category === 'gear' ? 0 : pity.noGear + 1;
    items = [category === 'gear' ? gear() : category === 'look' ? look()
      : { type: 'sweat', amount: GIFT.sweat[0] + Math.floor(rolls.sweat * (GIFT.sweat[1] - GIFT.sweat[0] + 1)) }];
  }
  return { version: GIFT.version, kind, key: input.key, items, odds, pity };
}
