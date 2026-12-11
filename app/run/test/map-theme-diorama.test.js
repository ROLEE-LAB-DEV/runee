// 상점 지도 테마 "미니어처 마을"(2026-12-11, briefs/지도-미니어처마을-상점테마.md): 고르면 diorama 그림 방식, 안 고르면 지금 모습(flat).
import assert from 'node:assert/strict';
import test from 'node:test';
import { drawScene, fitView } from '../lib/mapdraw.js';
import { initialMapStyle, styledTheme } from '../lib/mapstyle.js';
import { MAP_THEMES, drawMapThemeIcon, liveThemeName, mapStyleOfSkins, resolveSkins, themeName } from '../lib/skins.js';
import { themes } from '../lib/theme.js';
import { SHOP, itemById } from '../../core/catalog.js';

const ID = 'frame-map-diorama';
const w = 390, h = 420;
const pts = [
  { lat: 37.52, lon: 126.92, d: 0 },
  { lat: 37.53, lon: 126.92, d: 1113 },
  { lat: 37.53, lon: 126.94, d: 2879 },
];
const route = { pts, totalM: 2879 };
const view = fitView(pts, w, h, 35);
const map = {
  bbox: [37.5, 126.9, 37.55, 126.96],
  layers: {
    water: [[37.525, 126.914, 37.525, 126.918, 37.529, 126.918, 37.525, 126.914]],
    park: [[37.524, 126.923, 37.524, 126.929, 37.527, 126.929, 37.524, 126.923]],
    building: [[37.525, 126.927, 37.525, 126.928, 37.526, 126.928, 37.525, 126.927]],
    road_major: [[37.523, 126.925, 37.534, 126.937]],
  },
};
const simple = a => (typeof a === 'number' ? Math.round(a * 1000) / 1000 : typeof a === 'string' || a == null ? a : typeof a);
function draw(theme, options = {}) {
  const calls = [];
  const state = { createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: s => ({ width: s.length * 8 }) };
  const ctx = new Proxy(state, {
    get(target, name) {
      return (...args) => { calls.push({ name, args: args.map(simple), stroke: simple(target.strokeStyle), fill: simple(target.fillStyle) }); return target[name]?.(...args); };
    },
  });
  drawScene(ctx, { w, h, view, map, theme, route, progressM: 1500, options: { compass: false, scaleBar: false, ...options } });
  return calls;
}

test('테마를 고르지 않으면 flat, 미니어처 마을을 가지고 고르면 diorama, 안 가졌으면 flat', () => {
  assert.equal(mapStyleOfSkins(undefined, []), 'flat');
  assert.equal(mapStyleOfSkins({ theme: 'default' }, [{ id: ID }]), 'flat');
  assert.equal(mapStyleOfSkins({ theme: ID }, []), 'flat');   // 사지 않은 테마는 고를 수 없다
  assert.equal(mapStyleOfSkins({ theme: ID }, [{ id: ID }]), 'diorama');
  assert.equal(mapStyleOfSkins({ theme: 'frame-night-s' }, [{ id: 'frame-night-s' }]), 'flat');   // 다른 테마는 색만 바뀐다
  assert.deepEqual(resolveSkins({ theme: ID }, [{ id: ID }]), { frame: 'none', theme: ID });
  assert.equal(themeName(ID), 'diorama');
  assert.equal(themes.diorama.mapStyle, 'diorama');
});

test('미니어처 마을 테마로 그리면 diorama 그림 방식을 탄다(테마만 넘겨도 mapStyle을 넘긴 것과 같다)', () => {
  const byTheme = draw('diorama');
  assert.deepEqual(byTheme, draw('light', { mapStyle: 'diorama' }));
  assert.notDeepEqual(byTheme, draw('light'));
  assert.ok(byTheme.some(c => c.name === 'fillText' && /OpenStreetMap/.test(c.args[0])), '출처 표기는 그대로');
  assert.equal(styledTheme(themes.diorama, 'diorama').ownPalette, true);   // 시안 고유 색(밝은 낮 지도)
  // 기본 테마는 그대로 flat
  assert.deepEqual(draw('game'), draw('game', { mapStyle: 'flat' }));
  assert.equal(themes.game.mapStyle, undefined);
  assert.equal(themes.light.mapStyle, undefined);
});

test('출시 빌드에서는 주소 스위치를 읽지 않는다', () => {
  assert.equal(initialMapStyle({ release: true, search: '?mapStyle=diorama', hash: '' }), 'flat');
  assert.equal(initialMapStyle({ release: true, search: '', hash: '#/run?mapStyle=board' }), 'flat');
  assert.equal(initialMapStyle({ release: false, search: '?mapStyle=diorama', hash: '' }), 'diorama');
  assert.equal(initialMapStyle({ release: false, search: '', hash: '' }), 'flat');
});

test('상품: 땀방울로만, 다른 지도 테마와 같은 값·같은 분류, 능력치 0', () => {
  const product = SHOP.sweat.find(p => p.id === ID);
  const night = SHOP.sweat.find(p => p.id === 'frame-night-s');
  assert.ok(product);
  assert.equal(product.price, night.price);
  assert.equal(product.cat, night.cat);
  assert.ok(!product.hidden && !product.later);
  assert.ok(!SHOP.money.some(p => p.id === ID), '돈(원화)으로 팔지 않는다');
  assert.equal(product.bonus, undefined);
  const item = itemById(ID);
  assert.ok(!item || !item.bonus || Object.keys(item.bonus).length === 0, '능력치 0');
  assert.ok(MAP_THEMES.find(t => t.id === ID).codeIcon);
});

test('달리는 중 지도: 그림 방식이 붙은 테마만 바꾸고 나머지는 지금처럼 game', () => {
  assert.equal(liveThemeName(null), 'game');
  assert.equal(liveThemeName('night'), 'game');
  assert.equal(liveThemeName('snow'), 'game');
  assert.equal(liveThemeName('diorama'), 'diorama');
});

test('코드로 그린 아이콘: 미니어처 마을만 그리고 다른 id는 그리지 않는다', () => {
  const calls = [];
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }) }, {
    get(target, name) { return name in target ? target[name] : (...args) => { calls.push(name); }; },
    set(target, name, value) { target[name] = value; return true; },
  });
  assert.equal(drawMapThemeIcon(ctx, 'frame-map-snow', 96, 96), false);
  assert.equal(calls.length, 0);
  assert.equal(drawMapThemeIcon(ctx, ID, 96, 96), true);
  assert.ok(calls.includes('roundRect') && calls.includes('arc'));
});
