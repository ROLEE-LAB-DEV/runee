// 헬스 커넥트 연결 카드 (폰 앱 안에서만 진짜로 동작, 웹에서는 "준비 중"). 처음 설정·오늘의 훈련·설정이 같이 쓴다.
// 문구는 design/D1-말투기준.md(해요체, 오류는 세 마디: 무엇이 안 됐나 → 기록은 그대로 → 할 수 있는 것 하나).
import * as native from './native.js';
import * as health from './health.js';
import { ensure } from './permissions.js';
import { importHealthRuns } from './health-import.js';
import { gate as ageGate } from './friends.js';
import { friends as AGE } from '../copy/friends.js';

const S = () => native.healthStoreName();
export const HEALTH_COPY = {
  get intro() { return `${S()}에서 달린 기록을 읽어 와요.`; },
  // 처음 설정 중에는 지난 기록에서 내 평소 달리기를 읽고, 가입한 뒤에는 그 뒤에 달린 기록을 가져온다
  button: '달린 기록 가져오기',
  buttonBaseline: '평소 달리기 수준 알아보기',
  baselineRule: '지난 기록은 평소 수준을 아는 데만 써요.',
  /** 평소 달리기 한 줄: 기록 수·기간·평소 속도·시간 */
  baseline: b => `지난 기록 ${b.count}개(${shortDate(b.from)}~${shortDate(b.to)})를 읽었어요. 평소 1km에 ${paceText(b.paceSecPerKm)}, 한 번에 ${b.usualMinutes}분쯤 달렸네요.`,
  baselineFew: n => `지난 기록 ${n}개를 읽었어요. 기록이 적어서 처음 몇 번은 보통 강도로 봐요.`,
  baselineNone: '지난 달리기 기록이 없어요. 달릴수록 내 기준이 잡혀요.',
  baselineOld: '오래된 기록이라 참고로만 써요. 다시 달리면 기준이 새로 잡혀요.',
  working: '기록을 읽는 중이에요',
  get none() { return '가져올 새 달리기 기록이 없어요.'; },
  get noneIos() { return `가져올 새 기록이 없거나 ${S()} 권한이 꺼져 있어요.`; },
  get noHealth() { return `${S()}가 이 폰에 없어요. 설치한 뒤 다시 눌러 주세요.`; },
  get denied() { return `달린 기록을 읽지 못했어요. 앱에 있는 기록은 그대로예요. ${S()}에서 허용한 뒤 다시 눌러 주세요.`; },
  get failed() { return `${S()}에서 기록을 읽지 못했어요. 앱에 있는 기록은 그대로예요. 잠시 뒤 다시 눌러 주세요.`; },
  added: n => `달린 기록 ${n}개를 가져왔어요.`,
  addedPending: n => `달린 기록 ${n}개를 가져왔어요. 홈에서 성장에 반영할 수 있어요.`,
  manualNote: n => `직접 입력한 기록 ${n}개는 뺐어요.`,
  mergedNote: n => `겹치는 기록 ${n}개는 하나로 합쳤어요.`,
  webSoon: '폰 앱에서 쓸 수 있어요.',
};

const shortDate = iso => { const [, m, d] = String(iso).split('-'); return `${Number(m)}월 ${Number(d)}일`; };
const paceText = sec => `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`;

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
  if (onboarded && fresh > 0) parts.push(result.applied ? HEALTH_COPY.added(fresh) : HEALTH_COPY.addedPending(fresh));
  else if (onboarded && !result.past) parts.push(native.healthReadsHidden() ? HEALTH_COPY.noneIos : HEALTH_COPY.none);
  if (!onboarded || result.past) parts.push(baselineText(result.baseline), HEALTH_COPY.baselineRule);
  if (result.manual) parts.push(HEALTH_COPY.manualNote(result.manual));
  if (result.merged) parts.push(HEALTH_COPY.mergedNote(result.merged));
  return parts.filter(Boolean).join(' ');
}

/** 카드 안쪽 내용(요소 배열). h·button은 ctx.ui의 것 */
export function healthImportBody(ctx, { signal } = {}) {
  const { h, button, soon } = ctx.ui;
  if (ageGate(ctx.store.get('profile')) === 'under') return [h('p', { class: 'rn-item__sub' }, AGE.underHealth)];
  if (!native.isNative()) return [h('p', { class: 'rn-item__sub' }, HEALTH_COPY.intro), soon(HEALTH_COPY.webSoon)];
  const status = h('p', { class: 'rn-item__sub', role: 'status', 'aria-live': 'polite' });
  const go = button(ctx.store.get('app')?.onboarded ? HEALTH_COPY.button : HEALTH_COPY.buttonBaseline, async () => {
    if (go.disabled) return;
    go.disabled = true;
    status.textContent = HEALTH_COPY.working;
    try {
      const avail = await health.health.available();
      if (!avail.available) { status.textContent = HEALTH_COPY.noHealth; return; }
      if (!(await ensure(ctx, 'health', { signal }))) { status.textContent = HEALTH_COPY.denied; return; }
      const result = await importHealthRuns(ctx);
      if (result.error) { status.textContent = HEALTH_COPY.failed; return; }
      status.textContent = resultText(result, ctx.store.get('app')?.onboarded);
    } finally {
      go.disabled = false;
    }
  }, 'primary');
  return [h('p', { class: 'rn-item__sub' }, HEALTH_COPY.intro), h('p', { class: 'rn-item__sub' }, HEALTH_COPY.baselineRule), go, status];
}
