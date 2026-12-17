import { engineRuns, growthCategory } from './run-eligibility.js';
import { FAST_RULE } from '../run/lib/fast-segments.js';
import { replayGrowthRun, runHistoryForGrowth } from './run-growth-replay.js';
import { joinDayStart, markPastRuns } from './past-runs.js';
import { kstDay, recordDay } from './kst.js';
import { STAGE_COUNT } from './stage9.js';
import { keepAcrossRules } from './ladder-seen.js';

// 엔진 2.x에 넘기는 처음 설정의 시작 몫과, 기록으로 몸을 다시 만드는 일(개발 5차 가, 2026-11-20).
// 순수 함수만 있어 node에서도 시험할 수 있다. 계산 규칙은 design/A4-성장모델.md 5장.
//   시작 능력치 = 10 + 5 × (lean − 0.15) / 0.25, 0.1점 단위, 남은 몫은 lean이 큰 칸부터. 합계 5.
// 시작 몫은 store 'profile'.growth.start 한 곳에 둔다. 설문을 거치지 않은 사람(profile.onboarding 없음)도 고른 몫(각 1점)을 받는다(본기지 결정 11-20, A4 5장 "모두에게 5점").
const KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const TOTAL_TENTHS = 50; // 시작 몫 5점 = 0.1점 50개
const LO = 0.15, HI = 0.3;
const SPAN = 1 - LO * KEYS.length; // lean에서 0.15씩 뺀 나머지의 합 = 0.25

/** 설문 성향 lean(합 1, 각 0.15~0.3) → 다섯 능력치의 시작 몫(합 5, 0.1점 단위). lean이 이상하면 null. */
export function startStats(lean) {
  if (!lean || typeof lean !== 'object') return null;
  const v = KEYS.map(k => Number(lean[k]));
  if (!v.every(Number.isFinite)) return null;
  const clamped = v.map(x => Math.min(HI, Math.max(LO, x)));
  const raw = clamped.map(x => (x - LO) / SPAN * TOTAL_TENTHS); // (lean−0.15)/0.25 × 5점 → 0.1점 단위
  const tenths = raw.map(x => Math.floor(x + 1e-9));
  let left = TOTAL_TENTHS - tenths.reduce((s, x) => s + x, 0);
  const order = KEYS.map((_, i) => i).sort((a, b) => clamped[b] - clamped[a] || a - b);
  for (let i = 0; left > 0 && i < 50; i++, left--) tenths[order[i % order.length]]++;
  while (left < 0) { // lean의 합이 1보다 컸던 경우: 작은 칸부터 덜어 낸다
    const j = [...order].reverse().find(k => tenths[k] > 0);
    if (j === undefined) break;
    tenths[j]--; left++;
  }
  return Object.fromEntries(KEYS.map((k, i) => [k, tenths[i] / 10]));
}

function validStart(start) {
  if (!start || typeof start !== 'object') return false;
  const v = KEYS.map(k => start[k] ?? 0);
  return v.every(x => Number.isFinite(x) && x >= 0) && v.reduce((s, x) => s + x, 0) <= 5 + 1e-9;
}

/** 설문 답이 없을 때의 시작 몫: 다섯 칸에 1점씩(설문에서 모두 "잘 모르겠어요"를 고른 것과 같다) */
export const EVEN_START = Object.freeze(Object.fromEntries(KEYS.map(k => [k, 1])));

/** store 'profile'에 growth.start를 채운 새 값. 설문 답(lean)이 없으면 고른 몫(각 1점). */
export function withGrowthStart(profile) {
  const p = profile && typeof profile === 'object' ? profile : {};
  if (validStart(p.growth?.start)) return p;
  const start = startStats(p.onboarding?.lean) || { ...EVEN_START };
  return { ...p, growth: { ...(p.growth || {}), start } };
}

/** 엔진의 options.profile에 넣을 값. 누구나 시작 몫이 있다. */
export function engineProfile(profile) {
  const out = { growth: { start: withGrowthStart(profile).growth.start } };
  // 가입한 날 0시: 그 앞에 시작한 달리기는 계산 모듈이 성장에서 빼고 내 기준으로만 쓴다.
  const joined = engineJoinedAt(profile?.joinedAt);
  if (joined) out.joinedAt = joined;
  return out;
}

/** 계산 모듈이 받는 모양(시간대가 붙은 ISO 시각)으로. 쓸 수 없으면 null */
export function engineJoinedAt(joinedAt) {
  return joinDayStart(joinedAt);
}

/** 엔진 옵션 { now?, profile } */
export function engineOptions(profile, now) {
  const opts = {};
  if (now) opts.now = now instanceof Date ? now.toISOString() : now;
  const p = engineProfile(profile);
  if (p) opts.profile = p;
  return opts;
}

/**
 * 엔진은 시작 시각 하나로 가입 전 기록을 가른다. 기록에 남은 날짜가 가입일인 달리기에 맞춰
 * 경계를 앞당기고, 그 경계로는 가입 전으로 표시할 수 없는 기준용 기록은 계산에서 뺀다.
 */
export function growthInputs(runs, options, current) {
  const boundary = Date.parse(options?.profile?.joinedAt);
  if (!Number.isFinite(boundary)) {
    const hasRouteAdjustments = runs.some(run => run.deleted || (run.fastRule === FAST_RULE && run.fastSegments?.length));
    return { runs: hasRouteAdjustments ? runs.map(replayGrowthRun) : runs, options };
  }
  const day = kstDay(options.profile.joinedAt);
  if (current && options.now === undefined) {
    const end = Date.parse(current.startedAt) + current.durationSec * 1000;
    const lastDay = kstDay(new Date(Math.ceil(end) - 1));
    const currentDay = recordDay(current);
    // 엔진의 한국 날짜 계산 창에 현지 날짜의 달리기도 들어가게 한다.
    if (currentDay && lastDay && currentDay > lastDay) options = { ...options, now: currentDay };
  }
  const cutoff = (current ? [...runs, current] : runs).reduce((time, run) => {
    const date = recordDay(run);
    return date && date >= day ? Math.min(time, Date.parse(run.startedAt)) : time;
  }, boundary);
  return {
    runs: runs.filter(run => {
      const date = recordDay(run);
      return !date || date >= day || Date.parse(run.startedAt) < cutoff;
    }).map(replayGrowthRun),
    options: cutoff === boundary ? options : {
      ...options, profile: { ...options.profile, joinedAt: new Date(cutoff).toISOString() },
    },
  };
}

/** 저장·화면에 내보내는 몸: 컨디션은 엔진 2.x에서 늘 50이라 뺀다. */
export function cleanBody(body) {
  if (!body || typeof body !== 'object') return body;
  const { condition, ...rest } = body;
  return rest;
}

/** 엔진 2.x 모양의 몸인가(옛 runee-body/1이나 버전 없는 몸은 false). */
export function isBodyV2(body) {
  return !!body && typeof body === 'object' && body.version === 'runee-body/2' && !!body.base && !!body.start;
}

/**
 * 쌓은 외형 단계(1~9): 엔진이 센 쌓은 단계와 character.stageFloor(옮기기 때 지켜 둔 옛 단계) 가운데 높은 쪽. 쉬어도 내려가지 않는다.
 * 기념품(레이스 킷 7단계·레이스 기념 패치 9단계)의 기준이다.
 */
export function builtStageWithFloor(engine, body, character) {
  const floor = Number.isInteger(character?.stageFloor) ? character.stageFloor : 1;
  return Math.min(STAGE_COUNT, Math.max(engine.stageOf(body), floor));
}

/**
 * 보일 외형 단계(1~9, character.stage에 저장해 그림·단계 이름에 쓴다). 2026-12-09부터 오래 쉬면 내려간다:
 * 쌓은 단계(바닥 포함)에서 엔진이 센 "쉼으로 내려간 칸 수"(쌓은 단계 − 보이는 단계)를 뺀다. 엔진이 3.0 전이면 쌓은 단계와 같다.
 * "내 모습 고정"(appearance.lockStage)·몸 변화 끄기는 그림 쪽에서 따로 처리한다(쉬어도 고정한 모습 그대로).
 */
export function stageWithFloor(engine, body, character) {
  const built = builtStageWithFloor(engine, body, character);
  const counted = engine.stageOf(body);
  const shown = typeof engine.visibleStageOf === 'function' ? engine.visibleStageOf(body) : counted;
  return Math.max(1, built - Math.max(0, counted - shown));
}

// 업데이트 바닥(2026-12-17 본기지 결정): 엔진 판이 바뀌어 같은 기록을 다시 셌더니 보이는 단계가 낮아지면,
// 업데이트 직전에 보이던 단계를 character.lookFloor = { stage, day } 로 한 번만 적고 그보다 낮게 보이지 않게 한다.
//  - 실제 계산이 바닥에 닿거나 넘으면 바닥을 지운다(그 뒤로는 계산값).
//  - 쉬면 바닥도 엔진과 같은 규칙으로 내려간다: 도장 날(10분 이상 달린 날) 없이 28일 그대로, 그 뒤 21일마다 한 단계(LOOK_REST).
//    업데이트 때문에만 내려가는 것을 막고, 쉬어서 내려가는 원래 규칙은 막지 않는다.
//  - 능력치(대결에 쓰는 몸)에는 바닥을 두지 않는다. 줄었다는 알림·표시도 없다.
//  - character.stageEngine 에 단계를 마지막으로 센 엔진 판을 적어 판 바뀜을 안다(없으면 처음 바뀐 것으로 본다).
const LOOK_REST_RULE = { graceDays: 28, stepDays: 21 };
const DAY_MS = 86_400_000;
const dayNumber = day => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);

/**
 * 엔진이 도장 날로 세는 날과 계산 기준 날(몸을 다시 셀 때와 같은 입력, 엔진 stampCalendar). 엔진이 모르면(옛 엔진) 빈 목록과 오늘.
 * @returns {{ stamps: string[], today: string }}
 */
export function stampDayList(engine, runs, profile, now = new Date()) {
  if (typeof engine?.stampCalendar !== 'function') return { stamps: [], today: kstDay(now) };
  const { records, options } = rebuildInputs(engine, runs, profile, now);
  const { stamps, lastDay } = engine.stampCalendar(records, options);
  return { stamps, today: lastDay ?? kstDay(now) };
}

/**
 * 지금 바닥(1~9): 적은 날(day) 뒤에 쉼으로 내려간 칸 수만큼 뺀다. 바닥이 없으면 1.
 * 엔진처럼 마지막 도장 날부터 센 쉰 날 수가 49, 70, 91…일이 되는 날마다 한 단계(적은 날 뒤, 오늘까지만 센다).
 */
export function lookFloorNow(lookFloor, stampDays, today) {
  if (!lookFloor || !Number.isInteger(lookFloor.stage) || lookFloor.stage <= 1 || !lookFloor.day) return 1;
  const from = dayNumber(lookFloor.day), end = dayNumber(today);
  const days = [...new Set(stampDays || [])].map(dayNumber).filter(Number.isFinite).sort((a, b) => a - b);
  let last = from;
  for (const d of days) if (d <= from) last = d;
  let drops = 0;
  const count = (since, until) => {          // since 다음 날부터 until 전날까지 도장 없이 지난 날 가운데 단계가 내려가는 날
    for (let d = since + LOOK_REST_RULE.graceDays + LOOK_REST_RULE.stepDays; d < until && d <= end; d += LOOK_REST_RULE.stepDays) if (d > from) drops++;
  };
  for (const d of days) { if (d <= from || d > end) continue; count(last, d); last = d; }
  count(last, end + 1);
  return Math.max(1, lookFloor.stage - drops);
}

/**
 * 보일 단계에 업데이트 바닥을 더한다. 바뀐 character(바닥·판 표시)와 단계를 돌려준다. 저장은 부른 쪽이 한다.
 * @param {object} engine @param {object} body 새로 센 몸 @param {object} character @param {{ runs?: any[], profile?: any, before?: any, now?: Date }} ctx
 *   before = 다시 세기 전에 저장돼 있던 몸(그 asOf 뒤의 쉼만 바닥에서 뺀다)
 */
export function stageWithUpdateFloor(engine, body, character, { runs = [], profile, before, now = new Date() } = {}) {
  if (!character) return { character, stage: stageWithFloor(engine, body, character) };
  let ch = character;
  const computed = stageWithFloor(engine, body, ch);
  const changed = engine?.VERSION && ch.stageEngine !== engine.VERSION;
  if (!changed && !ch.lookFloor) return { character: ch, stage: computed };
  const { stamps, today } = stampDayList(engine, runs, profile, now);
  if (changed) {
    const prev = Number.isInteger(ch.stage) ? Math.min(STAGE_COUNT, ch.stage) : null;
    const day = typeof before?.asOf === 'string' && /^\d{4}-\d\d-\d\d$/.test(before.asOf) && before.asOf <= today ? before.asOf : today;
    const held = lookFloorNow(ch.lookFloor, stamps, today);
    ch = { ...ch, stageEngine: engine.VERSION };
    if (prev !== null && prev > computed && prev > held) ch.lookFloor = { stage: prev, day };
  }
  const floor = ch.lookFloor ? lookFloorNow(ch.lookFloor, stamps, today) : 1;
  if (ch.lookFloor && computed >= floor) { const { lookFloor: _done, ...rest } = ch; ch = rest; }
  return { character: ch, stage: Math.min(STAGE_COUNT, Math.max(computed, ch.lookFloor ? floor : 1)) };
}

/** 화면에서 지금 단계를 읽을 때: 저장된 몸의 단계와 업데이트 바닥(쉼으로 내려간 만큼 뺀 값) 가운데 높은 쪽. */
export function stageWithLookFloor(engine, body, character, runs, profile, now = new Date()) {
  const computed = stageWithFloor(engine, body, character);
  if (!character?.lookFloor) return computed;
  const { stamps, today } = stampDayList(engine, runs, profile, now);
  return Math.min(STAGE_COUNT, Math.max(computed, lookFloorNow(character.lookFloor, stamps, today)));
}

/**
 * "다음 모습까지"를 보이는 단계 기준으로(엔진 lookProgress). 업데이트 바닥으로 엔진 계산보다 높게 보이는 동안은
 * 바닥 단계에서 다음 단계까지로 다시 센다(2026-12-17). 바닥 단계는 쉬는 중 표시를 하지 않는다. 엔진이 모르면 null.
 */
export function lookProgressShown(engine, body, character) {
  const lp = typeof engine?.lookProgress === 'function' ? engine.lookProgress(body) : null;
  const shown = Number.isInteger(character?.stage) ? character.stage : null;
  if (!lp || !character?.lookFloor || shown === null || shown <= lp.stage) return lp;
  const thresholds = engine.STAGE_THRESHOLDS ?? [];
  const next = thresholds[shown - 1] ?? null;
  const from = shown <= 1 ? 0 : thresholds[Math.min(shown, thresholds.length + 1) - 2] ?? 0;
  const average = Math.max(Number(lp.average) || 0, from);
  const fraction = next === null ? 1 : Math.min(1, Math.max(0, (average - from) / (next - from)));
  const tenth = n => Math.round(n * 10) / 10;
  return { ...lp, stage: shown, resting: false, rate: 1, average: tenth(average), next, toNext: next === null ? 0 : tenth(Math.max(0, next - average)), fraction };
}

const masteryAverage = body => {
  const m = body?.mastery;
  return m ? KEYS.reduce((sum, key) => sum + (Number(m[key]) || 0), 0) / KEYS.length : 0;
};

/**
 * "다음 모습까지"(2026-12-09): 보이는 단계 기준으로 다음 모습까지 남은 몫과 어림 횟수.
 * runs = 이번 달리기만큼 더 달리면 약 몇 번이면 닿는가(엔진 runsToNextLook, 되찾는 중이면 3배). 모르면 null.
 * 엔진이 lookProgress를 모르면(옛 엔진·임시 계산) stageProgress로 셈한다.
 * @returns {{ stage, next: number|null, toNext, fraction, resting, rate, runs: number|null }}
 */
export function lookNext(engine, before, after) {
  const p = typeof engine?.lookProgress === 'function' ? engine.lookProgress(after)
    : (() => { const s = engine.stageProgress(after); return { stage: s.stage, toNext: s.toNext, next: s.next, resting: false, rate: 1, fraction: s.next === null ? 1 : 0 }; })();
  // 엔진 3.0: 성장 곡선대로 센 어림(runsToNextLook). 없으면 이번 달리기 증가분으로 나눈다(곡선 앞쪽이라 조금 적게 나온다).
  const gain = (masteryAverage(after) - masteryAverage(before)) * (p.rate || 1);
  const runs = p.next === null ? null
    : typeof engine?.runsToNextLook === 'function' ? engine.runsToNextLook(before, after)
      : !(gain > 1e-6) ? null : Math.max(1, Math.ceil(p.toNext / gain));
  return { stage: p.stage, next: p.next === null ? null : p.stage + 1, toNext: p.toNext, fraction: p.fraction ?? 0, resting: !!p.resting, rate: p.rate || 1, runs };
}

/** 화면용 기록과 따로 저장한 성장 입력을 함께 읽는다. */
export { runHistoryForGrowth };

/** 성장에 반영한 기록(applied)으로 몸을 처음부터 다시 만든다. 기록이 없으면 시작 몫만 든 몸. */
export function rebuildFromRuns(engine, runs, profile, now = new Date()) {
  const { records, options } = rebuildInputs(engine, runs, profile, now);
  return cleanBody(engine.rebuildBody(records, options));
}

/** 엔진 rebuildBody에 넘길 기록과 설정(시계까지 정한 것). rebuildFromRuns와 "다시 셀 필요가 있나" 판단이 같이 쓴다. */
export function rebuildInputs(engine, runs, profile, now = new Date()) {
  const { runs: records, options } = growthInputs(engineRuns(runs), engineOptions(profile, now));
  // 날짜만 받은 경우 엔진은 한국 시간으로 그날 끝까지 센다.
  const dateOnly = /^\d{4}-\d\d-\d\d$/.test(options.now);
  const cutoff = Date.parse(dateOnly ? options.now + 'T23:59:59.999+09:00' : options.now);
  let latestEnd = cutoff, latestDay = '';
  for (const run of records) {
    if (growthCategory(run) !== 'applied' || !Number.isFinite(run.durationSec) || run.durationSec <= 0) continue;
    if (Number.isFinite(run.runCadenceShare) && run.runCadenceShare < engine.RUN_CADENCE_MIN_SHARE) continue;
    const start = Date.parse(run.startedAt);
    const end = Math.ceil(start + run.durationSec * 1000);
    if (!Number.isFinite(end)) continue;
    if (end > latestEnd) latestEnd = end;
    const day = recordDay(run);
    if (day && day > latestDay) latestDay = day;
  }
  const lastDay = kstDay(new Date(latestEnd - 1));
  const clock = lastDay && latestDay > lastDay ? latestDay
    : latestEnd > cutoff ? new Date(latestEnd).toISOString() : options.now;
  return { records, options: { ...options, now: clock } };
}

// 몸 다시 세기 지문의 열쇠(2026-12-12 core/engine-memo.js에서 옮김. 엔진이 날마다 센 값을 쌓아 두게 되어(2026-12-13) 엔진 기억 층은 걷어 냈다)
//  - 기록 열쇠: 기록 전체를 글로 바꾸되 달린 길(route)은 점 개수·처음·끝 점으로 줄인다(저장한 길은 바뀌지 않는다).
//  - 시각: 모든 기록이 지금보다 앞서 끝났으면 엔진 결과는 "그날"에만 달려 있으므로(엔진 calculationDays) 날짜로 줄인다.
const KST_MIN = 540;
const routeSig = route => { const a = route[0], b = route.at(-1); return `route:${route.length}:${a?.t}:${a?.lat}:${a?.lon}:${b?.t}:${b?.lat}:${b?.lon}`; };
/** 기록 목록의 열쇠(달린 길은 줄여서) */
export const runsKey = runs => JSON.stringify(runs, (key, value) => (key === 'route' && Array.isArray(value) ? routeSig(value) : value));

/** 설정의 열쇠: now는 모든 기록이 앞서 끝났으면 그 지역 날짜로 줄인다 */
export function optionsKey(runs, options) {
  if (!options || typeof options !== 'object') return JSON.stringify(options ?? null);
  const { now, ...rest } = options;
  let nowKey = now;
  const time = typeof now === 'string' && now.length > 10 ? Date.parse(now) : NaN;
  if (Number.isFinite(time)) {
    let lastEnd = -Infinity;
    for (const run of Array.isArray(runs) ? runs : []) {
      const end = Date.parse(run?.startedAt) + (Number(run?.durationSec) || 0) * 1000;
      if (Number.isFinite(end) && end > lastEnd) lastEnd = end;
    }
    const offset = (Number.isFinite(options.utcOffsetMinutes) ? options.utcOffsetMinutes : KST_MIN) * 60000;
    // 자정 바로 그 순간은 엔진이 앞날로 센다(lastDay = 지금 - 1ms)라서 열쇠도 그렇게
    if (time > lastEnd) nowKey = 'day:' + new Date(time - 1 + offset).toISOString().slice(0, 10) + ':' + new Date(time + offset).toISOString().slice(0, 10);
  }
  return JSON.stringify(rest) + '|' + nowKey;
}

// 짧은 지문(FNV-1a 32비트 + 길이): 몸을 마지막으로 다시 센 입력을 store 'app'.bodyKey에 남길 때 쓴다
export function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0') + ':' + text.length.toString(36);
}

/**
 * 앱을 열 때 "몸을 다시 셀 필요가 있나"를 가리는 지문(2026-12-12 3달째 이후: 기록이 쌓이면 앱을 열 때마다 몇 초씩 걸렸다).
 * 엔진 판 + 엔진에 넘길 기록·설정(시계는 모든 기록이 앞서 끝났으면 날짜로 줄인다, 위 optionsKey) + 지금 저장된 몸.
 * 몸이 다른 곳(반영·처음 설정·백업)에서 바뀌면 몸 지문이 달라져 다시 센다. 가입 전 기록 바로잡기(markPastRuns)를 먼저 한 뒤에 부른다.
 */
export function bodyInputKey(store, engine, now = new Date()) {
  const { records, options } = rebuildInputs(engine, runHistoryForGrowth(store), store.get('profile'), now);
  return `${fingerprint(`${engine.VERSION ?? ''}|${runsKey(records)}|${optionsKey(records, options)}`)}#${fingerprint(JSON.stringify(store.get('body') ?? null))}`;
}

/** 앱을 열거나 백업을 불러올 때 반영한 기록으로 몸과 단계를 다시 계산한다. */
export function rebuildStoredBody(store, engine, now = new Date()) {
  if (!store.get('app')?.onboarded) return;
  markPastRuns(store); // 가입 전 기록이 성장에 들어가 있던 자료를 바로잡는다(이미 준 땀방울·선물은 그대로)
  const before = store.get('body');
  const runs = runHistoryForGrowth(store);
  const body = keepAcrossRules(store, engine, rebuildFromRuns(engine, runs, store.get('profile'), now));
  store.set('body', body);
  const character = store.get('character');
  if (character) {
    // 판이 바뀌어 다시 센 단계가 낮아지면 업데이트 전 단계를 바닥으로 지킨다(stageWithUpdateFloor)
    const { character: ch, stage } = stageWithUpdateFloor(engine, body, character, { runs, profile: store.get('profile'), before, now });
    if (ch !== character || character.stage !== stage) store.set('character', { ...ch, stage });
  }
}
