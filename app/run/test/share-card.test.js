import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { shareRoute } from '../lib/card.js';
import { exportPng, exportSticker, suggestFileName } from '../lib/export.js';
import { buildRun, prepareRoute, routeSegments } from '../lib/geo.js';
import { parseRouteFile } from '../lib/gpx.js';
import { buildShareData, createShareFrameRenderer, pickTemplate, renderShareStill, SHARE_SECONDS, shareStickerDesign } from '../lib/share-card.js';
import { projectSharePoint, projectTrail, runnerBox, shareLayerOrder, runnerPlacement, supportFoot, textBounds } from '../lib/share-design.js';
import { editFor, reduceShareEdit } from '../lib/share-edit.js';
import { photoChoice, runnerLockup, TEMPLATES } from '../lib/share-templates.js';
import { ACCENT, INK, PAPER_TEXT, RUNNER_SIZES, SAFE, runOrdinal, shareRunLook } from '../lib/share-rules.js';
import { saveWithLook } from '../index.js';
import { preloadFrameSkin } from '../lib/skins.js';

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

test('사진을 먼저 고르고, 사진이 없으면 보이는 길로 기본 판을 고른다', () => {
  assert.equal(pickTemplate({ route }), 'diary');
  assert.equal(pickTemplate({ route, remembered: 'poster' }), 'poster');
  assert.equal(pickTemplate({ route, remembered: 'photo' }), 'diary');
  assert.equal(pickTemplate({ route: null, remembered: 'diary' }), 'poster');
  assert.equal(pickTemplate({ route: null }), 'poster');
  assert.equal(pickTemplate({ route: { pts: [], segments: [] } }), 'poster');
  assert.equal(pickTemplate({ route: { ...route, allHidden: true } }), 'poster');
  assert.equal(pickTemplate({ route: { ...route, hideAll: true } }), 'poster');
  assert.equal(pickTemplate({ route, photo }), 'photo');
  assert.equal(pickTemplate({ route: null, photo }), 'photo');
  assert.equal(buildShareData({ route, template: 'photo' }).template, 'diary');
  assert.equal(buildShareData({ route, template: 'poster', photo }).template, 'poster');
});

test('일기에서 달리는 러너의 지지발과 가린 길의 도착점이 세 비율 모두 겹친다', t => {
  offscreenCanvases(t);
  const paths = sampleTrails().map(sample => sample.route);
  assert(paths.length >= 3);
  for (const visible of [route, ...paths]) {
    for (const size of sizes) {
      const design = designOf({ route: visible, character: { img: runner, petEnd: { stand: corgi, scale: .48 } } }, size);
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

test('직접 쓴 제목과 자동 제목을 쓰고 숨기기를 세 판에 반영한다', () => {
  for (const [template, id, automatic] of [
    ['diary', 'note', '금요일 저녁 러닝'], ['poster', 'headline', '금요일 저녁 러닝'],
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
  const base = { template: 'photo', photo, runNth: 12, medalMark: medal };
  assert.equal(byId(designOf(base), 'date').text, '11.27 금 · 12번째 러닝');
  assert.equal(byId(designOf({ ...base, title: '  퇴근런  ' }), 'date').text, '11.27 금 · 퇴근런');
  assert.equal(byId(designOf({ ...base, title: '퇴근런', hideTitle: true }), 'date').text, '11.27 금 · 12번째 러닝');
  assert.equal(byId(designOf({ ...base, isSampleRoute: true, title: '퇴근런' }), 'date').text, '11.27 금 · 견본 길');
  assert.equal(byId(designOf(base), 'medal').size, 48);
});

test('장소 이름과 지도 출처는 보이는 지도에만 넣고, 지도가 없으면 종이 위에 길을 그린다', () => {
  const map = { attribution: '© OpenStreetMap contributors' };
  const grid = designOf({});
  assert.equal(byId(grid, 'window').paper, true);
  assert(!byId(grid, 'window').map);
  assert(byId(grid, 'route').arrival);
  assert.equal(byId(grid, 'credit'), undefined);
  assert.equal(byId(designOf({ map }), 'window').theme, 'light');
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
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    drawImage: (...args) => calls.push(['그림', ...args]),
    fillText: text => calls.push(['글', text]),
    rect: (...args) => calls.push(['창', ...args]),
    moveTo: (...args) => calls.push(['선 시작', ...args]),
    lineTo: (...args) => calls.push(['선 끝', ...args]),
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
  const spec = { run, route, size: story, character: { img: runner },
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
  for (const { id: template } of TEMPLATES) {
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
  const input = { run, route: { ...clipped, pts: visible, segments }, character: { img: runner, stand: runner } };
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
  assert.match(suggestFileName(run, 'png', 'white'), /-스티커-흰\.png$/);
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
      for (const [i, gap] of [.010, .007, .007].entries()) close(rows[i + 1].top - rows[i].bottom, h * gap);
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
  const records = [night, record('가입 전', '06', true), morning];
  assert.equal(runOrdinal(records, '가입 전'), null);
  assert.equal(runOrdinal(records, '아침'), 1);
  assert.equal(runOrdinal(records, '저녁'), 2);
  assert.equal(runOrdinal(records.filter(run => run !== morning), '저녁'), 1);
  assert.equal(runOrdinal(records, '지운 기록'), null);
  assert.deepEqual(records.map(run => run.id), ['저녁', '가입 전', '아침']);
});

test('기록과 그날 겉모습을 함께 저장하고 두 번 저장해도 처음 모습이 남는다', () => {
  let saved = { runs: [], character: { stage: 2, hair: 'bob', equipped: { cloth: '옷', pet: 'pet-corgi' } } };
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
  assert.deepEqual(first, { look: { ...saved.character, stage: 3 }, petStage: 2, petWear: { id: '하네스' } });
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
    assert.equal(byId(design, 'time').text, "1:08:01 · 10'15\"/km");
    assert.equal(byId(design, 'runner').height, story[1] * RUNNER_SIZES.small);
    const hidden = renderShareStill(ctx, { ...spec, route: visible, edit: { runnerHidden: true } });
    assert.equal(byId(hidden, 'runner'), undefined);
    assert(byId(hidden, 'distance').y < distance.y);
  }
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
  const bright = sample(() => 180);
  assert.deepEqual(photoChoice(bright), { index: 0, x: .07, y: .15, color: INK, backing: false, allBusy: false });
  assert.equal(photoChoice(bright, { photoPlace: 1, lettering: 'white' }).color, PAPER_TEXT);
  const darkRight = sample((x, y) => y < 66 && x >= 47 ? 27 : (x + y) % 2 * 255);
  const best = photoChoice(darkRight);
  assert.equal(best.index, 1);
  assert.equal(best.color, PAPER_TEXT);
  assert(best.y + .23 < .55);
  assert(photoChoice(darkRight, { photoPlace: 1 }).backing);
  const moved = photoChoice(darkRight, { lockupX: .45, lockupY: .26 });
  assert.equal(moved.x, .45);
  assert.equal(moved.y, .26);
  assert(photoChoice(sample((x, y) => (x + y) % 2 * 255)).allBusy);
});
