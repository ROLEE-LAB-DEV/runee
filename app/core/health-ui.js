// 헬스 커넥트 연결 카드 (폰 앱 안에서만 진짜로 동작, 웹에서는 "준비 중"). 처음 설정·오늘의 훈련·설정이 같이 쓴다.
// 문구는 design/D1-말투기준.md(해요체, 오류는 세 마디: 무엇이 안 됐나 → 기록은 그대로 → 할 수 있는 것 하나).
import * as native from './native.js';
import * as health from './health.js';
import { ensure } from './permissions.js';
import { importHealthRuns } from './health-import.js';

const S = () => native.healthStoreName();
export const HEALTH_COPY = {
  get intro() { return `${S()}에서 달린 기록을 읽어 와요. 읽기만 하고, ${S()}에 쓰지는 않아요.`; },
  button: '지난 8주 가져오기',
  working: '기록을 읽는 중이에요…',
  get none() { return '가져올 새 달리기 기록이 없어요.'; },
  get noneIos() { return `가져올 새 달리기 기록이 없거나, ${S()}에서 허용하지 않았어요. 앱에 있는 기록은 그대로예요.`; },
  get noHealth() { return `${S()}가 이 폰에 없어요. 설치한 뒤 다시 눌러 주세요. 앱에 있는 기록은 그대로예요.`; },
  get denied() { return `달린 기록을 읽지 못했어요. 앱에 있는 기록은 그대로예요. ${S()}에서 허용한 뒤 다시 눌러 주세요.`; },
  get failed() { return `${S()}에서 기록을 읽지 못했어요. 앱에 있는 기록은 그대로예요. 잠시 뒤 다시 눌러 주세요.`; },
  added: n => `달린 기록 ${n}개를 가져왔어요.`,
  addedPending: n => `달린 기록 ${n}개를 가져왔어요. 홈의 새 기록에서 성장에 반영할 수 있어요.`,
  manualNote: n => `직접 입력한 기록 ${n}개는 성장에 쓰지 않아요.`,
  mergedNote: n => `같은 달리기로 보이는 기록 ${n}개는 하나로 합쳤어요.`,
  webSoon: '폰 앱에서 쓸 수 있어요.',
};

/** 카드 안쪽 내용(요소 배열). h·button은 ctx.ui의 것 */
export function healthImportBody(ctx, { signal } = {}) {
  const { h, button, soon } = ctx.ui;
  if (!native.isNative()) return [h('p', { class: 'rn-item__sub' }, HEALTH_COPY.intro), soon(HEALTH_COPY.webSoon)];
  const status = h('p', { class: 'rn-item__sub', role: 'status', 'aria-live': 'polite' });
  const go = button(HEALTH_COPY.button, async () => {
    if (go.disabled) return;
    go.disabled = true;
    status.textContent = HEALTH_COPY.working;
    try {
      const avail = await health.health.available();
      if (!avail.available) { status.textContent = HEALTH_COPY.noHealth; return; }
      if (!(await ensure(ctx, 'health', { signal }))) { status.textContent = HEALTH_COPY.denied; return; }
      const result = await importHealthRuns(ctx, { weeks: 8 });
      if (result.error) { status.textContent = HEALTH_COPY.failed; return; }
      const base = !result.added ? (native.healthReadsHidden() ? HEALTH_COPY.noneIos : HEALTH_COPY.none) : result.applied ? HEALTH_COPY.added(result.added) : HEALTH_COPY.addedPending(result.added);
      status.textContent = [base, result.manual && HEALTH_COPY.manualNote(result.manual), result.merged && HEALTH_COPY.mergedNote(result.merged)].filter(Boolean).join(' ');
    } finally {
      go.disabled = false;
    }
  }, 'primary');
  return [h('p', { class: 'rn-item__sub' }, HEALTH_COPY.intro), go, status];
}
