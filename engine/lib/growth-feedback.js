import { GROWTH_SCALE, STAT_LABELS } from './constants.js';

export function growthNotices({ usual, noticeUsual, usualKnown, alertKnown = usualKnown, alertUsual = noticeUsual, habitLong = 0, firstRecord, welcomeBack, today, distance, longest,
  estimatedZ5, recentRaw, weeklyBaseline, mark, baseline, spike, speedLimit, battery }) {
  const notices = [];
  const add = (level, code, key, text, values) => notices.push({ level, code, key, text, values: { ...values, battery } });
  const saved = '달린 기록과 인증은 그대로 저장돼요.';
  const level2 = '오늘은 무리하지 마세요.';
  const level3 = '몸 상태를 살피며 쉬어 가도 괜찮아요.';
  if (spike) {
    add(1, 'check-record', 'check-record', '기록을 확인해 주세요. 속도가 너무 빠르게 잡혀 성장에 넣지 않았어요.',
      { speedMps: Math.min(spike, Number.MAX_VALUE), limitMps: speedLimit, usualSpeedMps: baseline });
    return notices;
  }

  const times = { usualMinutes: noticeUsual, todayMinutes: today, ratio: today / noticeUsual };
  // "평소보다 많이"·"평소 시간의 N배" 알림은 따로 둔 알림 기준(growth-curve.js alertBaseline)을 쓴다(2026-12-12).
  // 주마다 길게 뛰는 날이 습관이면(habitLong) 그보다 1.3배 넘게 길 때만 알린다.
  const alert = { usualMinutes: alertUsual, todayMinutes: today, ratio: today / alertUsual };
  const beyondHabit = today >= habitLong * 1.3;
  if (firstRecord) {
    add(1, 'first-record', 'first-record', '첫 기록을 저장했어요. 오늘 캐릭터 성장에 반영했어요.', {});
  }
  if (welcomeBack) {
    add(1, 'welcome-back', 'welcome-back', '오랜만의 달리기를 기록했어요. 오늘 캐릭터 성장에 반영했어요.', {});
  }
  if (today > usual * 1.5) {
    add(1, 'daily_time_soft', 'growth-enough', `오늘 성장은 충분히 쌓였어요. 이 뒤로는 조금씩만 더해져요. ${saved}`, times);
  }
  if (mark?.stat) {
    add(1, 'stat-cap', 'stat-cap', `오늘 ${STAT_LABELS[mark.stat]}에 더할 몫이 찼어요. ${saved}`, mark);
  } else if (mark) {
    add(1, 'day-cap', 'day-cap', `오늘은 여기까지 자랐어요. 내일 또 자랄 수 있어요. ${saved}`, mark);
  }
  if (alertKnown && beyondHabit && today >= Math.max(alertUsual * 2, 60)) {
    add(2, 'time_spike', 'over-usual', `평소보다 많이 달렸어요(평소 ${alertUsual.toFixed(0)}분 → 오늘 ${today.toFixed(0)}분). ${level2}`, alert);
  }
  if (longest > 0 && distance >= longest * 1.3) {
    add(2, 'distance_spike', 'distance-over',
      `평소보다 길게 달렸어요(최근 가장 길게 달린 날 ${(longest / 1000).toFixed(1)} km → 오늘 ${(distance / 1000).toFixed(1)} km). ${level2}`,
      { longestDistanceM: longest, todayDistanceM: distance, ratio: distance / longest });
  }
  if (estimatedZ5 >= 15) {
    add(2, 'estimated_z5', 'fast-for-long', `평소보다 빠르게 오래 달렸어요. ${level2}`, { fastMinutes: estimatedZ5 });
  }
  if (weeklyBaseline > 0 && recentRaw >= Math.max(300, weeklyBaseline * 1.5)) {
    const ratio = recentRaw / weeklyBaseline;
    add(3, 'weekly_load_spike', 'week-over',
      `최근 일주일 동안 평소 주간 부하의 ${ratio.toFixed(1)}배를 달렸어요. 이번 주 성장에는 주간 한도가 적용돼요. ${level3}`,
      { usualWeeklyLoad: weeklyBaseline, recentLoad: recentRaw, ratio });
  }
  if (alertKnown && beyondHabit && today >= alertUsual * 3) {
    add(3, 'daily_time_spike', 'day-over',
      `오늘은 평소 시간의 ${alert.ratio.toFixed(1)}배를 달렸어요. 이 뒤로는 성장이 조금씩만 더해져요. ${level3}`, alert);
  }
  return notices.sort((a, b) => b.level - a.level);
}

const CONTRIBUTIONS = [
  { code: 'early-cardio', text: '앞부분에서 심폐력이 자랐어요.' },
  { code: 'middle-tempo', text: '가운데 구간에서 지속력이 자랐어요.' },
  { code: 'endurance', text: '편하게 달린 구간에서 지구력이 올랐어요.' },
  { code: 'sprint', text: '빠르게 달린 구간에서 스퍼트가 자랐어요.' },
  { code: 'climb', text: '오르막에서 각력이 자랐어요.' },
];

export function growthReasons(caps, target, overlap, seconds) {
  if (!seconds) return [{ code: 'empty-duration', text: '기록 시간이 비어 있어 반영하지 않았어요' }];
  if (caps.manual) return [{ code: 'manual', text: '직접 입력한 기록은 성장에 쓰지 않아요.' }];
  if (caps.duplicate) return [overlap
    ? { code: 'overlap', text: '겹치는 기록 중 더 긴 달리기를 반영했어요.' }
    : { code: 'duplicate', text: '이미 들어 있는 달리기라 한 번만 반영했어요.' }];
  if (!target) return [{ code: 'outside-date', text: '이번 계산 날짜에 들어오는 달리기가 없어요.' }];
  if (target.notices[0]?.code === 'check-record') {
    return [{ code: 'check-record', text: target.notices[0].text }];
  }
  if (!target.raw) return [{ code: 'no-running-growth', text: '이번 기록에는 성장에 들어가는 달리기 구간이 없어요.' }];

  const ranked = CONTRIBUTIONS.map((reason, i) => ({ reason, amount: target.contributions[i] }));
  if (target.unordered) {
    ranked[0].reason = { code: 'cardio', text: '달린 강도에 따라 심폐력이 자랐어요.' };
    ranked[1].reason = { code: 'tempo', text: '달린 강도에 따라 지속력이 자랐어요.' };
  }
  if (target.enduranceAtBack) ranked[2].reason = { code: 'late-endurance', text: '뒷부분을 버텨서 지구력이 올랐어요.' };
  if (target.sprintAtBack) ranked[3].reason = { code: 'late-sprint', text: '뒷부분의 빠른 달리기로 스퍼트가 자랐어요.' };
  if (caps.day) ranked.push({ amount: (target.beforeSoft - target.afterSoft) * GROWTH_SCALE,
    reason: { code: 'daily-curve', text: '평소 시간을 넘긴 뒤로는 조금씩만 더해졌어요.' } });
  if (caps.dayCap) ranked.push({ amount: target.dayCut,
    reason: { code: 'day-cap', text: '하루 성장 한도에 닿았어요. 달리기 기록은 그대로 남아요.' } });
  if (caps.week) ranked.push({ amount: target.weekCut,
    reason: { code: 'week-cap', text: '이번 주 한도에 맞춰 달리기마다 같은 비율로 줄였어요.' } });
  const reasons = ranked.filter(({ amount }) => amount > 0).sort((a, b) => b.amount - a.amount)
    .slice(0, 3).map(({ reason }) => reason);
  return reasons.length ? reasons : [{ code: 'run', text: '달린 시간과 강도를 성장에 반영했어요.' }];
}
