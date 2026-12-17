// 배지·숨은 배지 (B3 4장, 첫 시험 1차 10개). 모든 조건은 "기록 전체로 처음부터 다시 셈해도 같은 값"이다.
//  - 실제로 달린 기록만(직접 입력 제외, 반영한 기록), 도장 날 = 기록 당시 날짜에 10분 이상 달린 날(꾸준함 배지는 한 주 최대 4일)
//  - 폭염·한밤·긴 거리·하루 여러 번·날 단위 연속·속도 조건은 쓰지 않는다. 이어 달리기는 주 단위.
//  - 성능이 붙는 꾸준함·훈련량 배지는 아이템(catalog badge-steady-*, badge-volume-*)이고 core/milestones.js가 inventory에 넣는다.
// store 'badges' = { earned: { <id>: { at } }, revealed: [<숨은 배지 id>] } — 한 번 받으면 보드에 남는다(다시 셈해 내려가도 지우지 않는다).
import { kstMonday, kstWeekday, recordClock, recordDay } from './kst.js';
import { runHistoryForGrowth } from './run-growth-replay.js';
import { appliedRunsForGoals as real, countedDayFor, isStampTime } from './run-days.js';
import { firstGoalWeek } from './goals.js';
import { growthCategory, isAppliedRun, isCadenceWalk } from './run-eligibility.js';
import { ITEMS } from './catalog.js';
import { petsPhase2 } from './features.js';
import { normalize as normalizePets, petAt } from './pet.js';

const appliedRecords = runs => (runs || []).filter(r => r?.applied || r?.past);

/** 도장 날 목록: [{ t: Date(그날 첫 기록 시각), day: 묶음 첫 기록의 날짜, min }] 그날 달린 합이 10분 이상인 날만 */
export function stampDates(runs, include, dayOf = countedDayFor(appliedRecords(runs))) {
  const perDay = new Map();
  for (const r of runs || []) {
    if (!isAppliedRun(r) || (include && !include(r))) continue;
    const t = new Date(r.startedAt); const k = dayOf(r); if (!k) continue;
    const cur = perDay.get(k);
    const duration = r.durationSec || 0;
    perDay.set(k, { t: cur && cur.t < t ? cur.t : t, day: k,
      min: (cur?.min || 0) + duration / 60, seconds: (cur?.seconds || 0) + duration });
  }
  return [...perDay.values()].filter(d => isStampTime(d.seconds)).sort((a, b) => a.t - b.t)
    // 정확히 600초인데 분 합산 오차로 10분에 못 미쳤던 도장만 바로잡는다.
    .map(({ t, day, min, seconds }) => ({ t, day, min: seconds === 600 && min < 10 ? 10 : min }));
}

/** 기록 전체에서 가장 길었던 "주 단위 이어 달리기"(주에 도장 날이 하나 이상인 주가 이어진 수) */
export function longestWeekStreak(runs, dayOf) {
  const WEEK = 7 * 86400000;
  const weeks = [...new Set(stampDates(runs, undefined, dayOf).map(d => Date.parse(kstMonday(d.day) + 'T00:00:00Z')))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const w of weeks) { run = prev !== null && Math.round((w - prev) / WEEK) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = w; }
  return best;
}
export const totalKm = runs => real(runs).reduce((s, r) => s + (r.distanceM || 0), 0) / 1000;
/** 도장 날이 월~일 서로 다른 요일 7개를 모두 채웠는가(기간 제한 없음) */
export const weekdaysCovered = (runs, dayOf) => new Set(stampDates(runs, undefined, dayOf).map(d => kstWeekday(d.day))).size;

// ── 2차 숨은 배지(B3 4-3, 기능 스위치 petsPhase2가 켜졌을 때만 센다). 모두 성능 0, 보상은 한정 겉모습·펫 꾸미기·인증 틀(rewardItem). 기록 당시 시간대 기준. ──
const localParts = run => { const d = recordClock(run.startedAt, run.utcOffsetMinutes); return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes(),
  doy: Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000) }; };
/** 서울의 일출 시각(분, 0시부터). 앱에 넣어 두는 고정 근사식이라 위치 권한이 필요 없다: 하지(약 5:12) ~ 동지(약 7:47). 오차 몇 분은 "해가 뜬 뒤" 조건에 영향이 없도록 10분 여유를 더한다. */
export function sunriseMinutes(doy) { return 387.5 + 75.5 * Math.cos(2 * Math.PI * (doy - 6) / 365) + 10; }
/** 일출 뒤 ~ 오전 10시 사이에 시작한 10분 이상 달리기가 있는가(1년 내내 얻을 수 있다. 일출 전·어두운 시간은 세지 않는다) */
export const morningRuns = runs => real(runs).filter(r => (r.durationSec || 0) >= 600).filter(r => { const t = localParts(r); return t.min >= sunriseMinutes(t.doy) && t.min < 600; }).length;
/** 1월 1~7일에 그날 합쳐 10분 이상 달린 날이 있는가 */
export function newYearDays(runs, dayOf) {
  return stampDates(runs, undefined, dayOf).filter(({ day }) => /-01-0[1-7]$/.test(day)).length;
}
/** 펫과 함께한 도장 날(같은 날 여러 번 달려도 하루) */
export const petStampDays = (runs, pets, dayOf) => { const p = normalizePets(pets); return stampDates(runs, r => petAt(p, r.startedAt), dayOf).length; };   // 어느 펫이든 데리고 달린 도장 날(7차)
/** 인증 그림·영상을 서로 다른 날 저장한 횟수 */
export function shareDays(certs, runs, settings, dayOf = countedDayFor(runs, settings)) {
  const excluded = new Set((runs || []).filter(run => isCadenceWalk(run) ||
    growthCategory(run, settings) === 'short' || dayOf(run) === null).map(run => run.id));
  return new Set((certs || []).filter(c => !excluded.has(c.runId))
    .map(c => recordDay({ startedAt: c.at, utcOffsetMinutes: c.utcOffsetMinutes })).filter(Boolean)).size;
}

// kind: 'item' = 성능이 붙은 배지(아이템과 같은 id, 조건은 아이템 unlock) / 'plain' = 칭호·기록만
// hint: 숨은 배지 화면 힌트 [첫 줄, 더 보기]
export const BADGES = [
  { id: 'badge-steady-1', name: '꾸준함 배지 Ⅰ', group: '꾸준함', kind: 'item', phase: 1, how: '달린 날 누적 12일' },
  { id: 'badge-steady-2', name: '꾸준함 배지 Ⅱ', group: '꾸준함', kind: 'item', phase: 1, how: '달린 날 누적 40일' },
  { id: 'badge-steady-3', name: '100일 배지', group: '꾸준함', kind: 'item', phase: 1, how: '달린 날 누적 100일' },
  { id: 'badge-volume-1', name: '훈련량 배지 Ⅰ', group: '훈련량', kind: 'item', phase: 1, how: '달려서 모은 땀방울 360' },
  { id: 'badge-volume-2', name: '훈련량 배지 Ⅱ', group: '훈련량', kind: 'item', phase: 1, how: '달려서 모은 땀방울 1,100' },
  { id: 'badge-volume-3', name: '훈련량 배지 Ⅲ', group: '훈련량', kind: 'item', phase: 1, how: '달려서 모은 땀방울 3,000' },
  { id: 'badge-week-4', name: '4주 이어 달리기', group: '주 단위', kind: 'plain', phase: 1, how: '4주 연속, 주 1회 이상 달리기', reward: '칭호 "4주 러너"',
    measure: (runs, store, dayOf) => ({ now: longestWeekStreak(runs, dayOf), goal: 4, unit: '주' }) },
  { id: 'badge-km-50', name: '누적 50km', group: '거리', kind: 'plain', phase: 1, how: '실제로 달린 거리 누적 50km', reward: '칭호 "50km 러너"',
    measure: runs => ({ now: Math.floor(totalKm(runs)), goal: 50, unit: 'km' }) },
  { id: 'hidden-seven-days', name: '일곱 요일', hidden: true, group: '숨은 배지', kind: 'plain', phase: 1, how: '월~일 모든 요일에 한 번씩 달리기(기간 상관없음)',
    hint: ['일주일을 한 바퀴', '월요일부터 일요일까지, 요일마다 한 번씩이에요.'],
    measure: (runs, store, dayOf) => ({ now: weekdaysCovered(runs, dayOf), goal: 7, unit: '요일' }) },
  { id: 'hidden-first-goal', name: '약속한 한 주', hidden: true, group: '숨은 배지', kind: 'plain', phase: 1, how: '주간 목표를 처음 달성했어요', reward: '칭호 "약속 지킨 러너"',
    hint: ['약속한 한 주', '주간 목표와 관련 있어요.'],
    measure: (runs, store) => ({ now: (store?.get('goals')?.achieved || firstGoalWeek(store?.get('goals'), appliedRecords(runs))) ? 1 : 0, goal: 1, unit: '번' }) },
];
export const PHASE2 = [
  { id: 'hidden-morning', name: '해가 뜬 뒤의 길', hidden: true, group: '숨은 배지', kind: 'plain', phase: 2, how: '해가 뜬 뒤 오전 10시 전에 시작한 10분 이상 달리기', reward: '한정 스킨 "새벽빛 러닝 캡"', rewardItem: 'acc-dawn-cap',
    hint: ['해가 뜬 뒤의 길', '아침 달리기와 관련 있어요.'], measure: runs => ({ now: Math.min(1, morningRuns(runs)), goal: 1, unit: '번' }) },
  { id: 'hidden-pet-30', name: '늘 곁에 있던 친구', hidden: true, group: '숨은 배지', kind: 'plain', phase: 2, how: '펫과 함께 달린 날 30일', reward: '한정 펫 꾸미기 "단짝 반다나"', rewardItem: 'pet-bandana-buddy',
    hint: ['늘 곁에 있던 친구', '함께 지낸 날이 쌓이면 열려요.'], measure: (runs, store, dayOf) => ({ now: petStampDays(runs, store?.get('pets'), dayOf), goal: 30, unit: '일' }) },
  { id: 'hidden-share-10', name: '열 장의 길', hidden: true, group: '숨은 배지', kind: 'plain', phase: 2, how: '인증 이미지·영상을 서로 다른 날 10번 저장', reward: '한정 인증 틀 "새벽빛 틀"', rewardItem: 'frame-dawn',
    hint: ['열 장의 길', '인증과 관련 있어요.'], measure: (runs, store, dayOf) => ({ now: shareDays(store?.get('certs'), runs, store?.get('settings'), dayOf), goal: 10, unit: '번' }) },
  { id: 'hidden-new-year', name: '새해 첫 발', hidden: true, group: '숨은 배지', kind: 'plain', phase: 2, how: '1월 1~7일에 달린 날이 있어요', reward: '한정 스킨 "새해 머리띠"', rewardItem: 'acc-newyear-band',
    hint: ['새해 첫 발', '새해와 관련 있어요.'], measure: (runs, store, dayOf) => ({ now: Math.min(1, newYearDays(runs, dayOf)), goal: 1, unit: '일' }) },
];
export const PHASE1 = BADGES.filter(b => b.phase === 1);
// 2차에서 일곱 요일 배지도 보상을 실제로 준다(한정 겉모습 "일곱 요일 손목 밴드" 아이콘, 몸에는 그리지 않는다)
const SEVEN = { rewardItem: 'acc-seven-band', reward: '한정 스킨 "일곱 요일 손목 밴드"' };
/** 지금 셀 배지 정의: 1차 + (2차 스위치가 켜졌으면) 2차 숨은 배지 */
export const activeBadges = store => petsPhase2(store) ? [...PHASE1.map(b => b.id === 'hidden-seven-days' ? { ...b, ...SEVEN } : b), ...PHASE2] : PHASE1;
export const allBadges = () => [...BADGES, ...PHASE2];

// 반영한 걷기와 삭제 요약으로 첫날을 정한다. 인증은 대기 기록도 겹침으로 빠졌는지 확인한다.
// 배지 진행과 획득일 역산에서 같은 기록 객체와 날짜표를 쓴다.
function badgeHistory(store) {
  const runs = runHistoryForGrowth(store);
  const dayOf = countedDayFor(runs, store.get('settings'), recordDay, store.get('profile')?.joinedAt);
  const dates = new Map(runs.map(run => [run, dayOf(run)]));
  return { runs, dayOf: run => dates.get(run) };
}

/** 지금 기록으로 본 진행: [{ ...정의, now, goal, unit, met }] */
export function evaluate(store, ownedIds, { runs, dayOf } = badgeHistory(store)) {
  const wallet = store.get('wallet') || {};
  const byWeek = new Map();
  for (const { day } of stampDates(runs, undefined, dayOf)) {
    const week = kstMonday(day);
    byWeek.set(week, (byWeek.get(week) || 0) + 1);
  }
  const days = [...byWeek.values()].reduce((total, count) => total + Math.min(4, count), 0), sweat = wallet.runSweatEarned || 0;
  const owned = ownedIds || new Set((store.get('inventory', []) || []).map(i => i.id));
  return activeBadges(store).map(b => {
    let m;
    if (b.kind === 'item') {
      const u = ITEMS.find(i => i.id === b.id)?.unlock ?? {};
      m = u.stampDays ? { now: days, goal: u.stampDays, unit: '일' } : { now: Math.round(sweat), goal: u.runSweat ?? 1, unit: '땀방울' };
    } else m = b.measure(runs, store, dayOf);
    return { ...b, ...m, met: m.now >= m.goal || owned.has(b.id) };
  });
}

/** 처음 얻은 날짜를 찾는다: 기록을 날짜순으로 하나씩 더하며 처음 조건을 채운 기록의 날짜. 못 찾으면 null(지금으로 대신) */
function earnedAtFromRuns(b, store, history) {
  if (!b.measure || ['hidden-first-goal', 'hidden-share-10'].includes(b.id)) return null;   // 앱 안 행동이라 기록 날짜로 못 찾는다
  history.sorted ??= real(history.runs).sort((a, c) => new Date(a.startedAt) - new Date(c.startedAt));
  const { sorted: runs, dayOf } = history;
  for (let i = 1; i <= runs.length; i++) {
    const m = b.measure(runs.slice(0, i), store, dayOf);
    if (m.now >= m.goal) return runs[i - 1].startedAt;
  }
  return null;
}

/** 새로 채운 배지를 store 'badges'에 적는다. 새로 얻은 정의 목록을 돌려준다. 이미 받은 것은 지우지 않는다. */
export function sync(store, now = new Date()) {
  const state = store.get('badges') || { earned: {}, revealed: [] };
  const fresh = [];
  const history = badgeHistory(store);
  for (const b of evaluate(store, undefined, history)) {
    if (!b.met || state.earned[b.id]) continue;
    state.earned[b.id] = { at: earnedAtFromRuns(b, store, history) || now.toISOString() };
    fresh.push(b);
  }
  if (fresh.length) store.set('badges', state);
  if (petsPhase2(store)) grantRewards(store, now);
  return fresh;
}

/** 2차: 받은 숨은 배지의 한정 보상을 inventory에 한 번만 넣는다(이미 받은 배지도 스위치를 켠 뒤 채워 준다). 새로 넣은 아이템 id 목록 */
export function grantRewards(store, now = new Date()) {
  const state = store.get('badges') || { earned: {} };
  const inv = store.get('inventory', []) || [];
  const have = new Set(inv.map(i => i.id));
  const got = [];
  for (const b of activeBadges(store)) {
    if (!b.rewardItem || !state.earned?.[b.id] || have.has(b.rewardItem)) continue;
    inv.push({ id: b.rewardItem, got: now.toISOString(), paid: false, source: 'badge', badge: b.id });
    have.add(b.rewardItem); got.push(b.rewardItem);
  }
  if (got.length) store.set('inventory', inv);
  return got;
}

/** 아직 "공개 장면"을 보지 않은 숨은 배지 */
export function pendingReveals(store) {
  const state = store.get('badges') || { earned: {}, revealed: [] };
  return activeBadges(store).filter(b => b.hidden && state.earned[b.id] && !(state.revealed || []).includes(b.id));
}
export function markRevealed(store, ids) {
  const state = store.get('badges') || { earned: {}, revealed: [] };
  state.revealed = [...new Set([...(state.revealed || []), ...ids])];
  store.set('badges', state);
}

/** 조용한 공개 장면 한 번(실루엣이 열림 → 이름·조건·보상). 알림은 보내지 않고 앱을 열 때 보인다. */
export function revealPending(ctx) {
  const list = pendingReveals(ctx.store);
  if (!list.length) return false;
  const { h } = ctx.ui;
  ctx.ui.sheet({
    title: list.length > 1 ? `숨은 배지 ${list.length}개를 찾았어요` : '숨은 배지를 찾았어요',
    body: list.map(b => h('div', { class: 'rn-stack' }, h('strong', {}, b.name), h('p', { class: 'rn-sub' }, b.how), b.reward ? h('p', { class: 'rn-sub' }, '보상 · ' + b.reward) : null)),
    actions: [{ label: '배지 보드 보기', cls: 'primary', onclick: () => { markRevealed(ctx.store, list.map(b => b.id)); ctx.navigate('growth'); } }, { label: '닫기', onclick: () => { markRevealed(ctx.store, list.map(b => b.id)); } }],
  });
  return true;
}
