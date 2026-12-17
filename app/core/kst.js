// 기록에 저장된 시간대를 우선하며, 시간대가 없는 기록과 기존 한국 시간 달력에는 UTC+9를 쓴다.
const KST_MS = 9 * 3600000;
const DAY = 86400000;

// 저장된 시각은 글자만 읽는다. 숫자나 객체를 날짜로 바꾸지 않는다.
export const storedTime = value => typeof value === 'string' ? Date.parse(value) : NaN;

/** 한국 날짜 키를 달력에서 days일 옮긴다. */
export const shiftDay = (key, days) => new Date(Date.parse(key + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);

export function recordClock(at, offsetMinutes) {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  const offset = Number.isInteger(offsetMinutes) && offsetMinutes >= -720 && offsetMinutes <= 840
    ? offsetMinutes * 60000 : KST_MS;
  return new Date(t + offset);
}

export function recordDay(record) {
  const date = recordClock(record?.startedAt, record?.utcOffsetMinutes);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

/** 기록에 적힌 현지 날짜의 달·일·요일을 표시한다. */
export function recordDateText(record, fallback = '날짜 알 수 없음') {
  const date = recordClock(record?.startedAt, record?.utcOffsetMinutes);
  if (!Number.isFinite(date.getTime())) return fallback;
  const weekday = '일월화수목금토'[date.getUTCDay()];
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${weekday})`;
}

/** 기록에 적힌 현지 시각을 "오후 7:32"처럼 표시한다. 읽을 수 없으면 빈 글. */
export function recordTimeText(record) {
  const date = recordClock(record?.startedAt, record?.utcOffsetMinutes);
  if (!Number.isFinite(date.getTime())) return '';
  const hour = date.getUTCHours();
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}

/** ISO 시각(또는 Date) → 한국 날짜 'YYYY-MM-DD'. 읽을 수 없으면 null. */
export function kstDay(at) {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isFinite(t) ? new Date(t + KST_MS).toISOString().slice(0, 10) : null;
}
/** 'YYYY-MM-DD' → 요일(0 일 ~ 6 토) */
export const kstWeekday = key => new Date(key + 'T00:00:00Z').getUTCDay();
// 목표·배지·펫이 같은 날짜를 반복해서 본다. 날짜 문자열만 제한된 수만큼 기억한다.
const mondays = new Map();
/** 'YYYY-MM-DD' → 그 주 월요일 'YYYY-MM-DD' */
export function kstMonday(key) {
  const known = mondays.get(key);
  if (known) return known;
  const time = Date.parse(key + 'T00:00:00Z');
  const monday = new Date(time - ((new Date(time).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
  if (typeof key === 'string') {
    if (mondays.size >= 4096) mondays.clear();
    mondays.set(key, monday);
  }
  return monday;
}
