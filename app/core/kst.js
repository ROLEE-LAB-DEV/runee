// 기록에 저장된 시간대를 우선하며, 시간대가 없는 기록과 기존 한국 시간 달력에는 UTC+9를 쓴다.
const KST_MS = 9 * 3600000;
const DAY = 86400000;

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

/** ISO 시각(또는 Date) → 한국 날짜 'YYYY-MM-DD'. 읽을 수 없으면 null. */
export function kstDay(at) {
  const t = at instanceof Date ? at.getTime() : Date.parse(at);
  return Number.isFinite(t) ? new Date(t + KST_MS).toISOString().slice(0, 10) : null;
}
/** 'YYYY-MM-DD' → 요일(0 일 ~ 6 토) */
export const kstWeekday = key => new Date(key + 'T00:00:00Z').getUTCDay();
/** 'YYYY-MM-DD' → 그 주 월요일 'YYYY-MM-DD' */
export function kstMonday(key) {
  return new Date(Date.parse(key + 'T00:00:00Z') - ((kstWeekday(key) + 6) % 7) * DAY).toISOString().slice(0, 10);
}
