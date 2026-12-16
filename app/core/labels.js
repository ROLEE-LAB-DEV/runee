// 화면에 보이는 이름 모음. 이름과 문장은 app/copy/(terms.js·ko.js)에 있고, 이 파일은 다른 방이 부르던 이름 그대로 다시 내보낸다.
export const STAT_KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];

// 능력치 막대의 끝(모든 화면이 같은 기준을 쓴다). 시작값 10이면 막대의 25%쯤 찬다.
export const STAT_BAR_MAX = 40;

export { STATS, BODY_TYPES, STAGES, SLOTS, GRADES, ROUTES, LEAGUE_NAMES } from '../copy/terms.js';
import { SUMMIT, LEAGUE_NAMES as LEAGUES } from '../copy/terms.js';
import { countedDayFor } from './run-days.js';
import { REST, GROWTH } from '../copy/ko.js';

// 성장 5단계. 줄지 않는 "쌓은 기본기 평균"이 아래 값을 넘으면 오른다(계산용).
export { THRESHOLDS as STAGE_THRESHOLDS } from './stage9.js';   // 외형 9단계 문턱(엔진 3.0과 같은 값)
export const GEAR_SLOTS = ['shoes', 'top', 'accessory'];
export const HISTORY_SLOTS = ['medal', 'tattoo', 'charm'];

export const won = n => n.toLocaleString('ko-KR') + '원';
export const km = m => (m / 1000).toFixed(1) + 'km';
export function dur(sec) {
  const m = Math.round(sec / 60);
  if (m >= 60) return Math.floor(m / 60) + '시간 ' + (m % 60 ? (m % 60) + '분' : '');
  return m + '분';
}
export function clock(sec) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
export function pace(sec, meters) {
  if (!meters) return '-';
  const p = Math.round(sec / (meters / 1000)); // 초를 먼저 반올림해야 5'60"이 아니라 6'00"이 된다
  return `${Math.floor(p / 60)}'${String(p % 60).padStart(2, '0')}"`;
}
export function dateKo(iso) {
  const d = new Date(iso);
  const w = '일월화수목금토'[d.getDay()];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${w})`;
}
export function isToday(iso) {
  const d = new Date(iso), n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

/** 이어 달리기(주 단위): 그 주(월~일)에 한 번이라도 달리면 이어진다. 이번 주에 아직 안 달렸어도 지난주까지 이어졌으면 끊지 않는다. */
export function weeksStreak(runs, now = new Date(), history = runs) {
  const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
  const weekOf = countedDayFor(history, undefined, r => monday(r.startedAt));
  const weeks = new Set((runs || []).filter(r => !r.deleted && r.source !== 'manual').map(weekOf));
  const WEEK = 7 * 86400000;
  let w = monday(now);
  if (!weeks.has(w)) w -= WEEK; // 이번 주는 아직 끝나지 않았다
  let n = 0;
  while (weeks.has(w)) { n++; w -= WEEK; }
  return n;
}

// ── 리그·쉼 문구(개발 5차 나, A4 6장·A5 2-2). 문구는 이 한 곳에서만 고친다. ──
// 리그 이름 8개(A4 3장 제안). 칸 번호는 리그 안에서 4 → 3 → 2 → 1로 올라간다. 68점 위는 "정상".
/** leagueOf/ladderAt가 돌려준 칸 정보 → "강변 리그 3" 같은 이름. */
export function leagueLabel(info) {
  if (!info) return '';
  if (info.summit) return `${SUMMIT} ${info.step ?? 1}`;
  return `${LEAGUES[Math.max(0, Math.min(LEAGUES.length - 1, (info.league ?? 1) - 1))]} 리그 ${info.step ?? 1}`;
}
export const REST_COPY = REST; // 문장은 copy/ko.js

/** 달린 시간이 보상에 들어간 것을 한 줄로: 엔진 결과(gains)·지갑(sweat)의 실제 값. 문장은 copy/ko.js GROWTH.timeReward. */
export function timeRewardLine({ durationSec, sweat, gains } = {}) {
  const minutes = Math.floor((Number(durationSec) || 0) / 60);   // 9분 59초를 "10분"으로 올려 말하면 10분 기준(첫 모습)과 어긋난다
  const growth = Object.values(gains ?? {}).reduce((sum, value) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
  return GROWTH.timeReward(minutes, Math.max(0, Number(sweat) || 0), growth.toFixed(1));
}
