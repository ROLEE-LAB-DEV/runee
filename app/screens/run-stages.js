// 달리기 단계 비교 보기 (개발 방, 2026-11-27, 개발·시험용): 내 러너의 1·3·5단계 달리기를 세 칸에 나란히 달리게 한다.
//   본기지 결정(briefs/결정-2026-11-26.md 끝): 단계별 폼(1단계 여유 있는 조깅 → 5단계 큰 보폭)을 폰에서 견주어 보려는 것.
//   인물·머리 색·피부·신발 색은 지금 차림 그대로, 단계만 바꾼다. 저장된 자료는 바꾸지 않는다(보기만).
//   설정 화면의 시험판 자리(RELEASE가 아닐 때)에서 연다. 컷 그림이 없는 단계는 한 장 움직임으로 달리고 "컷 없음"을 적는다.
export const STAGES = [1, 5, 9];   // 외형 9단계(2026-12-09): 처음·가운데·끝

/** 단계만 바꾼 캐릭터 자료(원본은 그대로). 몸 변화 끄기·모습 고정과 상관없이 그 단계로 그린다 */
export function atStage(character, stage) {
  return { ...character, stage, bodyChangeVisible: true };
}

/** 이 단계에 쓰는 컷 이름(설명용). 예: '4컷', '3컷', '컷 없음' */
export function cutLabel(has) {
  const n = 1 + ['mid', 'run2', 'mid2'].filter(k => has?.[k]).length;
  if (n === 1) return '컷 없음';
  const form = has.first ? ' · 새 폼' : '';
  return (has.mid2 ? '4컷' : n === 3 ? '3컷 4박' : `${n}컷`) + form;
}

export function openRunStages(ctx) {
  const { h, sheet } = ctx.ui;
  const base = ctx.store.get('character');
  if (!base) return null;
  const figs = STAGES.map(stage => {
    const data = { ...atStage(base, stage), equipped: { ...(base.equipped ?? {}), pet: null } };   // 폼을 보는 창이라 펫은 뺀다
    const box = h('div', { class: 'rn-run-stages__fig' });
    const view = ctx.character.render(box, data, { pose: 'run', size: 150 });
    const has = ctx.character.runCutsOf?.(data) ?? {};
    return { stage, box, view, label: cutLabel(has) };
  });
  const body = h('div', { class: 'rn-stack' },
    h('div', { class: 'rn-run-stages', style: { display: 'flex', gap: '4px', justifyContent: 'space-around', alignItems: 'flex-end', minHeight: '170px', padding: '10px 4px 4px', borderRadius: '14px', background: 'radial-gradient(ellipse at 50% 30%, #eef0f5 0%, #d9dde6 60%, #c9ceda 100%)' } },
      ...figs.map(f => h('figure', { style: { margin: '0', textAlign: 'center', flex: '1 1 0', minWidth: '0' } }, f.box,
        h('figcaption', { class: 'rn-sub' }, `${f.stage}단계`),
        h('p', { class: 'rn-cap', 'data-cuts': f.label }, f.label)))),
    h('p', { class: 'rn-sub' }, '개발·시험용 보기예요. 내 러너의 모습 그대로 단계만 바꿔 보여 줘요. 저장된 자료는 바뀌지 않아요.'));
  const close = sheet({ title: '단계별 달리기 비교', body });
  return () => { figs.forEach(f => f.view?.destroy?.()); close?.(); };
}
