import test from 'node:test';
import assert from 'node:assert/strict';
import { installNavigation } from '../navigation.js';

function fixture({ web = true, hash = '' } = {}) {
  const browser = new EventTarget();
  const stack = [{ hash, state: null }];
  let cursor = 0;
  let exits = 0;
  const entry = () => stack[cursor];
  browser.location = { get hash() { return entry().hash; } };
  browser.history = {
    get state() { return structuredClone(entry().state); },
    replaceState(state, _, hash) { stack[cursor] = { hash, state }; },
    pushState(state, _, hash) { stack.splice(++cursor, Infinity, { hash, state }); },
    go(delta) {
      const next = cursor + delta;
      if (next < 0 || next >= stack.length) return;
      const previous = entry().hash;
      cursor = next;
      browser.dispatchEvent(new Event('popstate'));
      if (previous !== entry().hash) browser.dispatchEvent(new Event('hashchange'));
    },
    back() { this.go(-1); },
  };
  const renders = [], layers = [];
  const nav = installNavigation({
    browser, web,
    render: options => renders.push({ hash: entry().hash, ...options }),
    layer: () => layers.at(-1),
    closeLayer: item => { assert.equal(item, layers.pop()); },
    exit: () => { exits++; },
  });
  return { nav, browser, renders, layers, get hash() { return entry().hash; }, get exits() { return exits; } };
}

test('아래 탭은 쌓지 않고 같은 탭도 맨 위로 간다. 상점과 설정은 연 화면으로 돌아간다', () => {
  const { nav, browser, renders } = fixture();
  nav.navigate('#/growth', { tab: 'character' });
  nav.navigate('#/shop');
  nav.navigate('#/settings', { parentTab: 'character' });
  assert.equal(nav.tab(), 'character');
  browser.history.back();
  assert.deepEqual(renders.at(-1), { hash: '#/shop', back: true, quiet: true });
  nav.navigate('#/records', { tab: 'records' });
  nav.navigate('#/contests', { tab: 'contests' });
  nav.navigate('#/contests', { tab: 'contests' });
  assert.deepEqual(renders.at(-1), { hash: '#/contests', resetScroll: true, quiet: true });
  browser.history.back();
  assert.equal(browser.location.hash, '#/home');
  browser.history.back();
  assert.equal(browser.location.hash, '#/home');
});

test('뒤로 가기는 창 두 겹과 가져오기 영역을 하나씩 닫고 그 뒤 홈으로 간다', () => {
  const { nav, browser, layers, renders } = fixture();
  nav.navigate('#/run', { tab: 'run' });
  layers.push('가져오기', '지도', '옷 그림 받기');
  nav.syncLayer();
  for (const expected of [2, 1, 0]) {
    browser.history.back();
    assert.equal(layers.length, expected);
    assert.equal(browser.location.hash, '#/run');
    assert.equal(renders.length, 1);
  }
  browser.history.back();
  assert.equal(browser.location.hash, '#/home');
});

test('창을 단추로 닫거나 창에서 하위 화면을 열어도 기록 탭이 부모로 남는다', () => {
  const { nav, browser, layers } = fixture();
  nav.navigate('#/records', { tab: 'records' });
  layers.push('기록');
  nav.syncLayer();
  layers.pop();
  nav.syncLayer();
  assert.equal(browser.location.hash, '#/records');
  layers.push('기록');
  nav.syncLayer();
  nav.navigate('#/run?runId=1');
  layers.pop();
  nav.syncLayer();
  browser.history.back();
  assert.equal(browser.location.hash, '#/records');
});

test('안드로이드 WebView의 홈은 방문 기록의 맨 앞이다. App 뒤로 가기는 홈에서 종료를 부른다', () => {
  const f = fixture({ web: false, hash: '#/settings' });
  f.nav.back({ native: true });
  assert.equal(f.hash, '#/home');
  assert.equal(f.exits, 0);
  const rendersBefore = f.renders.length;
  f.browser.history.back();
  assert.equal(f.renders.length, rendersBefore);
  f.nav.back({ native: true });
  assert.equal(f.exits, 1);
});
