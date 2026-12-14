// 한 벌 한 카드 (2026-11-24 화면 방 필수 8): 같은 모양의 옷은 카드 하나에서 색을 고른다.
// 상점과 내 옷장의 "러닝복" 고르기가 같은 카드를 쓴다. 가졌음·입는 중·없음은 글자만이 아니라 모양(그림 밝기·테두리·자물쇠)으로도 다르다.
import { PAID_SHOP_OPEN } from '../core/release.js';
import { look as LOOK } from '../copy/look.js';
import { packs as PACK_TEXT } from '../copy/packs.js';

/** 모양별 묶음: 기본 반팔(색만 다른 배색들)은 하나, 재킷·레이스 킷·하프집은 각각 하나 */
export function shapeGroups(catalog, visible = () => true) {
  const items = catalog.ITEMS.filter(item => item.slot === 'outfit' && visible(item));
  const groups = [];
  const tee = items.filter(item => !item.shape);
  if (tee.length) groups.push({ id: 'tee', name: LOOK.shape.tee, items: tee });
  // 같은 모양의 다른 색(group, 예: 금빛 레이스 킷)은 그 모양 카드에 색 하나로 더한다
  for (const item of items.filter(item => item.shape)) {
    const id = item.group ?? item.key;
    const found = groups.find(group => group.id === id);
    if (found) found.items.push(item);
    else groups.push({ id, name: LOOK.shape[id] ?? item.name, items: [item] });
  }
  return groups;
}

/**
 * opts: { mode: 'shop'|'wardrobe', priceNode(item), buyNode(item), onWear(item), onPreview(item), onSetTap(set, item), needsPack(item), onFetch(item) }
 * 2026-11-28 내 인물 꾸러미: 가졌지만 이 폰에 그림이 없는 옷(needsPack)은 "받아야 보여요"로 보이고, 입는 중이면 "그림 받기"(onFetch) 단추를 둔다.
 * 2026-11-26 코디: 한 벌에 맞춘 신발·밑창·양말 색과 세트 머리 소품을 카드에 "함께 입는 것"으로 보인다.
 *   완성 코디 세트(돈으로만)는 값표 단추를 두고, 누르면 onSetTap(결제가 아직 없어 "곧 열려요" + 기기에 셈).
 * 돌려주는 값: { el, refresh }
 */
export function outfitCards(ctx, opts) {
  const { store, ui, catalog } = ctx;
  const { h, icon, itemImg, button, loadCss } = ui;
  loadCss(import.meta.url, 'outfit-cards.css');
  const picked = new Map();
  const list = h('div', { class: 'rn-outfits' });

  const ownedSet = () => new Set(ctx.ownedItems().map(item => item.id));
  const wornKey = () => store.get('character')?.outfit ?? 'basic';
  const phase2 = () => ctx.petsPhase2();

  function stateOf(item, owned) {
    if (!owned.has(item.id)) return 'locked';
    return wornKey() === item.key ? 'worn' : 'owned';
  }

  function swatch(item, state, group) {
    const b = h('button', {
      type: 'button', class: `rn-outfits__swatch rn-outfits__swatch--${state}`, style: { '--sw': item.color },
      'aria-pressed': String(picked.get(group.id) === item.id), 'aria-label': `${item.name} · ${LOOK.shape.state[state]}`,
      onclick: () => { picked.set(group.id, item.id); refresh(); },
    }, state === 'worn' ? icon('check') : state === 'locked' ? icon('lock') : null);
    return b;
  }

  function how(item) {
    const way = catalog.acquireOf(item);
    if (way.kind === 'shop' || way.kind === 'set') return null;
    if (way.kind === 'soon') return LOOK.shape.soon;
    return item.how ?? item.unlockText ?? LOOK.shape.earn;
  }

  function cardFor(group, owned) {
    const own = group.items.filter(item => owned.has(item.id));
    const wornItem = group.items.find(item => wornKey() === item.key && owned.has(item.id));
    let current = group.items.find(item => item.id === picked.get(group.id)) ?? wornItem ?? own[0] ?? group.items[0];
    picked.set(group.id, current.id);
    const state = stateOf(current, owned);
    const way = catalog.acquireOf(current);
    const reward = LOOK.shape.reward[current.key];
    const art = h('div', { class: `rn-outfits__art rn-outfits__art--${state}` }, itemImg(current),
      state === 'locked' ? h('span', { class: 'rn-outfits__lock', 'aria-hidden': 'true' }, icon('lock')) : null,
      state === 'worn' ? h('span', { class: 'rn-outfits__worn', 'aria-hidden': 'true' }, icon('check')) : null);
    const acts = [];
    if (opts.onPreview && state !== 'worn') acts.push(button(LOOK.previewButton, () => opts.onPreview(current), 'ghost block'));
    if (state === 'owned' && opts.onWear) acts.push(button(LOOK.shape.wear, () => { opts.onWear(current); refresh(); }, 'soft block'));
    const buy = state === 'locked' && opts.mode === 'shop' && way.kind === 'shop' ? opts.buyNode?.(current) : null;
    if (buy) acts.push(buy);
    const needPack = state !== 'locked' && !!opts.needsPack?.(current);
    if (needPack && state === 'worn' && opts.onFetch) acts.push(button(PACK_TEXT.fetch, () => opts.onFetch(current), 'soft block'));
    const status = needPack ? `${state === 'worn' ? LOOK.shape.state.worn + ' · ' : ''}${PACK_TEXT.needTag}` : state === 'worn' ? LOOK.shape.state.worn : state === 'owned' ? LOOK.shape.state.owned : null;
    const coordi = ctx.character?.COORDI?.[current.key];
    const headItem = coordi?.head ? catalog.ITEMS.find(item => item.lookSlot === 'head' && item.look === coordi.head) : null;
    const dot = (hex, label) => h('span', { class: 'rn-outfits__dot', style: { '--sw': hex }, title: label, 'aria-label': label });
    const coordiLine = coordi ? h('p', { class: 'rn-sub rn-outfits__coordi' }, LOOK.shape.coordi + ' ',
      dot(coordi.shoes, LOOK.shape.coordiShoes), coordi.sole ? dot(coordi.sole, LOOK.shape.coordiSole) : null, dot(coordi.socks, LOOK.shape.coordiSocks),
      headItem ? h('span', { class: 'rn-outfits__head' }, itemImg(headItem, 'rn-outfits__head-img'), headItem.name) : null) : null;   // 소품은 작은 아이콘과 함께(검정 캡이 어두운 바탕에서 머리카락처럼 읽히는 것을 막는다)
    const setBox = way.kind === 'set' && way.set && state === 'locked' ? h('div', { class: 'rn-outfits__set' },
      h('p', { class: 'rn-outfits__mark' }, LOOK.shape.setTag),
      PAID_SHOP_OPEN && opts.onSetTap ? button(LOOK.shape.won(way.set.price), () => opts.onSetTap(way.set, current), 'soft block')
        : h('p', { class: 'rn-sub' }, LOOK.shape.setSoonTitle)) : null;
    return h('article', { class: `rn-card rn-card--flat rn-outfits__card rn-outfits__card--${state}`, 'data-shape': group.id, 'data-state': state, 'data-pack': needPack ? 'need' : null },
      art,
      h('h3', { class: 'rn-h3' }, group.name),
      group.items.length > 1 ? h('p', { class: 'rn-sub' }, current.name) : null,
      group.items.length > 1 ? h('div', { class: 'rn-outfits__swatches', role: 'group', 'aria-label': LOOK.shape.colors },
        group.items.map(item => swatch(item, stateOf(item, owned), group))) : null,
      status ? h('p', { class: 'rn-outfits__state' }, status) : null,
      coordiLine,
      setBox,
      state === 'locked' && way.kind === 'shop' && opts.priceNode ? opts.priceNode(current) : null,
      state === 'locked' && way.kind !== 'shop' && !reward ? h('p', { class: 'rn-sub rn-outfits__how' }, how(current)) : null,
      reward && state === 'locked' ? h('p', { class: 'rn-outfits__mark' }, reward) : null,
      acts.length ? h('div', { class: 'rn-outfits__acts' }, acts) : null);
  }

  function refresh() {
    const owned = ownedSet();
    const visible = item => (opts.visible?.(item, owned.has(item.id)) ?? true) && catalog.visibleItem(item, phase2(), owned.has(item.id)) && (owned.has(item.id) || catalog.acquireOf(item).kind !== 'closed');
    list.replaceChildren(...shapeGroups(catalog, visible).map(group => cardFor(group, owned)));
  }
  refresh();
  return { el: list, refresh };
}
