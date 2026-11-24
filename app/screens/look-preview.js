// "내 러너로 미리 보기" (아트 디렉터 방, 2026-11-23, research/50 5장): 입는 상품을 사기 전·입기 전에
// 내 러너의 서기·달리기 두 장으로 보여 준다. 화면·인증 카드와 같은 그림 코드(character.render)를 쓴다.
//   item: 카탈로그 아이템(outfit 세트 또는 skin-shoes-*). actions: sheet 단추 목록.
import { look as T } from '../copy/look.js';

export function isWearable(item) {
  return !!item && (item.slot === 'outfit' || item.lookSlot === 'shoes' || !!item.patch);
}

/** 이 아이템을 입힌 캐릭터 자료 */
export function dressed(ctx, item) {
  const base = ctx.shownCharacter(ctx.store.get('character'));
  if (!base || !item) return base;
  if (item.patch) return { ...base, patch: item.id, bib: undefined };
  if (item.slot === 'outfit') return { ...base, outfit: item.key || 'basic' };
  if (item.lookSlot === 'shoes') return { ...base, skinColors: { ...(base.skinColors || {}), shoes: item.color || null } };
  return base;
}

export function previewLook(ctx, item, { actions = [{ label: T.close }] } = {}) {
  const { h, sheet } = ctx.ui;
  const data = dressed(ctx, item);
  const figs = ['stand', 'run'].map(pose => {
    const box = h('div', { class: 'rn-look-preview__fig' });
    const view = ctx.character.render(box, data, { pose, size: 210, ...ctx.petLook() });
    return { box, view, pose };
  });
  const body = h('div', { class: 'rn-stack' },
    h('div', { class: 'rn-look-preview', style: { display: 'flex', gap: '8px', justifyContent: 'center', alignItems: 'flex-end', minHeight: '210px' } },
      ...figs.map(f => h('figure', { style: { margin: '0', textAlign: 'center' } }, f.box,
        h('figcaption', { class: 'rn-sub' }, f.pose === 'run' ? T.run : T.stand)))),
    h('p', { class: 'rn-sub' }, T.previewNote));
  const close = sheet({ title: T.previewTitle(item.name), body, actions });
  return () => { figs.forEach(f => f.view?.destroy?.()); close?.(); };
}
