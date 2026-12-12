import * as features from '../core/features.js';
import { isWearable, previewLook } from './look-preview.js';
import { look as LOOK } from '../copy/look.js';
import { PAID_SHOP_OPEN } from '../core/release.js';
import { outfitCards } from './outfit-cards.js';
import { noteSetTap, noteSweatBuy, noteWishSeen, setWish, wished, WISH_IDS } from '../core/trial-stats.js';
import { WISH } from '../copy/tester.js';
import { TESTER_EDITION } from '../core/tester-edition.js';
export function mount(container, ctx) {
  const { catalog, labels, store, toast, ui, wallet } = ctx;
  const { badge, button, card, h, icon, info, INFO, itemImg, loadCss, sheet, soon } = ui;
  const { money, sweat, performance, notSold, later } = catalog.SHOP;
  loadCss(import.meta.url, 'shop.css');

  const page = h('div', { class: 'rn-page rn-shop' });
  container.replaceChildren(page);
  const inventory = () => store.get('inventory') ?? [];
  const formatAmount = amount => amount.toLocaleString('ko-KR');
  let closeSheet;

  function coin(amount) {
    return h('span', { class: 'rn-coin' },
      h('span', { class: 'rn-coin__dot' }, icon('sweat')),
      formatAmount(amount),
      h('span', { class: 'rn-sr' }, ' 땀방울'));
  }

  function buyState(product) {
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
    return [{
      ...buyState(product), cls: 'primary',
      onclick: () => { setTimeout(() => buyWithSweat(product), 0); },
    }, close];
  }

  function buyWithSweat(product) {
    if (product.later || inventory().some(item => item?.id === product.id) || product.price > wallet.total()) return;

    closeSheet?.();
    closeSheet = sheet({
      title: '땀방울로 살까요?',
      body: h('div', { class: 'rn-between' }, h('p', {}, product.name), coin(product.price)),
      actions: [
        {
          label: '사기', cls: 'primary', onclick: () => {
            const currentItems = inventory();
            if (currentItems.some(item => item?.id === product.id)) {
              toast('이미 가지고 있어요');
              return;
            }

            if (!wallet.spend(product.price)) {
              const missing = formatAmount(product.price - wallet.total());
              toast(`땀방울이 ${missing} 부족해요`);
              return;
            }

            store.set('inventory', [...currentItems, {
              id: product.id, got: new Date().toISOString(), paid: false,
            }]);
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

  const balance = h('div', { 'aria-live': 'polite' });
  const fullNotice = h('p', { class: 'rn-sub rn-shop__full', role: 'status' });
  const sweatGrid = h('div', { class: 'rn-grid-2 rn-shop__grid' });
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


  function updateBalance() {
    balance.replaceChildren(coin(wallet.total()));
    fullNotice.textContent = wallet.isFull() ? '땀방울이 가득 찼어요. 쓰고 나면 다시 모여요.' : '';
    fullNotice.hidden = !fullNotice.textContent;
  }

  function updateProducts() {
    const ownedIds = new Set(inventory().map(item => item?.id));
    const phase2 = features.petsPhase2(store);   // 2차 상품(phase: 2)은 기능 스위치가 켜졌을 때만
    const list = mergedProducts().filter(product => !product.id.startsWith('outfit-') && (product.phase !== 2 || phase2) && !(product.hidden && !product.ids.some(id => ownedIds.has(id))));
    refreshOutfits();
    const isOwned = product => product.ids.some(id => ownedIds.has(id));
    const isComing = product => product.later && !isOwned(product);
    sweatGrid.replaceChildren(...list.filter(product => !isComing(product)).map(product => productCard(product, isOwned(product))));
    laterGrid.replaceChildren(...list.filter(isComing).map(product => productCard(product, false)));
  }

  page.append(
    h('div', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, h('h1', { class: 'rn-h2' }, '상점'), balance),
      h('p', { class: 'rn-sub' }, `땀방울은 ${Number(wallet.cap).toLocaleString('ko-KR')}까지 모여요`),
      h('p', { class: 'rn-sub' }, LOOK.shopSweatHint),
      fullNotice),
    h('div', { class: 'rn-card rn-card--tinted rn-card--tight rn-row' },
      h('p', { style: { flex: '1', minWidth: '0' } }, '능력치는 달리기로만 올라요. 상점에서는 꾸미기 아이템만 팔아요.'),
      info('상점 안내', INFO.shop)),
    section(LOOK.shape.sectionOutfit, outfits.el),
    section(LOOK.shape.sectionDecor, sweatGrid),
    h('section', {}, card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, performance.name),
      h('p', { class: 'rn-sub' }, performance.note),
      h('p', { class: 'rn-sub' }, LOOK.shopGoalHint)))),
    PAID_SHOP_OPEN ? null : section(WISH.section, card(h('div', { class: 'rn-stack' }, h('p', { class: 'rn-sub' }, WISH.lead), wishList))),
    section('팔지 않는 것', card(h('ul', { class: 'rn-list rn-shop__list' }, notSold.map(name =>
      h('li', { class: 'rn-item' },
        h('span', { class: 'rn-item__thumb' }, icon('lock')),
        h('div', { class: 'rn-item__body' },
          h('div', { class: 'rn-item__title' }, name),
          h('div', { class: 'rn-item__sub' }, '이건 팔지 않아요'))))))),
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
  const unsubscribeCharacter = store.subscribe('character', refreshOutfits);

  return {
    unmount() {
      closeSheet?.();
      unsubscribeWallet();
      unsubscribeInventory();
      unsubscribeCharacter();
    },
  };
}
