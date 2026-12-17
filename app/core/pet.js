// 펫 (7차, 설계 design/A7-펫.md, 계산은 엔진 2.6 engine.PETS·petMeets·petItem·petBond). 값과 조건은 엔진이 정하고 여기서는 새로 정하지 않는다.
// store 'pets' (v2) = {
//   v: 2, active: 펫 id | null,                         ← 함께 달리는 한 마리(대결에는 이 펫의 능력치만 들어간다)
//   owned: { [펫 id]: { name, role?, roleChangedAt, metAt, sweat, weekSweat? } },   ← 만난 펫. role은 기본 펫만. sweat = 그 펫과 함께한 달리기 땀방울
//   queue: [{ key, kind: 'basic' | 'pet', id?, at }],   ← 만날 차례(결과 화면이 장면을 보여 준 뒤 이름과 함께 저장)
//   log: [{ id, since }]                                 ← 언제부터 어느 펫을 데리고 달렸나(땀방울은 달리기가 시작될 때 데리고 있던 펫에게만 쌓는다)
// }
// 옛 한 마리 자료(kind·name·role·companionSince·togetherSweat)는 읽을 때 v2로 바꿔 보이고(normalize), 처음 쓸 때 저장한다.
// 자라는 값은 달리기 땀방울뿐이다. 앱을 여는 것·쓰다듬기·인증·대결은 표정·말풍선만 바꾸고 값을 늘리지 않는다. 쉬어도 줄지 않고 떠나지 않는다.
import { isRecordedRun } from './run-eligibility.js';
import { growthRun, rewardRuns, runHistoryForGrowth } from './run-growth-replay.js';
import { kstDay, kstMonday } from './kst.js';
import { countedDayFor } from './run-days.js';
import { firstGoalWeek } from './goals.js';

export const ROLES = {
  pace:  { name: '페이스 친구', stat: 'tempo',  line: '대결 기본 속도가 조금 올라요' },
  cheer: { name: '응원단',     stat: 'sprint', line: '대결 막판 속도가 조금 올라요' },
  hill:  { name: '언덕 친구',   stat: 'legs',   line: '대결 오르막에서 조금 빨라져요' },
};
/** 그림의 모습(기본 펫만 친해지는 단계에 따라 아기·어린·어른, 특별·희귀는 어른): 문턱은 엔진 PET_BOND와 같다. */
export const FORMS = [
  { n: 1, name: '아기',  at: 0 },
  { n: 2, name: '어린',  at: 220 },
  { n: 3, name: '어른', at: 1000 },
];
export const NAME_EXAMPLES = ['콩이', '보리', '두부', '모찌'];
const DAY = 86400000;
const KEY = 'pets';
const BOND_FORM = { new: 1, close: 2, buddy: 3 };

const emptyState = () => ({ v: 2, active: null, owned: {}, queue: [], log: [] });

/** 저장된 값(옛 한 마리 모양이든 v2든)을 v2 모양으로. 저장하지 않는다. */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  if (raw.v === 2) return { ...emptyState(), ...raw, owned: { ...(raw.owned || {}) }, queue: [...(raw.queue || [])], log: [...(raw.log || [])] };
  const out = emptyState();
  const kind = raw.kind || raw.current;
  const hasPet = kind && (raw.name || raw.role || raw.togetherSweat != null || raw.companionSince || (kind === 'pet-bird' && raw.since));
  if (hasPet) {
    // 보관 종류(작은 새)는 믹스견으로 옮긴다(B3 5-1 "한 번 다시 고르기"). 이름·역할·함께한 땀방울은 그대로.
    const id = kind === 'pet-bird' ? 'pet-dog' : kind;
    if (kind === 'pet-bird') out.repickId = id;
    const metAt = raw.companionSince || raw.since || null;
    out.owned[id] = { name: raw.name || (id === 'pet-cat' ? '모찌' : '콩이'), role: raw.role || 'pace', roleChangedAt: raw.roleChangedAt ?? null,
      metAt, sweat: raw.togetherSweat || 0, ...(raw.companionWeekSweat !== undefined ? { weekSweat: raw.companionWeekSweat } : {}) };
    out.active = id;
    out.log = [{ id, since: metAt }];
  }
  return out;
}
export const read = store => normalize(store.get(KEY));
const write = (store, p) => { store.set(KEY, p); return p; };

/** 지금 함께 달리는 펫: { id, name, role, metAt, sweat, ... } | null */
export function active(store) {
  const p = read(store);
  return p.active && p.owned[p.active] ? { id: p.active, ...p.owned[p.active] } : null;
}
export const ownedIds = store => Object.keys(read(store).owned);

export function legacyRepickChoices(store, engine, isOpen) {
  const p = read(store);
  if (!p.owned[p.repickId]) return [];
  return (engine?.PETS || []).filter(({ id, tier }) =>
    tier === 'basic' && isOpen(id) && (id === p.repickId || !p.owned[id]));
}

export function repickLegacy(store, id, engine, isOpen) {
  if (!legacyRepickChoices(store, engine, isOpen).some(choice => choice.id === id)) return false;
  const update = draft => {
    const p = read(draft);
    const old = p.repickId;
    if (id !== old) {
      p.owned[id] = p.owned[old];
      delete p.owned[old];
      if (p.active === old) p.active = id;
      p.log = p.log.map(entry => entry.id === old ? { ...entry, id } : entry);
    }
    delete p.repickId;
    write(draft, p);
    syncEquipped(draft, p);
  };
  if (store.transaction) store.transaction(update);
  else update(store);
  return true;
}

export const resting = store => {
  const p = read(store);
  return Object.entries(p.owned).filter(([id]) => id !== p.active).map(([id, entry]) => ({ id, ...entry }));
};

/** 그 시각에 데리고 있던 펫 id(없으면 null) */
export function petAt(p, time) {
  const t = typeof time === 'number' ? time : Date.parse(time);
  let id = null;
  for (const entry of p.log || []) {
    const since = Date.parse(entry.since);
    if (Number.isFinite(since) && since <= t) id = entry.id;
  }
  return id;
}
/** 달리기 하나를 그 펫과 함께 달린 것으로 세어도 되나: 달리기가 시작될 때 그 펫을 데리고 있었다 */
export const countsWith = (p, run, id = p?.active) => !!id && isRecordedRun(run) && petAt(p, run.startedAt) === id;

// ───── 이름·역할 ─────
/** 이름: 1~8자, 한글·영문·숫자. 아주 짧은 금칙어 거르기(기기 안 목록) */
const BAD = ['시발', '씨발', '병신', '좆', '개새', 'fuck', 'shit'];
export function validName(name) {
  const t = String(name ?? '').trim();
  if (t.length < 1 || t.length > 8) return '1~8자로 적어 주세요.';
  if (!/^[가-힣A-Za-z0-9]+$/.test(t)) return '한글·영문·숫자만 쓸 수 있어요.';
  if (BAD.some(w => t.toLowerCase().includes(w))) return '다른 이름으로 지어 주세요.';
  return null;
}
export const rename = (store, name, id) => {
  const p = read(store); const target = id ?? p.active;
  if (!target || !p.owned[target] || validName(name)) return false;
  p.owned[target] = { ...p.owned[target], name: name.trim() };
  write(store, p); return true;
};
/** 역할은 기본 펫만, 주 1번 바꿀 수 있다 */
export function canChangeRole(entry, now = new Date()) { return !entry?.roleChangedAt || now - new Date(entry.roleChangedAt) >= 7 * DAY; }
export function setRole(store, role, now = new Date(), id) {
  const p = read(store); const target = id ?? p.active; const entry = p.owned[target];
  if (!entry || !entry.role || !ROLES[role] || entry.role === role || !canChangeRole(entry, now)) return false;
  p.owned[target] = { ...entry, role, roleChangedAt: now.toISOString() };
  write(store, p); return true;
}

// ───── 만나기·함께 달릴 펫 ─────
/** 함께 달릴 펫을 바꾼다(횟수 제한 없음). id=null이면 집에서 쉰다. 캐릭터의 펫 칸도 맞춘다. */
export function setActive(store, id, now = new Date()) {
  const p = read(store);
  if (id && !p.owned[id]) return false;
  if ((id ?? null) === p.active) { syncEquipped(store, p); return true; }
  p.active = id ?? null;
  p.log = [...p.log, { id: p.active, since: now.toISOString() }];
  write(store, p); syncEquipped(store, p);
  return true;
}
function syncEquipped(store, p) {
  const ch = store.get('character');
  if (ch && (ch.equipped?.pet ?? null) !== p.active) store.set('character', { ...ch, equipped: { ...(ch.equipped || {}), pet: p.active } });
}
/**
 * 펫을 만난다(이름과 함께 저장). 같은 펫은 두 번 만나지 않는다. 기본 펫이면 기본 만남 하나를 쓴다. bring=true면 지금 함께 달린다.
 * @returns {boolean} 새로 만났으면 true
 */
export function meet(store, { id, name, role = 'pace', bring = true, now = new Date(), basic = false }) {
  const p = read(store);
  if (!id || p.owned[id]) return false;
  p.owned[id] = { name: String(name).trim(), ...(basic ? { role, roleChangedAt: null } : {}), metAt: now.toISOString(), sweat: 0 };
  // 기본 만남이면 대기열의 기본 만남 하나를 쓰고, 특별·희귀면 그 펫의 줄을 지운다
  let used = false;
  p.queue = p.queue.filter(entry => {
    if (!used && ((basic && entry.kind === 'basic') || (!basic && entry.id === id))) { used = true; return false; }
    return true;
  });
  write(store, p);
  if (bring) setActive(store, id, now);
  else syncEquipped(store, read(store));
  return true;
}
export const needsMeeting = store => read(store).queue.length > 0;

// ───── 만날 차례(진행 값 → 엔진 petMeets) ─────
/**
 * 엔진 petMeets에 넘길 진행 값. 모두 기록 전체로 다시 센 값이다.
 * deps: { stampDates, longestWeekStreak, shareDays(core/badges.js), earnedMedals(store, engine), badgeCount(store)(core/medals.js) }
 */
export function progressOf(store, engine, deps, now = new Date()) {
  const runs = runHistoryForGrowth(store);
  const { stampDates, longestWeekStreak, shareDays, earnedMedals, badgeCount } = deps;
  const applied = runs.filter(r => r?.applied || r?.past);
  const dayOf = countedDayFor(applied);
  const counted = applied.filter(r => isRecordedRun(r));
  // 달린 거리 누적: 한 주(기록 당시 날짜, 월요일 시작)에 30km까지만 더한다(거리를 채우려고 무리하지 않게, A7 6장 결정 5)
  const perWeek = new Map();
  for (const run of counted) {
    const day = dayOf(run); if (!day) continue;
    const week = kstMonday(day);
    perWeek.set(week, (perWeek.get(week) || 0) + (run.distanceM || 0) / 1000);
  }
  const totalKm = [...perWeek.values()].reduce((sum, km) => sum + Math.min(30, km), 0);
  let peakLeague = 0;
  try { const body = store.get('body'); if (body?.peakPower != null) peakLeague = engine.ladderAt(body.peakPower).league; } catch { /* 리그를 몰라도 */ }
  const joined = store.get('profile')?.joinedAt;
  const daysSinceJoin = joined ? Math.max(0, Math.floor((Date.parse(kstDay(now) + 'T00:00:00Z') - Date.parse(kstDay(joined) + 'T00:00:00Z')) / DAY)) : 0;
  return {
    stampDays: stampDates(runs, undefined, dayOf).length,
    goalsMet: store.get('goals')?.achieved || Number(Boolean(firstGoalWeek(store.get('goals'), applied))),
    certDays: shareDays(store.get('certs', []) || [], runs, store.get('settings')),
    officialRaces: (store.get('contestLog', []) || []).filter(e => e && e.rewardEligible).length,
    streakWeeks: longestWeekStreak(runs, dayOf),
    totalKm: Math.round(totalKm * 10) / 10,
    badgeCount: badgeCount(store),
    peakLeague,
    hillMasters: earnedMedals(store, engine).filter(m => m.kind === 'course' && (m.course === 'hill-5k' || m.course === 'final-hill-10k')).length,
    winterEvent: 0,
    daysSinceJoin,
  };
}

/**
 * 만날 차례를 대기열에 맞춘다(여러 번 불러도 같은 결과). 그림이 아직 없는 펫은 열지 않는다(`isOpen(id)`): 조건을 채워도 대기열에 넣지 않고 그림이 열리는 날 넣는다.
 * @returns {{ meets: object, queue: object[], added: object[] }}
 */
export function sync(store, engine, deps, { isOpen = () => true, now = new Date() } = {}) {
  const p = read(store);
  const ids = Object.keys(p.owned);
  const goals = store.get('goals');
  if (goals?.target && !goals.achieved && !goals.firstMetWeek) {
    const week = firstGoalWeek(goals, runHistoryForGrowth(store).filter(run => run.applied || run.past));
    if (week) store.set('goals', { ...goals, firstMetWeek: week });
  }
  const meets = engine.petMeets(progressOf(store, engine, deps, now), ids);
  const keep = [];
  const added = [];
  // 기본 만남: 고를 수 있는 수(picks)만큼, 그림이 열린 기본 펫이 남아 있을 때만
  const openChoices = meets.basic.choices.filter(isOpen);
  const wantBasic = Math.min(meets.basic.picks, openChoices.length);
  const basics = p.queue.filter(e => e.kind === 'basic');
  for (let i = 0; i < wantBasic; i++) {
    const entry = i < basics.length ? basics[i] : { key: 'basic-' + (ids.length + i), kind: 'basic', at: now.toISOString() };
    keep.push(entry);
    if (i >= basics.length) added.push(entry);
  }
  for (const entry of meets.pets) {
    if (entry.tier === 'basic' || entry.owned || !entry.ready || !isOpen(entry.id)) continue;
    const old = p.queue.find(e => e.id === entry.id);
    const item = old ?? { key: entry.id, kind: 'pet', id: entry.id, at: now.toISOString() };
    keep.push(item);
    if (!old) added.push(item);
  }
  const same = keep.length === p.queue.length && keep.every((entry, index) => entry.key === p.queue[index].key);
  if (!same) { p.queue = keep; write(store, p); }
  return { meets, queue: keep, added };
}

// ───── 함께한 땀방울(펫별) ─────
function koreaWeek(time) {
  const day = Math.floor((time + 9 * 3600000) / DAY);
  return (day - ((day + 3) % 7 + 7) % 7) * DAY - 9 * 3600000;
}

function companionWeek(engine, counts, records, start) {
  const prior = [], week = [];
  for (const run of records) {
    const time = Date.parse(run.startedAt);
    if (!run.applied || run.source === 'manual' || !Number.isFinite(time)) continue;
    if (time < start) prior.push(run);
    else if (time < start + 7 * DAY) week.push(run);
  }
  if (!week.some(counts)) return { share: 0, legacy: 0 };
  week.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.id.localeCompare(b.id));
  const cutoff = week.reduce((end, run) => Math.max(end, Date.parse(run.startedAt) + Math.max(0, run.durationSec) * 1000), start);
  const options = { now: new Date(cutoff).toISOString() };
  let sweat = 0, legacy = 0, load = 0, together = 0;
  const complete = [...prior, ...week].map(growthRun);
  const priorInputs = complete.slice(0, prior.length);
  for (const run of week) {
    const input = growthRun(run);
    const full = engine.applyRun(null, input, complete.filter(record => record.id !== run.id), options);
    if (full.capped.duplicate) continue;
    // 한 주를 날짜순으로 정산한 뒤, 주간 한도가 적용된 부하를 비율로 쓴다.
    const earned = engine.applyRun(null, input, priorInputs, options).rewards.sweat;
    priorInputs.push(input);
    sweat += earned;
    load += full.recognized.load;
    if (counts(run)) {
      together += full.recognized.load;
      legacy += earned;
    }
  }
  return { share: load > 0 ? Math.round(sweat * together / load * 100) / 100 : 0, legacy };
}

/** 달리기 하나의 땀방울을 그 달리기가 시작될 때 데리고 있던 펫에게만 쌓는다(다른 펫의 값은 줄지 않는다). */
export function addTogether(store, run, sweat, engine) {
  const p = read(store);
  const time = Date.parse(run.startedAt);
  // 그 달리기를 함께 달린 펫, 그리고 만난 첫 주가 그 달리기를 품은 펫(늦게 들어온 기록이 그 주의 몫을 다시 나눈다)
  const ids = new Set([petAt(p, run.startedAt)].filter(Boolean));
  for (const [id, entry] of Object.entries(p.owned)) {
    const start = koreaWeek(Date.parse(entry.metAt));
    if (Number.isFinite(start) && time >= start && time < start + 7 * DAY) ids.add(id);
  }
  for (const id of ids) addTogetherFor(store, id, run, sweat, engine);
}

function addTogetherFor(store, id, run, sweat, engine) {
  const p = read(store);
  const entry = id ? p.owned[id] : null;
  const start = koreaWeek(Date.parse(entry?.metAt));
  if (!entry || !Number.isFinite(start) || run.source === 'manual') return;
  const counts = r => countsWith(p, r, id);
  const later = Date.parse(run.startedAt) >= start + 7 * DAY;
  if (later && entry.weekSweat !== undefined && !(sweat > 0)) return;
  const records = !later || entry.weekSweat === undefined ? rewardRuns(store.get('runs', [])) : [];
  const previous = entry.weekSweat ?? companionWeek(engine, counts, records.filter(r => r.id !== run.id), start).legacy;
  const share = records.length ? companionWeek(engine, counts, records, start).share : previous;
  const otherWeeks = Math.max(0, (entry.sweat || 0) - previous) + (later && counts(run) ? sweat : 0);
  p.owned[id] = { ...entry, weekSweat: share, sweat: Math.round((otherWeeks + share) * 100) / 100 };
  write(store, p);
}

// ───── 그림 모습 도우미 ─────
/** 그림의 모습 n(1 아기·2 어린·3 어른): 기본 펫은 친해지는 단계, 특별·희귀는 어른 */
export function formOf(sweat, tier = 'basic') {
  if (tier !== 'basic') return FORMS[2];
  const t = Math.max(0, sweat || 0);
  return [...FORMS].reverse().find(f => t >= f.at) || FORMS[0];
}
export const bondForm = bondId => BOND_FORM[bondId] ?? 1;

/** 앱을 열 때: 옛 한 마리 자료를 v2로 한 번 저장한다(이미 v2거나 비어 있으면 아무것도 하지 않는다). */
export function persist(store) {
  const raw = store.get(KEY);
  if (raw && raw.v !== 2 && (raw.kind || raw.current)) { const p = write(store, normalize(raw)); syncEquipped(store, p); }   // 캐릭터의 펫 칸도 새 목록에 맞춘다(작은 새 → 믹스견)
}
