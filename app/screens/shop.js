import * as features from '../core/features.js';
import { isWearable, previewLook } from './look-preview.js';
import { look as LOOK } from '../copy/look.js';
import { RELEASE } from '../core/release-flag.js';
export function mount(container, ctx) {
  const { catalog, labels, navigate, store, toast, ui, wallet } = ctx;
  const { badge, button, card, h, icon, info, INFO, itemImg, loadCss, note, sheet, soon } = ui;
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

  function buyWithSweat(product) {
    if (product.later || inventory().some(item => item?.id === product.id)) return;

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
            toast(`구매했어요 · ${product.name}`);
          },
        },
        { label: '취소' },
      ],
    });
  }

  const SKIN_KIND = id => (id.startsWith('frame-') ? true : null);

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
    const toggle = lastRun ? button('내 기록으로 보기', event => {
      useMine = !useMine;
      event.currentTarget.textContent = useMine ? '견본 길로 보기' : '내 기록으로 보기';
      draw();
    }, 'sm') : null;
    closeSheet?.();
    closeSheet = sheet({
      title: `${product.name} 미리보기`,
      body: h('div', { class: 'rn-stack rn-shop__preview' }, canvas, caption, toggle,
        h('p', { class: 'rn-sub' }, kind === 'frame' ? '산 틀은 인증 만들기에서 고를 수 있어요.' : '산 지도 테마는 인증 만들기와 오늘의 훈련 지도에서 고를 수 있어요.')),
      actions: owned || product.later ? [{ label: '닫기' }] : [{ label: '사기', cls: 'primary', onclick: () => { setTimeout(() => buyWithSweat(product), 0); } }, { label: '닫기' }],
    });
    draw();
  }

  function productCard(product, currency, owned) {
    const item = catalog.itemById(product.id) ?? product;
    const isMoney = currency === 'money';
    const buy = isMoney
      ? button('폰 앱에서 구매', null, 'ghost block')
      : button(product.later ? '준비 중' : '사기', () => buyWithSweat(product), 'soft block');
    buy.setAttribute('aria-label', `${product.name} ${buy.textContent}`);
    buy.disabled = isMoney || owned || Boolean(product.later);

    return h('article', { class: 'rn-card rn-card--flat rn-shop__product' },
      h('div', { class: 'rn-slot rn-shop__art', 'aria-hidden': 'true' }, itemImg(item)),
      h('h3', { class: 'rn-h3' }, product.name),
      h('div', { class: 'rn-shop__price' },
        isMoney ? h('span', { class: 'rn-num' }, labels.won(product.price)) : coin(product.price)),
      owned || product.later ? h('div', { class: 'rn-shop__badges' },
        owned ? badge('가지고 있어요', 'accent') : null,
        product.later ? soon('나중에') : null) : null,
      h('div', { class: 'rn-shop__product-action' },
        SKIN_KIND(product.id) ? button('미리보기', () => previewSkin(product, owned), 'ghost block') : null,
        isWearable(item) ? button(LOOK.previewButton, () => {
          closeSheet?.();
          closeSheet = previewLook(ctx, item, { actions: owned || product.later || isMoney ? [{ label: LOOK.close }]
            : [{ label: LOOK.buy, cls: 'primary', onclick: () => { setTimeout(() => buyWithSweat(product), 0); } }, { label: LOOK.close }] });
        }, 'ghost block') : null, buy));
  }

  function section(title, content) {
    return h('section', { class: 'rn-stack' }, h('h2', { class: 'rn-h2' }, title), content);
  }

  const balance = h('div', { 'aria-live': 'polite' });
  const fullNotice = h('p', { class: 'rn-sub rn-shop__full', role: 'status' });
  const moneyGrid = h('div', { class: 'rn-grid-2 rn-shop__grid' });
  const sweatGrid = h('div', { class: 'rn-grid-2 rn-shop__grid' });

  function updateBalance() {
    balance.replaceChildren(coin(wallet.total()));
    fullNotice.textContent = wallet.isFull() ? '땀방울이 가득 찼어요. 쓰고 나면 다시 모여요.' : '';
    fullNotice.hidden = !fullNotice.textContent;
  }

  function updateProducts() {
    const ownedIds = new Set(inventory().map(item => item?.id));
    const phase2 = features.petsPhase2(store);   // 2차 상품(phase: 2)은 기능 스위치가 켜졌을 때만
    const shown = list => list.filter(product => (product.phase !== 2 || phase2) && !(product.hidden && !ownedIds.has(product.id)));   // hidden: 그림이 다 오기 전에는 상점에 내놓지 않는다(유료 옷의 약속)
    // 출시 빌드: 결제가 없는 판이라 원화 가격이 붙은 칸은 아예 내놓지 않는다(땀방울 칸만)
    moneyGrid.replaceChildren(...(RELEASE ? [] : shown(money)).map(product => productCard(product, 'money', ownedIds.has(product.id))));
    sweatGrid.replaceChildren(...shown(sweat).map(product => productCard(product, 'sweat', ownedIds.has(product.id))));
  }

  page.append(
    h('div', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, h('h1', { class: 'rn-h2' }, '상점'), balance),
      h('p', { class: 'rn-sub' }, `땀방울은 ${wallet.cap}까지 모여요`),
      fullNotice),
    h('div', { class: 'rn-card rn-card--tinted rn-card--tight rn-row' },
      h('p', { style: { flex: '1', minWidth: '0' } }, '능력치는 달리기로만 올라요. 상점에서는 꾸미기 아이템만 팔아요.'),
      info('상점 안내', INFO.shop)),
    ...(RELEASE ? [] : [section('러닝복·꾸미기', moneyGrid)]),
    section('땀방울로 사기', sweatGrid),
    h('section', {}, card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, performance.name),
      h('p', { class: 'rn-sub' }, performance.note),
      button('주간 목표 보기 ›', () => navigate('goals'), 'soft block')))),
    section('팔지 않는 것', card(h('ul', { class: 'rn-list rn-shop__list' }, notSold.map(name =>
      h('li', { class: 'rn-item' },
        h('span', { class: 'rn-item__thumb' }, icon('lock')),
        h('div', { class: 'rn-item__body' },
          h('div', { class: 'rn-item__title' }, name),
          h('div', { class: 'rn-item__sub' }, '이건 팔지 않아요'))))))),
    section('준비 중인 것', card(h('ul', { class: 'rn-list rn-shop__list' }, later.filter(name => !(name === '펫 러닝 조끼' && features.petsPhase2(store))).map(name =>
      h('li', { class: 'rn-item' },
        h('div', { class: 'rn-item__body' }, h('div', { class: 'rn-item__title' }, name)),
        soon()))))),
    ...(RELEASE ? [] : [note('돈으로 사는 상품은 준비 중이에요.')]));

  updateBalance();
  updateProducts();
  const unsubscribeWallet = store.subscribe('wallet', updateBalance);
  const unsubscribeInventory = store.subscribe('inventory', updateProducts);

  return {
    unmount() {
      closeSheet?.();
      unsubscribeWallet();
      unsubscribeInventory();
    },
  };
}
