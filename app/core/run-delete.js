import { RUN_DELETE } from '../copy/run-delete.js';
import { fileRunKeys } from '../run/lib/geo.js';
import { preserveCompletedWeek } from './goals.js';
import { hasGrowthGain, isSampleRun, isVisibleRun, mergedParts } from './run-eligibility.js';
import { growthReplayOf } from './run-growth-replay.js';
import { transact } from './run-merge.js';
import { startedBeforeJoin } from './past-runs.js';
import { make as makeWallet } from './wallet.js';

/** 기록 본문과 딸린 자료를 한 번에 지운다. 재가져오기와 성장 계산에 필요한 값은 따로 둔다. */
export function deleteRun(store, id, now = new Date()) {
  return transact(store, draft => {
    const runs = draft.get('runs') ?? [];
    const run = runs.find(entry => entry?.id === id && isVisibleRun(entry));
    if (!run) return false;
    const merged = draft.get('mergedRuns') ?? [];
    const ids = new Set([id, ...mergedParts(run).map(entry => entry.id)]);
    // 여러 번 합친 예전 기록도 이전 원본 id로 다시 들어오지 않게 한다.
    for (const { id: original, into } of merged.toReversed()) if (ids.has(into)) ids.add(original);
    const sample = isSampleRun(run);
    const past = run.past === true || startedBeforeJoin(run, draft.get('profile')?.joinedAt);
    const keepGrowth = run.applied && !past && run.source !== 'manual' && run.recordingMethod !== 'manual';
    const history = draft.get('history') ?? [];
    if (!sample) {
      const aliases = [...new Set([...ids, ...fileRunKeys(run)])].filter(key => key && key !== id);
      const marker = { id, deleted: true, deletedAt: now.toISOString(), ...(aliases.length && { aliases }) };
      if (past && Number.isFinite(run.durationSec)) Object.assign(marker, growthReplayOf(run, true));
      if (keepGrowth) Object.assign(marker, growthReplayOf(run), {
        source: run.source,
        ...(run.appliedAt && { appliedAt: run.appliedAt }),
        // 성장량은 지우되 첫 기록 알림에 필요한 인정 여부만 남긴다.
        ...(history.some(row => ids.has(row.runId) && hasGrowthGain(row)) && { credited: true }),
        hadRoute: run.route?.length >= 2,
        ...(Number.isFinite(run.elapsedSec) && { elapsedSec: run.elapsedSec }),
      });
      draft.set('deletedRuns', [...(draft.get('deletedRuns') ?? []), marker]);
    }

    const remaining = runs.filter(entry => !ids.has(entry?.id));
    preserveCompletedWeek(draft, run, runs, remaining);
    draft.set('runs', remaining);
    if (run.applied || history.some(entry => ids.has(entry.runId))) makeWallet(draft).rememberRunRewards([...ids]);
    if (history.some(entry => ids.has(entry.runId))) {
      // 외형이 처음 열린 날짜는 남기고, 개별 달리기의 거리와 성장 내역은 걷어 낸다.
      draft.set('history', history.flatMap(entry => !ids.has(entry.runId) ? [entry]
        : entry.stageUp ? [{ at: entry.at, stageUp: entry.stageUp }] : []));
    }
    for (const key of ['certs', 'cards', 'mergedRuns']) {
      const list = draft.get(key) ?? [];
      const kept = list.filter(entry => !ids.has(entry.runId ?? entry.id));
      if (kept.length !== list.length) draft.set(key, kept);
    }
    const withoutRun = value => Object.fromEntries(Object.entries(value).filter(([key]) => !ids.has(key)));
    const looks = draft.get('runLooks');
    if (looks && [...ids].some(key => Object.hasOwn(looks, key))) draft.set('runLooks', withoutRun(looks));
    const scenes = draft.get('scenes');
    if (scenes?.byRun && [...ids].some(key => Object.hasOwn(scenes.byRun, key))) {
      draft.set('scenes', { ...scenes, byRun: withoutRun(scenes.byRun) });
    }
    const app = draft.get('app');
    const clearLastRun = ids.has(app?.lastRun?.runId);
    const clearLastNotice = ids.has(app?.lastNotice?.runId) ||
      (clearLastRun && app.lastNotice?.runId == null && app.lastNotice?.at === app.lastRun.at);
    if (clearLastRun || clearLastNotice) {
      if (clearLastRun) delete app.lastRun;
      if (clearLastNotice) delete app.lastNotice;
      draft.set('app', app);
    }
    return true;
  });
}

export function confirmRunDeletion(ctx, id, afterDelete) {
  const { sheet, h } = ctx.ui;
  const lines = [RUN_DELETE.remove, RUN_DELETE.keepFiles, RUN_DELETE.keepRewards, RUN_DELETE.irreversible];
  const close = sheet({
    title: RUN_DELETE.title,
    body: lines.map(line => h('p', {}, line)),
    actions: [
      { label: RUN_DELETE.cancel, cls: 'primary' },
      { label: RUN_DELETE.confirm, cls: 'danger', onclick: () => {
        try { deleteRun(ctx.store, id); }
        catch { ctx.toast(RUN_DELETE.failed); return false; }
        close();
        afterDelete();
        ctx.toast(RUN_DELETE.done);
        return false;
      } },
    ],
  });
  return close;
}
