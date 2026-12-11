// 지도 그림 방식 시안(2026-12-11): 기본은 flat이고, 스위치가 없으면 지금과 같은 그리기 길을 탄다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { drawScene, fitView } from '../lib/mapdraw.js';
import { DEFAULT_MAP_STYLE, MAP_STYLES, getMapStyle, mapStyleFromUrl, resolveMapStyle, setMapStyle, styledTheme } from '../lib/mapstyle.js';
import { themes } from '../lib/theme.js';

const w = 390;
const h = 420;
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
    waterway: [[37.527, 126.919, 37.532, 126.924]],
    park: [[37.524, 126.923, 37.524, 126.929, 37.527, 126.929, 37.524, 126.923]],
    building: [[37.525, 126.927, 37.525, 126.928, 37.526, 126.928, 37.525, 126.927]],
    road_major: [[37.523, 126.925, 37.534, 126.937]],
    road_minor: [[37.523, 126.927, 37.534, 126.929]],
    path: [[37.526, 126.926, 37.528, 126.929]],
  },
};

const simple = a => (typeof a === 'number' ? Math.round(a * 1000) / 1000 : typeof a === 'string' || a == null ? a : typeof a);

function recordingContext() {
  const calls = [];
  const state = {
    createLinearGradient: () => ({ addColorStop() {} }),
    measureText: str => ({ width: str.length * 8 }),
  };
  const ctx = new Proxy(state, {
    get(target, name) {
      return (...args) => {
        calls.push({ name, args: args.map(simple), stroke: simple(target.strokeStyle), fill: simple(target.fillStyle) });
        return target[name]?.(...args);
      };
    },
  });
  return { ctx, calls };
}

function draw(theme, options = {}) {
  const { ctx, calls } = recordingContext();
  drawScene(ctx, { w, h, view, map, theme, route, progressM: 1500, options: { compass: false, scaleBar: false, ...options } });
  return calls;
}

test('기본 그림 방식은 flat이고 스위치가 없으면 flat이다', () => {
  assert.equal(DEFAULT_MAP_STYLE, 'flat');
  assert.equal(MAP_STYLES[0], 'flat');
  assert.equal(getMapStyle(), 'flat');
  assert.equal(resolveMapStyle(undefined), 'flat');
  assert.equal(resolveMapStyle('없는값'), 'flat');
});

test('주소의 ?mapStyle= 는 검색 부분과 # 뒤 부분 모두 읽고, 모르는 값은 무시한다', () => {
  assert.equal(mapStyleFromUrl('', ''), null);
  assert.equal(mapStyleFromUrl('?mapStyle=board', ''), 'board');
  assert.equal(mapStyleFromUrl('', '#/home?mapStyle=paper'), 'paper');
  assert.equal(mapStyleFromUrl('?mapStyle=diorama', '#/home?mapStyle=paper'), 'diorama');
  assert.equal(mapStyleFromUrl('?mapStyle=neon', ''), null);
  assert.equal(mapStyleFromUrl('?phase=2', '#/run'), null);
});

test('스위치가 없으면 지금(flat)과 똑같은 그리기 호출을 한다', () => {
  for (const theme of ['game', 'light', 'night']) {
    const plain = draw(theme);
    const flat = draw(theme, { mapStyle: 'flat' });
    assert.deepEqual(plain, flat, theme);
    // 지금 방식에는 무늬·둥근 빛이 없다
    assert.ok(!plain.some(c => c.name === 'createPattern' || c.name === 'createRadialGradient'), theme);
  }
});

test('시안 방식은 다른 길을 타고, 끝나면 flat으로 돌릴 수 있다', () => {
  const plain = draw('game');
  for (const style of ['board', 'paper', 'diorama']) {
    const styled = draw('game', { mapStyle: style });
    assert.notDeepEqual(styled, plain, style);
    assert.ok(styled.some(c => c.name === 'fill'), style);
  }
  assert.equal(setMapStyle('board'), 'board');
  assert.notDeepEqual(draw('game'), plain);
  assert.equal(setMapStyle('엉뚱한값'), 'flat');
  assert.deepEqual(draw('game'), plain);
});

test('색 묶음: flat은 받은 테마 그대로, 기본 테마는 시안 고유 색, 다른 테마는 그 테마 색에서 끌어낸다', () => {
  assert.equal(styledTheme(themes.game, 'flat'), themes.game);
  const board = styledTheme(themes.game, 'board');
  assert.equal(board.ownPalette, true);
  assert.notDeepEqual(board.map_bg, themes.game.map_bg);
  assert.equal(styledTheme(themes.light, 'board').ownPalette, true);
  const night = styledTheme(themes.night, 'board');
  assert.equal(night.ownPalette, false);
  assert.deepEqual(night.map_bg, themes.night.osm.land);
  assert.deepEqual(night.route_done, themes.night.route_done);   // 다른 테마의 길 색은 건드리지 않는다
  assert.equal(themes.game.mapStyle, undefined);   // 원래 테마는 바뀌지 않는다
});

test('시안 방식에서도 출처 표기는 그대로 그린다', () => {
  for (const style of ['flat', 'board', 'paper', 'diorama']) {
    const calls = draw('game', { mapStyle: style });
    assert.ok(calls.some(c => c.name === 'fillText' && /OpenStreetMap/.test(c.args[0])), style);
  }
});
