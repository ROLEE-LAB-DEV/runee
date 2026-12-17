// 조건 달성형 행사 판정 (2026-12-08, design/A16 7-1 ①). 계정·서버 없이 폰 안에서 판정한다.
//   - 판정은 "내 기록 전체로 처음부터 다시 셈하는 순수 함수"다(badges.js와 같은 원칙). 한 번 선물함에 넣은 것은 기록을 지워도 거두지 않는다.
//   - 조건은 다섯 가지만: 도장 날 N일(주 4일 상한), 누적 거리, 인증 저장 N일, 달린 주 N주, 한 번에 N km(5km 이하). (A16 2-2)
//   - 날짜는 모두 한국 날짜(kstDay)로 센다. 해외에서 뛴 기록도 한국 날짜로 본다(A16 2-1).
//   - 행사 정의는 자료뿐이다. eval·HTML·바깥 링크를 받지 않고, 보상은 앱 안 허용 목록(catalog.eventRewardOk)만 고를 수 있다(A16 3-2·3-3).
//   - 원격 목록(events.json)을 받는 일은 core/event-feed.js(② 방)가 한다. 이 파일은 받은 JSON을 검사·합치는 함수(acceptFeed)와
//     서버 시각을 적는 함수(noteServerTime)만 둔다. 원격 목록이 없어도(inbox.feed가 비어 있어도) 앱에 넣은 행사로 그대로 돈다.
import { kstDay, kstMonday, shiftDay, storedTime } from './kst.js';
import { growthCategory } from './run-eligibility.js';
import { appliedRunsForGoals } from './run-days.js';
import { itemById, eventRewardOk } from './catalog.js';
import { BUILT_IN_EVENTS } from '../data/events.js';
import * as inbox from './inbox.js';

/** 이 앱 판이 읽는 행사 판. 원격 행사의 minApp('v1' 꼴)이 이보다 크면 보이지 않는다. 행사 보상을 새로 넣은 판을 낼 때 1씩 올린다. */
export const EVENTS_APP = 1;
export const FEED_FORMAT = 1;
export const GOAL_TYPES = ['stampDays', 'totalKm', 'shareDays', 'weeks', 'longest'];
export const LIMITS = {
  maxSpanDays: 60,        // 3-3의 6: 기간(runFrom~runTo)은 60일까지
  claimDefault: 14,       // claimTo가 없으면 runTo + 14일(헬스 커넥트가 늦게 들어오는 몫)
  claimMax: 30,           // claimTo는 runTo + 30일까지
  appliedGraceDays: 1,    // 2-3: 반영이 자정을 넘겨 끝나도 claimTo + 1일 안이면 센다
  maxEvents: 10, maxNotices: 5,
  name: 20, desc: 80, how: 80, done: 40, tag: 12,
  noticeTitle: 30, noticeBody: 300,
  stampMinutes: 10, weekStampCap: 4,
  kmPerWeek: 12, longestMaxKm: 5, weeksMinSpan: 21,
  clockSkewMs: 86400000,  // 폰 시계가 서버 시각과 하루 넘게 어긋나면 새 판정을 멈춘다(2-4)
};
export const NOTICE_GO = ['contests', 'settings', 'inbox'];   // 공지에서 갈 수 있는 앱 안 화면(상점 없음, 바깥 링크 없음)
const ID_RE = /^[a-z0-9-]{2,40}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** 'YYYY-MM-DD' 꼴이고 실제 있는 날인가(3-3의 10) */
export function isDay(s) {
  if (typeof s !== 'string' || !DAY_RE.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY_MS);
const posInt = v => Number.isInteger(v) && v >= 1;
const cleanText = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '');
/** 기간 일수(양 끝 포함)와 주 수(올림) */
export function spanOf(ev) {
  const days = dayDiff(ev.runFrom, ev.runTo) + 1;
  return { days, weeks: Math.ceil(days / 7) };
}

/** 2-2의 허용 범위. 넘으면 이유 글자, 맞으면 null */
export function goalProblem(goal, ev) {
  if (!isObj(goal) || !GOAL_TYPES.includes(goal.type)) return 'goal-type';
  if (!posInt(goal.n)) return 'goal-n';
  const { days, weeks } = spanOf(ev);
  switch (goal.type) {
    case 'stampDays': return goal.n <= weeks * 2 + 1 ? null : 'goal-range';
    case 'totalKm': return goal.n <= weeks * LIMITS.kmPerWeek + 1 ? null : 'goal-range';   // 주당 12km(2주 25km까지)
    case 'shareDays': return goal.n <= weeks * 2 ? null : 'goal-range';
    case 'weeks': return days >= LIMITS.weeksMinSpan && goal.n <= weeks ? null : 'goal-range';
    case 'longest': return goal.n <= LIMITS.longestMaxKm && ev.perf !== true ? null : 'goal-range';
    default: return 'goal-type';
  }
}

/** 'v1' 꼴 판 번호. 없으면 0, 읽지 못하면 NaN */
function appLevel(v) {
  if (v == null) return 0;
  const m = typeof v === 'string' && /^v(\d{1,4})$/.exec(v);
  return m ? Number(m[1]) : NaN;
}

/**
 * 행사 하나를 검사해 깨끗한 모양으로 돌려준다(3-3의 2~7·9·10, 2-2). 어기면 { ok: false, why }.
 * 모르는 칸은 무시한다. 글자는 길이를 자르지 않고 넘으면 버린다(화면 한 줄을 지키려고).
 */
export function checkEvent(raw) {
  const no = why => ({ ok: false, why, id: isObj(raw) ? raw.id : undefined });
  if (!isObj(raw)) return no('shape');
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return no('id');
  if (raw.kind !== 'goal' && raw.kind !== 'all') return no('kind');
  const rev = raw.rev ?? 1;
  if (!posInt(rev)) return no('rev');
  if (raw.perf === true) return no('perf');                       // 3-3의 5: 성능 행사는 이 길로 열지 않는다
  if (raw.perf != null && raw.perf !== false) return no('perf');
  if (!isDay(raw.runFrom) || !isDay(raw.runTo)) return no('date');
  if (raw.runTo < raw.runFrom) return no('date-order');
  if (dayDiff(raw.runFrom, raw.runTo) + 1 > LIMITS.maxSpanDays) return no('span');
  const claimTo = raw.claimTo == null ? shiftDay(raw.runTo, LIMITS.claimDefault) : raw.claimTo;
  if (!isDay(claimTo) || claimTo < raw.runTo || dayDiff(raw.runTo, claimTo) > LIMITS.claimMax) return no('claim');
  const showFrom = raw.showFrom == null ? raw.runFrom : raw.showFrom;
  if (!isDay(showFrom) || showFrom > raw.runFrom || dayDiff(showFrom, raw.runFrom) > 30) return no('show');
  const minApp = appLevel(raw.minApp);
  if (!Number.isFinite(minApp)) return no('min-app');
  // 보상: 카탈로그 아이디 1~3개('all'은 하나), 모두 행사 보상 허용 목록 안(3-3의 3·4·9)
  const reward = raw.reward;
  if (!Array.isArray(reward) || !reward.length || reward.length > (raw.kind === 'all' ? 1 : 3)) return no('reward-count');
  if (new Set(reward).size !== reward.length || !reward.every(id => typeof id === 'string' && eventRewardOk(id))) return no('reward');
  let goal = null, joinedBefore = null;
  if (raw.kind === 'goal') {
    const problem = goalProblem(raw.goal, { ...raw, perf: false });
    if (problem) return no(problem);
    goal = { type: raw.goal.type, n: raw.goal.n };
  } else {
    if (raw.goal != null) return no('goal-for-all');
    if (raw.joinedBefore != null && !isDay(raw.joinedBefore)) return no('joined-before');
    joinedBefore = raw.joinedBefore ?? null;
  }
  const t = isObj(raw.text) ? raw.text : {};
  const text = { name: cleanText(t.name), desc: cleanText(t.desc), how: cleanText(t.how), done: cleanText(t.done), tag: cleanText(t.tag) };
  if (!text.name || text.name.length > LIMITS.name || text.desc.length > LIMITS.desc || text.how.length > LIMITS.how ||
      text.done.length > LIMITS.done || text.tag.length > LIMITS.tag) return no('text');
  return { ok: true, event: {
    id: raw.id, rev, kind: raw.kind, runFrom: raw.runFrom, runTo: raw.runTo, claimTo, showFrom,
    goal, joinedBefore, reward: [...reward], perf: false, text, minApp, cancelled: raw.cancelled === true,
  } };
}

/** 공지 하나 검사(4장). 화면에 그리는 것은 ② 방. 글자는 textContent로만 넣는다. */
export function checkNotice(raw) {
  if (!isObj(raw) || typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return null;
  if (!isDay(raw.from) || !isDay(raw.to) || raw.to < raw.from) return null;
  if (raw.level !== 'list' && raw.level !== 'sheet') return null;
  const title = cleanText(raw.title), body = cleanText(raw.body);
  if (!title || title.length > LIMITS.noticeTitle || body.length > LIMITS.noticeBody) return null;
  if (raw.go != null && !NOTICE_GO.includes(raw.go)) return null;
  const minApp = appLevel(raw.minApp), maxApp = raw.maxApp == null ? null : appLevel(raw.maxApp);
  if (!Number.isFinite(minApp) || (maxApp !== null && !Number.isFinite(maxApp))) return null;
  return { id: raw.id, from: raw.from, to: raw.to, level: raw.level, title, body, go: raw.go ?? null, minApp, maxApp };
}

/**
 * 원격 파일 전체 검사(3-3의 1·8). format이 1이 아니거나 updated가 없으면 null(전체를 버림).
 * 어긋난 행사·공지는 그 줄만 버리고 버린 까닭을 dropped에 남긴다(운영자 검사 도구가 쓴다).
 */
export function checkFeed(json) {
  if (!isObj(json) || json.format !== FEED_FORMAT) return null;
  if (typeof json.updated !== 'string' || !Number.isFinite(Date.parse(json.updated))) return null;
  const dropped = [], events = [], notices = [];
  const rawEvents = Array.isArray(json.events) ? json.events : [];
  const rawNotices = Array.isArray(json.notices) ? json.notices : [];
  rawEvents.forEach((raw, i) => {
    if (i >= LIMITS.maxEvents) { dropped.push({ kind: 'event', id: raw?.id, why: 'too-many' }); return; }
    const r = checkEvent(raw);
    if (!r.ok) dropped.push({ kind: 'event', id: r.id, why: r.why });
    else if (events.some(e => e.id === r.event.id)) dropped.push({ kind: 'event', id: r.event.id, why: 'duplicate' });
    else events.push(r.event);
  });
  rawNotices.forEach((raw, i) => {
    if (i >= LIMITS.maxNotices) { dropped.push({ kind: 'notice', id: raw?.id, why: 'too-many' }); return; }
    const n = checkNotice(raw);
    if (!n) dropped.push({ kind: 'notice', id: raw?.id, why: 'notice' });
    else if (!notices.some(x => x.id === n.id)) notices.push(n);
  });
  return { format: FEED_FORMAT, updated: new Date(Date.parse(json.updated)).toISOString(), events, notices, dropped };
}

// ───── 시계 (2-4) ─────

/** 서버 시각(원격 목록 응답의 Date 머리말)을 적는다. highWater는 가장 늦은 서버 시각, clock은 마지막으로 본 서버·폰 시각 짝. ② 방이 부른다. */
export function noteServerTime(store, serverDate, phoneNow = new Date()) {
  const server = serverDate instanceof Date ? serverDate.getTime() : Date.parse(serverDate);
  if (!Number.isFinite(server)) return false;
  inbox.update(store, box => {
    const hw = Date.parse(box.highWater ?? '');
    box.highWater = new Date(Number.isFinite(hw) ? Math.max(hw, server) : server).toISOString();
    box.clock = { server: new Date(server).toISOString(), phone: new Date(phoneNow).toISOString() };
    return box;
  });
  return true;
}

/** 행사가 열렸는지 볼 "지금": max(폰 시계, highWater). 폰 시계를 뒤로 돌려도 작아지지 않는다. */
export function effectiveNow(box, phoneNow = new Date()) {
  const hw = Date.parse(box?.highWater ?? '');
  const phone = new Date(phoneNow).getTime();
  return new Date(Number.isFinite(hw) ? Math.max(hw, phone) : phone);
}

/**
 * 폰 시계가 서버 시각과 하루 넘게 어긋나 보이는가. 서버 시각을 본 적이 없으면(원격 받기를 끈 사람) 폰 시계를 그대로 믿는다(false).
 *  - 뒤로: 폰 시각이 highWater보다 하루 넘게 이르다.
 *  - 앞으로: 마지막으로 서버 시각을 받았을 때 폰이 서버보다 하루 넘게 앞서 있었다.
 */
export function clockOff(box, phoneNow = new Date()) {
  const hw = Date.parse(box?.highWater ?? '');
  if (!Number.isFinite(hw)) return false;
  const phone = new Date(phoneNow).getTime();
  if (phone < hw - LIMITS.clockSkewMs) return true;
  const s = Date.parse(box?.clock?.server ?? ''), p = Date.parse(box?.clock?.phone ?? '');
  return Number.isFinite(s) && Number.isFinite(p) && Math.abs(p - s) > LIMITS.clockSkewMs;
}

/** 기록을 성장에 반영한 시각으로 적을 값(run.appliedAt). highWater 기준이라 폰 시계를 뒤로 돌려도 작아지지 않는다. */
export function appliedStamp(store, phoneNow = new Date()) {
  return effectiveNow(inbox.read(store), phoneNow).toISOString();
}

// ───── 행사 목록 합치기 (2-5, 3-2) ─────

/**
 * 원격 파일을 받아들인다(② 방이 받은 JSON을 그대로 넘긴다). 앱이 본 가장 새 updated보다 이른 파일은 버린다(옛 파일 다시 쓰기 막기).
 * @returns {{ ok: boolean, why?: string, dropped?: [] }}
 */
export function acceptFeed(store, json, { now = new Date() } = {}) {
  const feed = checkFeed(json);
  if (!feed) return { ok: false, why: 'format' };
  let ok = true;
  inbox.update(store, box => {
    if (box.feedUpdated && feed.updated < box.feedUpdated) { ok = false; return box; }
    box.feedUpdated = feed.updated;
    box.feed = { at: new Date(now).toISOString(), updated: feed.updated, data: { events: feed.events, notices: feed.notices } };
    return box;
  });
  return ok ? { ok: true, dropped: feed.dropped } : { ok: false, why: 'older' };
}

/** "행사·소식 받기"를 끌 때: 저장해 둔 원격 사본만 지운다. 이미 들어온 선물·inbox.rules·highWater는 남긴다(3-2). */
export function clearFeed(store) {
  // 받기를 끄면 서버·폰 시각 짝도 비운다(어긋난 짝이 남아 판정이 영영 멈추지 않게). highWater는 남겨 뒤로 돌린 시계는 계속 막는다.
  inbox.update(store, box => { box.feed = null; box.clock = null; return box; });
}

const FEED_STALE_MS = 14 * DAY_MS;   // 받은 지 14일이 넘은 사본은 새 행사·공지를 보이는 데 쓰지 않는다(2-5)

/** 원격 사본에서 쓸 수 있는 행사(14일 지난 사본은 이미 규칙을 적은 행사만) */
function feedEvents(box, now) {
  const data = box?.feed?.data;
  if (!data || !Array.isArray(data.events)) return [];
  const stale = !(now - Date.parse(box.feed.at) <= FEED_STALE_MS);
  return data.events.filter(ev => ev && (!stale || box.rules?.[ev.id]));
}

/**
 * 처음 본 원격 행사의 조건·보상·기간을 inbox.rules에 적고, 그 뒤에는 쉽게 하거나 늘리는 것만 받는다(2-5).
 * 문구는 늘 새 것. cancelled가 한 번 오면 그대로 둔다. 순수 함수(box를 고쳐 돌려준다).
 */
export function lockRules(box, remote, now = new Date()) {
  box.rules = isObj(box.rules) ? box.rules : {};
  for (const ev of remote) {
    const was = box.rules[ev.id];
    if (!was) {
      box.rules[ev.id] = { kind: ev.kind, runFrom: ev.runFrom, runTo: ev.runTo, claimTo: ev.claimTo, goal: ev.goal, reward: ev.reward,
        joinedBefore: ev.joinedBefore, at: new Date(now).toISOString(), ...(ev.cancelled ? { cancelled: true } : {}) };
      continue;
    }
    if (ev.cancelled) was.cancelled = true;
    // 조건을 쉽게(같은 종류에서 n을 줄임)
    if (was.goal && ev.goal && ev.goal.type === was.goal.type && ev.goal.n < was.goal.n) was.goal = { ...was.goal, n: ev.goal.n };
    // 기간을 늘리기(runTo·claimTo를 뒤로). 늘린 값도 3-3의 한도 안이어야 한다
    if (ev.runTo > was.runTo && dayDiff(was.runFrom, ev.runTo) + 1 <= LIMITS.maxSpanDays) was.runTo = ev.runTo;
    const claimTo = ev.claimTo > was.claimTo ? ev.claimTo : was.claimTo;
    was.claimTo = dayDiff(was.runTo, claimTo) <= LIMITS.claimMax ? claimTo : shiftDay(was.runTo, LIMITS.claimMax);
    if (was.claimTo < was.runTo) was.claimTo = was.runTo;
  }
  return box;
}

/**
 * 지금 쓰는 행사 목록: 앱에 넣은 행사 + 원격 사본(규칙 고정 적용). 같은 id면 문구는 원격, 조건·보상은 앱 쪽.
 * minApp이 이 판보다 새 것은 뺀다. 원격 행사는 inbox.rules(처음 본 값)로 조건을 고정한다.
 */
export function eventList(box, { builtIn = BUILT_IN_EVENTS, now = new Date() } = {}) {
  const local = [];
  for (const raw of builtIn) { const r = checkEvent(raw); if (r.ok) local.push({ ...r.event, origin: 'app' }); }
  const out = new Map(local.map(ev => [ev.id, ev]));
  for (const ev of feedEvents(box, now)) {
    if (ev.minApp > EVENTS_APP) continue;
    const mine = out.get(ev.id);
    if (mine) { out.set(ev.id, { ...mine, text: ev.text, cancelled: mine.cancelled || ev.cancelled }); continue; }
    const rule = box?.rules?.[ev.id];
    out.set(ev.id, rule ? { ...ev, kind: rule.kind, runFrom: rule.runFrom, runTo: rule.runTo, claimTo: rule.claimTo, showFrom: ev.showFrom <= rule.runFrom ? ev.showFrom : rule.runFrom,
      goal: rule.goal, reward: rule.reward, joinedBefore: rule.joinedBefore ?? null, cancelled: !!rule.cancelled || ev.cancelled, origin: 'feed' } : { ...ev, origin: 'feed' });
  }
  return [...out.values()].filter(ev => ev.minApp <= EVENTS_APP);
}

// ───── 행사에 세는 기록과 다섯 조건 (2-2) ─────

/**
 * 행사에 세는 기록: 반영된 실제 달리기(손 입력·걸음·가입 전·지운 기록 제외), 견본 기록 제외, 아주 짧은 기록 제외,
 * 한국 날짜가 runFrom~runTo 안, 반영 시각(appliedAt)이 claimTo + 1일 안(appliedAt이 없는 옛 기록은 그대로 센다).
 */
export function eventRuns(ev, runs, settings) {
  const lastApplied = shiftDay(ev.claimTo, LIMITS.appliedGraceDays);
  return appliedRunsForGoals(Array.isArray(runs) ? runs : [], settings).filter(run => {
    if (run.source === 'sample' || growthCategory(run, settings) === 'short') return false;
    const day = kstDay(run.startedAt);
    if (!day || day < ev.runFrom || day > ev.runTo) return false;
    if (Number.isFinite(storedTime(run.appliedAt)) && kstDay(run.appliedAt) > lastApplied) return false;
    return true;
  });
}

/** 도장 날(그날 합 10분 이상) 목록. 한국 날짜 */
function stampDays(list) {
  const perDay = new Map();
  for (const r of list) { const k = kstDay(r.startedAt); perDay.set(k, (perDay.get(k) || 0) + (Number(r.durationSec) || 0) / 60); }
  return [...perDay].filter(([, min]) => min >= LIMITS.stampMinutes).map(([day]) => day).sort();
}

/** 조건 진행값(단위 포함). 같은 기록·같은 인증이면 늘 같은 값 */
export function measure(ev, { runs, certs, settings } = {}) {
  const list = eventRuns(ev, runs, settings);
  const n = ev.goal?.n ?? 0;
  switch (ev.goal?.type) {
    case 'stampDays': {
      const byWeek = new Map();
      for (const day of stampDays(list)) { const w = kstMonday(day); byWeek.set(w, (byWeek.get(w) || 0) + 1); }
      return { now: [...byWeek.values()].reduce((s, c) => s + Math.min(LIMITS.weekStampCap, c), 0), goal: n, unit: 'day' };
    }
    case 'totalKm': return { now: Math.floor(list.reduce((s, r) => s + (Number(r.distanceM) || 0), 0) / 100) / 10, goal: n, unit: 'km' };
    case 'longest': return { now: Math.floor(list.reduce((m, r) => Math.max(m, Number(r.distanceM) || 0), 0) / 100) / 10, goal: n, unit: 'km' };
    case 'weeks': return { now: new Set(stampDays(list).map(kstMonday)).size, goal: n, unit: 'week', of: spanOf(ev).weeks };
    case 'shareDays': {
      // 인증 가운데 연결된 기록이 행사 기록인 것만, 저장한 한국 날짜가 서로 다른 날(runFrom~claimTo)
      const ids = new Set();
      for (const r of list) { ids.add(r.id); for (const m of r.mergedFrom ?? []) if (m?.id) ids.add(m.id); for (const a of r.aliases ?? []) ids.add(a); }
      const days = new Set((Array.isArray(certs) ? certs : []).filter(c => c && ids.has(c.runId))
        .map(c => kstDay(c.at)).filter(d => d && d >= ev.runFrom && d <= ev.claimTo));
      return { now: days.size, goal: n, unit: 'day' };
    }
    default: return { now: 0, goal: n, unit: '' };
  }
}

export const entryId = ev => 'event:' + ev.id;

/**
 * 판정(순수 함수): 같은 행사·같은 자료·같은 지금이면 늘 같은 답.
 *   state: 'hidden'(showFrom 전) | 'soon'(runFrom 전) | 'open'(기간 안) | 'judging'(runTo 뒤 ~ claimTo) | 'closed'(claimTo 뒤·취소) | 'got'(선물함에 이미 들어옴)
 *   data = { runs, certs, settings, profile, entries(선물함 줄) }
 */
export function evaluate(ev, data = {}, now = new Date()) {
  const day = kstDay(now);
  const got = (data.entries ?? []).some(e => e?.id === entryId(ev));
  const m = ev.kind === 'goal' ? measure(ev, data) : { now: 0, goal: 0, unit: '' };
  const lastDay = ev.kind === 'all' ? ev.runTo : ev.claimTo;
  const state = got ? 'got' : ev.cancelled ? 'closed' : day < ev.showFrom ? 'hidden' : day < ev.runFrom ? 'soon'
    : day <= ev.runTo ? 'open' : day <= lastDay ? 'judging' : 'closed';
  let met;
  if (ev.kind === 'all') {
    const joined = kstDay(data.profile?.joinedAt);
    met = !ev.joinedBefore || (!!joined && joined < ev.joinedBefore);
  } else met = m.now >= m.goal && m.goal > 0;
  return { state, now: m.now, goal: m.goal, unit: m.unit, of: m.of, met };
}

const dateKo = day => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
/** 선물함 한 줄(A16 1-5의 모양) */
export function entryFor(ev, now = new Date()) {
  const names = ev.reward.map(id => itemById(id)?.name ?? id);
  const note = ev.kind === 'all' ? '모두에게 드리는 선물' : `${ev.text.tag ? ev.text.tag + ' ' : ''}「${ev.text.name}」 행사`;
  return {
    id: entryId(ev), from: ev.kind === 'all' ? 'all' : 'event', ref: ev.id, items: [...ev.reward],
    title: names.join(' + '), note,
    reason: ev.text.done || (ev.kind === 'goal' ? `${dateKo(ev.runTo)}까지 조건을 채웠어요` : ev.text.name),
    perf: false, addedAt: new Date(now).toISOString(), claimedAt: null,
  };
}

/**
 * 판정하고 채운 행사를 선물함에 넣는다. 앱을 열 때·기록 반영 뒤·인증 저장 뒤에 부른다. 여러 번 불러도 한 번만 넣는다.
 * 폰 시계가 어긋나 보이면 새 판정을 멈춘다(이미 받은 것은 그대로).
 * @returns {{ added: object[], paused: boolean }}
 */
export function sync(store, { now = new Date(), builtIn = BUILT_IN_EVENTS } = {}) {
  const added = [];
  let paused = false;
  const run = draft => {
    let box = inbox.read(draft);
    if (clockOff(box, now)) { paused = true; return; }
    const at = effectiveNow(box, now);
    const remote = feedEvents(box, at).filter(ev => ev.minApp <= EVENTS_APP && !builtIn.some(b => b.id === ev.id));
    const rulesBefore = JSON.stringify(box.rules ?? {});
    box = lockRules(box, remote, at);
    if (JSON.stringify(box.rules) !== rulesBefore) inbox.write(draft, box);
    const data = { runs: draft.get('runs') ?? [], certs: draft.get('certs') ?? [], settings: draft.get('settings'), profile: draft.get('profile'), entries: box.entries };
    if (!draft.get('app')?.onboarded) return;   // 처음 설정 전에는 넣지 않는다
    for (const ev of eventList(box, { builtIn, now: at })) {
      const r = evaluate(ev, data, at);
      const can = ev.kind === 'all' ? r.state === 'open' : r.state === 'open' || r.state === 'judging';
      if (!can || !r.met) continue;
      const entry = entryFor(ev, at);
      if (inbox.add(draft, entry)) { added.push(entry); data.entries = [...data.entries, entry]; }
    }
  };
  if (typeof store.transaction === 'function') store.transaction(run); else run(store);
  return { added, paused };
}

/** 대회 탭 "기록 행사" 칸에 보일 목록: [{ event, result }] (hidden 제외, 지난 행사는 claimTo 뒤 60일까지) */
export function board(store, { now = new Date(), builtIn = BUILT_IN_EVENTS } = {}) {
  const box = inbox.read(store);
  const at = effectiveNow(box, now);
  const data = { runs: store.get('runs') ?? [], certs: store.get('certs') ?? [], settings: store.get('settings'), profile: store.get('profile'), entries: box.entries };
  const today = kstDay(at);
  return {
    paused: clockOff(box, now),
    list: eventList(box, { builtIn, now: at }).map(event => ({ event, result: evaluate(event, data, at) }))
      .filter(({ event, result }) => result.state !== 'hidden' && dayDiff(event.claimTo, today) <= 60 &&
        !(event.cancelled && result.state !== 'got')),   // 취소된 행사는 칸에서 내린다(받은 것만 지난 행사로 남김)
  };
}

/** 지금 보일 공지(원격 사본에서, 한국 날짜 from~to 안, 판 범위 안). 화면 연결·시트 띄우기는 ② 방(screens/inbox.js openNotice 자리). */
export function activeNotices(box, now = new Date()) {
  const data = box?.feed?.data;
  if (!data || !Array.isArray(data.notices)) return [];
  if (!(effectiveNow(box, now) - Date.parse(box.feed.at) <= FEED_STALE_MS)) return [];
  const day = kstDay(effectiveNow(box, now));
  return data.notices.filter(n => n && n.from <= day && day <= n.to && n.minApp <= EVENTS_APP && (n.maxApp == null || EVENTS_APP <= n.maxApp));
}
