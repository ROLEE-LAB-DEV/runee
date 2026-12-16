import { voice } from '../../copy/voice.js';
import { kstMonday, recordClock } from '../../core/kst.js';
import { countedDayFor } from '../../core/run-days.js';
import { isSampleRun } from '../../core/run-eligibility.js';

export function formatShareDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '–';
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const twoDigits = value => String(value).padStart(2, '0');
  if (minutes < 60) return `${minutes}분 ${twoDigits(total % 60)}초`;
  return `${Math.floor(minutes / 60)}시간 ${twoDigits(minutes % 60)}분`;
}

export function stepForProgress(kind, p) {
  const progress = typeof p === 'number' ? p : p?.value ?? 0;
  if (p?.stage === 'finish' || (kind === 'png' ? progress >= 1 : progress >= 0.9 && p?.stage !== 'frames')) {
    return '저장할 준비 중';
  }
  if (kind !== 'png' && progress > 0) return '캐릭터가 출발했어요';
  return '오늘 길을 그리는 중';
}

export function shareCopy(distanceM, title) {
  if (title !== undefined) return title ? { title, text: title } : {};
  const km = Number.isFinite(distanceM) ? Math.max(0, distanceM) / 1000 : 0;
  const text = voice('shareCaption', km.toFixed(1));
  return { title: text, text };
}

export function timeOfDay(startedAt, template, utcOffsetMinutes) {
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:/.test(startedAt)) return '';
  const hour = recordClock(startedAt, utcOffsetMinutes).getUTCHours();
  if (!Number.isFinite(hour)) return '';
  if (hour >= 5 && hour < (template === 'passing' ? 9 : 11)) return '아침';
  if (hour >= 5 && hour < 17) return '낮';
  if (hour >= 17 && hour < (template === 'passing' ? 20 : 21)) return '저녁';
  return '밤';
}

export function roundedRadius(radiusM) {
  return Number.isFinite(radiusM) ? Math.round(radiusM) : null;
}

export function privacySummary(route, { hideEnds, hideNames }) {
  const meters = roundedRadius(route?.radiusM);
  let summary;
  if (route?.hideAll || route?.allHidden) summary = '길 전체를 가렸어요';
  else if (!route?.pts?.length) return '';
  else if (!hideEnds || !route.hiddenM || meters === null) summary = '출발·도착이 보여요';
  else {
    // 가린 길의 합계가 아니라, 출발·도착에서 실제로 가린 반경(큰 쪽)을 말한다.
    summary = `출발·도착 근처 ${meters}m${hideNames ? '와 장소 이름을' : '를'} 가렸어요`;
  }
  return `${summary} · 바꾸기 ›`;
}

export function previewPixels(width, height, dpr = 1, dragging = false) {
  const scale = Math.min(dragging ? 1 : dpr || 1, 3, 1920 / Math.max(width, height));
  return [width, height].map(length => Math.max(1, Math.round(length * scale)));
}

// 저장·공유를 눌러도 되는가: 내 러너 그림이 준비됐고, 지도 자료를 기다리는 중이 아니고, 만드는 중·보내는 중이 아닐 때만.
// 지도를 기다리지 않으면 지도 배경 없이 길만 있는 그림이 저장된다(2026-11-19 본기지 검수).
export function exportReady({ spriteReady, mapPending, job, sharing }) {
  return Boolean(spriteReady) && !mapPending && !job && !sharing;
}

/**
 * 이 달리기가 그 주(월~일, 기록 날짜)에서 몇 번째 달린 날인지. 같은 날 여러 번은 하루로 센다.
 * 가입 전 기록과 견본은 세지 않는다.
 * 모르면 null. 안 달린 날은 세지 않으므로 "며칠 못 달렸다"로 읽히지 않는다.
 */
export function weekNth(runs, run) {
  if (run?.past || isSampleRun(run)) return null;
  const dayOf = countedDayFor((runs ?? []).filter(r => !isSampleRun(r)));
  const mine = dayOf(run);
  if (!mine) return null;
  const week = kstMonday(mine);
  const days = new Set([mine]);
  for (const item of runs ?? []) {
    if (item?.past || item?.deleted || isSampleRun(item)) continue;
    const day = dayOf(item);
    if (day && day >= week && day <= mine) days.add(day);
  }
  return days.size;
}
