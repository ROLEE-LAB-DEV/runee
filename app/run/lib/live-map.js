import { h, button } from '../../core/ui.js';
import { LIVE_RUN } from '../../copy/live-run.js';
import { createMapStore } from './mapstore.js';
import { drawScene, panView, project } from './mapdraw.js';
import { themes } from './theme.js';
import { cellsAround } from './maptiles.js';
import { liveThemeName } from './skins.js';

export const MAP_INTERVAL_MS = 2500;
const PIXELS = 4;
const START_VIEW = { lat: 0, lon: 0, mpp: 1.8, wrapLongitude: true };

// 이미 받은 웹 자료나 폰 앱에 묶인 같은 출처의 파일만 읽는다.
export function liveMapReader({ native = false, location = globalThis.location, caches = globalThis.caches,
  fetch = globalThis.fetch, serviceWorker = globalThis.navigator?.serviceWorker } = {}) {
  return async (address, { signal } = {}) => {
    signal?.throwIfAborted();
    const url = new URL(address);
    if (url.origin !== location?.origin) throw new Error('기기에 있는 지도만 읽을 수 있어요.');
    if (native && url.hostname === 'localhost') return fetch(url, { signal, redirect: 'error' });
    let stored;
    try { stored = await caches?.match(url.href); } catch { /* 캐시를 못 열면 브라우저에 저장된 응답을 본다. */ }
    signal?.throwIfAborted();
    if (stored) return stored;
    if (serviceWorker?.controller) throw new Error('저장된 지도가 없어요.');
    return fetch(url, { signal, mode: 'same-origin', cache: 'only-if-cached', redirect: 'error' });
  };
}

export function projectLiveRoute(points, view, w, h) {
  const path = [];
  let previous;
  points.forEach((point, i) => {
    const xy = project(view, w, h, point.lat, point.lon);
    if (!previous || point.segBreak || i === points.length - 1 || points[i + 1]?.segBreak ||
        (xy.x - previous.x) ** 2 + (xy.y - previous.y) ** 2 >= PIXELS ** 2) {
      previous = { ...xy, move: !previous || Boolean(point.segBreak) };
      path.push(previous);
    }
  });
  return path;
}

// 밝은 미니어처 마을 지도에서는 인증 그림과 같은 진한 주황 길로 그린다(어두운 지도는 지금 색 그대로)
const ROUTE_INK = { casing: '#11131c', core: '#ffad85' };
const ROUTE_INK_LIGHT = { casing: '#40282e', core: '#ff6234' };
export function drawLiveRoute(ctx, points, view, w, h, light = false) {
  const ink = light ? ROUTE_INK_LIGHT : ROUTE_INK;
  const path = projectLiveRoute(points, view, w, h);
  if (!path.length) return 0;
  ctx.beginPath();
  for (const { x, y, move } of path) {
    if (move) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink.casing;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = ink.core;
  ctx.lineWidth = 4;
  ctx.stroke();

  const start = path[0], last = path.at(-1);
  ctx.beginPath();
  ctx.arc(start.x, start.y, 6, 0, 2 * Math.PI);
  ctx.fillStyle = ink.casing;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#fff';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(last.x, last.y, 5, 0, 2 * Math.PI);
  ctx.fillStyle = ink.core;
  ctx.fill();
  ctx.stroke();
  ctx.font = '24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('🏃', last.x, last.y - 5);
  return path.length;
}

// mapTheme: 고른 지도 테마의 색 테마 이름을 돌려주는 함수(skins.js watchMapTheme). 그림 방식이 붙은 테마(미니어처 마을)만 달리는 중 지도에 쓰고,
// 나머지는 지금처럼 어두운 지도('game')다. 밝은 지도일 때는 element에 data-map-style을 달아 위에 얹힌 글자·단추 색을 맞춘다(live.css).
export function createLiveMap({ native, peekMap, signal, toggle, mapTheme }) {
  const canvas = h('canvas', { role: 'img', 'aria-label': LIVE_RUN.mapLabel });
  const text = h('span', { class: 'j4-live-map-metrics', 'aria-hidden': 'true' });
  const locate = button(LIVE_RUN.locate, () => { following = true; locate.hidden = true; render(); }, 'sm');
  locate.hidden = true;
  const element = h('div', { class: 'j4-live-map', hidden: true }, canvas, text, locate);
  let theme;
  function applyTheme() {
    theme = liveThemeName(mapTheme?.());
    const style = themes[theme]?.mapStyle;
    if (style) element.dataset.mapStyle = style;
    else delete element.dataset.mapStyle;
  }
  applyTheme();
  const maps = createMapStore({ baseUrl: new URL('../mapdata/', import.meta.url).href, fetchFn: liveMapReader({ native }) });
  let points = [];
  let drawn;
  let drawnAt = -Infinity;
  let view = START_VIEW;
  let following = true;
  let timer;
  let frame;
  let gesture;
  let request;
  let area;
  let map;

  const visible = () => !element.hidden && !document.hidden && !signal.aborted;
  function loadBackground() {
    if (!points.length || Math.abs(view.lat) > 85 || Math.abs(view.lon) > 180) return;
    const key = cellsAround([view.lat, view.lon, view.lat, view.lon]).join('|');
    if (key === area) return;
    area = key;
    request?.abort();
    request = undefined;
    const ready = peekMap?.(view);
    if (ready) {
      if (map !== ready) { map = ready; paint(); }
      return;
    }
    const controller = request = new AbortController();
    maps.getMapFor([view], { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      request = undefined;
      if (map === result.map) return;
      map = result.map;
      // 배경을 읽어도 새 위치점의 예약을 앞당기지 않는다.
      paint();
    });
  }

  function paint(route = drawn ?? points) {
    if (!visible()) return false;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const ctx = canvas.getContext('2d');
    if (!w || !h || !ctx) return false;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScene(ctx, { w, h, view, map, theme, options: { frame: false, compass: false, scaleBar: false, names: false } });
    drawLiveRoute(ctx, route, view, w, h, Boolean(themes[theme]?.mapStyle));
    return true;
  }

  function render() {
    if (!visible()) return;
    if (following && points.length) {
      const { lat, lon } = points.at(-1);
      view = { ...view, lat, lon };
    }
    if (!paint(points)) return;
    if (drawn !== points) drawnAt = performance.now();
    drawn = points;
    loadBackground();
  }

  function schedule() {
    if (!visible() || drawn === points || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      render();
    }, Math.max(0, MAP_INTERVAL_MS - (performance.now() - drawnAt)));
  }

  function suspend() {
    clearTimeout(timer);
    timer = undefined;
    if (frame !== undefined) globalThis.cancelAnimationFrame(frame);
    frame = gesture = undefined;
    if (request) {
      request.abort();
      request = area = undefined;
    }
  }

  function dragPaint() {
    if (frame !== undefined) return;
    frame = globalThis.requestAnimationFrame(() => {
      frame = undefined;
      if (paint()) loadBackground();
    });
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || gesture) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX, y = event.clientY;
    // 지도 가장자리에서 안으로 쓸면 숫자로 돌아가고 안쪽에서 끌면 지도가 움직인다.
    const swipe = x - rect.left < 24 ? 1 : rect.right - x < 24 ? -1 : 0;
    if (!swipe && !points.length) return;
    gesture = { id: event.pointerId, x, y, swipe, scale: canvas.clientWidth / rect.width };
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.id || gesture.swipe) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.moving && Math.hypot(dx, dy) < 5) return;
    gesture.moving = true;
    following = false;
    locate.hidden = false;
    view = panView(view, dx * gesture.scale, dy * gesture.scale);
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    dragPaint();
  }, { signal });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerId !== gesture?.id) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (dx * gesture.swipe >= 52 && Math.abs(dx) > Math.abs(dy) * 1.3) toggle();
    gesture = undefined;
  }, { signal });
  for (const event of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, () => { gesture = undefined; }, { signal });
  }
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (drawn === undefined) render();
    else if (paint()) loadBackground();
  }) : null;
  resize?.observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (!visible()) suspend();
    else if (drawn === undefined) render();
    else { loadBackground(); schedule(); }
  }, { signal });
  signal.addEventListener('abort', () => { suspend(); resize?.disconnect(); }, { once: true });
  return {
    element,
    update(next) {
      const last = points.at(-1), fix = next.at(-1);
      if (points === next || (points.length === next.length && last?.t === fix?.t &&
          last?.lat === fix?.lat && last?.lon === fix?.lon)) return;
      points = next;
      schedule();
    },
    /** 고른 지도 테마가 바뀌었을 때 다시 칠한다 */
    retheme() {
      const before = theme;
      applyTheme();
      if (theme !== before) paint();
    },
    readout(value) { if (text.textContent !== value) text.textContent = value; },
    show(on) {
      element.hidden = !on;
      if (on) render();
      else suspend();
    },
    reset() {
      suspend();
      points = [];
      drawn = map = area = undefined;
      drawnAt = -Infinity;
      view = START_VIEW;
      following = true;
      locate.hidden = true;
    },
  };
}
