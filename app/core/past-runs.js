// 가입 전 기록("예전 기록") 다루기 (2026-11-22 사용자 결정, briefs/설계-지난기록-기준으로만.md).
// 성장은 가입한 날부터 달린 기록으로 쌓는다. 그 전날까지 시작한 달리기는
//   - 성장·땀방울·완주 선물·배지·메달·목표·펫 만남·도장에 넣지 않고(applied가 되지 않는다)
//   - "내 평소 달리기"(강도와 알림의 기준)로만 쓴다: 계산 모듈에는 반영한 기록과 함께 넘긴다(run-eligibility.js의 engineRuns).
// 기록에는 `past: true`를 붙여 둔다. 판정 기준은 store 'profile'.joinedAt 하나다.

import { growthCategory } from './run-eligibility.js';
import { kstDay, recordDay } from './kst.js';
import { replayGrowthRun, runHistoryForGrowth } from './run-growth-replay.js';
import { transact } from './run-merge.js';
import { make as makeWallet } from './wallet.js';

/** 가입한 한국 날짜의 0시를 ISO 시각으로 돌려준다. */
export function joinDayStart(joinedAt) {
  const day = kstDay(joinedAt);
  return day ? new Date(day + 'T00:00:00+09:00').toISOString() : null;
}

function beforeDay(run, day) {
  const start = recordDay(run);
  return start !== null && start < day;
}

/** 시작 때 기록에 남은 날짜를 가입한 한국 날짜와 맞춰 본다. */
export function startedBeforeJoin(run, joinedAt) {
  const day = kstDay(joinDayStart(joinedAt));
  return day !== null && beforeDay(run, day);
}

/**
 * 저장된 기록을 가입 날짜에 맞춘다. 가입 전 기록은 past로 표시하고 반영 표시·대기 표시·변화 기록을 걷어 낸다.
 * 가입한 날부터의 기록에는 past를 떼어, 아직 반영하지 않았다면 반영을 기다리게 한다.
 * 이미 받은 땀방울·선물은 되돌리지 않는다. 바뀐 기록 수를 돌려준다. store는 store 또는 transaction의 draft.
 */
export function markPastRuns(store) {
  const day = kstDay(joinDayStart(store.get('profile')?.joinedAt));
  const runs = store.get('runs', []) || [];
  if (!day || !Array.isArray(runs) || !runs.length) return 0;
  const gone = new Set(), rewarded = [];
  let changed = 0;
  const next = runs.map(run => {
    if (!run) return run;
    const past = beforeDay(run, day);
    if (past === (run.past === true) && !(past && (run.applied || run.pending))) return run;
    changed++;
    const { past: _past, applied, pending, ...rest } = run;
    if (!past) return { ...rest, ...(applied ? { applied } : {}), ...(pending ? { pending } : {}) };
    gone.add(run.id);
    if (applied) rewarded.push(run.id);
    return { ...rest, past: true };
  });
  if (!changed) return 0;
  transact(store, draft => {
    if (gone.size) {
      const history = draft.get('history', []) || [];
      const kept = history.filter(entry => !gone.has(entry?.runId));
      if (kept.length !== history.length) {
        rewarded.push(...history.filter(entry => gone.has(entry?.runId)).map(entry => entry.runId));
        draft.set('history', kept);
      }
      if (rewarded.length) makeWallet(draft).rememberRunRewards(rewarded);
    }
    draft.set('runs', next);
  });
  return changed;
}

/** 가져온 기록 요약에 쓸 "평소 달리기"(계산 모듈의 baselineFrom). 가입 전이면 지금을 기준으로 본다. 없으면 null */
export function baselineOf(store, engine, now = new Date()) {
  if (!engine?.baselineFrom) return null;
  const boundary = joinDayStart(store.get('profile')?.joinedAt ?? now);
  if (!boundary) return null;
  const day = kstDay(boundary);
  const settings = store.get('settings');
  const runs = runHistoryForGrowth(store).filter(run => beforeDay(run, day) && growthCategory(run, settings) !== 'short').map(replayGrowthRun);
  // 기록의 날짜가 가입일 전이라면 한국 시각으로 자정을 넘긴 기록도 요약에 넣는다.
  const before = new Date(runs.reduce((time, run) => Math.max(time, Date.parse(run.startedAt) + 1), Date.parse(boundary))).toISOString();
  try { return engine.baselineFrom(runs, { before }); }
  catch { return null; }
}
