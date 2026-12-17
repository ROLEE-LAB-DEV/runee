import * as features from '../core/features.js';
import * as inbox from '../core/inbox.js';
import { make as makeWallet } from '../core/wallet.js';
import { EVENTS } from '../copy/inbox.js';
import { isWearable, previewLook } from './look-preview.js';
import { look as LOOK } from '../copy/look.js';
import { PAID_SHOP_OPEN } from '../core/release.js';
import { outfitCards } from './outfit-cards.js';
import { noteSetTap, noteSweatBuy, noteWishSeen, setWish, wished, WISH_IDS } from '../core/trial-stats.js';
import { WISH } from '../copy/tester.js';
import { TESTER_EDITION } from '../core/tester-edition.js';
import { SHOP_FOLD } from '../copy/economy.js';
import { activePetCanWear } from '../core/pet-wear.js';
const CAT = SHOP_FOLD.cat;
const isMapId = id => id === 'frame-night-s' || id.startsWith('frame-map-');
// 상점 칸(2026-12-13 경제 정리 2차). 순서대로 화면에 놓인다
export const FOLDS = [
  { key: 'outfit', title: SHOP_FOLD.outfit },
  { key: 'shoes', title: SHOP_FOLD.shoes, has: product => product.cat === CAT.skin && product.id.startsWith('skin-shoes') },
  { key: 'frame', title: SHOP_FOLD.frame, has: product => product.cat === CAT.decor && !isMapId(product.id) },
  { key: 'map', title: SHOP_FOLD.map, has: product => product.cat === CAT.decor && isMapId(product.id) },
  { key: 'head', title: SHOP_FOLD.head, has: product => product.cat === CAT.head || (product.cat === CAT.skin && !product.id.startsWith('skin-shoes')) },
  { key: 'patch', title: SHOP_FOLD.patch, has: product => product.cat === CAT.patch },
  { key: 'pet', title: SHOP_FOLD.pet, has: product => product.cat === CAT.pet },
];
/** 상품이 들어갈 칸. 어느 칸에도 맞지 않으면 null(시험이 잡는다) */
export const foldOf = product => (product.id.startsWith('outfit-') ? 'outfit' : FOLDS.find(fold => fold.has?.(product))?.key ?? null);
/**
 * 처음 그릴 때 펼칠 칸(2026-12-13): 새로 들어온 것이 있는 칸은 모두, 그런 칸이 없으면 지금 살 수 있는 것이 있는 칸 가운데 맨 앞 하나만.
 * 땀방울이 몇백만 있어도 거의 모든 상품을 살 수 있어서 "살 수 있는 칸을 모두 펼치기"로는 상점이 짧아지지 않는다.
 * 나머지 칸은 접힌 채 이름 옆에 "지금 살 수 있는 게 N개 있어요"가 보인다. counts = [{ key, buyable, fresh }] (화면 순서)
 */
export function foldsToOpen(counts) {
  const fresh = counts.filter(c => c.fresh > 0).map(c => c.key);
  if (fresh.length) return new Set(fresh);
  const first = counts.find(c => c.buyable > 0);
  return new Set(first ? [first.key] : []);
}
export function mount(container, ctx) {
  const { catalog, labels, store, toast, ui, wallet } = ctx;
  const { badge, button, card, h, icon, info, INFO, itemImg, loadCss, sheet, soon } = ui;
  const { money, sweat, performance, notSold, later } = catalog.SHOP;
  loadCss(import.meta.url, 'shop.css');

  const page = h('div', { class: 'rn-page rn-shop' });
  container.replaceChildren(page);
  const inventory = () => store.get('inventory') ?? [];
  const pendingIds = s => new Set(inbox.pending(s).filter(inbox.allowed).flatMap(entry => entry.items));
  let pending = pendingIds(store);
  const inInbox = (product, ids = pending) => product.ids.some(id => ids.has(id));
  const openInbox = () => ctx.navigate('inbox');
  const formatAmount = amount => amount.toLocaleString('ko-KR');
  let closeSheet;

  function coin(amount) {
    return h('span', { class: 'rn-coin' },
      h('span', { class: 'rn-coin__dot' }, icon('sweat')),
      formatAmount(amount),
      h('span', { class: 'rn-sr' }, ' 땀방울'));
  }

  function buyState(product) {
    if (inInbox(product)) return { label: EVENTS.toInbox, disabled: false };
    const missing = product.price - wallet.total();
    return missing > 0
      ? { label: LOOK.shopSweatMissing(missing), disabled: true }
      : { label: LOOK.buy, disabled: false };
  }

  function buyButton(product) {
    const { label, disabled } = buyState(product);
    const node = button(label, () => buyWithSweat(product), 'soft block');
    node.disabled = disabled;
    node.setAttribute('aria-label', `${product.name} ${label}`);
    return node;
  }

  function previewActions(product, owned) {
    const close = { label: LOOK.close };
    if (!product || product.later || owned) return [close];
    if (inInbox(product)) return [{ label: EVENTS.toInbox, cls: 'primary', onclick: openInbox }, close];
    return [{
      ...buyState(product), cls: 'primary',
      onclick: () => { setTimeout(() => buyWithSweat(product), 0); },
    }, close];
  }

  function purchase(product) {
    // 확인 창이 열린 뒤에 온 선물도 확인하고, 차감과 지급을 함께 확정한다.
    return store.transaction(draft => {
      const items = draft.get('inventory') ?? [];
      if (items.some(item => product.ids.includes(item?.id))) return 'owned';
      if (inInbox(product, pendingIds(draft))) return 'inbox';
      if (!makeWallet(draft).spend(product.price)) return 'short';
      draft.set('inventory', [...items, { id: product.id, got: new Date().toISOString(), paid: false }]);
      return 'bought';
    });
  }

  function buyWithSweat(product) {
    if (inInbox(product)) return openInbox();
    if (product.later || inventory().some(item => item?.id === product.id) || product.price > wallet.total()) return;

    closeSheet?.();
    closeSheet = sheet({
      title: '땀방울로 살까요?',
      body: h('div', { class: 'rn-between' }, h('p', {}, product.name), coin(product.price)),
      actions: [
        {
          label: '사기', cls: 'primary', onclick: () => {
            let result;
            try { result = purchase(product); }
            catch (error) {
              if (error?.name === 'QuotaExceededError') return; // store의 저장 공간 안내만 보인다
              throw error;
            }
            if (result === 'inbox') return openInbox();
            if (result === 'owned') {
              toast('이미 가지고 있어요');
              return;
            }

            if (result === 'short') {
              const missing = formatAmount(product.price - wallet.total());
              toast(`땀방울이 ${missing} 부족해요`);
              return;
            }

            noteSweatBuy(store, product.id);   // 비공개 시험 숫자: 땀방울로 처음 산 것과 날
            toast(`구매했어요 · ${product.name}`);
          },
        },
        { label: '취소' },
      ],
    });
  }

  const SKIN_KIND = id => (id.startsWith('frame-') ? true : null);
  const isSkinProduct = id => id.startsWith('frame-');

  // 산 틀·지도 테마를 다음 인증에 바로 쓰도록 고른다(store 'skins'). 마지막 기록이 있으면 그 기록에 입혀 본다.
  async function applyToLast(product) {
    let skins;
    try { skins = await import('../run/lib/skins.js'); } catch { toast(LOOK.shape.noLastRun); return; }
    const id = skins.canonicalSkinId(product.id);
    const key = skins.isFrameId(id) ? 'frame' : skins.isThemeId(id) ? 'theme' : null;
    if (!key) return;
    store.set('skins', { ...(store.get('skins') ?? {}), [key]: id });
    toast(store.get('runs')?.length ? LOOK.shape.applied : LOOK.shape.noLastRun);
  }

  // 미리보기: 인증을 만드는 화면과 같은 그림 코드로, 견본 길(또는 내 마지막 기록)에 틀·모습을 씌운다.
  async function previewSkin(product, owned) {
    let preview;
    let skins;
    try { [preview, skins] = await Promise.all([import('../run/lib/skin-preview.js'), import('../run/lib/skins.js')]); } catch { toast('미리보기를 불러오지 못했어요'); return; }
    const skinId = skins.canonicalSkinId(product.id);
    const kind = skins.isFrameId(skinId) ? 'frame' : skins.isThemeId(skinId) ? 'theme' : null;
    if (!kind) return;
    const lastRun = preview.lastRunWithRoute(store.get('runs'));
    const canvas = h('canvas', { width: 216, height: 384, class: 'rn-shop__preview-canvas', role: 'img', 'aria-label': `${product.name} 적용 미리보기` });
    let useMine = false;
    const caption = h('p', { class: 'rn-sub', role: 'status' });
    const draw = async () => {
      try {
        await preview.drawSkinPreview(canvas, { skin: kind === 'frame' ? { frame: skinId } : { theme: skinId }, run: useMine ? lastRun : null });
        caption.textContent = useMine ? '내 마지막 기록에 입혀 본 모습이에요' : '견본 길에 입혀 본 모습이에요';
      } catch { caption.textContent = '미리보기를 그리지 못했어요'; }
    };
    // 건강 기록에서 온 길을 구매 권유 화면에 쓰지 않는다(원칙 7, 2026-11-25 코드 검수 9): 구매 전 미리 보기는 견본 길만, 내 길은 이미 가진 겉모습에만
    const toggle = lastRun && owned ? button('내 기록으로 보기', event => {
      useMine = !useMine;
      event.currentTarget.textContent = useMine ? '견본 길로 보기' : '내 기록으로 보기';
      draw();
    }, 'sm') : null;
    closeSheet?.();
    closeSheet = sheet({
      title: `${product.name} 미리보기`,
      body: h('div', { class: 'rn-stack rn-shop__preview' }, canvas, caption, toggle,
        h('p', { class: 'rn-sub' }, kind === 'frame' ? '산 틀은 인증 만들기에서 고를 수 있어요.'
          : skins.MAP_THEMES.find(t => t.id === skinId)?.mapStyle ? '산 지도 테마는 인증 만들기에서 고를 수 있어요. 고르면 오늘의 훈련 지도와 달리는 중 지도도 이 모습이 돼요.'
          : '산 지도 테마는 인증 만들기와 오늘의 훈련 지도에서 고를 수 있어요.')),
      actions: previewActions(product, owned),
    });
    draw();
  }

  // 완성 코디 세트 값표(2026-11-26): 결제가 아직 없어 "곧 열려요"만 보이고, 누른 횟수를 기기에 센다(core/trial-stats.js)
  function openSetSoon(set) {
    noteSetTap(store, set.id);
    closeSheet?.();
    closeSheet = sheet({ title: LOOK.shape.setSoonTitle, body: h('p', {}, LOOK.shape.setSoonBody), actions: [{ label: LOOK.close }] });
  }

  /**
   * 같은 상품은 카드 하나: 원화 목록과 땀방울 목록에 같은 상품(같은 id, 또는 같은 이름·갈래)이 따로 있으면 하나로 합친다(사용자 편의 묶음, 2026-11-24).
   * 원화 안내는 결제를 열 때 표시한다. 땀방울 가격은 지금 살 수 있는 상품에만 보인다.
   */
  function mergedProducts() {
    const byKey = new Map();
    const add = (product, currency) => {
      const key = product.cat + '|' + product.name;
      const entry = byKey.get(key) ?? { id: product.id, name: product.name, cat: product.cat, ids: [], phase: product.phase, later: true, hidden: true };
      entry.ids.push(product.id);
      if (currency === 'sweat') { entry.id = product.id; entry.sweatPrice = product.price; } else { entry.moneyPrice = product.price; }
      entry.later = entry.later && Boolean(product.later);
      entry.hidden = entry.hidden && Boolean(product.hidden);
      if (product.phase !== undefined) entry.phase = product.phase;
      byKey.set(key, entry);
    };
    money.filter(product => !product.set).forEach(product => add(product, 'money'));   // 세트는 옷 카드가 보여 준다(한 아이템에 값은 하나, 2026-11-26)
    sweat.forEach(product => add(product, 'sweat'));
    return [...byKey.values()].map(entry => ({ ...entry, price: entry.sweatPrice, later: entry.later || entry.sweatPrice === undefined }));
  }

  function priceLine(product) {
    if (inInbox(product)) return null;
    const parts = [];
    if (PAID_SHOP_OPEN && product.moneyPrice !== undefined) parts.push(h('span', { class: 'rn-num' }, labels.won(product.moneyPrice)));
    if (!product.later && product.sweatPrice !== undefined) parts.push(coin(product.sweatPrice));
    return h('div', { class: 'rn-shop__price' }, ...parts.flatMap((part, index) => (index ? [' / ', part] : [part])));
  }

  function productCard(product, owned) {
    const item = catalog.itemById(product.id) ?? product;
    const applyable = owned && SKIN_KIND(product.id) !== undefined && isSkinProduct(product.id);
    const buy = applyable ? button(LOOK.shape.applyLast, () => applyToLast(product), 'soft block')
      : product.later || owned ? null : buyButton(product);
    if (applyable) buy.setAttribute('aria-label', `${product.name} ${buy.textContent}`);

    const art = h('div', { class: 'rn-slot rn-shop__art', 'aria-hidden': 'true' }, itemImg(item));
    // 그림 파일 없이 코드로 그리는 지도 테마 아이콘(미니어처 마을, 2026-12-11)
    if (isSkinProduct(product.id)) import('../run/lib/skins.js').then(skins => {
      if (!skins.MAP_THEMES.some(t => t.id === product.id && t.codeIcon)) return;
      const canvas = h('canvas', { width: 192, height: 192, class: 'rn-shop__code-icon' });
      if (skins.drawMapThemeIcon(canvas.getContext('2d'), product.id, 192, 192)) art.replaceChildren(h('span', { class: 'rn-item-img' }, canvas));
    }).catch(() => { /* 아이콘 없이 첫 글자 */ });
    return h('article', { class: 'rn-card rn-card--flat rn-shop__product' },
      art,
      h('h3', { class: 'rn-h3' }, product.name),
      priceLine(product),
      owned || product.later ? h('div', { class: 'rn-shop__badges' },
        owned ? badge('가지고 있어요', 'accent') : null,
        product.later && !owned ? soon(LOOK.shape.soon) : null) : null,   // 접힌 "곧 열려요" 칸 안이라 같은 말로 맞춘다(2026-12-09)
      h('div', { class: 'rn-shop__product-action' },
        SKIN_KIND(product.id) ? button('미리보기', () => previewSkin(product, owned), 'ghost block') : null,
        isWearable(item) ? button(LOOK.previewButton, () => {
          closeSheet?.();
          closeSheet = previewLook(ctx, item, { actions: previewActions(product, owned) });
        }, 'ghost block') : null, buy));
  }

  // 결제 없는 수요 신청(2026-12-07, A15 8장 3번): 코디 세트·편의 패스. 결제·구매 버튼은 없고 "나오면 알려 줘"만 둔다.
  // 신청은 이 기기에만 남고(core/trial-stats.js), 이용자가 "문제 보내기"로 보낼 때만 전해진다. 처리방침의 "수집 안 함"은 그대로다.
  // 값(원화)은 시험판에서만 보인다. 정식 판은 결제가 없어서 값이 보이면 오해를 산다(출시 점검표 6-10). 이름과 "나오면 알려 줘"는 그대로 둔다.
  const wishPrice = item => (TESTER_EDITION ? item.price + ' · ' : '');
  const wishSub = (item, asked) => (TESTER_EDITION ? item.price + (asked ? ' · ' + WISH.asked : '') : (asked ? WISH.asked : ''));
  const wishList = h('ul', { class: 'rn-list rn-shop__list' });
  function openWish(id) {
    const item = WISH.items[id];
    noteWishSeen(store, id);
    closeSheet?.();
    const asked = wished(store, id);
    closeSheet = sheet({
      title: item.name,
      body: h('div', { class: 'rn-stack' },
        h('p', { class: 'rn-h3 rn-num' }, wishPrice(item) + WISH.lead),
        h('ul', { class: 'rn-list' }, item.lines.map(line => h('li', { class: 'rn-sub' }, '· ' + line))),
        h('p', { class: 'rn-sub' }, item.none),
        ...WISH.how.map(line => h('p', { class: 'rn-cap' }, line))),
      actions: [
        { label: asked ? WISH.cancel : WISH.ask, cls: asked ? '' : 'primary', onclick: () => {
          setWish(store, id, !asked);
          if (!asked) toast(WISH.askedToast);
          updateWishes();
        } },
        { label: LOOK.close },
      ],
    });
  }
  function updateWishes() {
    wishList.replaceChildren(...WISH_IDS.map(id => {
      const item = WISH.items[id];
      return h('li', {}, h('button', { type: 'button', class: 'rn-item rn-shop__wish', onclick: () => openWish(id), 'aria-haspopup': 'dialog' },
        h('span', { class: 'rn-item__body' },
          h('span', { class: 'rn-item__title' }, item.name),
          h('span', { class: 'rn-item__sub' }, item.short),
          wishSub(item, wished(store, id)) ? h('span', { class: 'rn-item__sub rn-num' }, wishSub(item, wished(store, id))) : null),
        h('span', { class: 'rn-item__end' }, WISH.more)));
    }));
  }

  function section(title, content) {
    return h('section', { class: 'rn-stack' }, h('h2', { class: 'rn-h2' }, title), content);
  }

  // 칸별로 접기(2026-12-13 경제 정리 2차): 상점이 기간과 상관없이 7,300px쯤 되어 옷·신발 색·인증 틀·지도·소품·패치·펫 꾸미기로 나눠 접는다.
  // 처음 열 때는 지금 살 수 있는 것(가지지 않았고 땀방울이 넉넉함)이나 새로 들어온 것(지난번 상점에 없던 것)이 있는 칸만 펼친다.
  // 새로 들어온 것: store 'shopSeen' = 지난번까지 본 상품 id. 처음 상점을 열면 그때 있던 상품은 모두 본 것으로 적는다(첫날 모든 칸이 펼쳐지지 않게).
  const seenBefore = (() => {
    const saved = store.get('shopSeen');
    const ids = mergedProducts().flatMap(product => product.ids);
    if (!Array.isArray(saved)) { store.set('shopSeen', ids); return new Set(ids); }
    const seen = new Set(saved);
    if (ids.some(id => !seen.has(id))) store.set('shopSeen', [...new Set([...saved, ...ids])]);
    return seen;
  })();
  const folds = Object.fromEntries(FOLDS.map(fold => {
    const grid = fold.key === 'outfit' ? null : h('div', { class: 'rn-grid-2 rn-shop__grid' });
    const hint = h('span', { class: 'rn-shop__fold-hint rn-sub' });
    const el = h('details', { class: 'rn-card rn-card--flat rn-shop__fold', 'data-fold': fold.key },
      h('summary', {}, h('span', { class: 'rn-h3' }, fold.title), hint),
      grid ?? h('div', {}));
    return [fold.key, { ...fold, el, grid, hint, counts: null }];
  }));
  /** 칸 이름 옆 짧은 말, 처음 그릴 때 한 번만 펼칠지 정한다(그 뒤로는 이용자가 연 대로 둔다) */
  function updateFold(key, products, ownedIds) {
    const fold = folds[key];
    const owned = product => product.ids.some(id => ownedIds.has(id));
    const buyable = products.filter(product => !product.later && !owned(product) && !inInbox(product) && product.price <= wallet.total()).length;
    const fresh = products.filter(product => !owned(product) && product.ids.some(id => !seenBefore.has(id))).length;
    fold.hint.textContent = SHOP_FOLD.hint({ fresh, buyable, owned: products.filter(owned).length, total: products.length });
    fold.el.hidden = !products.length;
    fold.counts = { key, buyable, fresh };
  }
  /** 처음 한 번만 펼칠 칸을 정한다(그 뒤로는 이용자가 연 대로 둔다) */
  let foldsDecided = false;
  function decideFolds() {
    if (foldsDecided) return;
    foldsDecided = true;
    const open = foldsToOpen(FOLDS.map(fold => folds[fold.key].counts).filter(Boolean));
    for (const fold of Object.values(folds)) fold.el.open = open.has(fold.key);
  }

  const balance = h('div', { 'aria-live': 'polite' });
  const laterGrid = h('div', { class: 'rn-grid-2 rn-shop__grid' });
  const productOf = item => mergedProducts().find(product => product.ids.includes(item.id));
  const outfitOptions = {
    mode: 'shop',
    priceNode: item => { const product = productOf(item); return product ? priceLine(product) : null; },
    buyNode: item => {
      const product = productOf(item);
      return product && !product.later ? buyButton({ ...product, id: item.id }) : null;
    },
    onPreview: item => {
      closeSheet?.();
      const product = productOf(item);
      const owned = inventory().some(own => own?.id === item.id);
      closeSheet = previewLook(ctx, item, { actions: previewActions(product && { ...product, id: item.id }, owned) });
    },
    onSetTap: set => openSetSoon(set),
  };
  const comingOutfit = (item, owned) => !PAID_SHOP_OPEN && !owned && catalog.acquireOf(item).kind === 'set';
  const outfits = outfitCards(ctx, { ...outfitOptions, visible: (item, owned) => !comingOutfit(item, owned) });
  const laterOutfits = outfitCards(ctx, { ...outfitOptions, visible: comingOutfit });
  const refreshOutfits = () => { outfits.refresh(); laterOutfits.refresh(); };
  folds.outfit.el.replaceChildren(folds.outfit.el.firstChild, outfits.el);


  function updateBalance() {
    // 땀방울 보유 상한은 없다(2026-12-12 밤 사용자 결정). 가득 참 안내도 두지 않는다.
    balance.replaceChildren(coin(wallet.total()));
  }

  function updateProducts() {
    const ownedIds = new Set(inventory().map(item => item?.id));
    const phase2 = features.petsPhase2(store);   // 2차 상품(phase: 2)은 기능 스위치가 켜졌을 때만
    const list = mergedProducts().filter(product => !product.id.startsWith('outfit-') && (product.phase !== 2 || phase2) && !(product.hidden && !product.ids.some(id => ownedIds.has(id))));
    refreshOutfits();
    const isOwned = product => product.ids.some(id => ownedIds.has(id));
    const isComing = product => product.later && !isOwned(product);
    // 함께 달리는 펫에게 꾸미기 그림이 없으면(말티즈 등) 펫 꾸미기는 가린다. 이미 산 것은 그대로 보인다(2026-12-17 결정 ㉲)
    const petWearHidden = !activePetCanWear(store);
    // 입어도 캐릭터 그림에 안 보이는 겉모습(액세서리 색)은 가린다. 이미 산 것은 그대로 보인다(2026-12-17 후속)
    const undrawn = product => !isOwned(product) && !product.ids.every(id => catalog.lookDrawn(id));
    const shown = list.filter(product => !isComing(product) && !undrawn(product) && !(petWearHidden && product.cat === CAT.pet && !isOwned(product)));
    for (const fold of Object.values(folds)) {
      if (!fold.grid) continue;
      const products = shown.filter(product => foldOf(product) === fold.key);
      fold.grid.replaceChildren(...products.map(product => productCard(product, isOwned(product))));
      updateFold(fold.key, products, ownedIds);
    }
    // 옷 칸: 상점에 값이 있는 옷(배색·낱개 옷)으로 센다. 세트(돈)는 "곧 열려요"에 있다
    const outfitProducts = mergedProducts().filter(product => product.id.startsWith('outfit-') && (product.phase !== 2 || phase2) && !product.hidden);
    updateFold('outfit', outfitProducts.filter(product => !isComing(product)), ownedIds);
    decideFolds();
    laterGrid.replaceChildren(...list.filter(product => isComing(product) && !undrawn(product)).map(product => productCard(product, false)));
  }

  page.append(
    h('div', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, h('h1', { class: 'rn-h2' }, '상점'), balance)),   // 땀방울 모으는 길은 ⓘ(INFO.shop)로 옮겼다(2026-12-16 원칙 17)
    h('div', { class: 'rn-card rn-card--tinted rn-card--tight rn-row' },
      h('p', { style: { flex: '1', minWidth: '0' } }, '능력치는 달리기로만 올라요. 상점에서는 꾸미기 아이템만 팔아요.'),
      info('상점 안내', INFO.shop)),
    ...FOLDS.map(fold => folds[fold.key].el),
    h('section', {}, card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, performance.name),
      h('p', { class: 'rn-sub' }, performance.note),
      h('p', { class: 'rn-sub' }, LOOK.shopGoalHint)))),
    PAID_SHOP_OPEN ? null : section(WISH.section, card(h('div', { class: 'rn-stack' }, h('p', { class: 'rn-sub' }, WISH.lead), wishList))),
    h('details', { class: 'rn-card rn-card--flat rn-shop__fold', 'data-fold': 'not-sold' },
      h('summary', {}, h('span', { class: 'rn-h3' }, '팔지 않는 것'), h('span', { class: 'rn-shop__fold-hint rn-sub' }, SHOP_FOLD.notSold)),
      h('ul', { class: 'rn-list rn-shop__list' }, notSold.map(name =>
        h('li', { class: 'rn-item' },
          h('span', { class: 'rn-item__thumb' }, icon('lock')),
          h('div', { class: 'rn-item__body' },
            h('div', { class: 'rn-item__title' }, name),
            h('div', { class: 'rn-item__sub' }, '이건 팔지 않아요')))))),
    h('details', { class: 'rn-card rn-card--flat rn-shop__later' },
      h('summary', {}, '곧 열려요'),
      h('div', { class: 'rn-stack' }, laterOutfits.el, laterGrid,
        TESTER_EDITION ? h('ul', { class: 'rn-list rn-shop__list' }, later.filter(name => !(name === '펫 러닝 조끼' && features.petsPhase2(store))).map(name =>
          h('li', { class: 'rn-item' }, h('span', { class: 'rn-item__title' }, name)))) : null)));

  updateBalance();
  updateProducts();
  updateWishes();
  const unsubscribeWallet = store.subscribe('wallet', () => {
    updateBalance();
    updateProducts();
  });
  const unsubscribeInventory = store.subscribe('inventory', updateProducts);
  const unsubscribeInbox = store.subscribe('inbox', () => { pending = pendingIds(store); updateProducts(); });
  const unsubscribeCharacter = store.subscribe('character', refreshOutfits);

  return {
    unmount() {
      closeSheet?.();
      unsubscribeWallet();
      unsubscribeInventory();
      unsubscribeInbox();
      unsubscribeCharacter();
    },
  };
}
