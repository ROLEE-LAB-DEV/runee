import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {cardLayout, cardSize} from '../lib/card-layout.js';

// Exercise the shared map contract independently of the map implementation.
const mapUrl = new URL('../lib/mapdraw.js', import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './mapdraw.js') return {url: mapUrl, shortCircuit: true};
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url !== mapUrl) return next(url, context);
    return {format: 'module', shortCircuit: true, source: `
      export function fitView(points, w, h, margin) { return { lat: points[0].lat, lon: points[0].lon, mpp: 2, points, w, h, margin }; }
      export function pointAt(route, d) { return { lat: 37, lon: 127 + d / 100000, bearingDeg: d < 3000 ? 90 : 270 }; }
      export function project(view, w, h) { return { x: w / 2, y: h / 2 }; }
      export function drawScene(ctx, scene) { ctx.recordScene(scene); }
    `};
  },
});
const {renderCard, renderStill, renderSticker, stickerNumbers, STICKER_SIZE} = await import('../lib/card.js');
hooks.deregister();

function fakeContext() {
  const calls = [], scenes = [], labels = [], images = [];
  let depth = 0;
  const ctx = new Proxy({
    save() { depth++; },
    restore() { depth--; },
    createLinearGradient() { return {addColorStop() {}}; },
    createRadialGradient() { return {addColorStop() {}}; },
    measureText(value) { return {width: value.length * 45}; },
    recordScene(scene) { scenes.push(scene); },
    fillText(text, x, y) { labels.push(text); calls.push(['fillText', text, x, y]); },
    drawImage(image) { images.push(image); },
  }, {get: (target, method) => target[method] ?? ((...args) => calls.push([method, ...args]))});
  return {ctx, calls, scenes, labels, images, depth: () => depth};
}

const route = {
  totalM: 5200, startHidden: true, endHidden: true, hideAll: false,
  pts: [
    {lat: 37, lon: 127, d: 125, t: 100},
    {lat: 37, lon: 127.01, d: 2500, t: 600},
    {lat: 37.01, lon: 127.02, d: 5075, t: 1600},
  ],
};
const spec = {
  run: {distanceM: 5200, durationSec: 1800, avgPaceSecPerKm: 346, startedAt: '2026-11-18T07:00:00+09:00', title: '올림픽공원 순환', place: '서울'},
  route, map: {v: 1}, nickname: '러니',
  character: {img: {width: 120, height: 150}, portrait: {width: 450, height: 600}},
  growth: {label: '지속력', value: '▲0.8'},
};

function at(t, input = spec) {
  const frame = fakeContext();
  renderCard(frame.ctx, input, t);
  assert.equal(frame.depth(), 0);
  return frame;
}

test('sample route label appears in stills and animation frames for all card ratios', () => {
  for (const destination of ['story', 'feed', 'square']) {
    const input = { ...spec, size: cardSize(destination), isSampleRoute: true };
    for (const t of [0, .5, 1]) assert.ok(at(t, input).labels.includes('견본 길'));
    const { ctx, labels } = fakeContext();
    renderStill(ctx, input);
    assert.ok(labels.includes('견본 길'));
    assert.ok(at(1, { ...input, route: { ...route, hideAll: true } }).labels.includes('견본 길'));
    assert.ok(!at(1, { ...input, isSampleRoute: false }).labels.includes('견본 길'));
  }
});

test('all card ratios keep blank nicknames and precise start times private and show only a visible scene label', () => {
  const run = { ...spec.run, durationSec: 1920, startedAt: '2026-11-19T07:42:00+09:00' };
  const scene = { label: '반환점', km: 3, distanceM: 2500 };
  for (const destination of ['story', 'feed', 'square']) {
    const input = { ...spec, run, nickname: '', scene, size: cardSize(destination) };
    const { labels } = at(1, input);
    assert.deepEqual(labels.filter(label => /\b\d{1,2}:\d{2}\b/.test(label)), ['32:00']);
    assert.equal(labels.includes('아침'), destination !== 'square');
    assert.ok(labels.includes('반환점'));
    assert.ok(!labels.some(label => /러니|올림픽공원|서울|여기가 반환점/.test(label)));
    assert.ok(!at(1, { ...input, scene: { ...scene, distanceM: 50 } }).labels.includes('반환점'));
    assert.ok(!at(1, { ...input, route: { ...route, hideAll: true } }).labels.includes('반환점'));
  }
});

test('intro, distance-paced run, finish and still use one map view and distinct calls', () => {
  const withPace = { ...spec, numbers: { pace: true } };   // 페이스는 기본으로 꺼져 있어 켠 카드로 본다
  const [intro, moving, pop, result] = [0, 0.5, 0.76, 1].map(t => at(t, withPace));
  assert.ok(intro.labels.includes('출발!'));
  assert.ok(intro.labels.includes('0.00'));
  assert.ok(!moving.labels.includes('출발!'));
  assert.ok(moving.labels.includes('지금 페이스'));
  assert.ok(pop.labels.includes('완주!'));
  assert.ok(result.labels.includes('5.20'));
  assert.ok(result.labels.includes('30:00'));
  assert.ok(result.labels.includes('5\'46" /km'));
  // 인증 품질 2차: 영상 마지막 장면은 서 있는 러너(없으면 달리기 그림) + "오늘의 러너", 숫자는 거리·시간·페이스만
  assert.deepEqual(result.images, [spec.character.img]);
  assert.ok(result.labels.includes('오늘의 러너'));
  assert.ok(!result.labels.includes('▲0.8'));
  assert.deepEqual(result.labels, at(0.85, withPace).labels);

  const [first, middle, , last] = [intro, moving, pop, result].map(frame => frame.scenes[0]);
  // 카메라: 처음·끝은 길 전체, 달리는 중에는 러너 쪽으로 다가간다
  assert.ok(middle.view.mpp < first.view.mpp);
  assert.deepEqual(first.view, last.view);
  assert.strictEqual(first.view.points, route.pts);
  assert.deepEqual([first.w, first.h], cardLayout().mapBox.slice(2));
  const u = (0.5 - 0.08) / (0.73 - 0.08);
  const d = 125 + (5075 - 125) * (u * 0.75 + u ** 2 * (3 - 2 * u) * 0.25);
  assert.ok(Math.abs(middle.progressM - d) < 1e-10);
  assert.equal(first.progressM, 125);
  assert.equal(last.progressM, null);
  assert.equal(last.runnerDistanceM, 5075);
  assert.strictEqual(last.character.img, spec.character.img);
  assert.equal(first.character.flip, false);
  assert.equal(middle.character.flip, true);

  const still = fakeContext();
  renderStill(still.ctx, spec);
  assert.ok(still.labels.includes('▲0.8'));
  // 한 장 그림의 기본 장면은 도착 장면(러너를 크게)이다
  assert.ok(still.labels.includes('오늘의 러너'));
  assert.deepEqual(still.images, [spec.character.img]);
  assert.equal(still.scenes[0].runnerDistanceM, 125 + (5075 - 125) * .42);
});

test('the destination sets export dimensions and its own unclipped map and record layout', () => {
  const sizes = [
    ['story', [1080, 1920], 'right', 158, .42],   // 거리 숫자는 예전(264·228·216)의 약 60%
    ['feed', [1080, 1350], 'left', 137, .30],
    ['square', [1080, 1080], 'left', 130, .30],
  ];
  for (const [destination, size, logoSide, distanceSize, stillRunner] of sizes) {
    assert.deepEqual(cardSize(destination), size);
    const layout = cardLayout(size);
    assert.deepEqual(cardLayout(size.map(px => px / 2)), layout);
    assert.equal(layout.destination, destination);
    assert.equal(layout.logo.align, logoSide);
    assert.equal(layout.distanceSize, distanceSize);
    assert.equal(layout.stillRunner, stillRunner);
    assert.ok(layout.mapBox[1] + layout.mapBox[3] < layout.distanceY);
    assert.ok(layout.distanceY < layout.metricsY && layout.metricsY <= layout.growthY);
    assert.doesNotThrow(() => at(0.45, { ...spec, size }));
    const result = at(1, { ...spec, size, still: true });
    assert.ok(result.labels.includes('5.20') && result.labels.includes('▲0.8'));
    assert.equal(result.labels.includes('2026.11.18'), destination !== 'square');
    assert.equal(result.scenes[0].h, layout.mapBox[3]);
    assert.strictEqual(result.scenes[0].map, spec.map);
  }
});

test('credit stays present and private names and covered distances follow options', () => {
  const hidden = at(1);
  assert.ok(hidden.labels.includes('출발·도착 가림'));
  assert.ok(hidden.labels.includes('© OpenStreetMap contributors'));
  assert.ok(!hidden.labels.some(label => label.includes('서울') || label.includes('올림픽공원')));
  assert.equal(hidden.scenes[0].options.names, false);

  const visible = at(1, {...spec, options: {showPlace: true, hideNote: false, mapBox: [70, 220, 940, 900]}});
  assert.ok(visible.labels.some(label => label.includes('서울') && label.includes('올림픽공원')));
  assert.ok(!visible.labels.some(label => label.includes('가림')));
  assert.equal(visible.scenes[0].options.names, true);
  assert.equal(visible.scenes[0].h, 900);

  const hiddenRoute = at(1, {...spec, route: {...route, hideAll: true}});
  assert.deepEqual(hiddenRoute.scenes[0].route.pts, []);
  assert.equal(hiddenRoute.scenes[0].map, null);
  assert.equal(hiddenRoute.scenes[0].character, null);
  assert.ok(hiddenRoute.labels.includes('달린 길 전체 가림'));
  assert.ok(!hiddenRoute.labels.includes('© OpenStreetMap contributors'));
});

test('preview, still and animated frames use the card’s clipped route without exact time or effort labels', () => {
  const privateRun = { ...spec.run, effort: 9, effortLabel: '과함' };
  const faded = { ...route, hiddenM: 250, startFadeM: 120, endFadeM: 120 };
  const input = { ...spec, run: privateRun, route: faded };
  const still = fakeContext();
  renderStill(still.ctx, input);
  for (const frame of [at(0, input), at(0.5, input), at(1, input), still]) {
    assert.strictEqual(frame.scenes[0].route, faded);
    assert.ok(frame.labels.includes('2026.11.18'));
    assert.ok(frame.labels.includes('출발·도착 가림'));
    assert.ok(!frame.labels.some(label => /07:00|노력도|과함|250m/.test(label)));
  }
});

test('the animation skips a hidden gap and starts the next segment without light marks', () => {
  const segments = [
    [route.pts[0], { ...route.pts[1], d: 1125, t: 300 }],
    [{ ...route.pts[1], d: 4075, t: 1300 }, route.pts[2]],
  ];
  const split = { ...route, pts: segments.flat(), segments, hiddenM: 3200 };
  const input = { ...spec, route: split };
  const before = at(0.40, input);
  const after = at(0.407, input);
  assert.ok(before.scenes[0].progressM < 1125);
  assert.ok(after.scenes[0].progressM > 4075 && after.scenes[0].progressM < 4091);
  const trail = frame => frame.calls.filter(([method, , , radius]) => method === 'arc' && radius < 7);
  assert.ok(trail(before).length);
  assert.equal(trail(after).length, 0);
  assert.deepEqual(after.scenes[0].route.segments, segments);
  assert.ok(at(1, input).labels.includes('출발·도착 가림'));
  const hidden = at(1, { ...input, route: { ...split, allHidden: true } });
  assert.deepEqual(hidden.scenes[0].route.segments, []);
  assert.equal(hidden.scenes[0].map, null);
  assert.ok(hidden.labels.includes('달린 길 전체 가림'));
});

test('route-free records show the complete summary without attempting a map', () => {
  const frame = at(0.5, {...spec, map: null, route: null, character: null});
  assert.deepEqual(frame.scenes, []);
  assert.ok(frame.labels.includes('달린 길 기록 없음'));
  assert.ok(frame.labels.includes('5.20'));
  assert.ok(!frame.labels.includes('© OpenStreetMap contributors'));
});

test('hidden and route-free cards draw the full outfit, pet and medal without exposing the map', () => {
  const stand = { width: 200, height: 400 };
  const pet = { naturalWidth: 150, naturalHeight: 200 };
  const medal = { naturalWidth: 96, naturalHeight: 96 };
  const character = { stand, petEnd: { stand: pet } };
  for (const hiddenRoute of [null, { ...route, hideAll: true }]) {
    const input = { ...spec, route: hiddenRoute, character, medalMark: medal };
    const still = fakeContext();
    renderStill(still.ctx, input);
    for (const frame of [at(0.1, input), at(1, input), still]) {
      const drawn = frame.images;
      assert.ok(drawn.includes(stand));
      assert.ok(drawn.includes(pet));
      assert.ok(drawn.includes(medal));
      assert.ok(frame.scenes.every(scene => scene.route.pts.length === 0 && scene.map === null));
    }
  }
  assert.ok(at(1, { ...spec, character }).images.includes(pet));
});

test('all three ratios draw a shortened runner type beneath the record metrics only when present', () => {
  const runnerType = '가나다라마바사아자차카타파';
  const label = '가나다라마바사아자차카…';
  for (const destination of ['story', 'feed', 'square']) {
    const size = cardSize(destination);
    const input = { ...spec, size, runnerType };
    const still = fakeContext();
    renderStill(still.ctx, input);
    for (const frame of [at(.5, input), at(1, input), still]) {
      const layout = cardLayout(size, true);
      const line = frame.calls.find(([method, value]) => method === 'fillText' && value === label);
      assert.deepEqual(line, ['fillText', label, layout.inset, layout.runnerTypeY]);
      assert.ok(layout.runnerTypeY > layout.metricsY);
      assert.ok(frame.labels.includes('출발·도착 가림'));
      assert.ok(!frame.labels.some(value => /운동장 약|마라톤의 약|지하철 약/.test(value)));
    }
    assert.equal(cardLayout(size).runnerTypeY, undefined);
    const without = at(1, { ...spec, size });
    const withBlank = at(1, { ...input, runnerType: ' ' });
    assert.deepEqual(without.calls, withBlank.calls);
    assert.ok(!without.labels.includes(label));
  }
});

// 인증 품질 2차: 남은 문제 ② 가져온 GPX 제목은 장소 표시를 켜도 그림에 넣지 않는다
test('imported GPX titles stay out of the card even when place names are shown', () => {
  const run = { ...spec.run, source: 'gpx', title: '우리집 앞 3바퀴.gpx', place: undefined };
  const shown = at(1, { ...spec, run, still: true, options: { showPlace: true } });
  assert.ok(!shown.labels.some(label => label.includes('우리집')));
  assert.ok(shown.labels.some(label => label.includes('러니')));     // 직접 쓴 문구는 남는다
  const sample = at(1, { ...spec, still: true, options: { showPlace: true } });
  assert.ok(sample.labels.some(label => label.includes('올림픽공원')));
});

// 인증 품질 2차: 움직이는 동안 걸음 컷 자리(phase)를 넘긴다
test('the moving runner gets a step phase; stills and reduced motion stay on the first cut', () => {
  const moving = at(0.5).scenes[0].character;
  assert.ok(moving.phase >= 0 && moving.phase < 1);
  assert.notEqual(at(0.5).scenes[0].character.phase, at(0.51).scenes[0].character.phase);
  assert.equal(at(0.5, { ...spec, options: { reducedMotion: true } }).scenes[0].character.phase, 0);
  const still = fakeContext();
  renderStill(still.ctx, spec);
  assert.equal(still.scenes[0].character, null);   // 한 장 그림은 도착 장면이라 지도 위에 작은 러너를 따로 그리지 않는다
});

// ───── 인증 카드 손질 1차 (2026-11-24, research/53 5~7장) ─────
const stand = { naturalWidth: 200, naturalHeight: 400 };
const arrivalSpec = { ...spec, character: { img: spec.character.img, stand } };
const labelsOf = (input, still = true) => { const f = fakeContext(); if (still) renderStill(f.ctx, input); else renderCard(f.ctx, input, 1); return f; };

test('한 장 그림은 도착 장면(서 있는 러너 크게)이고, 거리 숫자는 지금의 약 60%다', () => {
  const frame = labelsOf(arrivalSpec);
  assert.ok(frame.images.includes(stand));
  assert.ok(frame.labels.includes('오늘의 러너'));
  const layout = cardLayout(cardSize('story'));
  assert.ok(layout.distanceSize <= 264 * 0.62 && layout.distanceSize >= 264 * 0.58);
  assert.ok(cardLayout(cardSize('feed')).distanceSize <= 228 * 0.62);
  assert.ok(cardLayout(cardSize('square')).distanceSize <= 216 * 0.62);
});

test('보이는 숫자: 기본은 거리·시간만(페이스 없음), 켜면 보이고, 숫자 없음이면 숫자가 없다', () => {
  const base = labelsOf(arrivalSpec);
  assert.ok(base.labels.includes('5.20') && base.labels.includes('30:00'));
  assert.ok(!base.labels.some(label => label.includes("/km")), '페이스는 기본으로 꺼져 있다');
  assert.ok(labelsOf({ ...arrivalSpec, numbers: { pace: true } }).labels.some(label => label.includes("/km")));
  const none = labelsOf({ ...arrivalSpec, numbers: { distance: false, time: false, pace: false, week: false } });
  assert.ok(!none.labels.includes('5.20') && !none.labels.includes('30:00'));
  const week = labelsOf({ ...arrivalSpec, numbers: { week: true }, weekNth: 3 });
  assert.ok(week.labels.includes('3번째'));
  assert.ok(!labelsOf({ ...arrivalSpec, numbers: { week: true } }).labels.includes('번째'));   // 몇 번째인지 모르면 그리지 않는다
});

test('공유 그림에는 "성장 반영 전" 같은 앱 안 상태 글씨가 없고, 빠르기를 칭찬하는 말도 없다. 성장 결과가 있을 때만 보인다', () => {
  for (const destination of ['story', 'feed', 'square']) {
    const input = { ...arrivalSpec, size: cardSize(destination) };
    const withGrowth = labelsOf({ ...input, growth: { label: '러너가 한 뼘 자랐어요', value: '지속력 ▲0.8' } });
    assert.ok(withGrowth.labels.includes('지속력 ▲0.8'), destination);
    const without = labelsOf({ ...input, growth: null });
    assert.ok(!without.labels.some(label => /성장 반영|가입 전|반영했어요|한 뼘|▲/.test(label)), destination);
    for (const frame of [withGrowth, without, labelsOf(input, false)]) assert.ok(!frame.labels.some(label => /기록 경신|최고 페이스|신기록|PB/.test(label)));
  }
});

test('스토리: 위 250px·아래 300px(1620 아래)에는 글씨가 없다(위 상표 글자 제외), 작은 글씨는 아래 두 줄로 묶인다', () => {
  const frame = labelsOf({ ...arrivalSpec, size: cardSize('story'), nickname: '러니', options: { showPlace: true }, scene: { label: '반환점', km: 3, distanceM: 2500 } });
  const texts = frame.calls.filter(([method]) => method === 'fillText').map(([, value, , y]) => [value, y]);
  const outside = texts.filter(([value, y]) => (y < 250 && value !== 'runee') || y > 1620);
  assert.deepEqual(outside, []);
  const layout = cardLayout(cardSize('story'));
  assert.ok(layout.infoY <= 1620 && layout.noteY < layout.infoY && layout.brandY <= 1620);
});

test('작은 표시 "runee · 내 러너 키우기"는 모든 비율·장면에 늘 들어간다(끄는 설정이 없다)', () => {
  for (const destination of ['story', 'feed', 'square']) {
    for (const input of [{ ...arrivalSpec, size: cardSize(destination) }, { ...spec, size: cardSize(destination) }]) {
      for (const still of [true, false]) assert.ok(labelsOf(input, still).labels.includes('runee · 내 러너 키우기'), destination);
    }
  }
  const src = readFileSync(new URL('../lib/card.js', import.meta.url), 'utf8');
  assert.ok(!/options\??\.(brand|hideBrand|mark)/.test(src));
});

test('내 러너 스티커: 투명 바탕(지우기만 하고 칠하지 않음), 러너+펫+숫자 1~2개+작은 표시, 지도·장소·길은 없다', () => {
  const pet = { naturalWidth: 150, naturalHeight: 200 };
  const input = { ...spec, nickname: '러니', character: { stand, petEnd: { greet: pet } }, numbers: { pace: true, week: true }, weekNth: 2 };
  const { ctx, calls, labels, images, scenes } = fakeContext();
  renderSticker(ctx, input);
  assert.ok(calls.some(([method]) => method === 'clearRect'));
  assert.ok(!calls.some(([method]) => method === 'fillRect'), '바탕을 칠하지 않는다');
  assert.deepEqual(images, [stand, pet]);
  assert.deepEqual(scenes, []);
  assert.deepEqual(stickerNumbers(input), ['5.20 km', '30:00']);   // 최대 2개
  assert.deepEqual(stickerNumbers({ ...input, numbers: { distance: false, time: false, pace: true, week: true } }), ['이번 주 2번째', '5\'46" /km']);
  assert.ok(labels.includes('runee · 내 러너 키우기'));
  assert.ok(!labels.some(label => /러니|올림픽공원|서울|OpenStreetMap|가림/.test(label)));
  assert.deepEqual(STICKER_SIZE, [900, 1200]);
  const nothing = fakeContext();
  renderSticker(nothing.ctx, { ...input, numbers: { distance: false, time: false } });
  assert.deepEqual(nothing.labels, ['runee · 내 러너 키우기']);
});
