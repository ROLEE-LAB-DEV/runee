const DAY_MS = 86_400_000;
const KOREA_OFFSET_MS = 9 * 3_600_000;
/** 하루와 주의 경계를 정하는 시간대(UTC와의 차이, 분)의 기본값: 한국 시간. */
export const DEFAULT_UTC_OFFSET_MINUTES = 540;

/** 분으로 받은 시간대를 밀리초로. 없으면 한국 시간. @param {number} [minutes] */
export function offsetMs(minutes) {
  if (minutes === undefined || minutes === null) return KOREA_OFFSET_MS;
  if (!Number.isInteger(minutes) || minutes < -720 || minutes > 840) throw new RangeError('Invalid UTC offset');
  return minutes * 60_000;
}
const ISO_TIMESTAMP = /^(\d{4}-\d\d-\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i;
const ISO_DAY = /^\d{4}-\d\d-\d\d$/;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** 날짜만 주면 그 시간대의 자정이다. @param {string} iso @param {boolean} [allowDateOnly] @param {number} [offset] 밀리초 */
export function timestamp(iso, allowDateOnly = false, offset = KOREA_OFFSET_MS) {
  if (typeof iso !== 'string') throw new RangeError('Expected an ISO date');
  const dateOnly = allowDateOnly && ISO_DAY.test(iso);
  if (!dateOnly && !ISO_TIMESTAMP.test(iso)) throw new RangeError('Expected an ISO date with offset');
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (month < 1 || month > 12 || day < 1 || day > MONTH_DAYS[month - 1] + Number(month === 2 && leap)) {
    throw new RangeError('Invalid ISO date');
  }
  const time = dateOnly ? Date.parse(iso + 'T00:00:00Z') - offset : Date.parse(iso);
  if (!Number.isFinite(time)) throw new RangeError('Invalid ISO time');
  return time;
}

/** 그 시간대의 날짜 번호. @param {number} ms @param {number} [offset] 밀리초 */
export const localDay = (ms, offset = KOREA_OFFSET_MS) => Math.floor((ms + offset) / DAY_MS);
/** @param {number} ms */
export const koreaDay = (ms) => localDay(ms);
/** @param {number} day */
export const dateLabel = (day) => new Date(day * DAY_MS).toISOString().split('T')[0];
/** 그 시간대에서 그날이 시작하는 시각(UTC ISO). @param {number} day @param {number} [offset] 밀리초 */
export const localMidnight = (day, offset = KOREA_OFFSET_MS) => new Date(day * DAY_MS - offset).toISOString();
/** @param {number} day */
export const koreaMidnight = (day) => localMidnight(day);
/** @param {number} day */
export const monday = (day) => day - ((day + 3) % 7 + 7) % 7;

/**
 * 가입한 시각(처음 설정을 마친 시각). 그 앞에 시작한 달리기는 성장에 넣지 않고 내 기준으로만 쓴다(2026-11-22 사용자 결정).
 * 없으면 모든 기록이 성장에 들어간다(2.8과 같다). @param {{profile?: {joinedAt?: string}}} [options] @returns {number} 밀리초
 */
export function joinedOf(options) {
  const joined = options?.profile?.joinedAt;
  return joined === undefined || joined === null ? -Infinity : timestamp(joined);
}

/** @param {string | undefined} now @param {number} [fallback] @param {number} [offset] 밀리초 */
export function calculationDays(now, fallback, offset) {
  const time = now === undefined ? fallback : timestamp(now, true, offset);
  if (time === undefined) return { asOf: null, lastDay: null, cutoff: Infinity };
  const asOf = localDay(time, offset);
  // 자정에는 새날의 쉼이나 훈련이 아직 반영되지 않았다.
  const dateOnly = now?.length === 10;
  const lastDay = dateOnly ? asOf : localDay(Math.ceil(time) - 1, offset);
  return { asOf, lastDay, cutoff: dateOnly ? time + DAY_MS - 1 : time };
}
