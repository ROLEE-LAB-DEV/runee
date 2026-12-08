// 행사·소식 목록 받기 (2026-12-08, design/A16 3-2·4장, 7-1 ②).
//
// 무엇을 하나
//   · 모두에게 같은 파일 하나(<저장소>/events.json)를 받아 core/events.js에 넘긴다: 응답 Date → noteServerTime, 본문 → acceptFeed, 그다음 sync.
//   · 요청 주소·머리말에 이용자·기기·위치를 알아볼 값을 붙이지 않는다. 물음표 뒤 값·쿠키·보낸 곳(Referer)도 없다(research/73 결론).
//   · "행사·소식 받기"(settings.eventFeed === true)가 켜져 있을 때만 부른다. 묻기 전(undefined)·받지 않기(false)·만 14세 미만은 부르지 않는다.
//     끄면 진행 중인 요청을 멈추고(AbortController) events.clearFeed로 원격 사본을 지운다(받은 선물·잠긴 규칙·highWater는 남김).
//   · 언제: 앱을 앞으로 가져올 때(시작·다시 열기) 마지막 시도에서 6시간이 지났으면, 선물함·행사 칸을 열 때 1시간이 지났으면.
//     다시 받기는 웹뷰 캐시에 맡긴다(cache: 'no-cache' → 바뀐 것이 없으면 웹뷰가 내용을 다시 받지 않는다). If-None-Match를 직접 붙이지 않는다.
//   · 64KB가 넘는 응답은 버린다. 실패하면 조용히 넘어가고 지난 사본(inbox.feed)을 쓴다.
//   · 공지 시트: 앱을 열 때 하루에 하나까지, 달리기·인증·대결·처음 설정 화면 위에는 띄우지 않는다. 띄운 공지는 inbox.seenNotices에 적는다.
import { PACK_BASE_URL } from '../character/pack-config.js';
import * as events from './events.js';
import * as inbox from './inbox.js';
import { gate as ageGate } from './friends.js';
import { kstDay } from './kst.js';

export const FILE = 'events.json';
export const MAX_BYTES = 64 * 1024;
export const FOREGROUND_EVERY_MS = 6 * 3600 * 1000;   // 앱을 앞으로 가져올 때
export const OPEN_EVERY_MS = 3600 * 1000;             // 선물함·행사 칸을 열 때
/** 공지 시트를 띄우지 않는 화면: 달리기(결과 화면 포함)·인증·대결·처음 설정. 뛰고 난 1~3분을 가로채지 않는다(A16 4장). */
export const NO_NOTICE_ROUTES = ['run', 'share', 'battle', 'onboarding'];

/** 저장소 주소(끝 '/' 없음). 옷 꾸러미·권역 지도와 같은 곳. 점검 도구는 globalThis.RUNEE_EVENTS_BASE(없으면 RUNEE_PACK_BASE)로 덮어쓴다 */
export function feedBaseUrl() {
  const v = globalThis.RUNEE_EVENTS_BASE ?? globalThis.RUNEE_PACK_BASE ?? PACK_BASE_URL ?? '';
  return String(v).trim().replace(/\/+$/, '');
}
/** 받을 주소. 모두가 같은 주소다(물음표 뒤 값 없음). 저장소 주소가 비어 있으면 null(받지 않음) */
export function feedUrl(base = feedBaseUrl()) {
  const b = String(base ?? '').trim().replace(/\/+$/, '');
  return b ? `${b}/${FILE}` : null;
}

/** 'on' | 'off' | 'ask'(아직 묻지 않음). 만 14세 미만은 늘 'off'(묻지 않음) */
export function choice(store) {
  if (ageGate(store?.get?.('profile')) === 'under') return 'off';
  const v = store?.get?.('settings')?.eventFeed;
  return v === true ? 'on' : v === false ? 'off' : 'ask';
}
export const isOn = store => choice(store) === 'on';
/** "행사·소식 받기" 답을 적는다(처음 설정·행사 칸·설정 스위치). */
export function setChoice(store, on) {
  store.set('settings', { ...(store.get('settings') ?? {}), eventFeed: Boolean(on) });
}
/** 이미 쓰는 사람에게 행사 칸에서 물어야 하나: 처음 설정을 마쳤고, 아직 답하지 않았고, 행사 칸에서 물은 적이 없다 */
export function shouldAskInContests(store) {
  return Boolean(store?.get?.('app')?.onboarded) && choice(store) === 'ask' && !store.get('settings')?.eventFeedAskedAt;
}

/** 응답 본문을 64KB 안에서만 읽는다. 넘으면 null */
async function readCapped(response, max = MAX_BYTES) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > max) return null;
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    return new TextEncoder().encode(text).length > max ? null : text;
  }
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { try { await reader.cancel(); } catch { /* 이미 닫힘 */ } return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(all);
}

/**
 * @param {{ store, fetchFn?, baseUrl?, now?: () => Date }} o
 * @returns {{ refresh(o?): Promise<{ok:boolean, why?:string}>, stop(), busy(): boolean }}
 */
export function createEventFeed({ store, fetchFn = (...a) => globalThis.fetch(...a), baseUrl, now = () => new Date() } = {}) {
  let controller = null;
  let running = null;

  function due(reason, at) {
    const box = inbox.read(store);
    const last = Math.max(Date.parse(box.feedTriedAt ?? '') || 0, Date.parse(box.feed?.at ?? '') || 0);
    const every = reason === 'open' ? OPEN_EVERY_MS : FOREGROUND_EVERY_MS;
    return !(at.getTime() - last < every && at.getTime() >= last);   // 폰 시계가 뒤로 갔으면(at < last) 다시 받는다
  }

  async function fetchOnce(signal) {
    const url = feedUrl(baseUrl ?? feedBaseUrl());
    if (!url) return { ok: false, why: 'no-base' };
    const at = now();
    inbox.update(store, box => { box.feedTriedAt = at.toISOString(); return box; });
    let response;
    try {
      // 모두가 같은 주소·같은 파일. 머리말을 붙이지 않고, 쿠키·보낸 곳도 보내지 않는다.
      response = await fetchFn(url, { signal, cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' });
    } catch (e) {
      return { ok: false, why: signal?.aborted || e?.name === 'AbortError' ? 'aborted' : 'offline' };
    }
    if (!response?.ok) return { ok: false, why: response?.status === 404 ? 'missing' : 'offline' };
    let text;
    try { text = await readCapped(response); } catch (e) { return { ok: false, why: signal?.aborted ? 'aborted' : 'offline' }; }
    if (signal?.aborted || !isOn(store)) return { ok: false, why: 'aborted' };   // 받는 사이에 꺼졌으면 적지 않는다
    if (text == null) return { ok: false, why: 'too-big' };
    let json;
    try { json = JSON.parse(text); } catch { return { ok: false, why: 'format' }; }
    const date = response.headers?.get?.('date');
    if (date) events.noteServerTime(store, date, now());
    const result = events.acceptFeed(store, json, { now: now() });
    try { events.sync(store, { now: now() }); } catch (e) { console.warn('[events]', e); }
    return result.ok ? { ok: true, dropped: result.dropped ?? [] } : result;
  }

  /** reason: 'foreground'(6시간) | 'open'(1시간). force면 간격을 보지 않는다(켜자마자). */
  function refresh({ reason = 'foreground', force = false } = {}) {
    if (!isOn(store)) return Promise.resolve({ ok: false, why: 'off' });
    if (running) return running;
    if (!force && !due(reason, now())) return Promise.resolve({ ok: false, why: 'fresh' });
    controller = typeof AbortController === 'function' ? new AbortController() : null;
    const signal = controller?.signal;
    running = fetchOnce(signal).catch(() => ({ ok: false, why: 'other' })).finally(() => { running = null; controller = null; });
    return running;
  }

  /** 받기를 끌 때: 진행 중인 요청을 멈추고 원격 사본을 지운다 */
  function stop() {
    try { controller?.abort(); } catch { /* 이미 끝남 */ }
    controller = null;
    // 지울 사본이 있을 때만 적는다(자료 지우기 뒤에 빈 선물함 칸을 새로 만들지 않게)
    const box = inbox.read(store);
    if (box.feed || box.clock) events.clearFeed(store);
  }

  return { refresh, stop, busy: () => Boolean(running) };
}

// ───── 공지 ─────

/** 소식 칸에 보일 공지: 시작한(from ≤ 오늘) 공지 가운데, 끝난 지(to) 30일이 안 된 것. 새것이 위. */
export const NEWS_KEEP_DAYS = 30;
export function newsList(box, at = new Date()) {
  const data = box?.feed?.data;
  if (!data || !Array.isArray(data.notices)) return [];
  const today = kstDay(events.effectiveNow(box, at));
  const limit = new Date(Date.parse(today + 'T00:00:00Z') - NEWS_KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  return data.notices
    .filter(n => n && n.from <= today && n.to >= limit && n.minApp <= events.EVENTS_APP && (n.maxApp == null || events.EVENTS_APP <= n.maxApp))
    .sort((a, b) => String(b.from).localeCompare(String(a.from)));
}

/** 지금 시트로 띄울 공지 하나 또는 null. 하루 하나(한국 날짜), 본 것은 다시 띄우지 않음, 막힌 화면에서는 띄우지 않음 */
export function noticeToShow(box, { now = new Date(), route = '' } = {}) {
  if (NO_NOTICE_ROUTES.includes(route)) return null;
  const today = kstDay(events.effectiveNow(box, now));
  if (box?.noticeDay === today) return null;
  const seen = new Set(box?.seenNotices ?? []);
  return events.activeNotices(box, now).find(n => n.level === 'sheet' && !seen.has(n.id)) ?? null;
}

/** 띄운 공지를 적는다(seenNotices, 오늘 날짜) */
export function markShown(store, notice, now = new Date()) {
  inbox.update(store, box => {
    if (!box.seenNotices.includes(notice.id)) box.seenNotices = [...box.seenNotices, notice.id].slice(-100);
    box.noticeDay = kstDay(events.effectiveNow(box, now));
    return box;
  });
}

// ───── 앱 하나에 하나 ─────
let shared = null;
/** app.js가 시작할 때 한 번 만든다. 화면(선물함·대회)은 sharedEventFeed()?.refresh({ reason: 'open' }) */
export function installEventFeed(store, opts = {}) {
  shared = createEventFeed({ store, ...opts });
  return shared;
}
export const sharedEventFeed = () => shared;
