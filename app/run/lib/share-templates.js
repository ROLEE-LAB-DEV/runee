import { SHARE } from '../../copy/share.js';
import { cardCopy } from '../../copy/card.js';
import { creditOf, numbersOf } from './card.js';
import { formatDuration, formatKm, formatPace, routeSegments } from './geo.js';
import { fitView, panView, project } from './mapdraw.js';
import { timeOfDay } from './share-details.js';
import { lockupBounds, projectSharePoint, projectTrail, runnerBox, samplePhoto } from './share-design.js';
import { frameAt } from './sprite.js';
import { ACCENT, INK, PAPER_TEXT, RUNNER_SIZES, SAFE } from './share-rules.js';

const PAPER = '#f4efe6';
const WHITE = PAPER_TEXT;
const pad = 72;
const [morning, daytime, evening, night] = SHARE.moments;
const koreanDate = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const koreanWeekday = new Intl.DateTimeFormat('ko-KR', { weekday: 'long', timeZone: 'UTC' });
const skies = {
  sunset: { colors: ['#282335', '#574059', '#b76b76', '#eca489'], headline: WHITE, lowerColor: '#2E212B' },
  slate: { colors: ['#1A2130', '#384961'], headline: WHITE, lowerColor: '#303D51' },
  mist: { colors: ['#26343B', '#8FA5A3'], headline: WHITE, lowerColor: '#29393D' },
  day: { colors: ['#9DB8D9', '#F3E6D3'], headline: '#20333f', lowerColor: '#26343D' },
};
const skyForMoment = { [morning]: 'mist', [daytime]: 'day', [evening]: 'sunset', [night]: 'slate' };

export function safeArea([width, height]) {
  const h = height * 1080 / width;
  return { h, left: SAFE.left * 1080, right: SAFE.right * 1080, top: SAFE.top * h, bottom: SAFE.bottom * h };
}

function recordDay(startedAt) {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(startedAt)?.[0];
  return day && Number.isFinite(Date.parse(startedAt)) ? Date.parse(`${day}T00:00:00Z`) : NaN;
}

export function formatDistance(meters, short = false) {
  if (!Number.isFinite(meters) || meters < 0) return '–';
  if (meters < 1000) return `${Math.trunc(meters)} m`;
  return short ? `${Math.round(meters / 1000)}k` : `${formatKm(meters)} km`;
}

export function automaticTitle(run) {
  const day = recordDay(run?.startedAt);
  const moment = timeOfDay(run?.startedAt);
  if (!Number.isFinite(day) || !moment) return SHARE.fallbackTitle;
  return `${koreanWeekday.format(day)} ${moment} ${SHARE.fallbackTitle}`;
}

export function numberText(data) {
  const run = data.run ?? {};
  const flags = numbersOf(data);
  const seconds = run.durationSec;
  const pace = run.avgPaceSecPerKm ?? (run.distanceM > 0 && seconds > 0 ? seconds * 1000 / run.distanceM : null);
  const day = recordDay(run.startedAt);
  return {
    distance: flags.distance ? formatDistance(run.distanceM) : '',
    time: flags.time ? formatDuration(seconds) : '',
    pace: flags.pace ? formatPace(pace) : '',
    date: flags.date !== false && Number.isFinite(day) ? koreanDate.format(day) : '',
  };
}

function layout(size) {
  // 일기와 포스터는 다음 판이 들어올 때까지 지금 배치를 쓴다.
  const { h } = safeArea(size);
  const story = h >= 1620;
  const safe = { h, left: pad, right: 1080 - pad, top: story ? 304 * h / 1920 : 64,
    bottom: story ? 1520 * h / 1920 : h - 64 };
  const span = safe.bottom - safe.top;
  return { ...safe, story: safe.h >= 1620, square: safe.h <= 1080,
    y: fraction => safe.top + span * fraction, k: Math.min(1, span / 1260) };
}

function layer(id, kind, x, y, props = {}) {
  return { id, kind, x, y, scale: 1, rotation: 0, visible: true, ...props };
}

function copy(id, value, x, y, size, color, props = {}) {
  return layer(id, 'text', x, y, { text: value, size, color, ...props });
}

function brand(x, y, color, props = {}) {
  return layer('brand', 'brand', x, y, { text: 'runee', size: 30, color, ...props });
}

function credit(map, x, y, color, maxWidth = 760, props = {}) {
  return layer('credit', 'credit', x, y, { text: creditOf(map), size: 22, color, weight: 500, maxWidth, ...props });
}

function metric(id, value, x, y, size, color, props = {}) {
  const distance = id === 'distance' && value.match(/^(.+?)\s*(km|m)$/);
  const unit = distance ? distance[2].trim() : id === 'pace' ? '/km' : '';
  return layer(id, 'metric', x, y, { value: distance ? distance[1] : value, size, unit,
    unitSize: size * (unit === 'm' ? .49 : .38), unitGap: unit ? 10 : 0, tabular: false,
    color, typeface: 'record', ...props });
}

function recordMetrics(data, n, color, { x, y, width, stackY, compact, large, textStyle }) {
  const mode = data.edit?.layout ?? 'large';
  if (mode === 'large') return large;
  const values = [n.distance, n.time].filter(Boolean);
  if (mode === 'line') {
    return [copy(n.distance ? 'distance' : 'time', values.join(' · '), x, y, compact, color,
      { ...textStyle, weight: 800, maxWidth: width })];
  }
  const wanted = [['distance', n.distance], ['time', n.time]].filter(([, value]) => value);
  return wanted.map(([id, value], i) => metric(id, value, x,
    stackY - (wanted.length - 1 - i) * (compact + 10), compact, color,
    { ...textStyle, maxWidth: width, unitSize: compact }));
}

function date(numbers, x, y, color, props) {
  return copy('date', numbers.date, x, y, 32, color, { weight: 500, ...props });
}

function dateMarks(data, y, right = 1008) {
  const medal = data.medalMark;
  const chipRight = right - (medal ? 60 : 0);
  return [
    data.isSampleRoute && copy('sample', SHARE.sample, chipRight - 9, y + 10, 23, WHITE,
      { align: 'right', topAligned: true }),
    data.isSampleRoute && layer('sample-ground', 'badge', chipRight - 102, y + 3,
      { w: 102, h: 38, radius: 8, fill: '#292826dd' }),
    medal && layer('medal', 'image', right - 48, y, { size: 48, image: medal }),
  ];
}

function titleOf(data, legacyKey) {
  if (data.hideTitle) return '';
  const old = typeof data.words === 'string' ? data.words : data.words?.[legacyKey];
  return (data.title ?? old)?.trim() || automaticTitle(data.run);
}

function datedNumbers(data) {
  const n = numberText(data);
  if (n.date && !data.isSampleRoute && data.runNth) n.date += ' · ' + SHARE.runOrdinal(data.runNth);
  return n;
}

function weekText(data) {
  return data.numbers?.week && data.weekNth > 0 ? cardCopy.weekSticker(data.weekNth) : '';
}

function runner(data, x, y, height, props = {}) {
  return layer('runner', 'character', x, y, {
    image: { run: frameAt(data.character?.run) }, pet: data.pet, height, pose: 'run',
    petScale: data.petScale ?? .36, petGap: 28, outline: 0, footShadow: true, ...props,
  });
}

function trail(route, x, y, w, h, props) {
  return layer('route', 'route', x, y, { route, w, h, ...props });
}

function visibleSegments(data) {
  return routeSegments(data.route).filter(part => part.length > 1);
}

function paper(colors, angle = 90, grain = false) {
  return { kind: 'color', colors, angle, grain };
}

function design(background, ...layers) {
  return { background, layers: layers.filter(item => item && item.value !== '' && item.text !== '') };
}

function type(data, size) {
  const { y, h, k, top } = layout(size);
  const n = numberText(data);
  const path = visibleSegments(data).length > 0;
  const distanceSize = Math.min(347, 329 * Math.sqrt(k));
  const distanceY = h * .62;
  const timeY = Math.max(distanceY + 126, h * .75);
  return design(paper(['#0e0f12']),
    path && trail(data.route, 108, y(.16), 864, y(.73) - y(.16), { color: PAPER_TEXT, width: 34, opacity: .27 }),
    date(n, 82, top + 34, '#c4c1b9'),
    runner(data, 698, distanceY - distanceSize * .42, h * .30, { rotation: -.055 }),
    metric('distance', n.distance, 74, distanceY, distanceSize, '#f6eee3',
      { unitSize: 66 * Math.sqrt(k), maxWidth: 932, label: SHARE.distance }),
    layer('rule', 'badge', 82, distanceY + 38, { w: 916, h: 1, fill: '#4b4b4f' }),
    metric('time', n.time, 82, timeY, 49, '#f6eee3', { label: SHARE.time, maxWidth: 220 }),
    metric('pace', n.pace, 330, timeY, 42, '#f6eee3', { label: SHARE.pace, unitSize: 21, maxWidth: 230 }),
    footerBrand(false, safeArea(size).bottom, '#c4c1b9'));
}

function poster(data, size) {
  const { story, square, h, top, bottom } = layout(size);
  const n = datedNumbers(data);
  const sky = Object.hasOwn(skies, data.sky) ? data.sky : skyForMoment[timeOfDay(data.run?.startedAt)] ?? 'day';
  const { colors, headline, lowerColor } = skies[sky];
  const title = titleOf(data, 'title');
  const titleSize = story ? 96 : square ? 72 : 78;
  const [titleY, feetY, statsY, labelY] = story ? [446, 1300, 1470, 1360]
    : square ? [182, 772, 931, 831] : [188, 992, 1170, 1052];
  const label = { labelOffset: labelY - statsY, labelColor: 'rgba(255,255,255,.72)' };
  const records = recordMetrics(data, n, PAPER_TEXT, { x: 80, y: statsY - 12, stackY: statsY - 2,
    width: n.pace ? 748 : 920, compact: 56, large: [
      metric('distance', n.distance, 80, statsY, story ? 108 : 98, PAPER_TEXT,
        { label: SHARE.distance, maxWidth: 390, ...label }),
      n.distance && n.time && layer('divider', 'badge', 488, labelY - 16,
        { w: 1, h: statsY - labelY + 10, fill: '#ffffff70' }),
      metric('time', n.time, 548, statsY, story ? 72 : 68, PAPER_TEXT, { label: SHARE.time, maxWidth: 282, ...label }),
    ] });
  return design({ ...paper(colors, 76), lowerColor },
    date(n, 80, story ? top : 96, headline, { topAligned: story }),
    ...dateMarks(data, story ? top : 64),
    copy('headline', title, 78, titleY, titleSize, headline,
      { weight: 800, maxWidth: 924, maxLines: 1, tracking: -.045 }),
    runner(data, 455, feetY, Math.round(h * .26)),
    ...records,
    metric('pace', n.pace, 860, statsY, 34, PAPER_TEXT, { label: SHARE.pace, maxWidth: 148, ...label }),
    copy('week', weekText(data), 80, statsY + 42, 26, WHITE, { weight: 500, maxWidth: 300 }),
    footerBrand(story, bottom, PAPER_TEXT));
}

function mapSheetView(segments, h) {
  const view = fitView(segments.flat(), 920, h * .40, 36);
  return panView(view, 0, h * (.45 - .50));
}

function mapSheet(data, size) {
  const { h, bottom } = layout(size);
  const n = numberText(data);
  const segments = visibleSegments(data);
  const path = segments.length > 0;
  const view = path && mapSheetView(segments, h);
  const map = view && !view.gridOnly && data.map;
  const end = path && segments.at(-1).at(-1);
  const tip = end && project(view, 1080, h, end.lat, end.lon);
  const cardH = 224;
  const cardY = bottom - cardH - 32;
  const cardWidth = n.pace ? 566 : 438;
  return design(map ? { kind: 'map', map, theme: 'sport', view, shade: .12 } : paper(['#20282d', '#10171c'], 105),
    path && trail(data.route, 0, 0, 1080, h, { view, color: PAPER_TEXT, width: 12, arrival: { radius: h * .005, color: ACCENT } }),
    path ? runner(data, tip.x, tip.y, h * .20)
      : runner(data, 572, cardY - 21, h * .40),
    layer('glass', 'badge', pad, cardY, { w: cardWidth, h: cardH, radius: 22, fill: 'rgba(21,28,34,.88)', stroke: '#e7eceb65' }),
    date(n, 102, cardY + 40, '#dadfdc'),
    metric('distance', n.distance, 100, cardY + 150, 111, WHITE, { unitSize: 30, maxWidth: 376 }),
    metric('time', n.time, 103, cardY + 200, 38, '#e2e6e2', { maxWidth: 278 }),
    metric('pace', n.pace, 402, cardY + 200, 36, '#e2e6e2', { unitSize: 20, maxWidth: 205 }),
    map && credit(map, pad, bottom - 8, '#e1e4e4'),
    brand(1008, bottom - 8, '#e1e4e4', { align: 'right' }));
}

function footerBrand(story, bottom, color) {
  return brand(1008, bottom - (story ? 8 : 10), color, { align: 'right' });
}

export const PHOTO_PLACES = Object.freeze([
  { x: SAFE.left, y: .15 }, { x: SAFE.right - .44, y: .15 },
  { x: SAFE.left, y: .40 }, { x: SAFE.right - .44, y: .40 },
].map(Object.freeze));
const lockupWidth = .44;
const busyPhoto = 36;
// 견본 달리기 그림과 앱의 달리기 컷은 오른쪽을 보고 있다.
const RUN_SPRITE_FACES_LEFT = false;
const compactDate = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' });

export function photoLight(sample, { x, y }) {
  if (!sample) return { mean: 0, deviation: 0 };
  const { width, height, data } = sample;
  const left = Math.round(x * width), right = Math.round((x + lockupWidth) * width);
  const top = Math.round(y * height), bottom = Math.round((y + .23) * height);
  let mean = 0, difference = 0, count = 0;
  for (let row = Math.max(0, top); row < Math.min(height, bottom); row++) {
    for (let col = Math.max(0, left); col < Math.min(width, right); col++) {
      const i = (row * width + col) * 4;
      const light = .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
      const delta = light - mean;
      mean += delta / ++count;
      difference += delta * (light - mean);
    }
  }
  return { mean, deviation: Math.sqrt(difference / (count || 1)) };
}

export function photoChoice(sample, edit = {}, bounds) {
  const safeY = y => bounds ? Math.max(SAFE.top - bounds.top, Math.min(SAFE.bottom - bounds.bottom, y)) : y;
  const scored = PHOTO_PLACES.map(place => photoLight(sample, place));
  const order = [0, 1, 2, 3].sort((a, b) => scored[a].deviation - scored[b].deviation);
  const index = order[(edit.photoPlace ?? 0) % order.length];
  const x = edit.lockupX ?? PHOTO_PLACES[index].x;
  const y = safeY(edit.lockupY ?? PHOTO_PLACES[index].y);
  const { mean, deviation } = edit.lockupX != null || edit.lockupY != null
    ? photoLight(sample, { x, y }) : scored[index];
  const color = edit.lettering === 'ink' ? INK : edit.lettering === 'white' ? PAPER_TEXT
    : mean >= 128 ? INK : PAPER_TEXT;
  return { index, x, y, color, backing: deviation > busyPhoto, allBusy: scored[order[0]].deviation > busyPhoto };
}

function routeEnd(parts) {
  const last = parts.at(-1);
  const end = last.at(-1);
  let length = 0;
  for (const part of parts) {
    for (let i = 1; i < part.length; i++) length += Math.hypot(part[i].x - part[i - 1].x, part[i].y - part[i - 1].y);
  }
  // 마지막 조각 안에서만 거리를 거슬러 올라가 끝점에 들어오는 방향을 구한다.
  let remaining = Math.max(length * .03, 30);
  let x = last[0].x;
  for (let i = last.length - 1; i > 0; i--) {
    const from = last[i - 1], to = last[i];
    const step = Math.hypot(to.x - from.x, to.y - from.y);
    if (step > remaining) {
      x = to.x + (from.x - to.x) * remaining / step;
      break;
    }
    remaining -= step;
  }
  return { ...end, flip: (end.x < x) !== RUN_SPRITE_FACES_LEFT };
}

function lockupStrip(data, x, y, w, h, color, shadow, strength = RUNNER_SIZES.small) {
  const edit = data.edit ?? {};
  const baseHeight = h * strength;
  const shown = baseHeight && !edit.runnerHidden && edit.runnerSize !== 'none' && data.character?.run;
  const height = shown ? Math.min(baseHeight * 1.8, Math.max(baseHeight * .6, edit.runnerHeight ?? baseHeight)) : 0;
  const figure = shown && runner(data, 0, 0, height, {
    record: true, align: 'foot', defaultHeight: baseHeight, pet: edit.petHidden === false ? data.pet : null,
    petHeight: h * .03, petGap: h * .009, footShadow: false,
  });
  const width = Math.max(4, h * .0035);
  const dot = h * .005;
  const parts = projectTrail({ route: data.route, w, h, inset: 0 });
  if (!parts.length) {
    if (!figure) return { layers: [], height: 0 };
    const flip = Boolean(edit.flip);
    const box = runnerBox({ ...figure, flip });
    return { layers: [{ ...figure, x: x - (box?.left ?? 0), y: y - (box?.top ?? -height), flip }],
      height: box ? box.bottom - box.top : height };
  }
  const tip = routeEnd(parts);
  const flip = tip.flip !== Boolean(edit.flip);
  const box = figure && runnerBox({ ...figure, flip });
  const inset = Math.max(dot, width / 2);
  const bottomInset = Math.max(inset, box?.bottom ?? 0);
  const stripWidth = Math.max(inset * 2 + 1, w - (box ? box.right - box.left : 0));
  let minX = tip.x, maxX = tip.x, minY = tip.y, maxY = tip.y;
  for (const part of parts) for (const point of part) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const dx = maxX - minX;
  const dy = maxY - minY;
  // 길 전체를 같은 배율로 줄이고, 가장 낮은 점을 띠의 바닥에 맞춘다.
  const across = dx ? (stripWidth - inset * 2) / dx : Infinity;
  const band = dy ? Math.max(h * .09, Math.min(h * .13, dy * across + inset + bottomInset)) : h * .09;
  const scale = dx || dy ? Math.min(across, dy ? (band - inset - bottomInset) / dy : Infinity) : 0;
  const tipX = inset + (tip.x - minX) * scale;
  // 도착점 왼쪽으로 나온 러너가 락업을 벗어날 때만 띠에 여백을 준다.
  const left = box ? Math.max(0, -box.left - tipX) : 0;
  const projected = parts.map(part => part.map(point => ({
    x: inset + (point.x - minX) * scale, y: band - bottomInset + (point.y - maxY) * scale,
  })));
  const end = projected.at(-1).at(-1);
  return { height: band, layers: [
    trail(data.route, x + left, y, stripWidth, band, { projected, width, color, shadow, record: true,
      arrival: { radius: dot, color: ACCENT } }),
    figure && { ...figure, x: x + left + end.x, y: y + end.y, flip },
  ] };
}

export function runnerLockup(data, size, { x, y, color, shadow, backing = false, allBusy = false, strength }) {
  const { h } = safeArea(size);
  const w = 1080 * lockupWidth;
  const n = numberText(data);
  const day = recordDay(data.run?.startedAt);
  const started = data.run?.startedAt;
  const date = n.date ? `${started.slice(5, 7)}.${started.slice(8, 10)} ${compactDate.format(day)}` : '';
  const nth = data.isSampleRoute ? SHARE.sample : data.runNth ? SHARE.runOrdinal(data.runNth) : '';
  const title = !data.hideTitle && data.title?.trim();
  const line = [date, data.isSampleRoute ? nth : title || nth].filter(Boolean).join(' · ');
  const strip = allBusy ? lockupStrip({ ...data, route: null, character: null }, x, y, w, h, color)
    : lockupStrip(data, x, y, w, h, color, shadow, strength);
  const pace = n.pace && n.pace !== '–' ? n.pace + '/km' : n.pace;
  const time = [n.time, pace].filter(Boolean).join(' · ');
  const style = { maxWidth: w, topAligned: true, shadow, record: true };
  const numsY = y + strip.height + (strip.height ? h * .012 : 0);
  const timeY = numsY + (n.distance ? h * (.065 + .010) : 0);
  const dateY = timeY + (time ? h * (.020 + .007) : 0);
  const signY = dateY + (line ? h * (.018 + .007) : 0);
  const bottom = signY + h * .012;
  return design({ kind: 'none' },
    backing && layer('record-plate', 'badge', x - 13, y - 9, { w: w + 26, h: bottom - y + 18,
      radius: 20, fill: color === INK ? 'rgba(255,255,255,.30)' : 'rgba(0,0,0,.30)', record: true }),
    ...strip.layers,
    metric('distance', n.distance, x, numsY, h * .084, color, { ...style, tabular: true, reserveValue: '10.09',
      inkHeight: h * .065, unitInkHeight: h * .024, unitSize: h * .03, unitGap: h * .006 }),
    copy('time', time, x, timeY, h * .022, color, { ...style, inkHeight: h * .020, maxLines: 1, tabular: true }),
    copy('date', line, x, dateY, h * .017, color, { ...style, inkHeight: h * .018, weight: 500, maxLines: 1 }),
    brand(x, signY, color, { ...style, inkHeight: h * .012, size: h * .013, alpha: .65 }),
    data.medalMark && layer('medal', 'image', x + w - 48, signY - 24,
      { size: 48, image: data.medalMark, record: true }));
}

function photo(data, size) {
  const { h } = safeArea(size);
  const sample = samplePhoto(data.photo, h);
  const edit = data.edit ?? {};
  const geometry = runnerLockup(data, size, { x: 0, y: 0, color: PAPER_TEXT });
  const box = lockupBounds(geometry.layers);
  // 러너 머리, 받침과 글자 그림자까지 들어갈 자리를 먼저 잡는다.
  const bounds = { top: (Math.min(-9, box.top) - 8) / h, bottom: (box.bottom + 17) / h };
  const choice = photoChoice(sample, edit, bounds);
  const { color, backing, allBusy } = choice;
  const { x, y } = choice;
  const lockup = runnerLockup(data, size, { x: x * 1080, y: y * h, color, backing,
    allBusy: allBusy && edit.runnerSize !== 'small',
    shadow: { color: color === INK ? 'rgba(255,255,255,.30)' : 'rgba(0,0,0,.35)', blur: 8, offset: 0 } });
  return { ...lockup, background: { kind: 'photo', image: data.photo }, photoChoice: choice };
}

function mapWindow(data, { x, y, w, h, radius }, color) {
  const points = visibleSegments(data).flat();
  if (!data.map || !points.length) return [];
  const view = fitView(points, w, h, 38);
  if (view.gridOnly) return [];
  return [
    layer('window', 'map-window', x, y, { w, h, radius, view, map: data.map, theme: data.theme ?? 'light',
      showPlace: data.showPlace, paper: true }),
    trail(data.route, x, y, w, h, { view, radius, color, width: 10 }),
  ];
}

function diaryView(segments, w, h, figure, manualFlip) {
  const points = segments.flat();
  const base = fitView(points, w, h, 45);
  const at = (view, point) => projectSharePoint(view, w, h, point);
  const end = points.at(-1);
  const tip = routeEnd(segments.map(part => part.map(point => at(base, point))));
  const box = runnerBox({ ...figure, flip: tip.flip !== manualFlip });
  if (!box) return { view: base, feet: tip };

  let left = 0, right = 0, top = 0, bottom = 0;
  for (const point of points) {
    const { x, y } = at(base, point);
    left = Math.min(left, x - tip.x);
    right = Math.max(right, x - tip.x);
    top = Math.min(top, y - tip.y);
    bottom = Math.max(bottom, y - tip.y);
  }
  const span = (negative, positive, start, finish, limit) => Math.max(1,
    (positive - negative) / limit, positive / (limit + start), -negative / (limit - finish));
  const k = Math.max(span(left, right, box.left, box.right, w - 36),
    span(top, bottom, box.top, box.bottom, h - 36));
  const view = { ...base, mpp: base.mpp * k };
  const scaled = at(view, end);
  const place = (v, min, max, limit) => Math.max(18 - min, Math.min(limit - 18 - max, v));
  const x = place(scaled.x, Math.min(left / k, box.left), Math.max(right / k, box.right), w);
  const y = place(scaled.y, Math.min(top / k, box.top), Math.max(bottom / k, box.bottom), h);
  // 지도와 길을 함께 옮겨 지지발과 도착점이 같은 자리에 오게 한다.
  const shifted = panView(view, x - scaled.x, y - scaled.y);
  return { view: shifted, feet: { ...at(shifted, end), flip: tip.flip } };
}

function diary(data, size) {
  const { story, square, top, bottom, h } = layout(size);
  const n = datedNumbers(data);
  const segments = visibleSegments(data);
  const title = titleOf(data, 'note');
  const [dateY, titleY, mapY, mapBottom, detailY] = story ? [top, 435, 470, 1260, 1463]
    : square ? [84, 180, 84, 944, 694] : [76, 201, 238, 1038, 1230];
  const distanceY = square ? 439 : mapBottom + 48;
  const timeY = square && n.distance ? 581 : distanceY;
  const window = { x: pad, y: mapY, w: square ? 550 : 936, h: mapBottom - mapY, radius: 16 };
  const x = square ? 656 : pad;
  const maxWidth = 1008 - x;
  const height = Math.round(window.h * .30);
  const figure = runner(data, 0, 0, height, { align: 'foot', maxWidth: window.w - 96,
    pet: data.edit?.petHidden || data.runnerHidden ? null : data.pet });
  const strength = RUNNER_SIZES[data.edit?.runnerSize];
  const baseFigure = { ...figure, height: strength ? h * strength : height };
  const arrival = segments.length && diaryView(segments, window.w, window.h, baseFigure, Boolean(data.edit?.flip));
  const map = arrival && !arrival.view.gridOnly ? data.map : null;
  const week = weekText(data);
  const stacked = data.edit?.layout === 'stack' && !square;
  const details = stacked ? detailY + 13 : detailY;
  return design(paper([PAPER], 90, true),
    date(n, x, dateY, '#55534a', { topAligned: true, maxWidth: square ? 174 : 500 }),
    ...dateMarks(data, dateY),
    copy('note', title, x, titleY, story ? 80 : square ? 72 : 76, INK,
      { family: 'serif', weight: 600, maxWidth, maxLines: square ? 2 : 1, topAligned: square, tracking: -.024 }),
    arrival && layer('window', 'map-window', window.x, window.y, { ...window,
      view: arrival.view, map, theme: data.theme ?? 'light', paper: true, showPlace: data.showPlace }),
    arrival && trail(data.route, window.x, window.y, window.w, window.h,
      { view: arrival.view, radius: window.radius, color: INK, width: 10,
        arrival: { radius: h * .005, color: ACCENT } }),
    map && credit(map, window.x, mapBottom + 12, '#6F6A62', window.w, { topAligned: true }),
    arrival && { ...figure, x: window.x + arrival.feet.x, y: window.y + arrival.feet.y, flip: arrival.feet.flip },
    !arrival && runner(data, window.x + window.w / 2, window.y + (window.h + height) / 2, height),
    ...recordMetrics(data, n, INK, { x, y: distanceY, stackY: distanceY + (n.distance && n.time ? (square ? 56 : 66) : 0),
      width: maxWidth, compact: square ? 46 : 56, textStyle: { topAligned: true },
      large: [
        metric('distance', n.distance, x, distanceY, square ? 103 : 116, INK,
          { maxWidth: square ? maxWidth : 535, topAligned: true }),
        metric('time', n.time, square ? 1008 : window.x + window.w, timeY, 58, INK,
          { maxWidth: square ? maxWidth : 358, align: 'right', topAligned: true }),
      ] }),
    metric('pace', n.pace, x, details, 32, '#a04c3a', { maxWidth: 175 }),
    copy('week', week, x + (n.pace ? 183 : 0), details, 25, '#57594d',
      { weight: 500, maxWidth: square && n.pace ? maxWidth - 183 : maxWidth }),
    footerBrand(story, bottom, '#57594d'));
}

function split(data, size) {
  const { story, square, bottom } = layout(size);
  const n = numberText(data);
  const dark = data.dark === true;
  const ink = dark ? PAPER_TEXT : INK;
  const muted = dark ? '#c5c2bb' : '#57534d';
  const background = dark ? '#131417' : '#F2EFE9';
  const card = dark ? '#212328' : '#fff';
  const stageFill = '#EAE5DA';
  const media = story ? { x: 72, y: 304, w: 936, h: 756, radius: 18 }
    : { x: 72, y: 76, w: 514, h: bottom - 140, radius: 18 };
  const map = data.photo ? [] : mapWindow(data, media, ink);
  const stage = !data.photo && map.length === 0;
  const stats = story ? { x: 72, y: 1080, w: 478, h: 420, radius: 16 }
    : { x: 602, y: 76, w: 406, h: square ? 432 : 540, radius: 16 };
  const companion = story ? { x: 566, y: stats.y, w: 442, h: stats.h, radius: 16 }
    : { x: stats.x, y: stats.y + stats.h + 16, w: stats.w, h: bottom - stats.y - stats.h - 56, radius: 16 };
  const x = stats.x + (story ? 32 : 25);
  const dateY = stats.y + 25;
  const title = titleOf(data, 'title');
  const titleY = dateY + (n.date ? 48 : 0);
  const distanceY = titleY + (title ? 54 : 0) + (story ? 104 : 82);
  const timeY = distanceY + (story ? 68 : 66);
  const routeY = timeY + (n.pace && !story ? 54 : 10);
  const routeH = Math.min(120, stats.y + stats.h - routeY - 12);
  const timeSize = story ? 59 : 49;
  const stageHeight = story ? 560 : square ? 456 : 522;
  const center = companion.x + companion.w / 2;
  const stageRunner = runner(data, media.x + media.w / 2, media.y + (media.h + stageHeight) / 2, stageHeight,
    { maxWidth: media.w - 56 });
  return design(paper([background]),
    data.photo && layer('photo', 'photo-window', media.x, media.y, { ...media, image: data.photo }),
    ...map,
    map.length > 0 && credit(data.map, media.x + 12, media.y + media.h - 35, '#6F6A62', media.w - 40,
      { size: 20, topAligned: true, chip: { fill: '#f4efe6c7', padding: [4, 8] } }),
    stage && layer('stage', 'badge', media.x, media.y, { ...media, fill: stageFill }),
    stage && stageRunner,
    layer('record-card', 'badge', stats.x, stats.y, { ...stats, fill: card }),
    !stage && layer('companion-card', 'badge', companion.x, companion.y, { ...companion,
      fill: dark ? '#2B2E35' : stageFill }),
    !stage && runner(data, center, companion.y + companion.h - 44, companion.h - 84,
      { maxWidth: companion.w - 56 }),
    date(n, x, dateY, muted, { topAligned: true }),
    copy('headline', title, x, titleY, 38, ink, { topAligned: true, maxWidth: stats.w - 2 * (x - stats.x), maxLines: 1 }),
    metric('distance', n.distance, x, distanceY, story ? 137 : 104, ink, { maxWidth: stats.w - 2 * (x - stats.x) }),
    metric('time', n.time, x, timeY, timeSize, ink),
    metric('pace', n.pace, story ? x + 248 : x, timeY + (story ? 0 : 42), 32, muted),
    data.photo && visibleSegments(data).length > 0 && layer('outline-route', 'route', x, routeY,
      { route: data.route, w: 140, h: routeH, color: ink, width: 6,
        sticker: true }),
    footerBrand(story, bottom, muted));
}

const makers = { poster, diary, photo, split };
export const TEMPLATES = SHARE.templates.map(template => ({ ...template, make: makers[template.id] }));
export const ARCHIVED_TEMPLATES = { type, map: mapSheet };
