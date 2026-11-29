// "내 러너로 미리 보기" (아트 디렉터 방, 2026-11-23, research/50 5장): 입는 상품을 사기 전·입기 전에
// 내 러너의 서기·달리기 두 장으로 보여 준다. 화면·인증 카드와 같은 그림 코드(character.render)를 쓴다.
//   item: 카탈로그 아이템(outfit 세트, skin-shoes-*, 양말 socks-*, 머리 소품 head-*, 가슴 패치). actions: sheet 단추 목록.
// 입어 보기(2026-11-26, design/A11 2장 규칙 5): 아직 없는 옷도 한 벌(코디: 신발·밑창·양말 색 + 세트 머리 소품)째 입혀 보고,
//   "인증 카드로 보기"로 견본 길 위 인증 카드 미리 보기까지 본다. 저장·공유 단추는 두지 않는다. 입어 본 횟수는 기기에만 센다(core/trial-stats.js).
//   카드 미리 보기는 견본 길만 쓴다(건강 기록에서 온 내 길을 사기 전 화면에 쓰지 않는다, 원칙 7).
import { look as T } from '../copy/look.js';
import { noteTryOn } from '../core/trial-stats.js';
import { ensurePacks } from './pack-download.js';
import { packs as PACK_TEXT } from '../copy/packs.js';

export function isWearable(item) {
  return !!item && (item.slot === 'outfit' || item.lookSlot === 'shoes' || item.lookSlot === 'socks' || item.lookSlot === 'head' || !!item.patch);
}

/** 이 아이템을 입힌 캐릭터 자료(가진 것과 상관없이 입혀 본다) */
export function dressed(ctx, item) {
  const base = ctx.shownCharacter(ctx.store.get('character'));
  if (!base || !item) return base;
  if (item.patch) return { ...base, patch: item.id, bib: undefined };
  if (item.slot === 'outfit') {
    const coordi = ctx.character?.COORDI?.[item.key];
    if (!coordi) return { ...base, outfit: item.key || 'basic' };
    // 한 벌 코디째: 고른 신발·양말 색은 빼고 옷에 맞춘 색으로, 세트 머리 소품을 함께
    return { ...base, outfit: item.key, skinColors: { ...(base.skinColors || {}), shoes: null, socks: null }, ...(coordi.head ? { head: coordi.head } : {}) };
  }
  if (item.lookSlot === 'shoes') return { ...base, skinColors: { ...(base.skinColors || {}), shoes: item.color || null } };
  if (item.lookSlot === 'socks') return { ...base, skinColors: { ...(base.skinColors || {}), socks: item.color || null } };
  if (item.lookSlot === 'head') return { ...base, head: item.look };
  return base;
}

const owns = (ctx, item) => (ctx.store.get('inventory') ?? []).some(entry => entry?.id === item.id);

export function previewLook(ctx, item, { actions = [{ label: T.close }] } = {}) {
  const { h, sheet, button } = ctx.ui;
  const data = dressed(ctx, item);
  const trying = !owns(ctx, item);
  if (trying) noteTryOn(ctx.store, item.id);
  // 입어 보기는 옷을 보는 창이라 펫은 그리지 않는다(서기·달리기 두 칸에서 펫이 러너 발과 겹쳤다, 2026-11-26 폰 확인). 인증 카드 미리 보기에는 그대로 나온다.
  const noPet = { ...data, equipped: { ...(data.equipped ?? {}), pet: null } };
  // 내 인물 꾸러미(2026-11-28): 이 옷 그림이 이 폰에 없으면 기본 반팔로 그리지 않고, 받을지 먼저 묻는 칸을 둔다
  const need = () => ctx.character.missingPacks?.(data) ?? [];
  let figs = [];
  const makeFigs = () => ['stand', 'run'].map(pose => {
    const box = h('div', { class: 'rn-look-preview__fig' });
    const view = ctx.character.render(box, noPet, { pose, size: 210 });
    return { box, view, pose };
  });
  const figNodes = () => figs.map(f => h('figure', { style: { margin: '0', textAlign: 'center' } }, f.box,
    h('figcaption', { class: 'rn-sub' }, f.pose === 'run' ? T.run : T.stand)));
  const packGate = () => h('div', { class: 'rn-stack', 'data-packs': 'gate', style: { textAlign: 'center', alignSelf: 'center' } },
    h('p', { class: 'rn-sub' }, PACK_TEXT.needTag),
    ctx.ui.button(PACK_TEXT.fetch, async () => {
      const { ok } = await ensurePacks(ctx, need());
      if (!ok || !stageBox.isConnected) return;
      figs = makeFigs();
      stageBox.replaceChildren(...figNodes());
      cardBtn.disabled = false;
    }, 'soft'));
  if (!need().length) figs = makeFigs();
  // 인증 카드 미리 보기: 인증을 만드는 그림 코드(renderStill)에 견본 길과 입혀 본 러너를 넣는다
  const cardBox = h('div', { class: 'rn-look-preview__card', hidden: true });
  let cardDone = false;
  const cardBtn = button(T.tryCard, async () => {
    if (cardDone) { cardBox.hidden = !cardBox.hidden; return; }
    cardDone = true;
    cardBtn.disabled = true;
    const canvas = h('canvas', { width: 270, height: 480, role: 'img', 'aria-label': T.tryCardAlt(item.name), style: { width: '100%', maxWidth: '270px', borderRadius: '12px', display: 'block', margin: '0 auto' } });
    const caption = h('p', { class: 'rn-sub', role: 'status' }, T.tryCardWait);
    cardBox.replaceChildren(canvas, caption);
    cardBox.hidden = false;
    try {
      const [preview, image] = await Promise.all([import('../run/lib/skin-preview.js'), ctx.character.image(data, 'stand', { size: 400 })]);
      await preview.drawSkinPreview(canvas, { character: { img: image, stand: image } });
      caption.textContent = T.tryCardNote;
      if (trying) noteTryOn(ctx.store, item.id, { card: true });
    } catch { caption.textContent = T.tryCardFail; cardDone = false; }
    cardBtn.disabled = false;
  }, 'ghost block');
  let stageBox;
  if (!figs.length) cardBtn.disabled = true;   // 그림을 받기 전에는 인증 카드 미리 보기도 못 한다
  const body = h('div', { class: 'rn-stack' },
    // 밝은 무대 바탕: 검정 캡·검은 머리처럼 어두운 소품이 어두운 창 바탕에 묻히지 않게(그림은 그대로)
    stageBox = h('div', { class: 'rn-look-preview', style: { display: 'flex', gap: '8px', justifyContent: 'center', alignItems: 'flex-end', minHeight: '210px', padding: '10px 6px 4px', borderRadius: '14px', background: 'radial-gradient(ellipse at 50% 30%, #eef0f5 0%, #d9dde6 60%, #c9ceda 100%)' } },
      ...(figs.length ? figNodes() : [packGate()])),
    h('p', { class: 'rn-sub' }, trying ? T.tryNote : T.previewNote),
    cardBtn, cardBox);
  const close = sheet({ title: T.previewTitle(item.name), body, actions });
  return () => { figs.forEach(f => f.view?.destroy?.()); close?.(); };
}
