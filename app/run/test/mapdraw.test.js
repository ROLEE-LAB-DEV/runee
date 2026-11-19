import assert from 'node:assert/strict';
import test from 'node:test';
import { drawScene, fitView, kilometerMarks, panView, pointAt, project, unproject, zoomView } from '../lib/mapdraw.js';
import { css, themes } from '../lib/theme.js';
import { bboxForRoute } from '../lib/osmcompact.js';
import { createMapStore } from '../lib/mapstore.js';
import { playbackDistance, prepareRoute, visibleRoute } from '../lib/geo.js';

const w = 390;
const h = 420;
const pts = [
  { lat: 37.52, lon: 126.92, d: 200 },
  { lat: 37.53, lon: 126.92, d: 1313.2 },
  { lat: 37.53, lon: 126.94, d: 3079.1 },
];
const route = { pts, totalM: 3279.1, startHidden: true, endHidden: true, hideAll: false };
const view = fitView(pts, w, h, 35);
const bare = { grid: false, km: false, compass: false, scaleBar: false, credit: false, frame: false, names: false };
const scene = { w, h, view, route, theme: 'game' };
const map = {
  v: 1,
  bbox: [37.5, 126.9, 37.55, 126.96],
  source: 'osm',
  layers: {
    water: [[37.525, 126.914, 37.525, 126.918, 37.529, 126.918, 37.525, 126.914]],
    waterway: [[37.527, 126.919, 37.532, 126.924]],
    park: [[37.524, 126.923, 37.524, 126.929, 37.527, 126.929, 37.524, 126.923]],
    building: [[37.525, 126.927, 37.525, 126.928, 37.526, 126.928, 37.525, 126.927]],
    road_major: [[37.523, 126.925, 37.534, 126.937]],
    road_minor: [[37.523, 126.927, 37.534, 126.929]],
    path: [[37.526, 126.926, 37.528, 126.929]],
  },
  names: {
    roads: [{ name: '새벽길', p: [37.523, 126.925, 37.534, 126.937] }],
    places: [{ name: '한강공원', lat: 37.526, lon: 126.928, kind: 'park' }],
  },
};

function recordingContext() {
  const calls = [];
  const state = {
    createLinearGradient: () => ({
      stops: [],
      addColorStop(offset, color) { this.stops.push([offset, color]); },
    }),
    measureText: str => ({ width: str.length * 8 }),
  };
  const ctx = new Proxy(state, {
    get(target, name) {
      return (...args) => {
        calls.push({ name, args, stroke: target.strokeStyle, fill: target.fillStyle });
        return target[name]?.(...args);
      };
    },
  });
  return { ctx, calls };
}

function errorMeters(a, b) {
  return 111320 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180));
}

test('project and unproject round-trip within a centimeter', () => {
  for (const point of pts) {
    const { x, y } = project(view, w, h, point.lat, point.lon);
    assert.ok(errorMeters(point, unproject(view, w, h, x, y)) < 0.01);
  }
  assert.ok(project(view, w, h, 37.54, view.lon).y < h / 2);
});

test('fitView includes all visible points within the margin', () => {
  for (const point of pts) {
    const { x, y } = project(view, w, h, point.lat, point.lon);
    assert.ok(x >= 35 - 1e-7 && x <= w - 35 + 1e-7);
    assert.ok(y >= 35 - 1e-7 && y <= h - 35 + 1e-7);
  }
  assert.deepEqual(fitView([pts[0]], w, h, 35), { lat: pts[0].lat, lon: pts[0].lon, mpp: 0.2 });
});

test('viewport and request bounds use the visible coordinates instead of the original endpoints', () => {
  const original = prepareRoute([{ lat: 37.51, lon: 126.92 }, { lat: 37.53, lon: 126.92 }]);
  const { pts: visible } = visibleRoute(original);
  const fit = fitView(visible, w, h, 40);
  assert.ok(fit.mpp < fitView(original.pts, w, h, 40).mpp);
  const [south, , north] = bboxForRoute(visible, { padRatio: 0, minPadLat: 0, minPadLon: 0, q: 0.000001 });
  assert.ok(south > original.pts[0].lat && north < original.pts.at(-1).lat);
  assert.ok(south <= visible[0].lat && north >= visible.at(-1).lat);
});

test('date-line crossings and oversized request areas use a grid without map requests', async () => {
  const crossing = [{ lat: 0, lon: 179.99, d: 0 }, { lat: 0, lon: -179.99, d: 2224 }];
  const wide = [{ lat: 37, lon: 127 }, { lat: 37.3, lon: 127.3 }];
  let requests = 0;
  const store = createMapStore({ storage: null, fetchFn() { requests++; } });
  for (const points of [crossing, wide]) {
    assert.equal(bboxForRoute(points), null);
    assert.equal(fitView(points, w, h).gridOnly, true);
    assert.equal((await store.getMapFor(points)).source, 'none');
  }
  const noPadding = { padRatio: 0, minPadLat: 0, minPadLon: 0, q: 0.002 };
  const origin = { lat: 0, lon: 0 };
  assert.deepEqual(bboxForRoute([origin, { lat: 0.5, lon: 0.5 }], noPadding), [0, 0, 0.5, 0.5]);
  assert.equal(bboxForRoute([origin, { lat: 0.5, lon: 0.502 }], noPadding), null);
  assert.equal(requests, 0);
  const crossingView = fitView(crossing, w, h);
  assert.ok(crossingView.mpp < 10);
  for (const { lat, lon } of crossing) {
    const { x } = project(crossingView, w, h, lat, lon);
    assert.ok(x > 0 && x < w);
  }
  assert.equal(pointAt({ pts: crossing }, 1112).lon, 180);
  const { ctx, calls } = recordingContext();
  drawScene(ctx, { w, h, view: crossingView, map, route: { pts: crossing },
    options: { ...bare, grid: true, credit: true } });
  assert.ok(calls.some(({ name, stroke }) => name === 'stroke' && stroke === css(themes.game.grid, 0.9)));
  assert.ok(calls.some(({ name, stroke }) => name === 'stroke' && stroke === css(themes.game.route_done)));
  assert.ok(!calls.some(({ name, args }) => name === 'fillText' && args[0].startsWith('©')));
});

test('zoomView keeps the anchor fixed through zooming and both scale limits', () => {
  const x = 44;
  const y = 319;
  const anchor = unproject(view, w, h, x, y);
  const results = [2, 1e9, 1e-9].map(factor => zoomView(view, factor, x, y, w, h));
  for (const zoomed of results) {
    const screen = project(zoomed, w, h, anchor.lat, anchor.lon);
    assert.ok(Math.hypot(screen.x - x, screen.y - y) < 1e-6);
  }
  assert.deepEqual(results.map(result => result.mpp), [view.mpp / 2, 0.2, 200]);
});

test('panView shifts the old center by the drag offset', () => {
  const moved = panView(view, -41, 79);
  const { x, y } = project(moved, w, h, view.lat, view.lon);
  assert.ok(Math.hypot(x - (w / 2 - 41), y - (h / 2 + 79)) < 1e-6);
});

test('pointAt interpolates by d, returns a heading, and clamps to visible endpoints', () => {
  const first = pointAt(route, -20);
  const middle = pointAt(route, (pts[0].d + pts[1].d) / 2);
  const last = pointAt(route, 5000);
  assert.deepEqual(first, { lat: pts[0].lat, lon: pts[0].lon, bearingDeg: 0 });
  assert.ok(errorMeters(middle, { lat: 37.525, lon: 126.92 }) < 0.01);
  assert.equal(middle.bearingDeg, 0);
  assert.deepEqual(last, { lat: pts[2].lat, lon: pts[2].lon, bearingDeg: 90 });
  assert.equal(pointAt({ pts: [] }, 0), null);
  assert.equal(pointAt({ ...route, hideAll: true }, 0), null);
});

test('drawScene draws compact layers, progress, labels, and a sprite with a Canvas 2D context', () => {
  const { ctx, calls } = recordingContext();
  const near = { lat: 37.527, lon: 126.928, mpp: 2 };
  const img = { width: 50, height: 100 };
  assert.doesNotThrow(() => drawScene(ctx, {
    ...scene, map, view: near, progressM: 1800, character: { img, heightPx: 48, flip: true, bob: 0.25 },
  }));
  const text = calls.filter(call => call.name === 'fillText').map(call => call.args[0]);
  assert.ok(text.includes('© OpenStreetMap contributors'));
  assert.ok(text.includes('100 m'));
  assert.ok(text.includes('N'));
  assert.ok(text.includes('새벽길'));
  assert.ok(calls.some(call => call.name === 'drawImage' && call.args[0] === img));
  assert.ok(calls.some(call => call.name === 'setLineDash' && call.args[0].length > 0));
  assert.ok(calls.some(call => call.name === 'stroke' && call.stroke === css(themes.game.route_done)));
});

test('hideAll never traces a route, flags, or character and displays 길 숨김', () => {
  const { ctx, calls } = recordingContext();
  drawScene(ctx, {
    ...scene, route: { ...route, hideAll: true }, options: { ...bare, km: true },
    character: { img: { width: 40, height: 40 } }, progressM: 1000,
  });
  assert.deepEqual(calls.filter(call => call.name === 'fillText').map(call => call.args[0]), ['길 숨김']);
  assert.ok(!calls.some(call => ['moveTo', 'lineTo', 'stroke', 'drawImage'].includes(call.name)));
});

test('zoomed-out detail and off-screen geometry are skipped', () => {
  const { ctx, calls } = recordingContext();
  const remote = Array.from({ length: 4000 }, () => [35, 127, 35.002, 127.002, 35.002, 127, 35, 127]);
  drawScene(ctx, {
    ...scene, route: null, options: bare, view: { lat: 37.527, lon: 126.928, mpp: 2 },
    map: { ...map, layers: { building: remote } },
  });
  assert.ok(!calls.some(call => call.name === 'lineTo'));
  drawScene(ctx, {
    ...scene, route: null, options: bare, view: { lat: 37.527, lon: 126.928, mpp: 10 },
    map: { ...map, layers: { building: map.layers.building, road_minor: map.layers.road_minor, path: map.layers.path } },
  });
  assert.ok(!calls.some(call => call.name === 'lineTo'));
});

test('drawScene leaves a gap at a GPX segment break', () => {
  const { ctx, calls } = recordingContext();
  const segments = [
    { lat: 37.525, lon: 126.925, d: 0 },
    { lat: 37.526, lon: 126.925, d: 111 },
    { lat: 37.529, lon: 126.93, d: 111, segBreak: true },
    { lat: 37.530, lon: 126.93, d: 222 },
  ];
  drawScene(ctx, {
    ...scene, view: { lat: 37.527, lon: 126.928, mpp: 2 }, options: bare,
    route: { pts: segments, totalM: 222, startHidden: true, endHidden: true },
  });
  const commands = calls.filter(call => ['moveTo', 'lineTo'].includes(call.name));
  assert.deepEqual(commands.slice(0, 4).map(call => call.name), ['moveTo', 'lineTo', 'moveTo', 'lineTo']);
  assert.deepEqual(pointAt({ pts: segments }, 111), { lat: 37.529, lon: 126.93, bearingDeg: 0 });
});

const separated = [
  [{ lat: 37.525, lon: 126.925, d: 500 }, { lat: 37.526, lon: 126.925, d: 1500 }],
  [{ lat: 37.529, lon: 126.930, d: 2500 }, { lat: 37.530, lon: 126.930, d: 3500 }],
];
const splitRoute = { pts: separated.flat(), segments: separated, totalM: 4000,
  startHidden: true, endHidden: true };
const splitView = { lat: 37.527, lon: 126.928, mpp: 2 };

test('both the dashed and completed paths start a new subpath on each visible segment', () => {
  for (const progressM of [0, 4000]) {
    const { ctx, calls } = recordingContext();
    drawScene(ctx, { ...scene, route: splitRoute, view: splitView, options: bare, progressM });
    const stroke = calls.findIndex(call => call.name === 'stroke');
    assert.ok(stroke > 0);
    const paths = calls.slice(0, stroke).filter(call => ['moveTo', 'lineTo'].includes(call.name));
    assert.deepEqual(paths.map(({ name }) => name), ['moveTo', 'lineTo', 'moveTo', 'lineTo']);
    for (const [i, { args: [x, y] }] of paths.entries()) {
      const { lat, lon } = splitRoute.pts[i];
      const expected = project(splitView, w, h, lat, lon);
      assert.ok(Math.hypot(x - expected.x, y - expected.y) < 1e-8);
    }
  }
});

test('playback jumps without a trail across the gap and leaves out invisible kilometer markers', () => {
  assert.equal(playbackDistance(splitRoute, 0.49), 1480);
  assert.equal(playbackDistance(splitRoute, 0.5), 2500);
  assert.deepEqual(pointAt(splitRoute, 2000), { lat: 37.529, lon: 126.93, bearingDeg: 0 });
  const { ctx, calls } = recordingContext();
  drawScene(ctx, { ...scene, route: splitRoute, view: splitView, progressM: 2000,
    character: { img: { width: 30, height: 60 } }, options: bare });
  const atStart = project(splitView, w, h, 37.529, 126.93);
  const [x, y] = calls.find(({ name }) => name === 'ellipse').args;
  assert.ok(Math.hypot(x - atStart.x, y - atStart.y) < 1e-8);
  assert.equal(calls.filter(({ name }) => name === 'arc').length, 0); // hidden endpoints have no dots
  assert.equal(calls.filter(({ name }) => name === 'drawImage').length, 1);

  const marks = recordingContext();
  drawScene(marks.ctx, { ...scene, route: splitRoute, view: splitView, options: { ...bare, km: true } });
  assert.deepEqual(marks.calls.filter(({ name }) => name === 'fillText'), []);
  assert.equal(marks.calls.filter(({ name, args }) => name === 'arc' && args[2] === 3.5).length, 2);

  const replay = recordingContext();
  drawScene(replay.ctx, { ...scene, route: splitRoute, view: splitView, progressM: 2600,
    options: { ...bare, km: true, showKmNumbers: true } });
  assert.deepEqual(replay.calls.filter(({ name }) => name === 'fillText').map(({ args }) => args[0]), ['1']);
});

test('privacy gradients reach zero at cuts and keep the same opacity through playback progress', () => {
  const pts = [
    { lat: 37.525, lon: 126.925, d: 0 },
    { lat: 37.53, lon: 126.925, d: 1000 },
  ];
  const theme = themes.game;
  const { ctx, calls } = recordingContext();
  drawScene(ctx, {
    ...scene, view: fitView(pts, w, h, 35), options: bare, progressM: 60,
    route: { ...route, pts, totalM: 1000, startFadeM: 120, endFadeM: 120 },
  });
  const gradients = calls.filter(call => call.name === 'stroke' && call.stroke?.stops)
    .map(call => call.stroke.stops);
  assert.deepEqual(gradients[0], [[0, css(theme.route_future, theme.route_future_alpha / 2)],
    [1, css(theme.route_future, theme.route_future_alpha)]]);
  assert.deepEqual(gradients[1], [[0, css(theme.route_future, theme.route_future_alpha)],
    [1, css(theme.route_future, 0)]]);
  assert.ok(gradients.some(stops => stops[0][1] === css(theme.route_done, 0)
    && stops[1][1] === css(theme.route_done, 0.5)));
  assert.ok(!calls.some(call => call.name === 'arc'));

  const still = recordingContext();
  drawScene(still.ctx, {
    ...scene, view: fitView(pts, w, h, 35), options: bare,
    route: { ...route, pts, totalM: 1000, startFadeM: 120, endFadeM: 120 },
  });
  assert.ok(still.calls.some(call => call.name === 'stroke' && call.stroke?.stops?.[0][1] === css(theme.route_done)
    && call.stroke.stops[1][1] === css(theme.route_done, 0)));
});

test('kilometer marks skip gaps, label only passed points during replay, and follow the initial reveal', () => {
  const marks = options => kilometerMarks(splitRoute, options).map(({ km, passed, numbered }) => [km, passed, numbered]);
  assert.deepEqual(marks(), [[1, true, false], [3, true, false]]);
  assert.deepEqual(marks({ progressM: 2600, showNumbers: true }), [[1, true, true], [3, false, false]]);
  assert.deepEqual(marks({ progressM: 2600, reveal: true }), [[1, true, false]]);
  assert.deepEqual(kilometerMarks({ ...splitRoute, allHidden: true }), []);
});

test('a loading map leaves the revealed path and runner visible without drawing the unrevealed path', () => {
  const { ctx, calls } = recordingContext();
  const image = { width: 30, height: 60 };
  drawScene(ctx, { ...scene, route: splitRoute, view: splitView, map, progressM: 1100, character: { img: image },
    options: { ...bare, names: true, credit: true, reveal: true, mapOpacity: 0 } });
  assert.ok(calls.some(call => call.name === 'stroke' && call.stroke === css(themes.game.route_done)));
  assert.ok(calls.some(call => call.name === 'drawImage' && call.args[0] === image));
  assert.ok(!calls.some(call => call.name === 'fillText' || (call.name === 'setLineDash' && call.args[0].length)));
});

test('pointAt keeps the travel heading when endpoint distances repeat', () => {
  const eastbound = { pts: [pts[1], pts[2]] };
  const withStops = {
    pts: [pts[1], { ...pts[1], t: 20 }, pts[2], { ...pts[2], t: 900 }, { ...pts[2], t: 920 }],
  };
  assert.deepEqual(pointAt(withStops, 0), pointAt(eastbound, 0));
  assert.deepEqual(pointAt(withStops, 5000), pointAt(eastbound, 5000));
});
