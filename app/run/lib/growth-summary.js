// 성장 결과 장면에 쓰는 요약(달리기 탭·홈이 같은 것을 쓴다, 2026-12-12 결과 화면 하나로).
// 예전에는 run/index.js 안에 있었다. 홈이 지도·인증 모듈 전체를 불러오지 않도록 따로 뺐다(run/index.js가 그대로 다시 내보낸다).
import { STATS, timeRewardLine } from '../../core/labels.js';
import { collectionLine } from '../../core/medals.js';
import { kstDay, recordDay } from '../../core/kst.js';
import { isPastRun } from '../../core/run-eligibility.js';
import { GROWTH, LIMITS } from '../../copy/ko.js';
import { josa } from '../../copy/josa.js';
import { reasonText } from '../../copy/engine-text.js';
import { formatKm } from './geo.js';
import { growthFeedback } from './notices.js';
import { describeDistance, runExclusionLine } from './run-descriptions.js';

export function growthCapMessage(capped = {}) {
  if (capped.manual) return LIMITS.manual;
  if (capped.week) return LIMITS.week;
  if (capped.dayCap ?? (capped.day || capped.daily)) return LIMITS.day;
  return '';
}

export function runDistanceLine(run, distanceM = run.distanceM) {
  const comparison = describeDistance(distanceM);
  const day = recordDay(run);
  const today = !day || day === kstDay(new Date()) ? '오늘 ' : '';   // 지난 날 기록에 "오늘"을 쓰지 않는다(2026-12-11)
  return comparison && `${today}${formatKm(distanceM).replace(/\.?0+$/, '')}km는 ${josa(comparison, '이에요/예요')}`;
}

export function growthSummary(result, {
  stats = STATS, bodyChangeVisible = true, preview, settings, run, recordSaved, useRunExclusion = true, joinedAt,
} = {}) {
  if (isPastRun(run) || result.capped?.past) return { baselineOnly: true };
  const gains = Object.entries(result.gains ?? {})
    .filter(([stat, gain]) => stats[stat] && Number.isFinite(gain) && gain > 0)
    .map(([stat, gain]) => ({ stat, label: stats[stat].name, value: `+${gain.toFixed(1)}` }));
  const feedback = growthFeedback(result, preview, settings, joinedAt);   // joinedAt: 첫 2주에는 평소보다 많이·주간 한도 알림을 조용한 한 줄로(2026-12-11)
  const exclusionLine = useRunExclusion && runExclusionLine(run, result, preview, recordSaved);
  const reasons = (result.reasons ?? [])
    .filter(reason => !feedback.hasCap || reason?.code !== 'day-cap')
    .filter(reason => !exclusionLine || reason?.code !== 'check-record')
    .map(reason => typeof reason === 'string' ? reason : reasonText(reason)).filter(Boolean);
  const stage = bodyChangeVisible && result.stageUp?.to
    ? (result.stageUp.back ? GROWTH.stageBackCheer(result.stageUp.to) : GROWTH.stageUpCheer(result.stageUp.to)) : '';
  return { gains, reasons, ...feedback,
    notices: exclusionLine ? feedback.notices.filter(notice => notice.code !== 'check-record') : feedback.notices,
    capMessage: feedback.hasCap ? '' : growthCapMessage(result.capped ?? {}),
    distanceLine: run ? runDistanceLine(run) : null, exclusionLine: exclusionLine || null,
    collectionLine: result.collection?.length ? collectionLine(result.collection) : null,
    bondLine: result.bondUp ? `${josa(result.bondUp.name, '과/와')} 친해졌어요 · ${result.bondUp.to.label}` : null,
    timeLine: run && Number.isFinite(run.durationSec) ? timeRewardLine({ durationSec: run.durationSec, sweat: result.sweat, gains: Object.fromEntries(Object.entries(result.gains ?? {}).filter(([stat]) => stats[stat])) }) : null,
    stage, sweat: result.sweat ?? 0 };
}
