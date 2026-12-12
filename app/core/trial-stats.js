// 비공개 시험 숫자 세기 (2026-11-26, design/A11 6장 "비공개 시험에서 잴 것"). 서버가 없으므로 이 기기에만 센다(store 'trialStats').
//   "문제 보내기" 진단 파일과 백업 파일에 함께 실려 나온다. 달린 길·건강 기록·이름은 싣지 않는다(옷·상품 id와 날짜, 횟수뿐).
//   세는 것: 옷을 바꾼 횟수와 날, 옷별 입어 보기 횟수, 인증을 저장·공유할 때 입은 옷, 세트 값표 누름, 땀방울로 처음 산 것과 날.
//   2026-12-07: 결제 없는 수요 신청(코디 세트·편의 패스, A15 8장 3번). 알아봄(자세히 열어 봄)·신청함·실제 구매(결제가 없으니 늘 0)를 따로 센다.
//     이 기기에만 남고, 이용자가 "문제 보내기"로 직접 보낼 때만 전해진다(서버로 보내지 않는다).
//   2026-12-12 경제 정리 1차: 1월 시험의 매출 신호는 "수요 신청 인원"(wish.asked), 그 밖에 주당 공식 대결 수(officialWeeks)와 첫 땀방울 구매(firstSweatBuy).
import { kstDay } from './kst.js';

const KEY = 'trialStats';
const MAX_DAYS = 120;   // 날짜 목록이 끝없이 커지지 않게

const empty = () => ({ v: 1, outfitChanges: 0, outfitDays: [], tryOn: {}, exports: {}, setTaps: {}, firstSweatBuy: null, sweatBuys: 0, wishSeen: {}, wishes: {}, wishCancels: 0 });
const today = now => { try { return kstDay(now); } catch { return now.toISOString().slice(0, 10); } };
const bump = (obj, key, n = 1) => ({ ...obj, [key]: (obj?.[key] ?? 0) + n });
const addDay = (days, day) => (days.includes(day) ? days : [...days, day].slice(-MAX_DAYS));

export function read(store) {
  const s = store.get(KEY);
  return s && typeof s === 'object' && !Array.isArray(s) ? { ...empty(), ...s } : empty();
}
function update(store, fn) {
  try { store.set(KEY, fn(read(store))); } catch { /* 숫자 세기가 앱을 멈추게 하지 않는다 */ }
}

/** 옷(한 벌)을 바꿔 입었다. 같은 옷을 다시 누른 것은 세지 않는다 */
export function noteOutfitChange(store, from, to, now = new Date()) {
  if (!to || from === to) return;
  update(store, s => ({ ...s, outfitChanges: s.outfitChanges + 1, outfitDays: addDay(s.outfitDays, today(now)), lastOutfit: to }));
}
/** 입어 보기(아직 없는 옷·소품을 내 러너에게 입혀 봄). id = 카탈로그 아이템 id. card: 인증 카드 미리 보기까지 열었는가 */
export function noteTryOn(store, id, { card = false } = {}) {
  if (!id) return;
  update(store, s => ({ ...s, tryOn: bump(s.tryOn, card ? id + '#card' : id) }));
}
/** 인증을 저장·공유했다. 그때 입은 옷(character.outfit 값)과 머리 소품을 센다. action = 'save' | 'share' */
export function noteExport(store, action, character, now = new Date()) {
  const outfit = character?.outfit || 'basic';
  const head = character?.head ? '+' + character.head : '';
  update(store, s => ({ ...s, exports: bump(s.exports, `${action}:${outfit}${head}`), exportDays: addDay(s.exportDays ?? [], today(now)) }));
}
/** 돈 세트의 값표를 눌렀다("곧 열려요") */
export function noteSetTap(store, setId, now = new Date()) {
  if (!setId) return;
  update(store, s => ({ ...s, setTaps: bump(s.setTaps, setId), setTapDays: addDay(s.setTapDays ?? [], today(now)) }));
}
const MAX_WEEKS = 26;
/** 공식 대결을 한 판 치렀다. 한국 시간 주(월요일 날짜)마다 센다. 경기 목록(최근 200개)과 따로 남긴다 */
export function noteOfficialBattle(store, week) {
  if (!/^\d{4}-\d\d-\d\d$/.test(week ?? '')) return;
  update(store, s => {
    const weeks = bump(s.officialWeeks ?? {}, week);
    const keep = Object.keys(weeks).sort().slice(-MAX_WEEKS);
    return { ...s, officialWeeks: Object.fromEntries(keep.map(k => [k, weeks[k]])) };
  });
}

/** 땀방울로 샀다. 처음 산 것과 날은 한 번만 적는다 */
export function noteSweatBuy(store, id, now = new Date()) {
  update(store, s => ({ ...s, sweatBuys: s.sweatBuys + 1, firstSweatBuy: s.firstSweatBuy ?? { id, day: today(now) } }));
}

/** 수요 신청에 보여 주는 것(결제 없음): 코디 세트, 편의 패스 */
export const WISH_IDS = ['coordi-set', 'comfort-pass'];
/** "자세히"를 열어 봤다(알아봄) */
export function noteWishSeen(store, id, now = new Date()) {
  if (!WISH_IDS.includes(id)) return;
  update(store, s => ({ ...s, wishSeen: bump(s.wishSeen, id), wishSeenDays: addDay(s.wishSeenDays ?? [], today(now)) }));
}
/** "나오면 알려 줘"를 켜거나 껐다. 켠 날을 남긴다 */
export function setWish(store, id, on, now = new Date()) {
  if (!WISH_IDS.includes(id)) return;
  update(store, s => {
    const wishes = { ...(s.wishes ?? {}) };
    if (on) wishes[id] ??= today(now);
    else if (wishes[id]) { delete wishes[id]; return { ...s, wishes, wishCancels: (s.wishCancels ?? 0) + 1 }; }
    return { ...s, wishes };
  });
}
export const wished = (store, id) => !!read(store).wishes?.[id];

/** 진단 파일·백업에 싣는 요약(가공 없이 그대로, 개인 자료 없음) */
export function summary(store) {
  const s = read(store);
  return { outfitChanges: s.outfitChanges, outfitDays: s.outfitDays.length, outfitDayList: s.outfitDays, tryOn: s.tryOn, exports: s.exports,
    setTaps: s.setTaps, firstSweatBuy: s.firstSweatBuy, sweatBuys: s.sweatBuys, lastOutfit: s.lastOutfit ?? null,
    officialWeeks: s.officialWeeks ?? {},
    // 수요 신청: 알아봄(열어 본 횟수)·신청함(지금 켜 둔 것과 켠 날)·실제 구매(결제가 없어 늘 0)
    wish: { seen: s.wishSeen ?? {}, seenDays: (s.wishSeenDays ?? []).length, asked: s.wishes ?? {}, cancels: s.wishCancels ?? 0, bought: 0 } };
}
