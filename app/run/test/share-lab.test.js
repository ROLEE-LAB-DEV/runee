import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { jobs, LOCKUP_PHOTOS, POSTER_SKY_SAMPLES, SAMPLE_PHOTOS } from '../../../tools/share-lab/render.mjs';
import { shareRoute } from '../lib/card.js';
import { prepareRoute } from '../lib/geo.js';
import { characterPlacement, cropTransparent, renderDesign, tabularNumber, textBounds } from '../lib/share-design.js';
import { ARCHIVED_TEMPLATES, automaticTitle, formatDistance, numberText, safeArea, TEMPLATES, titleSuggestionKey } from '../lib/share-templates.js';

import { INK, PAPER_TEXT, SAFE } from '../lib/share-rules.js';

const run = { id: '견본', startedAt: '2026-11-27T19:40:00+09:00', distanceM: 5010, durationSec: 1891,
  place: '비공개 장소' };
const map = { attribution: '© OpenMapTiles © OpenStreetMap contributors', layers: {} };
const prepared = prepareRoute([{ lat: 37.52, lon: 126.90 }, { lat: 37.54, lon: 126.93 }]);
const route = shareRoute(run, prepared, { hideEndsM: 200 });
const data = { run, route, map, photo: {}, character: { run: { width: 60, height: 100 } }, pet: {} };
const [poster, diary, photo, split] = TEMPLATES;
const sizes = [[1080, 1920], [1080, 1350], [1080, 1080]];
const [story] = sizes;
const shortRun = { ...run, distanceM: 680, durationSec: 240 };
const short = { ...data, run: shortRun, route: { allHidden: true }, photo: null };
let previousCanvas;
beforeEach(() => {
  previousCanvas = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        save() {}, restore() {}, beginPath() {}, roundRect() {}, clip() {}, setLineDash() {},
        moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        fillRect() {}, drawImage() {}, getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
      };
    }
  };
});
afterEach(() => {
  if (previousCanvas) globalThis.OffscreenCanvas = previousCanvas;
  else delete globalThis.OffscreenCanvas;
});

const byId = (sheet, id) => sheet.layers.find(layer => layer.id === id);

test('락업의 숫자 폭이 고르고 5km와 10km 글자 키가 같다', () => {
  const measure = char => ({ '1': 5, '9': 9, '.': 3, ':': 4 })[char] ?? 10;
  assert.deepEqual(tabularNumber('10:09', measure), {
    width: 44,
    glyphs: [
      { char: '1', x: 2.5, width: 10 },
      { char: '0', x: 10, width: 10 },
      { char: ':', x: 20, width: 4 },
      { char: '0', x: 24, width: 10 },
      { char: '9', x: 34.5, width: 10 },
    ],
  });
  assert.deepEqual(['5.01', '10.09', '0.68'].map(value => tabularNumber(value, measure).width), [33, 43, 33]);
  for (const template of TEMPLATES.filter(({ id }) => !['week', 'month', 'then-now'].includes(id))) {
    for (const size of sizes) {
      const reference = byId(template.make(data, size), 'distance');
      for (const distanceM of [10090, 680]) {
        const distance = byId(template.make({ ...data, run: { ...run, distanceM } }, size), 'distance');
        assert.deepEqual([distance.size, distance.y], [reference.size, reference.y]);
        assert.equal(distance.maxWidth, reference.maxWidth, template.id);
        assert.equal(distance.tabular, ['photo', 'passing', 'proof', 'route'].includes(template.id), template.id);
        if (!distance.tabular) assert.equal(distance.unitGap, 10, template.id);
      }
    }
  }
  const draws = [];
  const noop = () => {};
  const ctx = {
    save: noop, restore: noop, clearRect: noop, scale: noop, translate: noop, rotate: noop, letterSpacing: '0px',
    measureText(value) {
      const px = Number(this.font.match(/(\d+(?:\.\d+)?)px/)[1]);
      return { width: Array.from(value, measure).reduce((sum, w) => sum + w * px / 16, 0)
        + value.length * Number.parseFloat(this.letterSpacing),
      actualBoundingBoxAscent: px * (value === 'm' ? .55 : .74), actualBoundingBoxDescent: 0 };
    },
    fillText(value, x, y) { draws.push({ value, x, y, font: this.font, spacing: this.letterSpacing }); },
  };
  const drawsFor = distanceM => {
    const distance = byId(photo.make({ ...short, run: { ...run, distanceM }, photo: {} }, story), 'distance');
    renderDesign(ctx, { size: story, background: { kind: 'none' }, layers: [distance] });
    return draws.splice(0);
  };
  const five = drawsFor(5010);
  const ten = drawsFor(10090);
  const marathon = drawsFor(42190);
  const meters = drawsFor(680);
  assert.equal(five[0].font, ten[0].font);
  assert.equal(ten[0].font, marathon[0].font);
  assert.deepEqual(marathon.map(({ value }) => value), ['4', '2', '.', '1', '9', 'km']);
  assert(marathon.every(({ y }) => y === marathon[0].y));
  assert.deepEqual(meters.map(({ value, spacing }) => [value, spacing]), [['6', '0px'], ['8', '0px'], ['0', '0px'], ['m', '0px']]);
  assert.equal(meters[0].y, meters.at(-1).y);
});

test('거리는 미터를 올리지 않고, 날짜는 기록에 적힌 날짜만 표시한다', () => {
  assert.deepEqual([formatDistance(680.9), formatDistance(680.9, true), formatDistance(999.99)], ['680 m', '680m', '999 m']);
  assert.deepEqual([formatDistance(1000), formatDistance(5010), ...[5010, 10090, 4680, 4949, 4950].map(m => formatDistance(m, true))],
    ['1.00 km', '5.01 km', '5k', '10k', '4.6k', '4.9k', '4.9k']);
  assert.deepEqual(numberText({ run }), { distance: '5.01 km', time: '31분 31초', pace: '', date: '11월 27일' });
  assert.deepEqual(numberText({ run, numbers: { distance: false, time: false, pace: true, date: false } }),
    { distance: '', time: '', pace: "6'17\"", date: '' });
  assert.equal(numberText({ run: { ...run, startedAt: '2026-11-27T15:30:00Z' } }).date, '11월 28일');
});

test('인증에서 달린 시간은 1시간부터 분까지 적고 같은 줄의 페이스와 구별한다', () => {
  const passing = TEMPLATES.find(item => item.id === 'passing');
  const proof = TEMPLATES.find(item => item.id === 'proof');
  for (const [durationSec, expected] of [[1204, '20분 04초'], [3599, '59분 59초'], [3600, '1시간 00분'], [4081, '1시간 08분']]) {
    const spec = { ...data, run: { ...run, durationSec, avgPaceSecPerKm: 362 }, numbers: { pace: true } };
    for (const template of [passing, photo]) {
      assert.equal(byId(template.make(spec, story), 'time').text, expected + ' · 6\'02"/km');
    }
    assert.equal(byId(proof.make(spec, story), 'time').value, expected);
  }
  const samples = jobs().filter(({ file }) => file.startsWith('3단계/9-time-'));
  assert.equal(samples.length, 10);
  assert(samples.every(({ args: [, , , options] }) => options.pace && options.avgPaceSecPerKm === 362));
});

test('자동 제목과 포스터 바탕은 기록의 요일과 시간대를 따른다', () => {
  for (const [distanceM, label] of [[10090, '10k'], [5010, '5k'], [4680, '4.6k'], [680, '680m']]) {
    assert.equal(automaticTitle({ ...run, distanceM }), '금요일 저녁런 ' + label);
  }
  const cycles = [
    ['2026-11-27T19:40:00+09:00', '금요일 저녁런 5k', '#282335'],
    [POSTER_SKY_SAMPLES.mist.sampleStartedAt, '토요일 아침런 5k', '#26343B'],
    [POSTER_SKY_SAMPLES.slate.sampleStartedAt, '금요일 밤런 5k', '#1A2130'],
    ['2026-11-25T22:15:00-06:00', '수요일 밤런 5k', '#1A2130', -360],
    ['2026-11-25T22:15:00-06:00', '목요일 낮런 5k', '#9DB8D9'],
    ['2026-11-27T13:40:00Z', '금요일 밤런 5k', '#1A2130'],
    ['2026-11-27T15:30:00Z', '토요일 밤런 5k', '#1A2130'],
    ['2026-11-27T12:05:00+09:00', '금요일 낮런 5k', '#9DB8D9'],
    ['2026-11-29T19:40:00+09:00', '일요일 저녁런 5k', '#282335'],
  ];
  for (const [startedAt, title, color, utcOffsetMinutes] of cycles) {
    const record = { ...data, run: { ...run, startedAt, utcOffsetMinutes } };
    assert.equal(automaticTitle(record.run), title);
    const sheet = poster.make(record, story);
    for (const size of sizes) {
      assert.equal(byId(poster.make(record, size), 'headline').text, title);
      assert.equal(byId(poster.make(record, size), 'headline').maxLines, 1);
    }
    for (const template of [diary, split]) {
      assert.equal(byId(template.make(record, story), template === diary ? 'note' : 'headline').text, title);
    }
    assert.equal(sheet.background.colors[0], color);
  }
  assert.equal(titleSuggestionKey({ ...run, startedAt: '2026-11-27T15:30:00Z' }), '6-3');
  assert.equal(byId(poster.make(short, story), 'headline').text, '금요일 저녁런 680m');
  assert.equal(byId(poster.make({ ...data, words: { title: '오늘 길 좋았다' } }, story), 'headline').text, '오늘 길 좋았다');
  assert.equal(byId(diary.make({ ...data, words: { note: '오늘 길 좋았다' } }, story), 'note').text, '오늘 길 좋았다');
});

test('사진 락업의 중요한 글과 길은 세 비율의 안전 구역 안에 놓인다', () => {
  assert.deepEqual(TEMPLATES.map(item => item.id), ['poster', 'diary', 'photo', 'split', 'passing', 'proof', 'route', 'week', 'month', 'then-now']);
  assert.deepEqual(Object.keys(ARCHIVED_TEMPLATES), ['type', 'map']);
  assert.deepEqual(photo.make(data, [270, 480]), photo.make(data, story));
  assert.deepEqual(photo.make(data, [272, 340]), photo.make(data, [1080, 1350]));
  for (const size of sizes) {
    const { h, top, bottom, left, right } = safeArea(size);
    assert.deepEqual({ top: top / h, bottom: bottom / h, left: left / 1080, right: right / 1080 }, SAFE);
    const variants = [data, short, { ...data, run: { ...run, durationSec: 4081, distanceM: 42190, avgPaceSecPerKm: 615 },
      numbers: { pace: true }, title: '금요일 달린 길' }];
    for (const variant of variants) {
      for (let photoPlace = 0; photoPlace < 4; photoPlace++) {
        const design = photo.make({ ...variant, photo: {}, edit: { photoPlace } }, size);
        const { layers } = design;
        assert.equal(new Set(layers.map(layer => layer.id)).size, layers.length);
        const figure = byId(design, 'runner');
        assert.equal(figure.height, h * .09);
        assert.equal(figure.outline, 0);
        assert.equal(figure.footShadow, false);
        const texts = layers.flatMap(textBounds);
        for (const box of texts) {
          assert(box.left >= left - .001 && box.right <= right + .001 && box.top >= top && box.bottom <= bottom);
        }
        for (let i = 1; i < texts.length; i++) assert(texts[i].top >= texts[i - 1].bottom);
        const brand = byId(design, 'brand');
        assert.equal(brand.alpha, .60);
        assert.equal(brand.size, h * .013 * .8);
        assert(brand.tracking > 0);
      }
    }
  }
});

test('지도·사진·경로와 짧은 길의 대체 배치를 시안별로 고른다', () => {
  const posterStory = poster.make(data, story);
  const [distanceLabel, timeLabel] = ['distance', 'time'].map(id => textBounds(byId(posterStory, id))[1]);
  const distance = textBounds(byId(posterStory, 'distance'))[0];
  assert.equal(distanceLabel.top, timeLabel.top);
  assert(timeLabel.left - distance.right >= 56);
  for (const size of sizes) {
    const sheet = poster.make({ ...data, showRoute: true }, size);
    assert(!sheet.layers.some(layer => layer.kind === 'route'));
  }
  const posterRunner = byId(posterStory, 'runner');
  assert.deepEqual([posterRunner.y, posterRunner.height], [1300, 499]);
  assert.equal(posterRunner.footShadow, true);
  for (const [sky, lowerColor] of [['unset', '#2E212B'], ['mist', '#29393D'], ['day', '#26343D'], ['slate', '#303D51']]) {
    const sheet = poster.make({ ...data, sky }, story);
    assert.equal(sheet.background.lowerColor, lowerColor);
    assert(sheet.layers.filter(layer => layer.kind === 'metric').every(layer =>
      layer.color === PAPER_TEXT && layer.labelColor === 'rgba(255,255,255,.72)'));
  }
  assert.equal(byId(poster.make(short, story), 'route'), undefined);

  const diaryStory = diary.make(data, story);
  const diaryWindow = byId(diaryStory, 'window');
  assert.deepEqual(['x', 'y', 'w', 'h', 'radius'].map(key => diaryWindow[key]), [72, 470, 936, 790, 16]);
  assert.deepEqual(['color', 'width'].map(key => byId(diaryStory, 'route')[key]), [INK, 10]);
  for (const size of sizes) {
    const sheet = diary.make(data, size);
    const window = byId(sheet, 'window');
    const credit = byId(sheet, 'credit');
    assert.deepEqual([credit.x, credit.y, credit.size, credit.color, credit.text],
      [window.x, window.y + window.h + 12, 22, INK, map.attribution]);
    assert.equal(byId(sheet, 'runner').clip, undefined);
    assert.equal(byId(sheet, 'note').weight, 600);
    if (size[1] > 1080) {
      const distance = byId(sheet, 'distance'), time = byId(sheet, 'time');
      assert.equal(textBounds(distance)[0].top - (window.y + window.h), 48);
      assert.equal(distance.x, window.x);
      assert.equal(time.x, window.x + window.w);
      assert.equal(time.align, 'right');
      assert.equal(time.color, INK);
      assert.equal(distance.color, INK);
    }
  }
  const diarySquare = diary.make(data, sizes[2]);
  const squareWindow = byId(diarySquare, 'window');
  assert.equal(squareWindow.h, 860);
  assert(byId(diarySquare, 'distance').x > squareWindow.x + squareWindow.w);
  assert(byId(diarySquare, 'note').x > squareWindow.x + squareWindow.w);
  const diaryShort = diary.make(short, story);
  assert.equal(byId(diaryShort, 'stage'), undefined);
  assert.equal(byId(diaryShort, 'window'), undefined);
  assert(byId(diaryShort, 'runner'));

  const photoStory = photo.make(data, story);
  assert.deepEqual(photoStory.background, { kind: 'photo', image: data.photo });
  const path = byId(photoStory, 'route');
  assert(Math.abs(path.width - story[1] * .0035) < .001);
  assert.equal(path.color, byId(photoStory, 'distance').color);
  for (const id of ['date', 'distance', 'time', 'brand']) {
    assert.equal(byId(photoStory, id).x, story[0] * SAFE.left);
  }
  assert.equal(byId(photoStory, 'runner').align, 'foot');

  const splitPhoto = split.make(data, story);
  assert.deepEqual(splitPhoto.background.colors, ['#F2EFE9']);
  const darkSplit = split.make({ ...data, dark: true }, story);
  assert.deepEqual(darkSplit.background.colors, ['#131417']);
  assert.equal(byId(darkSplit, 'companion-card').fill, '#2B2E35');
  assert.deepEqual(['x', 'y', 'w', 'h', 'radius'].map(key => byId(splitPhoto, 'photo')[key]), [72, 304, 936, 756, 18]);
  const splitCompanion = byId(splitPhoto, 'companion-card');
  assert.deepEqual([splitCompanion.x, splitCompanion.y, splitCompanion.w, splitCompanion.h, splitCompanion.fill],
    [566, 1080, 442, 420, '#EAE5DA']);
  assert.equal(byId(splitPhoto, 'record-card').w, 478);
  assert(characterPlacement(byId(splitPhoto, 'runner'), .369, 1.065).total <= splitCompanion.w - 56);
  const outline = byId(splitPhoto, 'outline-route');
  assert(outline.w <= 140 && outline.h <= 140 && outline.width === 6);
  const splitMap = split.make({ ...data, photo: null }, story);
  assert.equal(byId(splitMap, 'window').kind, 'map-window');
  assert.equal(byId(splitMap, 'outline-route'), undefined);
  const splitCredit = byId(splitMap, 'credit');
  assert.deepEqual([splitCredit.text, splitCredit.size, splitCredit.chip.fill, splitCredit.chip.padding],
    [map.attribution, 20, '#f4efe6c7', [4, 8]]);
  const splitShort = split.make(short, story);
  assert.equal(byId(splitShort, 'stage').fill, '#EAE5DA');
  const shortDistance = byId(splitShort, 'distance');
  const shortTime = byId(splitShort, 'time');
  const shortDate = byId(splitShort, 'date');
  assert(shortDate.y < shortDistance.y && shortDistance.y < shortTime.y);
  assert.equal(shortDistance.x, shortTime.x);
  assert.equal(shortDistance.x, shortDate.x);
  assert.deepEqual([shortDistance.value, shortDistance.unit, shortTime.value], ['680', 'm', '4분 00초']);
  const shortTitle = byId(splitShort, 'headline');
  assert.equal(shortTitle.text, '금요일 저녁런 680m');
  assert(shortDate.y < shortTitle.y && shortTitle.y < shortDistance.y);
  for (const size of sizes.slice(1)) {
    const wide = split.make(data, size);
    assert(byId(wide, 'photo').x < byId(wide, 'record-card').x);
    assert(byId(wide, 'record-card').y < byId(wide, 'companion-card').y);
  }
});

test('완전히 가린 길에는 지도와 윤곽, 출처를 그리지 않는다', () => {
  const loop = prepareRoute(Array.from({ length: 41 }, (_, i) => ({
    lat: 37.52 + .0002 * Math.sin(i * Math.PI / 10), lon: 126.90 + .0002 * Math.cos(i * Math.PI / 10),
  })));
  const hidden = shareRoute(shortRun, loop, { hideEndsM: 200 });
  assert.equal(hidden.allHidden, true);
  for (const route of [hidden, { ...data.route, hideAll: true }, { ...data.route, allHidden: true }, null]) {
    for (const template of TEMPLATES) {
      const { background, layers } = template.make({ ...short, route, showRoute: true }, story);
      assert.notEqual(background.kind, 'map');
      assert(!layers.some(layer => ['route', 'map-window', 'credit'].includes(layer.kind)));
      assert.equal(layers.some(layer => layer.kind === 'character'), !['proof', 'route', 'month'].includes(template.id));
    }
  }
});

test('투명 PNG는 알파 픽셀의 위아래와 양옆까지 잘라 낸다', () => {
  const width = 96, height = 64;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (const [x, y] of [[6, 5], [25, 50]]) pixels[(y * width + x) * 4 + 3] = 255;
  const source = { width, height, getContext: () => ({ getImageData: () => ({ data: pixels }) }) };
  let crop;
  const output = cropTransparent(source, (w, h) => ({ width: w, height: h,
    getContext: () => ({ drawImage: (...args) => { crop = args; } }) }));
  assert.deepEqual([output.width, output.height], [20, 46]);
  assert.deepEqual(crop, [source, 6, 5, 20, 46, 0, 0, 20, 46]);
  pixels.fill(0);
  assert.throws(() => cropTransparent(source), /내용이 없어요/);
});

test('저장 목록은 지금 그림, 네 후보와 추가 판, 3단계 검수 그림을 담는다', () => {
  const list = jobs();
  const stage = list.filter(job => /^3단계\/(?:[1-3]-|견줌판-(?:사진락업|스티커))/.test(job.file));
  assert.equal(stage.length, 22);
  for (const [id, { name }] of Object.entries(LOCKUP_PHOTOS)) {
    assert(stage.some(job => job.file === `3단계/1-lockup-${id}-9x16.png` && job.args[3].lockupOnly));
    assert(stage.some(job => job.file === `3단계/2-photo-${name}-${id}-9x16.png` && job.args[3].stageThree));
  }
  for (const kind of ['short', 'long', 'no-gps', 'safe']) {
    assert(stage.some(job => job.file.startsWith(`3단계/2-photo-${kind}-`)));
  }
  for (const [tone, label, photo] of [['white', '흰', 'downtown-10km'], ['ink', '먹', 'riverside-5km']]) {
    for (const route of Object.keys(SAMPLE_PHOTOS)) {
      assert(stage.some(job => job.file === `3단계/3-sticker-${label}-${route}.png` && job.args[3].sticker === tone));
    }
    assert(stage.some(job => job.file === `3단계/3-sticker-${label}-norunner-riverside-5km.png` && job.args[3].edit.runnerSize === 'none'));
    assert(stage.some(job => job.file === `3단계/3-sticker-on-photo-${label}.png` && job.args[0] === photo && job.args[3].onPhoto));
  }
  assert.equal(new Set(list.map(job => job.file)).size, list.length);
  assert.deepEqual(Object.entries(SAMPLE_PHOTOS), [
    ['riverside-5km', 'photo-1.jpg'], ['park-loop-3km', 'photo-2.jpg'], ['downtown-10km', 'photo-3.jpg'],
  ]);
  for (const route of Object.keys(SAMPLE_PHOTOS)) {
    assert.equal(list.filter(job => job.method === 'png' && job.args[0] === route && job.args[1] === 'now').length, 1);
  }
  for (const template of ['diary', 'photo', 'poster']) {
    assert.deepEqual(list.filter(job => job.args[1] === template && job.args[3]?.t != null).map(job => job.args[3].t), [0, .5, 1]);
  }
  for (const { id, filePrefix } of [poster, diary, photo, split]) {
    const base = (suffix, args) => ({ file: '시안/' + filePrefix + '-' + suffix + '.png', method: 'png', args });
    for (const route of Object.keys(SAMPLE_PHOTOS)) {
      assert(list.some(job => job.file === base(route + '-9x16').file));
    }
    for (const [suffix, args] of [
      ['riverside-5km-1x1', ['riverside-5km', id, 'square']],
      ['riverside-5km-4x5', ['riverside-5km', id, 'feed']],
      ['short-9x16', ['short', id, 'story']],
      ['riverside-5km-pace', ['riverside-5km', id, 'story', { pace: true }]],
    ]) {
      const expected = base(suffix, args);
      assert.deepEqual(list.find(job => job.file === expected.file), expected);
    }
  }
  const addons = [
    ['2-poster', 'poster', 'slate', { sky: 'slate', sampleStartedAt: '2026-11-27T21:40:00+09:00' }],
    ['2-poster', 'poster', 'mist', { sky: 'mist', sampleStartedAt: '2026-11-28T07:10:00+09:00' }],
    ['2-poster', 'poster', '다른러너', { otherRunner: true }],
    ['4-photo', 'photo', 'route', { showRoute: true }],
    ['6-split', 'split', 'dark', { dark: true }],
    ['6-split', 'split', '지도', { noPhoto: true }],
  ];
  for (const [prefix, id, suffix, options] of addons) {
    const job = list.find(item => item.file === '시안/' + prefix + '-riverside-5km-' + suffix + '.png');
    assert.deepEqual(job?.args, ['riverside-5km', id, 'story', options]);
  }
  assert.deepEqual(list.filter(job => job.method === 'board').map(({ file, args: [which] }) => [file, which]), [
    ['견줌판-9x16.png', 'story'], ['견줌판-비율.png', 'ratios'],
    ['견줌판-짧은길.png', 'short'], ['견줌판-원본-riverside.png', 'original'],
    ['3단계/견줌판-사진락업.png', 'photo-lockup'],
    ['3단계/견줌판-스티커.png', 'sticker'],
    ['3단계/견줌판-지나감.png', 'passing'],
    ['3단계/견줌판-기록크게-길.png', 'proof-route'],
    ['3단계/견줌판-한주-쌓인기록.png', 'history'],
    ['한달/견줌판-한달.png', 'month'],
    ['한달/견줌판-잉크도장.png', 'month-ink'],
  ]);
});

test('브라우저 저장 목록에 지나감 그림 열여섯 장과 견줌판 한 장을 둔다', () => {
  const passing = jobs().filter(({ file }) => file.startsWith('3단계/4-passing-'));
  assert.deepEqual(passing.map(({ file }) => file.slice('3단계/4-passing-'.length)), [
    'riverside-5km-9x16.png', 'park-loop-3km-9x16.png', 'downtown-10km-9x16.png',
    '낮-riverside-5km.png', '밤-riverside-5km.png', '아침-riverside-5km.png', 'short-680m.png',
    'short-remembered-small.png', 'loop-scribble.png',
    '보통-riverside-5km.png', '작게-riverside-5km.png', '없음-riverside-5km.png', '실루엣-riverside-5km.png',
    '남성-downtown-10km.png', 'riverside-5km-4x5.png', 'riverside-5km-1x1.png',
  ]);
  assert(passing.every(({ args }) => args[1] === 'passing'));
  const remembered = passing.find(({ file }) => file.endsWith('short-remembered-small.png'));
  assert.equal(remembered.args[0], 'short');
  assert.deepEqual(remembered.args[3].style, { runnerSize: 'small' });
});

test('브라우저 저장 목록에 기록 크게 일곱 장과 길 다섯 장, 견줌판을 둔다', () => {
  const stage = jobs().filter(({ file }) => /^3단계\/(5-proof-|6-route-)/.test(file));
  const filenames = stage.map(({ file }) => file.split('/').at(-1));
  for (const id of Object.keys(SAMPLE_PHOTOS)) {
    assert(filenames.includes(`5-proof-${id}-4x5.png`));
    assert(filenames.includes(`6-route-${id}-9x16.png`));
  }
  for (const filename of ['5-proof-short.png', '5-proof-nogps.png', '5-proof-riverside-1x1.png',
    '5-proof-riverside-9x16.png', '6-route-riverside-4x5.png', '6-route-riverside-1x1.png']) {
    assert(filenames.includes(filename));
  }
  const route = stage.filter(({ args }) => args[1] === 'route' && args[2] === 'story');
  assert.deepEqual(new Set(route.map(({ args }) => args[3].theme)), new Set(['light', 'night']));
  assert.equal(stage.length, 12);
});

test('두 결산 판은 네 조합과 첫 주, 여러 기간, 세 화면 비율, 반려동물과 견줌판을 저장 목록에 둔다', () => {
  const list = jobs();
  const files = new Set(list.map(job => job.file));
  for (const type of ['여-마른', '여-살찐', '남-마른', '남-살찐']) {
    assert(files.has(`3단계/7-week-${type}.png`));
    assert(files.has(`3단계/8-stack-${type}.png`));
  }
  for (const file of ['7-week-첫주', '7-week-4x5', '7-week-1x1', '8-stack-2주-3번', '8-stack-30주-100번넘음',
    '8-stack-66주', '8-stack-4x5', '8-stack-1x1', '8-stack-반려동물', '견줌판-한주-쌓인기록']) {
    assert(files.has(`3단계/${file}.png`));
  }
  assert(![...files].some(file => file.startsWith('3단계/8-then-now-')));
  assert.equal(list.filter(({ file }) => file.startsWith('3단계/8-stack-')).length, 10);
});
