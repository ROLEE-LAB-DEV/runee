export function mount(container, ctx) {
  const { catalog, labels, navigate, store, toast, ui, wallet } = ctx;
  const { badge, button, card, h, icon, itemImg, loadCss, note, sheet, soon } = ui;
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
              toast(`땀방울이 ${missing} 모자라요, 달리면 쌓여요`);
              return;
            }

            store.set('inventory', [...currentItems, {
              id: product.id, got: new Date().toISOString(), paid: false,
            }]);
            toast(`${product.name} 상품을 샀어요`);
          },
        },
        { label: '취소' },
      ],
    });
  }

  function productCard(product, currency, owned) {
    const item = catalog.itemById(product.id) ?? product;
    const isMoney = currency === 'money';
    const buy = isMoney
      ? button(soon('결제 준비 중'), () => toast('결제는 아직 준비 중이에요'), 'ghost block')
      : button(product.later ? '준비 중' : '사기', () => buyWithSweat(product), 'soft block');
    buy.setAttribute('aria-label', `${product.name} ${buy.textContent}`);
    buy.disabled = owned || (!isMoney && Boolean(product.later));

    return h('article', { class: 'rn-card rn-card--flat rn-shop__product' },
      h('div', { class: 'rn-slot rn-shop__art', 'aria-hidden': 'true' }, itemImg(item)),
      h('h3', { class: 'rn-h3' }, product.name),
      h('div', { class: 'rn-shop__price' },
        isMoney ? h('span', { class: 'rn-num' }, labels.won(product.price)) : coin(product.price)),
      owned || product.later ? h('div', { class: 'rn-shop__badges' },
        owned ? badge('가지고 있어요', 'accent') : null,
        product.later ? soon('나중에') : null) : null,
      h('div', { class: 'rn-shop__product-action' }, buy));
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
    fullNotice.textContent = wallet.isFull() ? '땀방울이 가득 찼어요. 쓰면 다시 쌓여요.' : '';
    fullNotice.hidden = !fullNotice.textContent;
  }

  function updateProducts() {
    const ownedIds = new Set(inventory().map(item => item?.id));
    moneyGrid.replaceChildren(...money.map(product => productCard(product, 'money', ownedIds.has(product.id))));
    sweatGrid.replaceChildren(...sweat.map(product => productCard(product, 'sweat', ownedIds.has(product.id))));
  }

  page.append(
    h('div', { class: 'rn-stack' },
      h('div', { class: 'rn-between' }, h('h1', { class: 'rn-h2' }, '상점'), balance),
      h('p', { class: 'rn-sub' }, `땀방울은 ${wallet.cap}까지 모여요`),
      fullNotice),
    h('div', { class: 'rn-card rn-card--tinted rn-card--tight rn-stack' },
      h('p', {}, '돈으로 사는 것은 모두 확정 상품이에요. 무작위로 뽑는 상품은 없어요.'),
      h('p', {}, '몸 능력치는 달려서만 키워요. 상점에서는 팔지 않아요.')),
    section('외형', moneyGrid),
    section('땀방울로 사기', sweatGrid),
    h('section', {}, card(h('div', { class: 'rn-stack' },
      h('h2', { class: 'rn-h2' }, performance.name),
      h('p', { class: 'rn-sub' }, performance.note),
      h('p', { class: 'rn-sub' }, '주간 목표 1·2·3번째 달성 → 좋음 장비 고르기, 4번째 → 뛰어남 장비 고르기(주 3회씩 달리면 약 4주)'),
      button('주간 목표 보기 ›', () => navigate('goals'), 'soft block')))),
    section('팔지 않는 것', card(h('ul', { class: 'rn-list rn-shop__list' }, notSold.map(name =>
      h('li', { class: 'rn-item' },
        h('span', { class: 'rn-item__thumb' }, icon('lock')),
        h('div', { class: 'rn-item__body' },
          h('div', { class: 'rn-item__title' }, name),
          h('div', { class: 'rn-item__sub' }, '이건 팔지 않아요'))))))),
    section('나중에 열릴 것', card(h('ul', { class: 'rn-list rn-shop__list' }, later.map(name =>
      h('li', { class: 'rn-item' },
        h('div', { class: 'rn-item__body' }, h('div', { class: 'rn-item__title' }, name)),
        soon()))))),
    note('가격은 시안용이에요. 결제 기능이 열리면 따로 알려요.'));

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
