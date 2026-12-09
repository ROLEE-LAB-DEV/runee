import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shareRoute } from '../lib/card.js';
import { exportPng, exportSticker, suggestFileName } from '../lib/export.js';
import { saveFile } from '../../core/native.js';
import { buildRun, prepareRoute, routeSegments } from '../lib/geo.js';
import { parseRouteFile } from '../lib/gpx.js';
import { buildShareData, createShareFrameRenderer, pickTemplate, renderShareStill, sharePreviewArea, SHARE_SECONDS, shareStickerDesign } from '../lib/share-card.js';
import { projectSharePoint, projectTrail, renderDesign, runnerBox, shareLayerOrder, runnerPlacement,
  supportFoot, layerBounds, photoTextBounds, textBounds, tidyTrail, trailMotion } from '../lib/share-design.js';
import { editFor, reduceShareEdit } from '../lib/share-edit.js';
import { PHOTO_MIN_CONTRAST, photoChoice, runnerLockup, TEMPLATES } from '../lib/share-templates.js';
import { ACCENT, INK, PAPER_TEXT, RUNNER_SIZES, SAFE, SHARE_PAPER, routePanelAvailable, runOrdinal, sharePanels, shareRunLook } from '../lib/share-rules.js';
import { saveWithLook } from '../index.js';
import { preloadFrameSkin } from '../lib/skins.js';
import { themes } from '../lib/theme.js';
import { SHARE } from '../../copy/share.js';
import { historySample, HISTORY_SAMPLES, STACK_SAMPLES } from '../../../tools/share-lab/render.mjs';
import { monthForRun, stackForRun } from '../lib/share-history.js';

const run = {
  startedAt: '2026-11-27T19:40:00+09:00', distanceM: 5010, durationSec: 1891,
  title: '파일에서 가져온 제목', place: '공개하지 않은 장소',
};
const route = shareRoute(run, prepareRoute([{ lat: 37.52, lon: 126.90 }, { lat: 37.54, lon: 126.93 }]),
  { hideEndsM: 200 });
const sizes = [[1080, 1920], [1080, 1350], [1080, 1080]];
const [story] = sizes;
const runner = { width: 37, height: 100 };
const cat = { width: 72, height: 100 };
const corgi = { width: 106, height: 100 };
const photo = { width: 720, height: 960 };
const medal = { width: 96, height: 96 };
const sampleMap = { attribution: '© OpenMapTiles © OpenStreetMap contributors', layers: {} };
const byId = (design, id) => design.layers.find(layer => layer.id === id);

function designOf(spec, size = story) {
  const data = buildShareData({ run, route, ...spec });
  return TEMPLATES.find(template => template.id === data.template).make(data, size);
}

function sampleTrails() {
  const index = JSON.parse(readFileSync(new URL('../samples/index.json', import.meta.url), 'utf8'));
  return index.filter(item => item.file.endsWith('.gpx')).map(({ file, id }) => {
    const gpx = readFileSync(new URL(`../samples/${file}`, import.meta.url), 'utf8');
    return { id, route: shareRoute({ id }, prepareRoute(parseRouteFile(file, gpx).points), { hideEndsM: 200 }) };
  });
}

test('사진, 기억한 판, 지나감 순으로 열고 길이 없으면 지나감을 쓴다', () => {
  assert.equal(pickTemplate({ route }), 'passing');
  assert.equal(pickTemplate({ route, remembered: 'diary' }), 'route');
  assert.equal(pickTemplate({ route, remembered: 'route' }), 'route');
  for (const remembered of ['poster', 'photo', 'split', 'passing']) {
    assert.equal(pickTemplate({ route, remembered }), 'passing');
  }
  for (const hidden of [null, { pts: [], segments: [] }, { ...route, allHidden: true }, { ...route, hideAll: true }]) {
    assert.equal(pickTemplate({ route: hidden, remembered: 'diary' }), 'passing');
  }
  assert.equal(pickTemplate({ route, photo, remembered: 'diary' }), 'photo');
  assert.equal(pickTemplate({ route: null, photo }), 'photo');
  assert.equal(buildShareData({ route, template: 'photo' }).template, 'passing');
  assert.equal(buildShareData({ route, template: 'poster', photo }).template, 'poster');
});

test('기록 크게는 날짜와 실제 수치, 가린 길, 지도 출처를 4:5에 담는다', t => {
  offscreenCanvases(t);
  const map = sampleMap;
  const spec = { run: { ...run, startedAt: '2026-11-27T19:42:00+09:00', durationSec: 1812 },
    template: 'proof', route, map, theme: 'night', character: { img: runner } };
  const full = renderShareStill(canvasContext(), spec);
  const h = 1350;
  assert.equal(full.background.colors[0], SHARE_PAPER);
  assert.equal(byId(full, 'date').text, '2026.11.27 (금)');
  assert.equal(byId(full, 'date').inkHeight, .045 * h);
  assert.equal(byId(full, 'start').text, '저녁 7:42 출발');
  const distance = byId(full, 'distance');
  assert.deepEqual([distance.value, distance.unit, distance.inkHeight, distance.reserveValue, distance.tabular],
    ['5.01', 'km', .145 * h, '10.09', true]);
  assert(distance.maxWidth <= .86 * 1080 + 1e-8);
  assert.equal(byId(full, 'time').value, '30분 12초');
  assert.equal(byId(full, 'pace').text, "6'02\"/km");
  const window = byId(full, 'window');
  assert.deepEqual([window.y / h, window.h / h, window.theme], [.657, .25, 'night']);
  assert(window.radius > 0);
  assert.equal(byId(full, 'route').arrival.color, ACCENT);
  assert.equal(byId(full, 'route').arrival.radius, byId(full, 'route').width);
  assert.equal(byId(full, 'credit').text, map.attribution);
  assert(byId(full, 'credit').y < window.y + window.h);
  assert.equal(byId(full, 'privacy').text, '출발·도착 구간은 가렸어요');
  assert.equal(byId(full, 'brand').align, 'right');
  assert.equal(byId(full, 'runner'), undefined);
  const withRunner = renderShareStill(canvasContext(), { ...spec, edit: { runnerSize: 'small' } });
  assert.equal(byId(withRunner, 'runner').height, .09 * h);
  const withoutPace = renderShareStill(canvasContext(), { ...spec, numbers: { pace: false } });
  assert.equal(byId(withoutPace, 'pace'), undefined);
  assert.equal(byId(renderShareStill(canvasContext(), { ...spec, template: 'passing' }), 'time').text, '30분 12초');
  const utc = renderShareStill(canvasContext(), { ...spec, run: {
    ...spec.run, startedAt: '2026-11-26T18:42:00Z', utcOffsetMinutes: 720,
  } });
  assert.equal(byId(utc, 'date').text, '2026.11.27 (금)');
  assert.equal(byId(utc, 'start').text, '아침 6:42 출발');
  for (const [startedAt, date, start] of [
    ['2026-11-27T13:40:00Z', '2026.11.27 (금)', '밤 10:40 출발'],
    ['2026-11-27T15:30:00Z', '2026.11.28 (토)', '밤 12:30 출발'],
  ]) {
    const sheet = renderShareStill(canvasContext(), { ...spec, run: { ...spec.run, startedAt } });
    assert.equal(byId(sheet, 'date').text, date);
    assert.equal(byId(sheet, 'start').text, start);
  }
});

test('기록 크게는 지도나 길이 없으면 창을 접고 기록을 가운데로 옮긴다', t => {
  offscreenCanvases(t);
  const map = sampleMap;
  for (const size of sizes) {
    const spec = { run, route, map, size, template: 'proof' };
    const full = renderShareStill(canvasContext(), spec);
    for (const patch of [{ map: null }, { route: null }, { route: { ...route, allHidden: true } }]) {
      const folded = renderShareStill(canvasContext(), { ...spec, ...patch });
      assert(!folded.layers.some(layer => ['route', 'map-window', 'credit'].includes(layer.kind)));
      assert(byId(folded, 'date').y > byId(full, 'date').y);
      assert(byId(folded, 'time').y <= SAFE.bottom * size[1]);
      assert.equal(Boolean(byId(folded, 'privacy')), patch.route !== null);
    }
    const unhidden = renderShareStill(canvasContext(), { ...spec, route: { ...route, hiddenM: 0 } });
    assert.equal(byId(unhidden, 'privacy'), undefined);
  }
});

test('길 판은 300m부터 열리고 가려진 토막 사이의 거리는 더하지 않는다', () => {
  for (const left of [299.99, 300]) {
    const visible = { ...route, totalM: 500, hiddenM: 500 - left };
    assert.equal(routePanelAvailable(visible), left >= 300);
    assert.equal(buildShareData({ route: visible, template: 'route' }).template, left >= 300 ? 'route' : 'passing');
  }
  assert.equal(routePanelAvailable({ segments: [
    [{ lat: 37.5, lon: 126.9 }, { lat: 37.501, lon: 126.9 }],
    [{ lat: 37.6, lon: 127 }, { lat: 37.601, lon: 127 }],
  ] }), false);
  assert.equal(routePanelAvailable({ ...route, allHidden: true }), false);
});

test('길 판은 지도 전면에서 방향을 유지하고 러너 발과 강조점을 실제 끝점에 둔다', t => {
  offscreenCanvases(t);
  const map = sampleMap;
  const stand = { width: 35, height: 100 };
  for (const sample of sampleTrails()) {
    for (const size of sizes) {
      const h = size[1];
      const spec = { template: 'route', ...sample, map, theme: 'night', showPlace: true, runNth: 12,
        character: { img: runner, stand } };
      const sheet = designOf(spec, size);
      assert.equal(sheet.background.kind, 'map');
      assert.equal(sheet.background.theme, 'night');
      assert.equal(sheet.background.showPlace, false);
      assert.deepEqual(sheet.layers.filter(layer => layer.kind === 'map-window'), []);
      assert.equal(byId(sheet, 'distance').inkHeight, h * .08);
      assert.equal(byId(sheet, 'distance').color, PAPER_TEXT);
      assert.equal(byId(sheet, 'date').text, '11.27 금 · 12번째 러닝');
      const line = byId(sheet, 'route');
      assert.equal(line.rotation, 0);
      assert.equal(line.view.turn, undefined);
      assert.equal(line.arrival.color, ACCENT);
      assert(line.edge.width > 0);
      const projected = projectTrail(line);
      assert(projected.flat().every(({ x, y }) => x >= 0 && x <= 1080 && y >= .40 * h && y <= .90 * h));
      const tip = projected.at(-1).at(-1);
      const posed = byId(sheet, 'runner');
      assert.deepEqual([posed.x, posed.y, posed.align, posed.pose, posed.height], [tip.x, tip.y, 'foot', 'run', h * .14]);
      assert.equal(posed.image.run, runner);
      const steady = projectTrail({ ...line, shift: undefined });
      for (const [i, part] of projected.entries()) for (const [j, point] of part.entries()) {
        assert(Math.abs(point.x - steady[i][j].x - (line.shift?.x ?? 0)) < 1e-8);
        assert(Math.abs(point.y - steady[i][j].y - (line.shift?.y ?? 0)) < 1e-8);
      }
      assert.equal(byId(sheet, 'credit').text, map.attribution);
      assert.equal(byId(sheet, 'credit').y, h * .628);
      const fallback = designOf({ ...spec, map: null }, size);
      assert.deepEqual(fallback.background.colors, [SHARE_PAPER]);
      assert.deepEqual(projectTrail(byId(fallback, 'route')), projected);
      assert.equal(byId(fallback, 'credit'), undefined);
    }
  }
});

test('길 판은 러너 머리와 글줄을 띄우고 지도 받침 합성 뒤 글줄 대비가 3:1 이상이다', t => {
  offscreenCanvases(t);
  const { route } = sampleTrails().find(sample => sample.id === 'riverside-5km');
  const luminance = rgb => rgb.map(byte => byte / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
    .reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
  for (const theme of ['light', 'night']) {
    const spec = { template: 'route', route, theme, map: sampleMap, runNth: 12,
      character: { img: runner, stand: cat, petEnd: { stand: cat, run: corgi } } };
    for (const size of sizes) {
      const sheet = designOf(spec, size);
      const rows = ['distance', 'time', 'date', 'brand'].map(id => byId(sheet, id));
      const text = layerBounds(rows.flatMap(photoTextBounds));
      const plate = byId(sheet, 'record-plate');
      const figure = byId(sheet, 'runner');
      const body = runnerBox({ ...figure, pet: null });
      assert.equal(figure.pet, corgi);
      assert(body.right <= text.left || body.left >= text.right || body.top >= text.bottom + size[1] * .02 - 1e-8);
      assert.equal(plate.kind, 'soft-backing');
      assert.equal(plate.alpha, .40);
      assert(plate.feather > plate.padding);
      assert.deepEqual(plate.rows, rows.flatMap(photoTextBounds));
      assert.deepEqual(plate.color, themes[theme].osm.land);
      assert.equal(sheet.background.mapAlpha, .65);
      assert.equal(sheet.background.featherCoverage, true);
      assert.equal(byId(sheet, 'route').alpha ?? 1, 1);
      const landWeight = 1 - sheet.background.mapAlpha * (1 - plate.alpha);
      for (const row of rows) {
        const front = luminance(row.color.slice(1).match(/../g).map(byte => parseInt(byte, 16)));
        // 지도 무늬가 가장 어둡거나 밝은 두 경우에도 합성 뒤 네 글줄을 읽을 수 있다.
        for (const mapPixel of [0, 255]) {
          const back = luminance(plate.color.map(byte => Math.round(byte * landWeight + mapPixel * (1 - landWeight))));
          assert((Math.max(front, back) + .05) / (Math.min(front, back) + .05) >= PHOTO_MIN_CONTRAST);
        }
      }
    }
  }
});

test('한 주는 주간 거리와 달린 요일만 채우고 안 달린 날은 같은 색 테두리만 그린다', t => {
  offscreenCanvases(t);
  const summary = { week: '2026-11-23', km: 24.15, count: 5, streak: 4, runDays: [1, 2, 4, 5, 0] };
  for (const startedAt of ['2026-11-29T12:00:00+09:00', '2026-11-29T21:00:00+09:00']) {
    const sheet = designOf({ template: 'week', run: { ...run, startedAt }, weekSummary: summary, character: { img: runner } });
    assert.equal(byId(sheet, 'title').text, '11.23–11.29 · 한 주');
    assert.deepEqual(sheet.background.colors, [SHARE_PAPER]);
    const dots = sheet.layers.filter(item => item.kind === 'day-dot');
    assert.equal(dots.length, 7);
    assert.deepEqual(dots.map(dot => dot.filled), [true, true, false, true, true, false, true]);
    assert(dots.every(dot => [INK, PAPER_TEXT].includes(dot.color) && dot.width > 0 && dot.y === story[1] * .345));
    assert.deepEqual(dots.map((_, i) => byId(sheet, 'weekday-' + i).text), SHARE.weekdays);
    assert.deepEqual([byId(sheet, 'distance').value, byId(sheet, 'distance').unit], ['24.15', 'km']);
    assert.equal(byId(sheet, 'runs').text, SHARE.weekRuns(summary.count));
    assert.equal(byId(sheet, 'streak').text, '4주째');
    assert.equal(byId(sheet, 'runner').pose, 'run');
  }
  assert.equal(byId(designOf({ template: 'week', weekSummary: { ...summary, streak: 1 } }), 'streak').text, '첫 주');
});

test('한 주의 보이는 길은 높이 55~78%에, 러너 머리는 요일 글줄보다 2% 이상 아래에 둔다', t => {
  offscreenCanvases(t);
  for (const size of sizes) for (const { route } of sampleTrails()) {
    const h = size[1];
    const spec = { template: 'week', route, character: { img: runner, petEnd: { stand: cat, run: corgi } } };
    const sheet = designOf(spec, size);
    const figure = byId(sheet, 'runner');
    const line = byId(sheet, 'route');
    assert.equal(figure.height, h * .34);
    assert.equal(figure.pet, corgi);
    assert.equal(line.y, h * .55);
    assert(line.projected.flat().every(point => line.y + point.y >= h * .55 && line.y + point.y <= h * .78));
    const tip = line.projected.at(-1).at(-1);
    assert(Math.hypot(figure.x - line.x - tip.x, figure.y - line.y - tip.y) < .01);
    const rows = sheet.layers.filter(item => item.kind === 'text').flatMap(photoTextBounds);
    assert(runnerBox({ ...figure, pet: null }).top >= Math.max(...rows.map(box => box.bottom)) + h * .02 - .01);
    for (const missing of [null, { ...route, hideAll: true }]) {
      const plain = designOf({ ...spec, route: missing, edit: { petHidden: true } }, size);
      assert.equal(byId(plain, 'route'), undefined);
      assert.equal(byId(plain, 'runner').height, h * .34);
      assert.equal(byId(plain, 'runner').pet, null);
    }
  }
});

test('길과 기록 크게의 지도 밖은 낮·밤 각각의 땅 색으로 채운다', t => {
  const { pictures } = offscreenCanvases(t);
  for (const template of ['route', 'proof']) for (const theme of ['light', 'night']) {
    const start = pictures.length;
    renderShareStill(canvasContext(), { template, theme, run, route, size: story, map: { ...sampleMap } });
    const paints = pictures.slice(start).flatMap(picture => picture.calls)
      .filter(([kind]) => kind === '지도 바탕색');
    const land = themes[theme].osm.land;
    const points = paints.filter(([, , color]) => String(color).replaceAll(' ', '').includes(land.join(',')));
    assert(points.some(([, at]) => at === 0) && points.some(([, at]) => at === 1));
  }
});

test('인증 판과 세 비율의 배치·틀·메달·제목·영상 교차표', async t => {
  const { createCanvas } = offscreenCanvases(t);
  for (const [key, value] of Object.entries({
    Image: class {
      complete = true;
      naturalWidth = 1080;
      naturalHeight = 1920;
      set src(_url) { queueMicrotask(() => this.onload()); }
    },
    document: { createElement: () => ({ getContext: () => ({
      drawImage() {},
      getImageData: (x, y) => ({ data: [0, 0, 0, x < 15 || x > 165 || y < 24 || y > 290 ? 255 : 0] }),
    }) }) },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const frame = 'frame-night-river';
  await preloadFrameSkin(frame);
  const second = { ...runner };
  const sprite = { ...runner, frames: [runner, second] };
  const stack = { count: 123, firstDay: '2026-10-05', lastDay: '2026-11-27', weeks: 8, km: 128.4,
    weeklyDays: [3, 1, 0, 4, 5, 3, 3, 4], stage: 2 };
  const common = {
    run, route, photo, map: sampleMap, theme: 'night', runNth: 123, stack,
    character: { img: sprite, petEnd: { stand: corgi, run: corgi } },
    weekSummary: { week: '2026-11-23', km: 24.15, count: 5, streak: 8, runDays: [1, 2, 3, 5, 6] },
    numbers: { pace: true }, title: '금요일 저녁런 5k',
  };
  const table = [
    ['사진 인증', 'photo', true, false],
    ['오늘 기록', 'passing', true, true],
    ['지도', 'route', true, false],
    ['한 주', 'week', true, true],
    ['쌓인 기록', 'then-now', false, true],
    ['기록 크게', 'proof', true, false],
  ];
  for (const [name, template, hasTrail, walks] of table) {
    for (const [i, size] of sizes.entries()) {
      await t.test(`${name} · ${['9:16', '4:5', '1:1'][i]}`, () => {
        const [w, h] = size;
        const spec = { ...common, template, size, frame, medalMark: medal,
          edit: template === 'proof' ? { runnerSize: 'small' } : {} };
        const calls = [];
        const ctx = canvasContext(calls);
        const still = renderShareStill(ctx, spec);
        const area = sharePreviewArea(spec);
        assert(area.scale < 1 && area.x > 0 && area.y > 0);
        assert(calls.some(([, image]) => image === medal));
        assert(calls.at(-1)[1] instanceof Image);
        const lockup = template === 'photo' || template === 'route';
        const heading = { week: '11.23–11.29 · 한 주', 'then-now': '8주 동안 123번 달렸어요' }[template];
        assert.equal(byId(still, lockup ? 'date' : 'title').text,
          heading ?? (lockup ? '11.27 금 · ' + common.title : common.title));
        const text = still.layers.filter(item => ['text', 'credit', 'brand', 'metric'].includes(item.kind));
        assert(text.every(item => item.text || item.value));
        const boxes = text.flatMap(textBounds);
        for (const [j, box] of boxes.entries()) {
          assert(box.left >= w * SAFE.left - .01 && box.right <= w * SAFE.right + .01, box.id);
          assert(box.top >= h * SAFE.top - .01 && box.bottom <= h * SAFE.bottom + .01, box.id);
          for (const other of boxes.slice(j + 1)) {
            assert(box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom,
              `${box.id} · ${other.id}`);
          }
        }
        const line = byId(still, 'route');
        assert.equal(Boolean(line), hasTrail);
        if (line) {
          const figure = byId(still, 'runner');
          const tip = line.arrival.point ?? (line.projected ?? projectTrail(line)).at(-1).at(-1);
          assert.equal(figure.align, 'foot');
          assert(Math.hypot(figure.x - line.x - tip.x, figure.y - line.y - tip.y) < .01);
        }
        const scene = createShareFrameRenderer(createCanvas).forSpec(spec);
        const first = scene.draw(ctx, 0);
        const mid = scene.draw(ctx, .5);
        if (walks) {
          const runners = value => value.layers.filter(layer => layer.kind === 'character');
          assert.deepEqual(runners(first).map(item => [item.x, item.y]), runners(mid).map(item => [item.x, item.y]));
          assert(runners(scene.draw(ctx, .21)).every(item => item.image.run === second));
        }
        assert.deepEqual(scene.draw(ctx, .8), still);
        assert.deepEqual(scene.draw(ctx, 1), still);
        assert.equal(scene.frameKey(.8), scene.frameKey(1));
        assert.equal(byId(renderShareStill(ctx, { ...spec, hideTitle: true }), 'title')?.text, heading);
      });
    }
  }
  assert.deepEqual(sharePanels(common), table.slice(0, -1).map(([, id]) => id));
  assert.deepEqual(sharePanels({ route: null, photo, stack: null }), ['photo', 'passing']);
  assert.equal(pickTemplate({ remembered: 'then-now', stack }), 'then-now');
  assert.equal(pickTemplate({ remembered: 'then-now', stack: null }), 'passing');
  assert.equal(pickTemplate({ remembered: 'week', weekSummary: common.weekSummary }), 'week');
  assert.equal(pickTemplate({ remembered: 'week', weekSummary: { count: 0 } }), 'passing');
  for (const streak of [0, undefined]) {
    assert.equal(byId(designOf({ template: 'week', weekSummary: { ...common.weekSummary, streak } }), 'streak'), undefined);
  }
  const sticker = shareStickerDesign(buildShareData(common), story, 'white');
  assert.equal(byId(sticker, 'title'), undefined);
  assert.equal(byId(sticker, 'date').text, '11.27 금 · ' + common.title);
  const ink = shareStickerDesign(buildShareData(common), story, 'ink');
  for (const [design, color] of [[sticker, '#00000073'], [ink, '#ffffffa6']]) {
    const outlined = design.layers.filter(layer => layer.outline);
    assert.deepEqual(outlined.map(layer => layer.id), ['date', 'brand']);
    assert(outlined.every(layer => layer.outline.width === 1.25 && layer.outline.color === color));
  }
});

test('쌓인 기록은 그날 달리던 러너 한 명과 한 발 뒤의 반려동물을 그린다', t => {
  offscreenCanvases(t);
  const weeklyDays = [4, 0, 3, 4, 6, 0, 7, 2];
  const stack = { weeklyDays, weeks: 8, firstDay: '2026-10-05', lastDay: '2026-11-29', count: 26, km: 128.44, stage: 2 };
  const spec = { template: 'then-now', stack, character: { img: runner, petEnd: { run: corgi } } };
  for (const [w, h] of sizes) {
    const sheet = designOf(spec, [w, h]);
    const figure = byId(sheet, 'runner');
    assert.deepEqual(sheet.layers.filter(layer => layer.kind === 'character'), [figure]);
    assert.equal(figure.image.run, runner);
    assert(figure.height >= h * RUNNER_SIZES.large * .75 && figure.height <= h * RUNNER_SIZES.large);
    assert.equal(figure.align, 'foot');
    assert.equal(figure.footShadow, true);
    assert.equal(figure.pet, corgi);
    const placement = runnerPlacement(figure);
    assert(placement.petLeft < placement.left);
    assert.equal(byId(sheet, 'title').text, '8주 동안 26번 달렸어요');
    assert.equal(byId(sheet, 'period').text, '첫 러닝 10.05 → 26번째 러닝 11.29');
    assert.equal(byId(sheet, 'distance').text, '쌓인 거리 128.4 km');
    assert.equal(byId(sheet, 'stage').text, '2단계 · 첫 발 뗀 러너');   // 외형 9단계 이름(2026-12-09)
    const dots = sheet.layers.filter(item => item.kind === 'day-dot');
    const columns = weeklyDays.map((_, i) => dots.filter(dot => dot.id.startsWith('stack-dot-' + i + '-')));
    assert.deepEqual(columns.map(column => column.length), weeklyDays);
    assert(columns.every(column => column.every((dot, i) => i === 0 || column[i - 1].y > dot.y)));
    assert.deepEqual(dots.filter(dot => dot.color === ACCENT), [columns.at(-1).at(-1)]);
    assert(dots.every(dot => dot.filled && [PAPER_TEXT, ACCENT].includes(dot.color)));
    assert.notEqual(sheet.background.colors[0], designOf({ template: 'week' }, [w, h]).background.colors[0]);
    const text = sheet.layers.map(({ text }) => text).filter(Boolean).concat(SHARE.stackSuggestion, SHARE.stackUnavailable);
    assert.doesNotMatch(text.join(' '), /살\s*빠|살찐|마른|건강해|좋아짐|변신|before|after|체중|체형|몸/i);
  }
  const silhouette = designOf({ ...spec, edit: { silhouette: true }, stack: { ...stack, km: 128, stage: null } });
  assert.equal(byId(silhouette, 'runner').silhouette, PAPER_TEXT);
  assert.equal(byId(silhouette, 'runner').pet, null);
  assert.equal(byId(silhouette, 'distance').text, '쌓인 거리 128 km');
  assert.equal(byId(silhouette, 'stage'), undefined);
});

test('쌓인 기록 견본은 기간 아래에 점을 쌓고 러너와 글이 겹치지 않는다', () => {
  const dense = { weeks: 180, regularDays: [0, 1, 2, 3, 4, 5, 6] };
  const samples = [[STACK_SAMPLES['2주-3번'], 1, 1], [HISTORY_SAMPLES['여-마른'], 1, 1],
    [STACK_SAMPLES['30주-100번넘음'], 1, 1], [STACK_SAMPLES['66주'], 2, 1], [dense, 4, 2]];
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  for (const [sample, group, unit] of samples) {
    const state = historySample(sample);
    assert.deepEqual(historySample(sample).runs, state.runs);
    const stack = stackForRun({ get: key => state[key] }, state.runs.at(-1));
    assert.equal(stack.count, state.runs.length);
    if (stack.weeks === 2) assert.equal(stack.count, 3);
    if (stack.weeks === 8) assert.equal(stack.weeklyDays.slice(1, -1).filter(count => count === 0).length, 1);
    if (stack.weeks === 30) assert(stack.count > 100);
    if (stack.weeks === 66) assert(stack.count >= 190 && stack.count <= 210);
    if (sample.seed) {
      assert(stack.weeklyDays.includes(0));
      assert(stack.weeklyDays.every(count => count >= 0 && count <= 5));
      assert(stack.weeklyDays.filter(count => count >= 2 && count <= 4).length > stack.weeks / 2);
    }
    const counts = Array.from({ length: Math.ceil(stack.weeks / group) }, (_, column) =>
      Math.ceil(stack.weeklyDays.slice(column * group, (column + 1) * group).reduce((a, b) => a + b, 0) / unit));
    for (const [w, h] of sizes) {
      const sheet = designOf({ template: 'then-now', stack, character: { img: runner } }, [w, h]);
      assert.equal(byId(sheet, 'title').text, `${stack.weeks}주 동안 ${stack.count}번 달렸어요`);
      const dots = sheet.layers.filter(item => item.kind === 'day-dot');
      assert.deepEqual(counts.map((_, column) => dots.filter(dot => dot.id.startsWith(`stack-dot-${column}-`)).length), counts);
      if (unit === 1) assert.equal(dots.length, stack.count);
      assert.equal(dots.filter(dot => dot.color === ACCENT).length, 1);
      const key = byId(sheet, 'dot-key');
      const baseline = byId(sheet, 'stack-baseline');
      if (group > 1) {
        assert.equal(key.text, unit === 1 ? '세로 한 줄 = 2주' : '세로 한 줄 = 4주 · 점 하나 = 2번');
        assert.equal(key.x, w * SAFE.right);
        assert(key.y > baseline.y);
      } else assert.equal(key, undefined);
      const top = Math.min(...dots.map(dot => dot.y - dot.radius));
      const period = photoTextBounds(byId(sheet, 'period'))[0];
      const gap = (top - period.bottom) / h;
      assert(gap >= .04 && gap <= .07);
      assert(baseline.y - top <= h * .18);
      assert(Math.abs(Math.max(...dots.map(dot => dot.y + dot.radius)) - baseline.y) < .001);
      for (const [i, dot] of dots.entries()) {
        assert(dot.x - dot.radius >= w * .07 && dot.x + dot.radius <= w * .93);
        for (const other of dots.slice(i + 1)) {
          assert(Math.hypot(dot.x - other.x, dot.y - other.y) >= dot.radius + other.radius);
        }
      }
      const figure = byId(sheet, 'runner');
      const body = runnerBox(figure);
      assert(figure.y <= h * (h === 1920 ? .80 : .88));
      assert(Math.abs((body.left + body.right) / 2 - w * .68) < .001);
      assert(figure.height >= h * .34 * .75 && figure.height <= h * .34);
      const boxes = sheet.layers.filter(item => item.kind === 'text').flatMap(photoTextBounds);
      assert(boxes.every(box => !overlaps(box, body)));
    }
  }
});

test('길 영상은 지도와 카메라를 고정하고 작은 러너가 실제 끝점에서 정지 그림으로 멈춘다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const ctx = canvasContext();
  const spec = { run, route, map: sampleMap, template: 'route', size: story,
    character: { img: runner, stand: { width: 40, height: 100 } } };
  const scene = createShareFrameRenderer(createCanvas).forSpec(spec);
  const still = renderShareStill(ctx, spec);
  const moving = scene.draw(ctx, .5);
  const stop = scene.draw(ctx, 6 / SHARE_SECONDS);
  assert.deepEqual(moving.background, still.background);
  const leg = byId(moving, 'runner');
  const figure = byId(still, 'runner');
  const tip = byId(moving, 'route').tip;
  assert.deepEqual([leg.x, leg.y], [tip.x, tip.y]);
  assert(leg.height < figure.height);
  assert.deepEqual(byId(stop, 'runner'), figure);
  assert.deepEqual(scene.draw(ctx, 1), still);
});

test('일기에서 달리는 러너의 지지발과 가린 길의 도착점이 세 비율 모두 겹친다', t => {
  offscreenCanvases(t);
  const paths = sampleTrails().map(sample => sample.route);
  assert(paths.length >= 3);
  for (const visible of [route, ...paths]) {
    for (const size of sizes) {
      const design = designOf({ template: 'diary', route: visible, character: { img: runner, petEnd: { stand: corgi, scale: .48 } } }, size);
      const window = byId(design, 'window');
      const pair = byId(design, 'runner');
      const trail = byId(design, 'route');
      const path = projectTrail(trail);
      assert.deepEqual(path.map(part => part.length), routeSegments(visible).map(part => part.length));
      const tip = path.at(-1).at(-1);
      const box = runnerBox(pair);
      assert.equal(pair.pose, 'run');
      assert.equal(trail.route, visible);
      assert.equal(trail.color, INK);
      assert.equal(trail.arrival.color, ACCENT);
      assert.equal(pair.x, trail.x + tip.x);
      assert.equal(pair.y, trail.y + tip.y);
      assert(box.left >= window.x && box.right <= window.x + window.w);
      assert(box.top >= window.y && box.bottom <= window.y + window.h);
      for (const part of path) for (const point of part) {
        assert(point.x >= 0 && point.x <= window.w && point.y >= 0 && point.y <= window.h);
      }
    }
  }
});

test('지나감은 세 비율에서 안전 구역과 거리 폭을 지키고 5km와 10km를 같은 키로 그린다', t => {
  offscreenCanvases(t);
  for (const size of sizes) {
    const [w, h] = size;
    const ctx = canvasContext();
    const glyphs = [];
    const units = [];
    let left = 0, scaleX = 1, scaleY = 1;
    const transforms = [];
    ctx.save = () => transforms.push([left, scaleX, scaleY]);
    ctx.restore = () => { [left, scaleX, scaleY] = transforms.pop(); };
    ctx.translate = x => { left += x * scaleX; };
    ctx.scale = (x, y) => { scaleX *= x; scaleY *= y; };
    ctx.measureText = value => {
      const px = Number(/([\d.]+)px/.exec(ctx.font)?.[1]);
      const width = Array.from(value).reduce((sum, char) => sum + (char === '.' ? .28 : .57), 0) * px;
      return { width, actualBoundingBoxAscent: px * .73, actualBoundingBoxDescent: 0 };
    };
    ctx.fillText = (value, x, _y, maxWidth) => {
      if (value === 'km' || value === 'm') {
        const ink = ctx.measureText(value);
        units.push({ right: left + (x + ink.width) * scaleX, h: ink.actualBoundingBoxAscent });
      }
      if (!/^900 /.test(ctx.font) || !/^[\d.]$/.test(value)) return;
      assert.equal(maxWidth, undefined);
      assert.equal(scaleX / scaleY, 1);
      const ink = ctx.measureText(value);
      glyphs.push({ x: left + x * scaleX, w: ink.width * scaleX, h: ink.actualBoundingBoxAscent });
    };
    const spec = { run, route, size, runNth: 12, character: { img: runner } };
    const five = renderShareStill(ctx, spec);
    const fiveGlyphs = glyphs.splice(0);
    const ten = renderShareStill(ctx, { ...spec, run: { ...run, distanceM: 10090 } });
    const tenGlyphs = glyphs.splice(0);
    renderShareStill(ctx, { ...spec, run: { ...run, distanceM: 680 } });
    assert.equal(fiveGlyphs.length, 4);
    assert.equal(tenGlyphs.length, 5);
    assert.equal(glyphs.length, 3);
    assert.equal(units.length, 3);
    assert(units.every(unit => Math.abs(unit.h / fiveGlyphs[0].h - .35) < .001 && unit.right <= w * .93 + .01));
    for (const glyph of [...fiveGlyphs, ...tenGlyphs, ...glyphs]) {
      assert.equal(glyph.h, fiveGlyphs[0].h);
      assert(glyph.h >= h * .11 && glyph.h <= h * .14 + .01);
      assert(glyph.x >= w * .07 - .01 && glyph.x + glyph.w <= w * .93 + .01);
    }
    assert.equal(byId(five, 'title').y, h * .15);
    assert.equal(byId(five, 'date').y, h * .188);
    assert.equal(byId(five, 'date').text, '11.27 금 · 12번째 러닝');
    assert.equal(byId(five, 'time').y, h * .40);
    assert.equal(byId(five, 'distance').maxWidth, w * .86);
    assert.equal(byId(five, 'distance').size, byId(ten, 'distance').size);
    for (const id of ['title', 'date', 'distance', 'time', 'brand']) {
      for (const box of textBounds(byId(ten, id))) {
        assert(box.left >= w * SAFE.left - .01 && box.right <= w * SAFE.right + .01);
        assert(box.top >= h * SAFE.top && box.bottom <= h * SAFE.bottom);
      }
    }
  }
});

test('지나감은 네 시간대 단색 바탕과 밝기에 맞는 글자색을 쓴다', () => {
  for (const [hour, fill, color] of [[5, '#E0EBF3', INK], [8, '#E0EBF3', INK], [9, '#F1ECE2', INK],
    [16, '#F1ECE2', INK], [17, '#382437', PAPER_TEXT], [19, '#382437', PAPER_TEXT], [20, '#141B2A', PAPER_TEXT], [4, '#141B2A', PAPER_TEXT]]) {
    const startedAt = `2026-11-27T${String(hour).padStart(2, '0')}:00:00+09:00`;
    const design = designOf({ run: { ...run, startedAt } });
    assert.deepEqual(design.background.colors, [fill]);
    assert.equal(design.background.lowerColor, undefined);
    assert.equal(byId(design, 'distance').color, color);
    assert.equal(byId(design, 'route').color, color);
  }
});

test('지나감은 가장자리의 끝점을 옮기고 가린 길에 같은 가로세로 배율을 쓴다', t => {
  offscreenCanvases(t);
  const pt = (x, y) => ({ lat: 37.52 + y * .001, lon: 126.9 + x * .001 });
  const edge = [[pt(12, 0), pt(8, 0)], [pt(5, 0), pt(0, 0)]];
  const inside = [[pt(0, -1.5), pt(12, -1.5), pt(11, -1.5)]];
  for (const size of sizes) for (const segments of [inside, edge]) {
    const img = segments === edge ? { width: 70, height: 100 } : runner;
    const design = designOf({ route: { segments }, character: { img } }, size);
    const [w, h] = size;
    const line = byId(design, 'route');
    const figure = byId(design, 'runner');
    const last = line.projected.at(-1);
    const point = line.projected.at(-1).at(-1);
    assert.deepEqual([line.x, line.y, line.w], [w * .08, h * .64, w * .62]);
    assert(Math.abs(line.h - h * .14) < .001);
    assert.deepEqual(line.projected.map(part => part.length), segments.map(part => part.length));
    assert.equal(line.arrival.color, ACCENT);
    assert.equal(line.arrival.point, undefined);
    assert.equal(figure.align, 'foot');
    assert(figure.height >= h * .30 && figure.height <= h * .34);
    assert.equal(figure.flip, point.x < last.at(-2).x);
    assert(Math.abs(figure.x - (line.x + point.x)) < .01 && Math.abs(figure.y - (line.y + point.y)) < .01);
    assert(figure.x >= w * .25 - .01 && figure.x <= w * .75 + .01);
    const points = line.projected.flat();
    assert(points.every(({ x, y }) => x >= 0 && x <= line.w && y >= 0 && y <= line.h));
    assert.equal(line.width, h * .006);
    assert(runnerBox(figure).left >= 0 && runnerBox(figure).right <= w);
    const source = projectTrail({ ...line, inset: line.arrival.radius });
    assertSameTrail(source, line.projected);
  }
});

function assertSameTrail(source, output) {
  const extent = parts => {
    const xs = parts.flat().map(point => point.x);
    const ys = parts.flat().map(point => point.y);
    return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  };
  assert.deepEqual(output.map(part => part.length), source.map(part => part.length));
  const scale = extent(output) / extent(source);
  assert(scale > 0);
  const a = source[0][0], b = output[0][0];
  for (const [i, part] of source.entries()) for (const [j, point] of part.entries()) {
    const target = output[i][j];
    assert(Math.abs(target.x - b.x - (point.x - a.x) * scale) < 1e-7);
    assert(Math.abs(target.y - b.y - (point.y - a.y) * scale) < 1e-7);
  }
}

test('지나감, 락업, 스티커와 영상은 세 비율에서 가린 길의 모양과 방향을 공유한다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const cache = createShareFrameRenderer(createCanvas);
  const ctx = canvasContext();
  const wiggle = Array.from({ length: 181 }, (_, i) => ({
    lat: 37.52 + i % 2 * .00016, lon: 126.90 + i * .00006,
  }));
  const spec = { run, route: { pts: wiggle }, character: { img: runner } };
  const reference = byId(designOf(spec), 'route').projected;
  assert(reference.flat().length < wiggle.length);
  for (const size of sizes) {
    const input = { ...spec, size };
    const sticker = shareStickerDesign(buildShareData(input), size, 'ink');
    const photoDesign = renderShareStill(ctx, { ...input, photo });
    for (const design of [sticker, photoDesign]) assertSameTrail(reference, byId(design, 'route').projected);
    for (const template of ['passing', 'diary']) {
      const scene = cache.forSpec({ ...input, template });
      assertSameTrail(reference, byId(scene.draw(ctx, .5), template === 'passing' ? 'route' : 'faint-route').projected);
      assertSameTrail(reference, byId(scene.draw(ctx, 1), 'route').projected);
    }
  }
});

test('지나감의 실제 끝점에 설 수 없으면 70% 지점의 발밑에만 도착점을 그린다', t => {
  offscreenCanvases(t, (_x, _y, w, h) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (const [x, y] of [[0, 0], [w - 1, 0], [9, h - 1], [10, h - 1]]) data[(y * w + x) * 4 + 3] = 255;
    return { data };
  });
  const ctx = canvasContext();
  const dots = [];
  ctx.arc = (x, y, radius) => dots.push({ x, y, radius });
  const pts = [126.90, 126.93].map(lon => ({ lat: 37.52, lon }));
  const design = renderShareStill(ctx, { run, route: { pts }, size: story, character: { img: { width: 150, height: 100 } } });
  const line = byId(design, 'route');
  const runner = byId(design, 'runner');
  const { point, radius } = line.arrival;
  const rest = trailMotion(line.projected).at(.7);
  assert(Math.hypot(point.x - rest.x, point.y - rest.y) < .01);
  assert(Math.hypot(runner.x - line.x - point.x, runner.y - line.y - point.y) < .01);
  assert.deepEqual(dots.filter(dot => dot.radius === radius), [{ ...point, radius }]);
});

test('지나감은 세 비율과 낮·밤에서 길을 64~78%, 러너와 반려동물을 80% 안에 둔다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const character = { img: runner, petEnd: { run: corgi } };
  const samples = sampleTrails();
  assert.equal(samples.length, 3);
  for (const sample of samples) for (const size of sizes) for (const hour of ['12', '22']) {
    const date = { ...run, startedAt: `2026-11-27T${hour}:00:00+09:00` };
    const spec = { run: date, route: sample.route, character, size };
    const design = designOf(spec, size);
    const line = byId(design, 'route');
    assert(line, sample.id);
    const points = line.projected.flat();
    assert.equal(line.y, size[1] * .64);
    const inset = Math.max(line.width / 2, line.arrival.radius);
    assert(points.every(({ x, y }) => x >= 0 && x <= line.w && y >= inset - .001 && y <= line.h - inset + .001));
    if (sample.id === 'riverside-5km') {
      const heights = points.map(({ y }) => y);
      assert(Math.max(...heights) - Math.min(...heights) >= size[1] * .06);
    }
    const runner = byId(design, 'runner');
    const tip = points.at(-1);
    assert.equal(line.arrival.point, undefined, sample.id);
    const figure = runnerBox(runner);
    // 길이 러너 몸을 지나가면 러너를 오른쪽에 따로 세운다(길 칸 오른쪽 끝 밖). 아니면 길 끝에 선다.
    const atTip = Math.hypot(runner.x - line.x - tip.x, runner.y - line.y - tip.y) <= size[1] * .01;
    if (!atTip) assert(figure.left >= line.x + line.w - .01, sample.id);
    assert(runner.x >= size[0] * .25 - .01 && runner.x <= size[0] * .75 + .01);
    assert(figure.left >= 0 && figure.right <= size[0] && figure.bottom <= size[1] * .80);
    const scene = createShareFrameRenderer(createCanvas).forSpec(spec);
    for (const t of [0, .5, 1]) assert(runnerBox(byId(scene.draw(canvasContext(), t), 'runner')).bottom <= size[1] * .80);
    assert(figure.top >= textBounds(byId(design, 'time'))[0].bottom + size[1] * .02 - .01);
    for (const record of ['distance', 'time']) for (const box of textBounds(byId(design, record))) {
      assert(figure.left >= box.right || figure.right <= box.left || figure.top >= box.bottom || figure.bottom <= box.top);
    }
  }
});

test('지나감은 길이 러너와 반려동물 몸을 지나가면 러너를 오른쪽에 세워 길과 겹치지 않게 한다', t => {
  offscreenCanvases(t);
  const pt = (x, y) => ({ lat: 37.52 + y * .001, lon: 126.9 + x * .001 });
  // 끝 점을 향해 위에서 내려오는 길: 끝에 러너를 세우면 길이 몸을 가로지른다
  const crossing = { segments: [[pt(0, 0), pt(10, 3), pt(20, 1), pt(24, 0), pt(26, -3), pt(27, -3)]] };
  for (const size of sizes) for (const pet of [false, true]) {
    const [w, h] = size;
    const character = { img: runner, petEnd: pet ? { run: corgi } : undefined };
    const design = designOf({ route: crossing, character }, size);
    const line = byId(design, 'route');
    const figure = byId(design, 'runner');
    const box = runnerBox(figure);
    assert(line && figure, '길과 러너가 있다');
    // 길은 러너 상자 왼쪽 칸 안에 있고, 길의 어떤 점도 러너 상자 안에 들지 않는다
    assert(line.x + line.w <= box.left, `${w}x${h} 길 칸이 러너 왼쪽`);
    assert.equal(line.y, h * .64);
    for (const { x, y } of line.projected.flat()) {
      const px = line.x + x, py = line.y + y;
      assert(!(px > box.left && px < box.right && py > box.top && py < box.bottom), '길이 러너 몸을 지나가지 않는다');
    }
    assert(figure.x >= w * .25 - .01 && figure.x <= w * .75 + .01);
    assert(box.left >= 0 && box.right <= w && box.bottom <= h * .80);
    assert.equal(line.arrival.point, undefined);
  }
});

test('지나감은 GPS가 없거나 다 가리면 같은 자리에 그림자와 러너만 둔다', t => {
  offscreenCanvases(t);
  const spec = { run: { ...run, distanceM: 680, durationSec: 240 }, size: story, character: { img: runner } };
  const noGps = renderShareStill(canvasContext(), spec);
  const hidden = renderShareStill(canvasContext(), { ...spec, route: { ...route, allHidden: true } });
  assert.deepEqual(noGps, hidden);
  assert.equal(byId(hidden, 'distance').value, '680');
  assert.equal(byId(hidden, 'distance').unit, 'm');
  assert.equal(byId(hidden, 'runner').footShadow, true);
  assert.equal(byId(hidden, 'route'), undefined);
  assert.equal(byId(hidden, 'window'), undefined);
});

test('길 없는 지나감은 기억한 작게와 보통을 크게 그리며 없음에서도 누를 자리를 남긴다', t => {
  offscreenCanvases(t);
  for (const [w, h] of sizes) {
    for (const path of [null, { ...route, allHidden: true }, { ...route, totalM: 500, hiddenM: 299 }]) {
      const spec = { run: { ...run, distanceM: 800, durationSec: 240 }, route: path, size: [w, h],
        character: { img: runner, petEnd: { run: corgi } } };
      for (const runnerSize of ['small', 'medium', 'large']) {
        const sheet = renderShareStill(canvasContext(), { ...spec, edit: { runnerSize } });
        const figure = byId(sheet, 'runner');
        const body = runnerBox({ ...figure, pet: null });
        assert.equal(sheet.largeRunnerOnly, true);
        assert.equal(byId(sheet, 'route'), undefined);
        assert.equal(figure.height, h * .34);
        assert.equal((body.left + body.right) / 2, w * .58);
        assert(figure.y / h >= .76 && figure.y / h <= .79);
        assert(body.top > textBounds(byId(sheet, 'time'))[0].bottom);
        assert.equal(figure.footShadow, true);
      }
      const hidden = renderShareStill(canvasContext(), { ...spec, edit: { runnerSize: 'none' } });
      assert.equal(byId(hidden, 'runner'), undefined);
      assert(hidden.tapBox.bottom - hidden.tapBox.top >= h * .33);
    }
  }
});

test('지나감의 네 크기와 실루엣을 그리며 틀과 메달을 넣은 영상은 정지 그림으로 끝난다', t => {
  const { createCanvas, pictures } = offscreenCanvases(t);
  const calls = [];
  const ctx = canvasContext(calls);
  const spec = { run, route, size: story, frame: 'frame-line-cream', medalMark: medal,
    character: { img: runner, petEnd: { stand: corgi } } };
  for (const [runnerSize, height] of Object.entries(RUNNER_SIZES)) {
    const design = renderShareStill(ctx, { ...spec, edit: { runnerSize } });
    const figure = byId(design, 'runner');
    if (runnerSize === 'large') assert(figure.height > story[1] * RUNNER_SIZES.medium && figure.height <= story[1] * height);
    else assert.equal(figure?.height ?? 0, story[1] * height);
    if (figure) assert(Math.abs(runnerPlacement(figure).petHeight - figure.height * .095 / RUNNER_SIZES.large) < .001);
    assert.equal(byId(design, 'medal').image, medal);
  }
  calls.length = 0;
  const silhouette = { ...spec, edit: { silhouette: true } };
  const still = renderShareStill(ctx, silhouette);
  assert.equal(byId(still, 'runner').silhouette, byId(still, 'distance').color);
  assert.equal(byId(still, 'runner').pet, null);
  assert(!calls.some(([kind, image]) => kind === '그림' && image === corgi));
  assert(pictures.some(canvas => canvas.getContext('2d').globalCompositeOperation === 'source-in'));
  const scene = createShareFrameRenderer(createCanvas).forSpec(silhouette);
  assert.deepEqual(scene.draw(ctx, 1), still);
});

test('지나감의 달리는 펫은 좌우 양쪽에서 러너 뒤에 서고 지지발과 바닥선을 맞춘다', t => {
  offscreenCanvases(t);
  const petRun = { width: 160, height: 100 };
  const character = { img: runner, petEnd: { stand: corgi, run: petRun } };
  for (const flip of [false, true]) {
    const calls = [];
    const design = renderShareStill(canvasContext(calls), { run, size: story, character, edit: { flip } });
    const figure = byId(design, 'runner');
    assert.equal(figure.flip, flip);
    const [, , , , , , runnerLeft, runnerTop, runnerWidth, runnerHeight] =
      calls.find(([kind, image]) => kind === '그림' && image === runner);
    const [, , , , , , petLeft, petTop, petWidth, petHeight] =
      calls.find(([kind, image]) => kind === '그림' && image === petRun);
    assert(petLeft + petWidth / 2 < runnerLeft + runnerWidth / 2);
    const petRight = flip ? -petLeft : petLeft + petWidth;
    const petStart = flip ? -(petLeft + petWidth) : petLeft;
    assert(flip ? petStart > 0 : petRight < 0);
    assert.equal(petTop + petHeight, runnerTop + runnerHeight);
  }
  assert.equal(byId(designOf({ character: { img: runner, petEnd: { stand: corgi } } }), 'runner').pet, corgi);
  assert.equal(buildShareData({ template: 'diary', character }).pet, corgi);
});

test('제목 전용 줄과 락업의 날짜 줄은 제목 선택과 숨기기를 각각 반영한다', () => {
  for (const [template, id, automatic] of [
    ['diary', 'note', '금요일 저녁런 5k'], ['poster', 'headline', '금요일 저녁런 5k'],
  ]) {
    const base = { template, photo };
    assert.equal(byId(designOf(base), id).text, automatic);
    assert.equal(byId(designOf({ ...base, title: '  퇴근런  ' }), id).text, '퇴근런');
    assert.equal(byId(designOf({ ...base, title: '   ' }), id).text, automatic);
    assert.equal(byId(designOf({ ...base, title: '퇴근런', hideTitle: true }), id), undefined);
    const marks = designOf({ ...base, medalMark: medal, isSampleRoute: true, numbers: { week: true }, weekNth: 3 });
    assert.equal(byId(marks, 'medal').size, 48);
    assert.equal(byId(marks, 'sample').text, '견본 길');
    assert.equal(byId(marks, 'week').text, '이번 주 3번째');
  }
  for (const template of ['photo', 'route', 'sticker']) {
    const base = { template, photo, runNth: 12, medalMark: medal };
    const make = options => template === 'sticker'
      ? shareStickerDesign(buildShareData({ run, route, ...base, ...options }), story, 'ink')
      : designOf({ ...base, ...options });
    for (const [options, suffix] of [
      [{}, '12번째 러닝'], [{ title: '   ' }, '12번째 러닝'],
      [{ title: '  금요일 퇴근런  ' }, '금요일 퇴근런'],
      [{ title: '퇴근런' }, '퇴근런'],
      [{ title: '퇴근런', hideTitle: true }, '12번째 러닝'],
      [{ isSampleRoute: true }, '견본 길'],
    ]) {
      const design = make(options);
      assert.deepEqual(design.layers.filter(item => item.text || item.value).map(item => item.id),
        ['distance', 'time', 'date', 'brand']);
      assert.equal(byId(design, 'date').text, '11.27 금 · ' + suffix);
    }
  }
});

test('길 판은 선이 오른쪽 출처 자리를 가로지르면 받침과 출처를 왼쪽으로 옮긴다', () => {
  for (const [latitude, side] of [[37.535, 'right'], [37.53, 'left']]) {
    const route = { distanceM: 3000, pts: [{ lat: 37.54, lon: 126.90 }, { lat: latitude, lon: 126.93 }] };
    const sheet = designOf({ template: 'route', route, map: sampleMap, theme: 'night' });
    const label = byId(sheet, 'credit');
    const plate = byId(sheet, 'credit-plate');
    const box = layerBounds(photoTextBounds(label));
    assert.equal(label.align, side);
    assert.equal(label.text, sampleMap.attribution);
    assert.equal(plate.alpha, .40);
    assert.deepEqual(plate.color, themes.night.osm.land);
    assert(plate.x < box.left && plate.x + plate.w > box.right);
    assert(plate.y < box.top && plate.y + plate.h > box.bottom);
    assert(shareLayerOrder(plate) < shareLayerOrder(byId(sheet, 'route')));
  }
});

test('장소 이름과 지도 출처는 보이는 지도에만 넣고, 지도가 없으면 종이 위에 길을 그린다', () => {
  const map = { attribution: '© OpenStreetMap contributors' };
  const grid = designOf({ template: 'diary' });
  assert.equal(byId(grid, 'window').paper, true);
  assert(!byId(grid, 'window').map);
  assert(byId(grid, 'route').arrival);
  assert.equal(byId(grid, 'credit'), undefined);
  assert.equal(byId(designOf({ template: 'diary', map }), 'window').theme, 'light');
  for (const template of ['diary', 'split']) {
    const shown = designOf({ template, map, showPlace: true, theme: 'night' });
    assert.equal(byId(shown, 'window').theme, 'night');
    assert.equal(byId(shown, 'window').showPlace, true);
    assert.equal(byId(shown, 'credit').text, map.attribution);
    assert.equal(byId(designOf({ template, map }), 'window').showPlace, false);
  }
  const hidden = designOf({ map, route: { ...route, allHidden: true } });
  assert(!hidden.layers.some(layer => ['route', 'map-window', 'credit'].includes(layer.kind)));
});

function canvasContext(calls = []) {
  const noop = () => {};
  return new Proxy({
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop: (...args) => calls.push(['지도 바탕색', ...args]) }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    drawImage: (...args) => calls.push(['그림', ...args]),
    fillText: text => calls.push(['글', text]),
    rect: (...args) => calls.push(['창', ...args]),
    moveTo: (...args) => calls.push(['선 시작', ...args]),
    lineTo: (...args) => calls.push(['선 끝', ...args]),
    clip: (...args) => calls.push(['자르기', ...args]),
    stroke: () => calls.push(['선 그리기']),
    measureText: text => ({ width: text.length * 20, actualBoundingBoxAscent: 24, actualBoundingBoxDescent: 5 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
  }, { get: (target, key) => target[key] ?? noop });
}

test('반려동물 없음, 고양이, 코기, 인증 틀을 그려 PNG로 저장한다', async t => {
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  t.after(() => {
    for (const key of ['document', 'OffscreenCanvas', 'Path2D', 'Image']) {
      if (originals[key]) Object.defineProperty(globalThis, key, originals[key]);
      else delete globalThis[key];
    }
  });
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() { return canvasContext(); }
  };
  globalThis.Path2D = class { ellipse() {} };
  globalThis.Image = class {
    complete = true;
    naturalWidth = 1080;
    naturalHeight = 1920;
    set src(_url) { queueMicrotask(() => this.onload()); }
  };
  globalThis.document = { createElement: () => ({ getContext: () => ({
    drawImage() {},
    getImageData: (x, y) => ({ data: [0, 0, 0, x < 15 || x > 165 || y < 24 || y > 290 ? 255 : 0] }),
  }) }) };
  await preloadFrameSkin('frame-cloud');
  for (const petEnd of [null, { greet: cat }, { stand: corgi, scale: .48 }]) {
    const spec = { run, route, size: story, frame: 'frame-cloud', title: '퇴근런', character: { img: runner, petEnd } };
    const calls = [];
    const ctx = canvasContext(calls);
    const env = { createCanvas(w, h) {
      assert.deepEqual([w, h], story);
      return { width: w, height: h, getContext: () => ctx, convertToBlob: async () => new Blob([], { type: 'image/png' }) };
    } };
    const { blob } = await exportPng(spec, { render: renderShareStill, env });
    assert.equal(blob.type, 'image/png');
    assert(calls.some(([kind, value]) => kind === '글' && value === '퇴근런'));
    assert(calls.some(([kind]) => kind === '창'));
    assert(calls.some(([, image]) => image === runner));
    if (petEnd) assert(calls.some(([, image]) => image === (petEnd.stand ?? petEnd.greet)));
    assert(calls.at(-1)[1] instanceof Image);
  }
  assert.equal(buildShareData({ character: { petEnd: { stand: corgi, scale: .48 } } }).petScale, .36);
});

function offscreenCanvases(t, readPixels) {
  const saved = { OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D };
  const pictures = [];
  function createCanvas(width, height) {
    const calls = [];
    const context = canvasContext(calls);
    if (readPixels) context.getImageData = readPixels;
    const canvas = { width, height, getContext: () => context, calls,
      convertToBlob: async () => new Blob(['그림'], { type: 'image/png' }) };
    pictures.push(canvas);
    return canvas;
  }
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { return createCanvas(w, h); }
  };
  globalThis.Path2D = class { ellipse() {} };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  return { createCanvas, pictures };
}

test('영상은 제목과 숫자를 유지하고 마지막 장면을 정지 그림과 똑같이 그린다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const cache = createShareFrameRenderer(createCanvas);
  const ctx = canvasContext();
  const catSit = { ...cat }, catRise = { ...cat }, catGreet = { ...cat };
  const cut = { ...runner, frames: [runner, { ...runner }] };
  for (const template of ['diary', 'photo', 'poster']) {
    const input = { run, route, photo, template, title: '퇴근런', size: [540, 960],
      character: { img: cut, stand: runner, petEnd: { sit: catSit, rise: catRise, greet: catGreet } },
      numbers: { time: false } };
    const scene = cache.forSpec(input);
    const still = renderShareStill(ctx, input);
    for (const time of [0, .5, 1]) {
      const shot = scene.draw(ctx, time);
      for (const id of ['date', 'distance']) assert.deepEqual(byId(shot, id), byId(still, id));
      assert.equal(byId(shot, 'time'), undefined);
    }
    if (template === 'photo') {
      assert.equal(scene.draw(ctx, 0).background.zoom, 1.03);
      assert.deepEqual(scene.draw(ctx, .5).layers, still.layers);
      assert.deepEqual(still.background, { kind: 'photo', image: photo });
    } else {
      assert.equal(scene.frameKey(0), scene.frameKey(.025));
      const end = (template === 'diary' ? 5.4 : 4.5) + .35;
      [catSit, catRise, catGreet].forEach((pet, i) => {
        const shot = scene.draw(ctx, (end + (6.4 - end) * (i + .5) / 3) / SHARE_SECONDS);
        assert.equal(byId(shot, 'runner').pet, pet);
        assert.equal(byId(shot, 'runner').pose, 'run');
      });
    }
    assert.deepEqual(scene.draw(ctx, .8), still);
    assert.deepEqual(scene.draw(ctx, 1), still);
    const reduced = cache.forSpec({ ...input, reducedMotion: true });
    assert.deepEqual(reduced.draw(ctx, .5), still);
    assert.equal(reduced.frameKey(.5), 'still');
  }
});

test('같은 판과 내용은 바탕·글·지도 틀을 다시 만들지 않는다', t => {
  const { createCanvas, pictures } = offscreenCanvases(t);
  const cache = createShareFrameRenderer(createCanvas);
  const ctx = canvasContext();
  const input = { run, route, title: '퇴근런', size: [540, 960], frame: 'frame-line-cream',
    character: { img: runner, stand: runner }, numbers: { distance: true } };
  const first = cache.forSpec(input);
  first.draw(ctx, 0);
  const count = pictures.length;
  for (const time of [.2, .5, .8, 1]) {
    const same = cache.forSpec({ ...input, size: [540, 960], numbers: { distance: true }, run: { ...run } });
    assert.equal(same, first);
    same.draw(ctx, time);
  }
  assert.equal(pictures.length, count);
  const titles = pictures.flatMap(picture => picture.calls).filter(([type, value]) => type === '글' && value === input.title);
  assert.equal(titles.length, 2);
  const updated = cache.forSpec({ ...input, numbers: { distance: false } });
  assert.notEqual(updated, first);
  assert.equal(byId(updated.draw(ctx, .5), 'distance'), undefined);
});

test('일기 영상의 끝에서 지지발을 두고 자세 크기를 바꾸며 옮긴 자리로 간다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const ctx = canvasContext();
  const spec = { run, route, template: 'diary', size: story, character: { img: runner },
    edit: { runnerX: 100, runnerY: 180 } };
  const scene = createShareFrameRenderer(createCanvas).forSpec(spec);
  const at = time => scene.draw(ctx, time / SHARE_SECONDS);
  const first = byId(at(5.4), 'runner');
  const morph = at(5.6);
  const { x, y, projected } = byId(morph, 'route');
  const tip = projected.at(-1).at(-1);
  const shape = byId(morph, 'runner');
  assert.deepEqual([first.x, first.y], [x + tip.x, y + tip.y]);
  assert.deepEqual([shape.x, shape.y], [first.x, first.y]);
  assert(shape.height > first.height);
  assert.equal(shape.pose, 'run');
  const last = byId(at(8), 'runner');
  const slide = byId(at(5.9), 'runner');
  assert(Math.abs(slide.y - first.y) > 4 && Math.abs(last.y - slide.y) > 4);
  assert.deepEqual(at(8), renderShareStill(ctx, spec));
});

test('판마다 기본 키를 기준으로 크기를 제한하고 제자리로 돌린다', t => {
  offscreenCanvases(t);
  const ctx = canvasContext();
  for (const { id: template } of TEMPLATES.filter(item => ['poster', 'diary', 'photo', 'split'].includes(item.id))) {
    for (const size of sizes) {
      const spec = { run, route, photo, template, size, character: { img: runner, petEnd: { stand: corgi } } };
      const original = byId(renderShareStill(ctx, spec), 'runner');
      const height = runnerPlacement(original).height;
      for (const [value, scale] of [[1, .6], [9999, 1.8]]) {
        const panels = reduceShareEdit({}, template, { type: 'patch', patch: { runnerHeight: value, runnerX: 110, runnerY: 80 } });
        const edited = byId(renderShareStill(ctx, { ...spec, edit: editFor(panels, template).value }), 'runner');
        assert(Math.abs(runnerPlacement(edited).height - height * scale) < .001);
        assert.notDeepEqual(runnerBox(edited), runnerBox(original));
        const home = reduceShareEdit(panels, template, { type: 'home' });
        const returned = byId(renderShareStill(ctx, { ...spec, edit: editFor(home, template).value }), 'runner');
        assert.deepEqual(runnerBox(returned), runnerBox(original));
      }
    }
  }
});

test('일기의 러너는 보이는 길의 두 조각 사이를 건너지 않는다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const ctx = canvasContext();
  const points = prepareRoute(Array.from({ length: 9 }, (_, i) => ({ lat: 37.52, lon: 126.90 + .002 * i })));
  const clipped = shareRoute(run, points, { hideEndsM: 200 });
  const visible = clipped.pts;
  const segments = [visible.slice(0, 3), visible.slice(-3)];
  const input = { run, route: { ...clipped, pts: visible, segments }, template: 'diary', character: { img: runner, stand: runner } };
  const scene = createShareFrameRenderer(createCanvas).forSpec(input);
  const partsSeen = new Set();
  for (let i = 0; i < 200; i++) {
    const shot = scene.draw(ctx, i / 200 * (5.24 / 8));
    const moving = byId(shot, 'runner');
    const map = byId(shot, 'window');
    const dim = byId(shot, 'faint-route');
    assert.equal(moving.kind, 'running');
    assert.equal(moving.height, map.h * .16);
    assert.equal(moving.trimFeet, true);
    assert.equal(dim.opacity, .30);
    const x = moving.x - map.x;
    const part = segments.findIndex(leg => {
      const ends = [leg[0], leg.at(-1)].map(point => projectSharePoint(map.view, map.w, map.h, point));
      return x >= ends[0].x - .001 && x <= ends[1].x + .001
        && Math.abs(moving.y - map.y - ends[0].y) < .001;
    });
    assert(part >= 0);
    partsSeen.add(part);
    if (byId(shot, 'route')) assert.equal(byId(shot, 'route').tip.part, part);
  }
  assert.deepEqual(partsSeen, new Set([0, 1]));
});

test('고른 글자색 락업 한 장을 여백이 있는 투명 PNG로 저장한다', async t => {
  const { createCanvas } = offscreenCanvases(t);
  const dims = [];
  const calls = [];
  const env = { createCanvas(width, height) {
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const sample = (x, y, w, h) => {
      const data = new Uint8ClampedArray(w * h * 4);
      data[(5 * w + 8) * 4 + 3] = 255;
      data[(29 * w + 47) * 4 + 3] = 255;
      return { data };
    };
    ctx.getImageData = sample;
    dims.push([width, height]);
    calls.push(canvas.calls);
    return canvas;
  } };
  const input = { run, route, character: { img: runner, petEnd: { stand: cat } },
    numbers: { time: false, pace: true } };
  const result = await exportSticker({ ...input, stickerTone: 'ink' }, { scale: .5, env });
  assert.equal(dims.length, 2);
  assert.deepEqual(dims[1], [44, 27]);
  assert(calls[0].some(([, value]) => value === runner));
  assert(!calls[0].some(([, value]) => value === cat));
  assert.equal(calls[0].filter(([kind]) => kind === '글').slice(0, 5).map(([, value]) => value).join(''), '5.01km');
  assert.equal(result.kind, 'ink');
  assert.equal(result.blob.type, 'image/png');
  assert.match(suggestFileName(run, result.ext, result.kind), /^runee-20261127-5\.0km-[a-z0-9]+-스티커-먹\.png$/);
  const white = await exportSticker({ ...input, stickerTone: 'white' }, { scale: .5, env });
  assert.equal(white.kind, 'white');
  const gallery = [];
  const Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    registerPlugin: name => name === 'RuneeGallery' ? {
      saveToGallery: async args => { gallery.push(args); return { ok: true }; },
    } : null,
  };
  for (const [{ kind, blob, ext }, label] of [[result, '먹'], [white, '흰']]) {
    gallery.length = 0;
    const file = new File([blob], suggestFileName(run, ext, kind), { type: blob.type });
    const saved = await saveFile(file, { env: { Capacitor }, toBase64: async value => Buffer.from(await value.arrayBuffer()).toString('base64') });
    assert.equal(saved.method, 'gallery');
    assert.equal(gallery.length, 1);
    assert.equal(gallery[0].mimeType, 'image/png');
    assert.match(gallery[0].fileName, new RegExp(`-스티커-${label}-\\d{8}-\\d{6}\\.png$`));
  }
});

test('한 달의 세 비율에서 정지 영상과 러너 편집, 흰색과 먹색 투명 스티커를 쓴다', async t => {
  const { createCanvas } = offscreenCanvases(t);
  const monthSummary = monthForRun({ get: () => [run] }, run);
  const character = { img: runner, petEnd: { run: cat } };
  const ctx = canvasContext();
  for (const size of sizes) {
    const spec = { template: 'month', run, monthSummary, character, size, photo, route };
    const still = renderShareStill(ctx, spec);
    const scene = createShareFrameRenderer(createCanvas).forSpec(spec);
    assert.equal(scene.frameKey(0), 'still');
    assert.deepEqual(scene.draw(ctx, 0), still);
    assert.deepEqual(scene.draw(ctx, .5), still);
    assert.deepEqual(scene.draw(ctx, 1), still);
    const edited = edit => byId(renderShareStill(ctx, { ...spec, edit }), 'runner');
    assert(edited({ runnerSize: 'small' }).height < edited({ runnerSize: 'medium' }).height);
    assert.equal(edited({ runnerSize: 'none' }), undefined);
    assert.equal(edited({ petHidden: false }).pet, cat);
    assert.equal(edited({ petHidden: true }).pet, null);
    assert.equal(edited({ silhouette: true, petHidden: false }).silhouette, INK);
    assert.equal(edited({ silhouette: true, petHidden: false }).pet, null);
    for (const [tone, color] of [['white', PAPER_TEXT], ['ink', INK]]) {
      const sticker = shareStickerDesign(buildShareData(spec), size, tone);
      assert.equal(sticker.background.kind, 'none');
      assert.equal(byId(sticker, 'month-title').color, color);
      const canvases = [];
      const env = { createCanvas(w, h) {
        const canvas = createCanvas(w, h);
        canvas.getContext().getImageData = () => {
          const data = new Uint8ClampedArray(w * h * 4);
          data[(5 * w + 8) * 4 + 3] = 255;
          data[(29 * w + 47) * 4 + 3] = 255;
          return { data };
        };
        canvases.push(canvas);
        return canvas;
      } };
      const result = await exportSticker({ ...spec, stickerTone: tone }, { scale: .5, env });
      assert.equal(result.kind, tone);
      assert.equal(result.blob.type, 'image/png');
      const [source, cropped] = canvases;
      assert.deepEqual([cropped.width, cropped.height], [44, 27]);
      assert.deepEqual(cropped.calls, [['그림', source, 8, 5, 40, 25, 2, 1, 40, 25]]);
      assert(source.calls.some(([kind, text]) => kind === '글' && text === 'km · 11.27'));
    }
  }
});

test('사진은 락업 전체를 옮기고 러너만 숨기거나 뒤집을 수 있다', t => {
  const { createCanvas } = offscreenCanvases(t);
  const ctx = canvasContext();
  const spec = { run, route, photo, template: 'photo', size: story, character: { img: runner, petEnd: { stand: corgi } } };
  const initial = renderShareStill(ctx, { ...spec, edit: { petHidden: false, flip: true } });
  const edit = { lockupX: .2, lockupY: .3, lettering: 'white', flip: true, petHidden: false };
  const edited = { ...spec, edit };
  const still = renderShareStill(ctx, edited);
  for (const id of ['route', 'date', 'distance', 'time', 'brand']) {
    assert(Math.abs(byId(still, id).x - byId(initial, id).x - (.2 - initial.photoChoice.x) * 1080) < .001);
    assert(Math.abs(byId(still, id).y - byId(initial, id).y - (.3 - initial.photoChoice.y) * 1920) < .001);
  }
  const figure = byId(still, 'runner');
  const trail = byId(still, 'route');
  const tip = trail.projected.at(-1).at(-1);
  assert.deepEqual([figure.x, figure.y], [trail.x + tip.x, trail.y + tip.y]);
  const unflipped = renderShareStill(ctx, { ...spec, edit: { ...edit, flip: false } });
  assert.notEqual(figure.flip, byId(unflipped, 'runner').flip);
  assert.deepEqual(trail.projected, byId(unflipped, 'route').projected);
  assert.equal(figure.pet, corgi);
  assert.equal(runnerPlacement(figure).petHeight, .03 * 1920);
  assert.equal(byId(still, 'distance').color, PAPER_TEXT);
  const scene = createShareFrameRenderer(createCanvas).forSpec(edited);
  assert.deepEqual(scene.draw(ctx, 1), still);
  const data = buildShareData(edited);
  const sticker = shareStickerDesign(data, story, 'white');
  for (const key of ['height', 'flip', 'pet']) assert.equal(byId(sticker, 'runner')[key], figure[key]);
  assert.equal(byId(sticker, 'distance').value, byId(still, 'distance').value);
  const hidden = renderShareStill(ctx, { ...edited, edit: { ...edit, runnerSize: 'none' } });
  assert.equal(byId(hidden, 'runner'), undefined);
  assert(byId(hidden, 'route'));
  assert.equal(hidden.photoChoice.x, .2);
  assert.equal(hidden.photoChoice.y, .3);
});

test('두 벌은 같은 락업을 쓰고 흰 글씨와 길에만 그림자를 둔다', t => {
  offscreenCanvases(t);
  const data = buildShareData({ run, route, photo, medalMark: medal, character: { img: runner, petEnd: { stand: corgi } },
    edit: { petHidden: false, runnerSize: 'medium' } });
  const white = shareStickerDesign(data, story, 'white');
  const ink = shareStickerDesign(data, story, 'ink');
  for (const design of [white, ink]) {
    const color = design === white ? PAPER_TEXT : INK;
    assert.equal(design.background.kind, 'none');
    assert.deepEqual(design.layers.map(layer => layer.id), ['route', 'runner', 'distance', 'time', 'date', 'brand']);
    for (const id of ['route', 'distance', 'time', 'date', 'brand']) {
      assert.equal(byId(design, id).color, color);
      assert.equal(Boolean(byId(design, id).shadow), design === white);
    }
    assert.equal(byId(design, 'route').arrival.color, ACCENT);
    const figure = byId(design, 'runner');
    assert.equal(figure.height, story[1] * RUNNER_SIZES.medium);
    assert.equal(figure.pet, corgi);
    assert.equal(figure.outline, 0);
    assert.equal(figure.footShadow, false);
    assert.equal(figure.shadow, undefined);
  }
  const hidden = shareStickerDesign({ ...data, edit: { runnerSize: 'none' } }, story, 'ink');
  assert.deepEqual(hidden.layers.map(layer => layer.id), ['route', 'distance', 'time', 'date', 'brand']);
  const noRoute = shareStickerDesign({ ...data, route: { ...route, allHidden: true } }, story, 'white');
  assert.equal(byId(noRoute, 'route'), undefined);
  assert(byId(noRoute, 'distance'));
});

test('끝에서 살짝 오른쪽으로 튀어도 들어오는 길을 따라 왼쪽을 보고 뒤집어도 발은 끝점에 닿는다', t => {
  offscreenCanvases(t, (_x, _y, w, h) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (const [x, y] of [[5, 0], [27, 0], [7, h - 1], [8, h - 1]]) data[(y * w + x) * 4 + 3] = 255;
    return { data };
  });
  const sprite = { ...runner };
  const points = [126.925, 126.915, 126.905, 126.90503].map(lon => ({ lat: 37.52, lon }));
  const runs = [[points, true], [points.map(point => ({ ...point, lon: 253.85 - point.lon })), false]];
  for (const [pts, left] of runs) {
    for (const flip of [false, true]) {
      const data = buildShareData({ run, route: { pts }, character: { img: sprite }, edit: { flip } });
      const design = shareStickerDesign(data, story, 'white');
      const figure = byId(design, 'runner');
      const trail = byId(design, 'route');
      const tip = trail.projected.at(-1).at(-1);
      const place = runnerPlacement(figure);
      const foot = supportFoot(sprite);
      assert(foot.x < place.crop.x + place.crop.w / 2);
      const localX = place.left + (foot.x - place.crop.x) * place.height / place.crop.h;
      const drawnX = figure.x + (figure.flip ? -localX : localX);
      assert.equal(figure.flip, left !== flip);
      assert(Math.abs(drawnX - (trail.x + tip.x)) < 1e-8);
      assert.equal(figure.y, trail.y + tip.y);
    }
  }
});

test('사진 후보 네 곳에서 높이 13% 길 띠와 러너 머리, 읽을 글이 안전 구역에 들어간다', t => {
  offscreenCanvases(t);
  const tallRoute = { pts: [{ lat: 37.52, lon: 126.90 }, { lat: 37.53, lon: 126.90 }] };
  for (const size of sizes) {
    const h = size[1];
    for (let photoPlace = 0; photoPlace < 4; photoPlace++) {
      const design = renderShareStill(canvasContext(), {
        run, route: tallRoute, photo, size, character: { img: runner }, edit: { photoPlace },
      });
      assert.equal(byId(design, 'route').h, h * .13);
      assert(design.lockupBox.top >= h * SAFE.top);
      assert(runnerBox(byId(design, 'runner')).top >= h * SAFE.top);
      for (const id of ['distance', 'time', 'date']) assert(textBounds(byId(design, id))[0].bottom <= h * SAFE.bottom);
    }
  }
});

test('락업 길 띠는 가린 세 견본과 짧은 길을 아래 맞춤하고 거리·글줄과 간격을 지킨다', t => {
  offscreenCanvases(t);
  const shortRun = { ...run, distanceM: 680, durationSec: 240 };
  const shortRoute = shareRoute(shortRun, prepareRoute([{ lat: 37.52, lon: 126.90 }, { lat: 37.52, lon: 126.908 }]),
    { hideEndsM: 200 });
  const tallRoute = { pts: [{ lat: 37.52, lon: 126.90 }, { lat: 37.53, lon: 126.90 }] };
  const samples = [...sampleTrails(), { id: 'short', route: shortRoute }, { id: 'tall', route: tallRoute }];
  const close = (a, b) => assert(Math.abs(a - b) < .001, `${a} ≠ ${b}`);
  for (const { id, route: visible } of samples) {
    for (const size of sizes) {
      const [, h] = size;
      const design = designOf({ route: visible, photo, run: id === 'short' ? shortRun : run, character: { img: runner } }, size);
      const band = byId(design, 'route');
      const figure = byId(design, 'runner');
      const rows = ['distance', 'time', 'date', 'brand'].map(key => textBounds(byId(design, key))[0]);
      close(rows[0].top - (band.y + band.h), h * .012);
      for (const [i, gap] of [.010, .007, .014].entries()) close(rows[i + 1].top - rows[i].bottom, h * gap);
      assert(runnerBox(figure).bottom <= band.y + band.h);
      assert(band.h >= h * .09 && band.h <= h * .13);
      if (id === 'tall') close(band.h, h * .13);
      if (id === 'short') close(band.h, h * .09);
      close(band.width, Math.max(4, h * .0035));
      close(band.arrival.radius * 2, h * .010);
      const points = band.projected.flat();
      close(Math.max(...points.map(p => p.y)) + band.arrival.radius, band.h);
      assert(points.every(p => p.x >= band.arrival.radius && p.x <= band.w - band.arrival.radius + .001));
      assert.deepEqual(band.projected.map(part => part.length), routeSegments(visible).map(part => part.length));
      const tip = band.projected.at(-1).at(-1);
      close(figure.x, band.x + tip.x);
      close(figure.y, band.y + tip.y);
      if (id === 'riverside-5km') {
        const length = band.projected.reduce((sum, part) => sum + part.slice(1).reduce((total, point, i) =>
          total + Math.hypot(point.x - part[i].x, point.y - part[i].y), 0), 0);
        const span = Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x));
        assert(length >= band.w * .4 && span >= band.w * .4);
      }
    }
  }
});

test('사진과 투명 락업에서 반려동물은 기본으로 숨기고 켜면 러너 뒤에 그린다', t => {
  offscreenCanvases(t);
  const [, h] = story;
  const spec = { run, route, photo, character: { img: runner, petEnd: { stand: corgi } } };
  for (const style of [{}, { petHidden: true }, { petHidden: false }]) {
    const edit = editFor({}, 'photo', style).value;
    const data = buildShareData({ ...spec, edit });
    const lockup = runnerLockup(data, story, { x: 0, y: 0, color: INK });
    const still = renderShareStill(canvasContext(), { ...spec, edit });
    for (const design of [lockup, still]) {
      const pet = runnerPlacement(byId(design, 'runner'));
      const shown = style.petHidden === false;
      assert.equal(pet.petHeight, shown ? h * .03 : 0);
      if (shown) assert(Math.abs(pet.left - pet.petLeft - pet.petHeight * corgi.width / corgi.height - h * .009) < .001);
    }
  }
  assert.equal(byId(renderShareStill(canvasContext(), spec), 'runner').pet, null);
});

test('포스터와 일기의 세로 기록 짜임을 유지한다', t => {
  offscreenCanvases(t);
  const ctx = canvasContext();
  for (const template of ['poster', 'diary']) {
    for (const size of sizes) {
      const spec = { run, route, template, size, character: { img: runner }, edit: { layout: 'stack' } };
      const design = renderShareStill(ctx, spec);
      const distance = byId(design, 'distance'), time = byId(design, 'time');
      assert.equal(distance.x, time.x);
      assert.equal(distance.size, time.size);
      assert(distance.y < time.y);
    }
  }
});

test('한 날 두 번은 두 기록으로 세고 가입 전 기록을 빼며 지운 뒤에는 번호가 당겨진다', () => {
  const record = (id, hour, past = false) => ({ id, startedAt: `2026-11-27T${hour}:00:00+09:00`, past });
  const morning = record('아침', '07');
  const night = record('저녁', '19');
  const sample = { ...record('견본', '12'), source: 'sample', applied: true };
  const records = [night, record('가입 전', '06', true), sample, morning];
  assert.equal(runOrdinal(records, '가입 전'), null);
  assert.equal(runOrdinal(records, '견본'), null);
  assert.equal(runOrdinal(records, '아침'), 1);
  assert.equal(runOrdinal(records, '저녁'), 2);
  assert.equal(runOrdinal(records.filter(run => run !== morning), '저녁'), 1);
  assert.equal(runOrdinal(records, '지운 기록'), null);
  assert.deepEqual(records.map(run => run.id), ['저녁', '가입 전', '견본', '아침']);
});

test('기록과 그날 겉모습을 함께 저장하고 두 번 저장해도 처음 모습이 남는다', () => {
  let saved = { runs: [], appearance: { lockStage: 3 }, history: [
    { at: '2026-11-20T19:00:00+09:00', stageUp: { from: 1, to: 2 } },
  ], character: { stage: 2, hair: 'bob', equipped: { cloth: '옷', pet: 'pet-corgi' } } };
  let full = true;
  const ctx = {
    shownCharacter: character => ({ ...character, stage: 3 }),
    petLook: () => ({ petStage: 2, petWear: { id: '하네스' } }),
    store: {
      get(key) { return structuredClone(saved[key]); },
      transaction(work) {
        const draft = structuredClone(saved);
        const out = work({ get: key => draft[key], set: (key, value) => { draft[key] = value; } });
        if (full) throw new Error('저장 공간 부족');
        saved = draft;
        return out;
      },
    },
  };
  const entry = buildRun({ source: 'manual', startedAt: run.startedAt, distanceM: 5000, durationSec: 1800 });
  assert(saveWithLook(entry, ctx).error);
  assert.equal(saved.runs.length, 0);
  assert.equal(saved.runLooks, undefined);
  full = false;
  assert(saveWithLook(entry, ctx).added);
  const first = saved.runLooks[entry.id];
  assert.deepEqual(first, { look: { ...saved.character, stage: 3 }, stage: 2, stageSince: '2026-11-20',
    stageLocked: true, petStage: 2, petWear: { id: '하네스' } });
  saved.character = { stage: 5, hair: 'buzz' };
  assert(!saveWithLook(entry, ctx).added);
  assert.deepEqual(shareRunLook(saved.runLooks, entry.id, () => saved.character), first);
  assert.equal(shareRunLook(saved.runLooks, '옛 기록', () => saved.character), saved.character);
});

test('각 달리기 그림의 가장 아래 발 좌표를 투명도에서 한 번만 읽는다', t => {
  const prior = globalThis.OffscreenCanvas;
  t.after(() => { globalThis.OffscreenCanvas = prior; });
  let reads = 0;
  globalThis.OffscreenCanvas = class {
    getContext() {
      let image;
      return { drawImage(value) { image = value; }, getImageData() { reads++; return { data: image.alpha }; } };
    }
  };
  const shoe = { width: 8, height: 10, alpha: new Uint8ClampedArray(8 * 10 * 4) };
  for (const [x, y, a] of [[1, 1, 255], [2, 7, 255], [4, 8, 255], [5, 8, 255], [6, 8, 255], [2, 9, 25]]) {
    shoe.alpha[(y * shoe.width + x) * 4 + 3] = a;
  }
  assert.deepEqual(supportFoot(shoe), { x: 5.5, y: 9 });
  assert.deepEqual(supportFoot(shoe), { x: 5.5, y: 9 });
  assert.equal(reads, 1);
  const second = { ...shoe, alpha: shoe.alpha.slice() };
  second.alpha[(9 * shoe.width + 1) * 4 + 3] = 255;
  assert.deepEqual(supportFoot(second), { x: 1.5, y: 10 });
  assert.equal(reads, 2);
});

test('한 장 안에 바탕, 큰 숫자, 토막 길, 달리는 러너, 보조 글, 서명 순으로 그린다', t => {
  offscreenCanvases(t);
  const calls = [];
  const ctx = canvasContext(calls);
  const parts = [route.pts.slice(0, 2), route.pts.slice(-2).map(point => ({ ...point, lat: point.lat + .1 }))];
  const visible = { segments: parts, pts: parts.flat() };
  const design = renderShareStill(ctx, { run, route: visible, template: 'photo', photo, character: { img: runner } });
  const trail = byId(design, 'route');
  assert.equal(trail.route, visible);
  assert.deepEqual(trail.projected.map(part => part.length), [2, 2]);
  assert.equal(calls.filter(([kind]) => kind === '선 시작').length, 2);
  assert.equal(calls.filter(([kind]) => kind === '선 끝').length, 2);
  const order = [
    calls.findIndex(([, value]) => value === photo), calls.findIndex(([, value]) => value === 'km'),
    calls.findIndex(([kind]) => kind === '선 시작'), calls.findIndex(([, value]) => value === runner),
    calls.findIndex(([, value]) => value === '11.27 금'), calls.findIndex(([, value]) => value === 'runee'),
  ];
  assert(order[0] >= 0 && order.every((v, i) => i === 0 || v > order[i - 1]));
  assert.deepEqual(['distance', 'route', 'runner', 'date', 'brand'].map(id => shareLayerOrder(byId(design, id))), [1, 2, 3, 4, 5]);
});

test('GPS 없음과 길 전체 가림은 선과 점을 비우고 1km 미만과 긴 시간을 그대로 적는다', t => {
  offscreenCanvases(t);
  const ctx = canvasContext();
  const spec = { run: { ...run, distanceM: 680, durationSec: 4081, avgPaceSecPerKm: 615 }, photo,
    numbers: { pace: true }, character: { img: runner } };
  for (const visible of [null, { ...route, allHidden: true }]) {
    const design = renderShareStill(ctx, { ...spec, route: visible });
    assert.equal(byId(design, 'route'), undefined);
    assert.equal(byId(design, 'window'), undefined);
    const distance = byId(design, 'distance');
    assert.deepEqual([distance.value, distance.unit], ['680', 'm']);
    assert.equal(byId(design, 'time').text, "1시간 08분 · 10'15\"/km");
    assert.equal(byId(design, 'runner').height, story[1] * RUNNER_SIZES.small);
    const hidden = renderShareStill(ctx, { ...spec, route: visible, edit: { runnerHidden: true } });
    assert.equal(byId(hidden, 'runner'), undefined);
    assert(byId(hidden, 'distance').y < distance.y);
  }
});

test('100m 안을 맴돈 0.8km는 지나감과 일기, 락업, 스티커에서 러너만 남긴다', t => {
  offscreenCanvases(t);
  const points = Array.from({ length: 121 }, (_, i) => {
    const angle = i * Math.PI / 20;
    return { lat: 37.52 + .00038 * Math.cos(angle), lon: 126.90 + .00048 * Math.sin(angle), t: i * 6 };
  });
  const prepared = prepareRoute(points);
  assert(prepared.totalM > 780 && prepared.totalM < 820);
  const short = { ...run, distanceM: 796, durationSec: 763, avgPaceSecPerKm: 957 };
  const spec = { run: short, route: shareRoute(short, prepared, { hideEndsM: 0 }),
    character: { img: runner }, numbers: { pace: true } };
  const calls = [];
  const diary = renderShareStill(canvasContext(calls), { ...spec, template: 'diary' });
  const photoDesign = renderShareStill(canvasContext(), { ...spec, template: 'photo', photo });
  const sticker = shareStickerDesign(buildShareData(spec), story, 'ink');
  const passing = renderShareStill(canvasContext(), { ...spec, template: 'passing' });
  for (const design of [passing, diary, photoDesign, sticker]) {
    assert(byId(design, 'runner'));
    assert.equal(byId(design, 'route'), undefined);
  }
  assert.equal(byId(diary, 'pace').color, byId(diary, 'distance').color);
  assert(calls.some(([kind, text]) => kind === '글' && text === '15\'57"/km'));
});

test('엉킨 선은 조각을 잇지 않고 단순하게 그리며 러너 상자에는 선을 칠하지 않는다', t => {
  offscreenCanvases(t);
  const wiggle = Array.from({ length: 41 }, (_, i) => ({ x: i * 2.5, y: i % 2 * 11 }));
  const other = [{ x: 100, y: 2 }, { x: 100, y: 12 }];
  const simplified = tidyTrail([wiggle, other], 10);
  assert.deepEqual(simplified.projected, [[wiggle[0], wiggle.at(-1)], other]);
  assert.equal(simplified.width, 10);

  const backAndForth = [[{ x: 0, y: 10 }, { x: 100, y: 10 }, { x: 0, y: 35 }, { x: 100, y: 35 },
    { x: 0, y: 60 }, { x: 100, y: 60 }]];
  const line = tidyTrail(backAndForth, 10);
  assert.equal(line.width, 5.5);
  const design = designOf({ template: 'diary', character: { img: runner } });
  const figure = byId(design, 'runner');
  const box = runnerBox(figure);
  const calls = [];
  const trail = { ...byId(design, 'route'), ...line, x: box.left - 20, y: box.top - 5 };
  renderDesign(canvasContext(calls), { size: story, background: { kind: 'none' }, layers: [figure, trail] });
  const cutout = ['창', box.left - trail.x - 2, box.top - trail.y - 2, box.right - box.left + 4, box.bottom - box.top + 4];
  const cutoutIndex = calls.findIndex(call => call.every((value, i) => value === cutout[i]) && call.length === cutout.length);
  assert(cutoutIndex >= 0);
  assert.deepEqual(calls[cutoutIndex + 1], ['자르기', 'evenodd']);
  assert(calls.findIndex(([kind]) => kind === '선 그리기') < calls.findIndex(([kind]) => kind === '그림'));
});

test('자리 밝기와 받침을 고르고 같은 후보는 위 왼쪽부터 쓴다', () => {
  const sample = paint => {
    const width = 96, height = 171;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const n = paint(x, y);
      const at = (y * width + x) * 4;
      data.set([n, n, n, 255], at);
    }
    return { width, height, data };
  };
  const bounds = { box: { left: 0, right: .44, top: 0, bottom: .26 },
    lines: ['distance', 'time', 'date', 'brand'].map((id, index) => ({
      id, left: 0, right: .25, top: .14 + index * .03, bottom: .16 + index * .03,
    })) };
  const check = (image, edit, geometry = bounds) => {
    const result = photoChoice(image, edit, geometry);
    assert.deepEqual(result.lines.map(line => line.id), ['distance', 'time', 'date', 'brand']);
    assert(result.lines.every(line => line.contrast >= PHOTO_MIN_CONTRAST));
    return result;
  };
  const bright = sample((x, y) => x < 48 ? 180 + y % 11 : 180);
  assert.equal(check(bright).index, 0);
  assert.equal(check(bright).color, INK);
  assert.equal(check(bright, { photoPlace: 1, lettering: 'white' }).color, PAPER_TEXT);
  const willow = sample((x, y) => x < 43 && y > 66 ? (x + y) % 2 * 255 : 180);
  const shorter = { box: { ...bounds.box, bottom: .22 }, lines: bounds.lines.map(line => ({
    ...line, top: line.top - .04, bottom: line.bottom - .04,
  })) };
  assert.equal(check(willow, {}, shorter).index, 0);
  assert.equal(check(willow).index, 1);
  assert.equal(check(willow).backing, false);
  const mid = sample(x => x % 15 ? 140 : 40);
  assert.equal(check(mid).color, PAPER_TEXT);
  assert.equal(check(mid).backing, false);
  const moved = check(willow, { lockupX: .12, lockupY: .26, lettering: 'white' });
  assert.deepEqual([moved.x, moved.y, moved.color, moved.backing], [.12, .26, PAPER_TEXT, true]);
  assert(check(sample((x, y) => (x + y) % 2 * 255)).backing);
});
