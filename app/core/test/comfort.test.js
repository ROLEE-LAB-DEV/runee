// 사용자 편의 묶음 (2026-11-24, 본기지 10번): 상품 카드 하나, 뒤로 가기·같은 화면 다시 그리기 때 자리 기억, 창은 뒤로 가기로 닫힘, 탭 기억.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { SHOP } from '../catalog.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const read = f => readFileSync(join(APP, f), 'utf8');

test('상점: 한 옷에는 한 길(2026-11-26) — 원화 목록과 땀방울 목록에 같은 상품이 함께 있지 않다(두 값을 함께 보이는 카드 0)', () => {
  const keys = new Map();
  for (const [currency, list] of [['money', SHOP.money], ['sweat', SHOP.sweat]]) {
    for (const p of list) {
      const key = p.cat + '|' + p.name;
      const entry = keys.get(key) ?? { money: 0, sweat: 0 };
      entry[currency] += 1;
      keys.set(key, entry);
    }
  }
  for (const [key, entry] of keys) { assert.ok(entry.money <= 1 && entry.sweat <= 1, key); }
  const both = [...keys.values()].filter(e => e.money && e.sweat).length;
  assert.equal(both, 0, `두 값을 함께 보이는 상품 ${both}개`);   // 예전 배색 러닝복 아홉 가지는 땀방울 250만 남겼다
  const shop = read('screens/shop.js');
  assert.ok(shop.includes('mergedProducts()') && shop.includes("'가졌어요'") && shop.includes('!RELEASE && product.moneyPrice'));
  assert.ok(!shop.includes('moneyGrid'));   // 원화 칸이 따로 없다
});

test('화면 자리 기억: 뒤로 가기와 같은 화면 다시 그리기는 스크롤을 돌려주고, 새로 들어간 화면은 맨 위에서 시작한다', () => {
  const app = read('core/app.js');
  assert.ok(app.includes('scrollMemo') && app.includes('restoreScroll(el, wantScroll)'));
  assert.ok(app.includes('key === lastKey ? scrollMemo.get(key) : viaBack ? scrollMemo.get(key) : 0'));
  assert.ok(app.includes("typeof window !== 'undefined'"));   // 시험(node)에서도 불러올 수 있다
  assert.ok(app.includes('memo: { get:'));
});

test('고른 탭을 기억한다: 대회 종류·내 기록 칸·꾸미기 칸', () => {
  assert.ok(read('screens/contests.js').includes("ctx.memo.set('tab', kind)"));
  assert.ok(read('screens/records.js').includes("ctx.memo.set('tab', key)"));
  assert.ok(read('screens/wardrobe.js').includes("ctx.memo?.set('section', id)"));
});

test('아래에서 올라오는 창은 폰의 뒤로 가기로 닫힌다(기록 한 칸을 쌓고 popstate로 닫고, 단추로 닫으면 되돌린다)', () => {
  const ui = read('core/ui.js');
  assert.ok(ui.includes('history.pushState(token') && ui.includes("window.addEventListener('popstate', onPop)") && ui.includes('history.state === token'));
});
