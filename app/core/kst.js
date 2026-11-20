// 한국 시간(KST, UTC+9) 날짜 도우미. 배지·이정표의 도장 날과 주(월요일 시작)를 기기 시간대와 상관없이 한국 시간으로 센다(B3 4-1).
const KST_MS = 9 * 3600000;
const DAY = 86400000;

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
