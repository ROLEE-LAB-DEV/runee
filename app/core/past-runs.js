// 가입 전 기록("예전 기록") 다루기 (2026-11-22 사용자 결정, briefs/설계-지난기록-기준으로만.md).
// 성장은 가입한 뒤(처음 설정을 마친 뒤)에 달린 기록으로만 쌓는다. 가입 전에 시작한 달리기는
//   - 성장·땀방울·완주 선물·배지·메달·목표·펫 만남·도장에 넣지 않고(applied가 되지 않는다)
//   - "내 평소 달리기"(강도와 알림의 기준)로만 쓴다: 계산 모듈에는 반영한 기록과 함께 넘긴다(run-eligibility.js의 engineRuns).
// 기록에는 `past: true`를 붙여 둔다. 판정 기준은 store 'profile'.joinedAt 하나다.

const timeOf = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };

/** 이 기록이 가입 전에 시작했는가(가입 시각을 모르면 false) */
export function startedBeforeJoin(run, joinedAt) {
  const joined = timeOf(joinedAt), start = timeOf(run?.startedAt);
  return joined !== null && start !== null && start < joined;
}

/**
 * 저장된 기록을 가입 시각에 맞춘다. 가입 전 기록은 past로 표시하고 반영 표시·대기 표시·변화 기록을 걷어 낸다.
 * 가입 뒤 기록에 잘못 붙은 past는 뗀다(가입 시각이 바뀐 백업을 불러온 때).
 * 이미 받은 땀방울·선물은 되돌리지 않는다. 바뀐 기록 수를 돌려준다. store는 store 또는 transaction의 draft.
 */
export function markPastRuns(store) {
  const joinedAt = store.get('profile')?.joinedAt;
  const runs = store.get('runs', []) || [];
  if (!joinedAt || !Array.isArray(runs) || !runs.length) return 0;
  const gone = new Set();
  let changed = 0;
  const next = runs.map(run => {
    if (!run) return run;
    const past = startedBeforeJoin(run, joinedAt);
    if (past === (run.past === true) && !(past && (run.applied || run.pending))) return run;
    changed++;
    const { past: _past, applied, pending, ...rest } = run;
    if (!past) return { ...rest, ...(applied ? { applied } : {}), ...(pending ? { pending } : {}) };
    gone.add(run.id);
    return { ...rest, past: true };
  });
  if (!changed) return 0;
  store.set('runs', next);
  if (gone.size) {
    const history = store.get('history', []) || [];
    const kept = history.filter(entry => !gone.has(entry?.runId));
    if (kept.length !== history.length) store.set('history', kept);
  }
  return changed;
}

/** 가져온 기록 요약에 쓸 "평소 달리기"(계산 모듈의 baselineFrom). 가입 전이면 지금을 기준으로 본다. 없으면 null */
export function baselineOf(store, engine, now = new Date()) {
  if (!engine?.baselineFrom) return null;
  const before = store.get('profile')?.joinedAt || now.toISOString();
  try { return engine.baselineFrom((store.get('runs', []) || []).filter(Boolean), { before }); }
  catch { return null; }
}
