// 헬스 커넥트 연결 카드 (폰 앱 안에서만 진짜로 동작, 웹에서는 "준비 중"). 처음 설정·오늘의 훈련·설정이 같이 쓴다.
// 문구는 design/D1-말투기준.md(해요체, 오류는 세 마디: 무엇이 안 됐나 → 기록은 그대로 → 할 수 있는 것 하나).
import * as native from './native.js';
import * as health from './health.js';
import { ensure } from './permissions.js';
import { importHealthRuns } from './health-import.js';
import { askBirth } from './birth-picker.js';
import { gate as ageGate } from './friends.js';
import { friends as AGE } from '../copy/friends.js';
import { healthCopy } from '../copy/health.js';

export const HEALTH_COPY = healthCopy(native.healthStoreName);

/** 평소 달리기 요약 한두 줄(기록 수에 따라) */
export function baselineText(baseline) {
  if (!baseline || !baseline.count) return HEALTH_COPY.baselineNone;
  if (!baseline.known) return HEALTH_COPY.baselineFew(baseline.count);
  return [HEALTH_COPY.baseline(baseline), baseline.stale && HEALTH_COPY.baselineOld].filter(Boolean).join(' ');
}

/** 가져온 결과를 알리는 글. 가입 전(처음 설정 중)에는 평소 달리기만, 가입 뒤에는 새로 들어온 기록도 */
export function resultText(result, onboarded) {
  const fresh = result.added - (result.past ?? 0);   // 가입한 뒤에 달린 새 기록
  const parts = [];
  // 아주 짧은 기록처럼 반영할 게 없으면 "홈에서 반영"을 말하지 않는다(홈에 단추가 없다. 2026-12-17 버그 사냥)
  const waiting = Array.isArray(result.ids) ? result.ids.length : fresh;
  if (onboarded && fresh > 0) parts.push(result.applied || !waiting ? HEALTH_COPY.added(fresh) : HEALTH_COPY.addedPending(Math.max(fresh, waiting), waiting));
  else if (onboarded && !result.past && !result.routesDropped) parts.push(native.healthReadsHidden() ? HEALTH_COPY.noneIos : HEALTH_COPY.none);
  // 가입 당일 기록은 평소 수준 계산에서 빠진다. 가져온 기록이 있는데도 없다고 하지 않는다.
  if (!onboarded && result.added > 0 && !result.baseline?.count) parts.push(HEALTH_COPY.added(result.added));
  else if (!onboarded || result.past) parts.push(baselineText(result.baseline), HEALTH_COPY.baselineRule);
  if (result.manual) parts.push(HEALTH_COPY.manualNote(result.manual));
  if (result.merged) parts.push(HEALTH_COPY.mergedNote(result.merged));
  if (result.routesDropped) parts.push(HEALTH_COPY.routesDropped(result.routesDropped));
  if (result.applyDeferred) parts.push(HEALTH_COPY.applyDeferred);
  return parts.filter(Boolean).join(' ');
}

/** 카드 안쪽 내용(요소 배열). h·button은 ctx.ui의 것 */
// apply: 가입 뒤 기록을 가져오자마자 성장에 반영할지(기본 true). 달리기 탭은 false로 받아 결과 장면을 보여 준다(onImported, 2026-12-11 첫 주 점검)
export function healthImportBody(ctx, { signal, actionLabel, actionClass = 'primary', apply = true, onImported } = {}) {
  const { h, button, soon } = ctx.ui;
  if (ageGate(ctx.store.get('profile')) === 'under') return [h('p', { class: 'rn-item__sub' }, AGE.underHealth)];
  if (!native.isNative()) return [h('p', { class: 'rn-item__sub' }, HEALTH_COPY.intro), soon(HEALTH_COPY.webSoon)];
  const status = h('p', { class: 'rn-item__sub', role: 'status', 'aria-live': 'polite' });
  const label = actionLabel ?? (ctx.store.get('app')?.onboarded ? HEALTH_COPY.button : HEALTH_COPY.buttonBaseline);
  async function startImport() {
    if (go.disabled || signal?.aborted) return;
    const age = ageGate(ctx.store.get('profile'));
    if (age === 'under') { status.textContent = AGE.underHealth; return; }
    go.disabled = true;
    status.textContent = HEALTH_COPY.working;
    try {
      const avail = await health.health.available();
      if (signal?.aborted) return;
      if (!avail.available) { status.textContent = HEALTH_COPY.noHealth; return; }
      if (age === 'ask') {
        status.textContent = '';
        askBirth(ctx, new Date(), () => { if (go.isConnected) startImport(); });
        return;
      }
      if (!(await ensure(ctx, 'health', { signal }))) { status.textContent = HEALTH_COPY.denied; return; }
      const result = await importHealthRuns(ctx, { apply });
      if (result.error) { status.textContent = HEALTH_COPY.failed; return; }
      status.textContent = resultText(result, ctx.store.get('app')?.onboarded);
      onImported?.(result);
    } finally {
      go.disabled = false;
    }
  }
  const go = button(label, startImport, actionClass);
  go.dataset.role = 'health-go';   // 처음 설정이 연결 전·후에 단추 색을 바꿀 때 찾는 표시
  return [h('p', { class: 'rn-item__sub' }, HEALTH_COPY.intro), h('p', { class: 'rn-item__sub' }, HEALTH_COPY.baselineRule), go, status];
}
