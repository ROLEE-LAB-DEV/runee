import { voice } from '../../copy/voice.js';
export function stepForProgress(kind, p) {
  const progress = typeof p === 'number' ? p : p?.value ?? 0;
  if (p?.stage === 'finish' || (kind === 'png' ? progress >= 1 : progress >= 0.9 && p?.stage !== 'frames')) {
    return '저장할 준비 중';
  }
  if (kind !== 'png' && progress > 0) return '캐릭터가 출발했어요';
  return '오늘 길을 그리는 중';
}

export function shareCopy(distanceM) {
  const km = Number.isFinite(distanceM) ? Math.max(0, distanceM) / 1000 : 0;
  const text = voice('shareCaption', km.toFixed(1));
  return { title: text, text };
}

export function timeOfDay(startedAt) {
  if (!Number.isFinite(Date.parse(startedAt))) return '';
  // Keep the clock in the record's original offset, regardless of the viewing device.
  const clock = /^\d{4}-\d{2}-\d{2}[T ](\d{2}):/.exec(startedAt);
  if (!clock) return '';
  const hour = Number(clock[1]);
  if (hour >= 5 && hour < 11) return '아침';
  if (hour >= 11 && hour < 17) return '낮';
  if (hour >= 17 && hour < 21) return '저녁';
  return '밤';
}

export function privacySummary(route, { hideEnds, hideNames }) {
  let summary;
  if (route?.hideAll || route?.allHidden) summary = '길 전체를 가렸어요';
  else if (!route?.pts?.length) return '';
  else if (!hideEnds || !route.hiddenM) summary = '출발·도착이 보여요';
  else {
    // 가린 길의 합계가 아니라, 출발·도착에서 실제로 가린 반경(큰 쪽)을 말한다.
    const meters = Math.ceil((route.radiusM ?? route.hiddenM) / 10) * 10;
    summary = `출발·도착 근처 ${meters}m${hideNames ? '와 동네 이름을' : '를'} 가렸어요`;
  }
  return `${summary} · 바꾸기 ›`;
}

// 저장·공유를 눌러도 되는가: 내 러너 그림이 준비됐고, 지도 자료를 기다리는 중이 아니고, 만드는 중·보내는 중이 아닐 때만.
// 지도를 기다리지 않으면 지도 배경 없이 길만 있는 그림이 저장된다(2026-11-19 본기지 검수).
export function exportReady({ spriteReady, mapPending, job, sharing }) {
  return Boolean(spriteReady) && !mapPending && !job && !sharing;
}
