const DAY_MS = 86_400_000;
const KOREA_OFFSET_MS = 9 * 3_600_000;
const ISO_TIMESTAMP = /^(\d{4}-\d\d-\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i;
const ISO_DAY = /^\d{4}-\d\d-\d\d$/;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** @param {string} iso @param {boolean} [allowDateOnly] */
export function timestamp(iso, allowDateOnly = false) {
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
  const time = Date.parse(dateOnly ? iso + 'T00:00:00+09:00' : iso);
  if (!Number.isFinite(time)) throw new RangeError('Invalid ISO time');
  return time;
}

/** @param {number} ms */
export const koreaDay = (ms) => Math.floor((ms + KOREA_OFFSET_MS) / DAY_MS);
/** @param {number} day */
export const dateLabel = (day) => new Date(day * DAY_MS).toISOString().split('T')[0];
/** @param {number} day */
export const koreaMidnight = (day) => new Date(day * DAY_MS - KOREA_OFFSET_MS).toISOString();
/** @param {number} day */
export const monday = (day) => day - ((day + 3) % 7 + 7) % 7;
