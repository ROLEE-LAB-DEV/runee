(() => {
  const screens = {};
  const state = { screen: null, params: {}, bodyChange: true };
  const pages = {
    home: '홈', newrun: '새 기록 도착', growth: '성장 보고', cert: '미니맵 인증',
    races: '대회 목록', racedetail: '대회 상세', gear: '장비·아이템',
    itemdetail: '아이템 상세', forge: '대장간', shop: '상점', records: '내 기록'
  };
  const tabs = { home: '홈', races: '대회', gear: '장비', shop: '상점', records: '내 기록' };
  const icons = {
    home: ['홈', 'coral'], races: ['컵', 'gold'], gear: ['장', 'mint'],
    shop: ['점', 'gold'], records: ['록', 'mint'], cert: ['길', 'mint'],
    sweat: ['땀', 'mint'], growth: ['성', 'coral'], bell: ['알', 'gold']
  };
  const root = document.querySelector('#screen');
  const header = document.querySelector('.topbar');
  const tabBar = document.querySelector('.tabs');
  const shortcutBar = document.querySelector('.shortcuts nav');
  const toastNode = document.querySelector('.toast');
  const frame = document.querySelector('.phone-frame');
  let toastTimer;
  let cleanup;
  let serial = 0;

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2), value);
      } else if (value !== false && value != null) {
        node.setAttribute(key, value === true ? '' : value);
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child != null && child !== false) node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }

  function icon(key, appearance = icons[key] || ['·', 'coral']) {
    const [label, tone] = appearance;
    return el('span', { class: 'icon icon-' + tone, 'aria-hidden': 'true' }, label);
  }

  function toast(msg) {
    clearTimeout(toastTimer);
    toastNode.textContent = msg;
    toastNode.classList.add('visible');
    toastTimer = setTimeout(() => toastNode.classList.remove('visible'), 2300);
  }

  function hasPage(name) {
    return Object.hasOwn(pages, name) || Object.hasOwn(screens, name);
  }

  function hasTab(name) {
    return Object.hasOwn(tabs, name);
  }

  function go(name, params = {}) {
    if (!hasPage(name)) name = 'home';
    if (state.screen !== name) {
      const depth = history.state?.runee?.depth || 0;
      history.pushState({ runee: { name, params, depth: depth + 1 } }, '', '#' + name);
    } else {
      const depth = history.state?.runee?.depth || 0;
      history.replaceState({ runee: { name, params, depth } }, '', '#' + name);
    }
    show(name, params);
  }

  function back() {
    if (history.state?.runee?.depth > 0) {
      history.back();
      return;
    }
    const parent = { growth: 'newrun', racedetail: 'races', itemdetail: 'gear', forge: 'gear' };
    const name = parent[state.screen] || 'home';
    history.replaceState({ runee: { name, params: {}, depth: 0 } }, '', '#' + name);
    show(name);
  }

  function syncLocation() {
    const hash = location.hash.slice(1);
    const name = hasPage(hash) ? hash : 'home';
    const entry = history.state?.runee;
    const params = entry?.name === name ? entry.params : {};
    if (state.screen !== name || state.params !== params) show(name, params);
  }

  function show(name, params = {}) {
    if (typeof cleanup === 'function') cleanup();
    state.screen = name;
    state.params = params;
    const screen = Object.hasOwn(screens, name) ? screens[name] : null;
    const title = screen?.title || pages[name];
    const activeTab = screen?.tab || (hasTab(name) ? name : null);
    document.title = name === 'home' ? 'runee' : title + ' · runee';
    header.replaceChildren();
    if (name === 'home') {
      header.append(
        el('span', { class: 'wordmark' }, 'runee'),
        el('div', { class: 'header-tools' },
          el('span', { class: 'wallet', 'aria-label': '땀방울 ' + RUNEE_DATA.me.sweat }, icon('sweat'), RUNEE_DATA.me.sweat),
          el('button', { type: 'button', class: 'alert-button', 'aria-label': '새 기록 알림', onclick: () => go('newrun') },
            icon('bell'), el('span', { class: 'alert-dot' })))
      );
    } else {
      if (!activeTab) header.append(el('button', {
        type: 'button', class: 'back-button', 'aria-label': '뒤로가기', onclick: back
      }, '‹'));
      header.append(el('span', { class: 'screen-title' }, title));
    }
    header.append(el('small', { class: 'prototype-mark' }, '설명용 시안'));
    tabBar.hidden = !activeTab;
    tabBar.replaceChildren(...Object.entries(tabs).map(([key, label]) =>
      el('button', { type: 'button', class: 'tab', 'aria-current': activeTab === key ? 'page' : null, onclick: () => go(key) },
        icon(key), el('span', {}, label))));
    for (const link of shortcutBar.children) {
      if (link.hash === '#' + name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    root.replaceChildren();
    root.append = (...kids) => Element.prototype.append.apply(root, kids.filter(k => k != null && k !== false));
    root.dataset.screen = name;
    cleanup = screen ? screen.render(root, params) : null;
    if (!screen) {
      root.append(el('section', { class: 'card placeholder' },
        icon(name), el('h1', {}, '준비 중이에요'), el('p', {}, title + ' 화면은 다음에 만나요.')));
    }
    root.scrollTop = 0;
    root.focus({ preventScroll: true });
  }

  function bar(value, max, label, tone = 'coral') {
    const percent = Math.max(0, Math.min(100, value / max * 100));
    return el('div', {
      class: 'meter meter-' + tone, role: 'progressbar', 'aria-label': label,
      'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': Math.min(value, max)
    }, el('span', { style: '--fill: ' + percent + '%' }));
  }

  function character(stage, attrs = {}) {
    const images = RUNEE_DATA.me.stageImgs;
    const nearest = Object.keys(images).map(Number).sort((a, b) => Math.abs(a - stage) - Math.abs(b - stage))[0];
    const picture = el('img', { src: images[stage] || images[nearest], alt: '러너 캐릭터', ...attrs });
    const slot = el('div', { class: 'character-image' }, picture);
    picture.addEventListener('error', () => picture.replaceWith(el('span', { class: 'image-fallback' }, '러너')));
    return slot;
  }

  function nextId(prefix) {
    serial += 1;
    return prefix + '-' + serial;
  }

  function fit() {
    const wide = innerWidth >= 700;
    const scale = Math.min(1, innerHeight / 844, innerWidth / 390);
    frame.style.setProperty('--scale', scale);
    frame.style.setProperty('--phone-height', wide ? '844px' : innerHeight / scale + 'px');
    frame.style.setProperty('--phone-width', wide ? '390px' : innerWidth / scale + 'px');
  }

  function reviewBadge() {
    return el('span', { class: 'pill review-badge' }, '검토 중');
  }

  window.RUNEE = { screens, state, go, back, toast, el, icon, bar, character, nextId, reviewBadge };
  document.addEventListener('DOMContentLoaded', () => {
    shortcutBar.append(...Object.entries(pages).map(([key, label]) =>
      el('a', { href: '#' + key, onclick: event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        go(key);
      } }, label)));
    syncLocation();
    fit();
  });
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', syncLocation);
  window.addEventListener('popstate', syncLocation);
})();
