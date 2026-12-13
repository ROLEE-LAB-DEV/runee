import { SHARE } from '../../copy/share.js';
import { STAGES } from '../../copy/terms.js';
import { cardCopy } from '../../copy/card.js';
import { kstWeekday, recordClock, recordDay, shiftDay } from '../../core/kst.js';
import { isPastRun } from '../../core/run-eligibility.js';
import { creditOf, numbersOf, shareRoute } from './card.js';
import { formatKm, formatPace, prepareRoute, routeSegments } from './geo.js';
import { fitView, panView, project } from './mapdraw.js';
import { formatShareDuration, timeOfDay } from './share-details.js';
import { layerBounds, lockupBounds, photoTextBounds, projectSharePoint, projectTrail, runnerBox, samplePhoto, tidyTrail, trailMotion } from './share-design.js';
import { frameAt } from './sprite.js';
import { ACCENT, INK, PAPER_TEXT, RUNNER_SIZES, SAFE, SHARE_PAPER } from './share-rules.js';
import { themes } from './theme.js';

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

const dayTime = day => Date.parse(`${day}T00:00:00Z`);
const shortDay = day => day.slice(5).replace('-', '.');

export function formatDistance(meters, short = false) {
  if (!Number.isFinite(meters) || meters < 0) return '–';
  if (meters < 1000) return `${Math.trunc(meters)}${short ? 'm' : ' m'}`;
  return short ? `${Math.floor(meters / 100) / 10}k` : `${formatKm(meters)} km`;
}

export function automaticTitle(run) {
  const day = recordDay(run);
  const moment = timeOfDay(run?.startedAt, 'passing', run?.utcOffsetMinutes);
  if (!day || !moment) return SHARE.fallbackTitle;
  const distance = Number.isFinite(run.distanceM) && run.distanceM >= 0 ? formatDistance(run.distanceM, true) : '';
  return [koreanWeekday.format(dayTime(day)), moment + '런', distance].filter(Boolean).join(' ');
}

export function titleSuggestionKey(run) {
  const day = recordDay(run);
  const moment = timeOfDay(run?.startedAt, 'passing', run?.utcOffsetMinutes);
  return day && moment ? `${kstWeekday(day)}-${SHARE.moments.indexOf(moment)}` : null;
}

export function numberText(data) {
  const run = data.run ?? {};
  const flags = numbersOf(data);
  const seconds = run.durationSec;
  const pace = run.avgPaceSecPerKm ?? (run.distanceM > 0 && seconds > 0 ? seconds * 1000 / run.distanceM : null);
  const day = recordDay(run);
  return {
    distance: flags.distance ? formatDistance(run.distanceM) : '',
    time: flags.time ? formatShareDuration(seconds) : '',
    pace: flags.pace ? formatPace(pace) : '',
    date: flags.date !== false && day ? koreanDate.format(dayTime(day)) : '',
  };
}

function layout(size) {
  // 일기와 포스터에서 쓰는 배치다.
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
  const { size = 30, inkHeight, ...style } = props;
  return layer('brand', 'brand', x, y, { text: 'runee', color, ...style,
    size: size * .8, inkHeight: inkHeight && inkHeight * .8, alpha: .60, tracking: .045 });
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

function chosenTitle(data, legacyKey = 'title') {
  if (data.hideTitle) return '';
  const old = typeof data.words === 'string' ? data.words : data.words?.[legacyKey];
  return (data.title ?? old)?.trim() || '';
}

export function titleOf(data, legacyKey = 'title') {
  return data.hideTitle ? '' : chosenTitle(data, legacyKey) || automaticTitle(data.run);
}

function datedNumbers(data) {
  const n = numberText(data);
  if (n.date && !data.isSampleRoute && data.runNth) n.date += ' · ' + SHARE.runOrdinal(data.runNth);
  if (n.date && !data.isSampleRoute && data.shoeMark) n.date += ' · ' + SHARE.shoeMark(data.shoeMark);   // 함께 달린 신발이 그날 100·300·500km를 넘었으면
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

const passingColors = { [morning]: '#E0EBF3', [daytime]: '#F1ECE2', [evening]: '#382437', [night]: '#141B2A' };
const passingCenter = .66 * 1080;

function passingFootX(figure, center) {
  const group = runnerBox(figure);
  const body = runnerBox({ ...figure, pet: null });
  if (!group || !body) return center;
  const x = center - (body.left + body.right) / 2;
  const gap = 1080 * .01;
  return Math.min(1080 - group.right - gap, Math.max(gap - group.left, x));
}

function trailBounds(parts) {
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const part of parts) for (const { x, y } of part) {
    bounds.left = Math.min(bounds.left, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.right = Math.max(bounds.right, x);
    bounds.bottom = Math.max(bounds.bottom, y);
  }
  return bounds;
}

function shareTrailShape(route) {
  // 가린 길은 9:16 기준 상자에서 한 번 단순화한 뒤 각 판에서 같은 모양을 쓴다.
  const w = 1080 * .62, h = 1920 * .14, width = 1920 * .006;
  const parts = visibleSegments({ route });
  if (!parts.length) return null;
  const view = fitView(parts.flat(), w, h, 1920 * .005);
  const projected = projectTrail({ route, w, h, view });
  const line = tidyTrail(projected, width);
  return line && { projected: line.projected, mpp: view.mpp, widthScale: line.width / width, tangled: line.tangled };
}

function fitPassingTrail(parts, { w, h }, inset) {
  const { left, right, top, bottom } = trailBounds(parts);
  const spanX = right - left, spanY = bottom - top;
  const scale = Math.min((w - 2 * inset) / spanX, (h - 2 * inset) / spanY);
  if (!Number.isFinite(scale)) return null;
  const fill = spanX * scale;
  return parts.map(part => part.map(({ x, y }) => ({
    x: (w - fill) / 2 + (x - left) * scale,
    y: (h - spanY * scale) / 2 + (y - top) * scale,
  })));
}

function passingShift(group, point, bounds, { x: windowX, w, h, footMaxY }, headMinY, inset, scale, atEnd) {
  const edge = {
    left: point.x + (bounds.left - point.x) * scale, right: point.x + (bounds.right - point.x) * scale,
    top: point.y + (bounds.top - point.y) * scale, bottom: point.y + (bounds.bottom - point.y) * scale,
  };
  const left = Math.max(-group.left, inset - edge.left, atEnd ? 1080 * .25 - windowX - point.x : -Infinity);
  const right = Math.min(1080 - group.right, w - inset - edge.right, atEnd ? 1080 * .75 - windowX - point.x : Infinity);
  const top = Math.max(inset - edge.top, headMinY - group.top);
  const bottom = Math.min(h - inset - edge.bottom, footMaxY - group.bottom);
  if (left > right + 1e-8 || top > bottom + 1e-8) return null;
  const near = (min, max) => Math.max(min, Math.min(max, 0));
  return { x: near(left, right), y: near(top, bottom) };
}

function placePassingTrail(line, point, window, figure, headMinY, inset, atEnd, centered = atEnd) {
  const posed = { ...figure, x: window.x + point.x, y: window.y + point.y, flip: point.flip };
  const group = runnerBox(posed);
  if (!group) return null;
  const bounds = trailBounds(line.projected);
  const shiftAt = scale => passingShift(group, point, bounds, window, headMinY, inset, scale, centered);
  let scale = 1;
  let shift = shiftAt(scale);
  if (!shift) {
    // 선이 점처럼 뭉치지 않을 만큼의 크기는 남긴다.
    let low = Math.min(1, line.width * 6 / Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top));
    let high = 1;
    shift = shiftAt(low);
    if (!shift) return null;
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      const candidate = shiftAt(mid);
      if (candidate) {
        low = mid;
        shift = candidate;
      } else high = mid;
    }
    scale = low;
  }
  const projected = line.projected.map(part => part.map(({ x, y }) => ({
    x: point.x + (x - point.x) * scale + shift.x,
    y: point.y + (y - point.y) * scale + shift.y,
  })));
  return { line: { ...line, projected }, figure: { ...posed, x: posed.x + shift.x, y: posed.y + shift.y },
    marker: atEnd ? undefined : { x: point.x + shift.x, y: point.y + shift.y } };
}

function passingTrail(route, window, figure, headMinY, width, dot, exactEnd) {
  const shape = shareTrailShape(route);
  if (!shape) return null;
  const inset = Math.max(width / 2, dot);
  const projected = fitPassingTrail(shape.projected, window, inset);
  if (!projected) return null;
  const line = { projected, width: width * shape.widthScale, tangled: shape.tangled };
  if (!figure) return { line };
  const tip = routeEnd(projected);
  // 끝점에서 길이 아래로 뻗을 때도 길의 높이를 65%가량 살릴 자리를 남긴다.
  const drop = trailBounds(projected).bottom - tip.y;
  const room = window.y + window.h - inset - drop * .65 - headMinY;
  const head = -(runnerBox(figure)?.top ?? 0);
  const scale = !exactEnd && head > 0 ? Math.max(.75, Math.min(1, room / head)) : 1;
  const fitted = scale === 1 ? figure : { ...figure, height: figure.height * scale,
    petHeight: figure.petHeight * scale, petGap: figure.petGap * scale };
  const end = placePassingTrail(line, tip, window, fitted, headMinY, inset, true);
  if (end) return end;
  if (exactEnd) return placePassingTrail(line, tip, window, figure, headMinY, inset, true, false);
  const rest = trailMotion(projected)?.at(.7);
  return (rest && placePassingTrail(line, rest, window, fitted, headMinY, inset, false)) || { line };
}

function passingPaper(run) {
  const fill = passingColors[timeOfDay(run?.startedAt, 'passing', run?.utcOffsetMinutes)] ?? passingColors[daytime];
  const rgb = fill.slice(1).match(/../g).map(byte => parseInt(byte, 16));
  const light = luminance(...rgb);
  const tone = { darkest: light, lightest: light };
  const color = contrast(INK, tone) >= contrast(WHITE, tone) ? INK : WHITE;
  return { background: paper([fill]), color };
}

const apartCenter = .72 * 1080;

// 길(칸 안 좌표)이 러너·반려동물 상자 안을 지나가는지. 발이 닿는 맨 아래 5%는 길이 끝나는 자리라 센다고 하지 않는다.
function trailCrosses(projected, window, box) {
  if (!box) return false;
  const floor = box.bottom - (box.bottom - box.top) * .05;
  for (const part of projected) {
    for (let i = 0; i < part.length; i++) {
      const a = part[i], b = part[i + 1] ?? a;
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
      for (let k = 0; k <= steps; k++) {
        const x = window.x + a.x + (b.x - a.x) * k / steps, y = window.y + a.y + (b.y - a.y) * k / steps;
        if (x > box.left && x < box.right && y > box.top && y < floor) return true;
      }
    }
  }
  return false;
}

// 러너를 카드 오른쪽에 세우고, 길은 러너(와 반려동물) 왼쪽 칸에 따로 넣는다. 맞는 칸이 없으면 null.
function apartScene({ data, h, color, figureAt, edit, window, width, dot, headMinY, footMaxY, exactEnd, baseline, size }) {
  const stand = figureAt(size);
  const box = stand && runnerBox(stand);
  if (!box) return null;
  const posed = { ...stand, flip: Boolean(edit.flip), footShadow: true,
    y: Math.min(footMaxY - box.bottom, Math.max(baseline * h, headMinY - box.top)) };
  posed.x = passingFootX(posed, apartCenter);
  const room = runnerBox(posed).left - 1080 * .03 - window.x;
  if (room < 1080 * .28) return null;
  const area = { ...window, w: room };
  const line = passingTrail(data.route, area, false, headMinY, width, dot, exactEnd);
  if (!line) return null;
  return {
    posed, hasLine: true,
    layers: [trail(data.route, area.x, area.y, area.w, area.h, { ...line.line, color, arrival: { radius: dot, color: ACCENT } }), posed],
  };
}

function passingScene(data, h, color, { strength, shown, headMinY, top, bottom, footMaxY = Infinity,
  tap = false, exactEnd = false, standingSize = 0, standingHeadMinY = headMinY, center = passingCenter, baseline = .765,
  apart = false }) {
  const edit = data.edit ?? {};
  const figureAt = size => data.character?.run && (shown || tap) && runner(data, 0, 0, h * size, {
    align: 'foot', footShadow: false, silhouette: edit.silhouette ? color : null,
    pet: edit.petHidden || edit.silhouette ? null : data.petRun ?? data.pet,
    petHeight: h * .095 * size / RUNNER_SIZES.large,
    petGap: h * .014 * size / RUNNER_SIZES.large, petAtHeel: true,
  });
  const width = h * .006;
  const dot = h * .005;
  const window = { x: .08 * 1080, y: top * h, w: .62 * 1080, h: (bottom - top) * h, footMaxY };
  const trailSize = shown ? strength : RUNNER_SIZES.small;
  const line = data.route && passingTrail(data.route, window, shown && figureAt(trailSize), headMinY, width, dot, exactEnd);
  const figure = figureAt(line ? trailSize : Math.max(trailSize, standingSize));
  const group = runnerBox(figure);
  const footMinY = (line ? headMinY : standingHeadMinY) - (group?.top ?? 0);
  const standY = Math.min(footMaxY - (group?.bottom ?? 0), Math.max(baseline * h, footMinY));
  const standing = figure && { ...figure, flip: Boolean(edit.flip), footShadow: true, y: standY };
  const posed = line?.figure || standing;
  if (posed && !line?.figure) posed.x = passingFootX(posed, line ? passingCenter : center);
  // 2026-12-07 점검 N5: 길이 러너 몸(다리)을 가로지르면 낙서처럼 보인다. 그럴 때만 러너를 오른쪽에 세우고 길은 그 왼쪽 칸에 맞춰 넣는다.
  // 왼쪽 칸이 너무 좁으면 예전 배치를 그대로 쓴다.
  if (apart && shown && line && posed && trailCrosses(line.line.projected, window, runnerBox(posed))) {
    const side = apartScene({ data, h, color, figureAt, edit, window, width, dot, headMinY, footMaxY, exactEnd,
      baseline, size: trailSize });
    if (side) return side;
  }
  return {
    posed, hasLine: Boolean(line),
    layers: [
      line && trail(data.route, window.x, window.y, window.w, window.h, { ...line.line, color,
          arrival: { radius: dot, color: ACCENT, point: line.marker } }),
      shown && posed,
    ],
  };
}

function passing(data, size) {
  const { h, left, right } = safeArea(size);
  const { background, color } = passingPaper(data.run);
  const edit = data.edit ?? {};
  const n = numberText(data);
  const time = [n.time, paceLine(n.pace)].filter(Boolean).join(' · ');
  const style = { maxWidth: 1080 * .50, maxLines: 1, topAligned: true };
  const large = [
    metric('distance', n.distance, .07 * 1080, h * .379, h * .14, color, {
      ...style, maxWidth: 1080 * .86, topAligned: false, tabular: true, reserveValue: '10.09', inkHeight: h * .14,
      unitSize: h * .049, unitInkHeight: h * .14 * .35, unitGap: h * .007,
    }),
    copy('time', time, left, h * .40, h * .024, color, { ...style, tabular: true, inkHeight: h * .024 }),
  ];
  const records = edit.layout === 'line'
    ? [copy('distance', [n.distance, time].filter(Boolean).join(' · '), left, h * .24, h * .035, color, style)]
    : edit.layout === 'stack' ? [
      copy('distance', n.distance, left, h * .24, h * .048, color, style),
      copy('time', time, left, h * .31, h * .035, color, style),
    ] : large;
  const date = n.date ? shortRecordDate(data.run) : '';
  const nth = data.isSampleRoute ? SHARE.sample : data.runNth ? SHARE.runOrdinal(data.runNth) : '';
  const strength = RUNNER_SIZES[edit.runnerSize] ?? RUNNER_SIZES.large;
  const shown = strength > 0 && !data.runnerHidden && !edit.runnerHidden;
  const numberBoxes = records.filter(item => item.value !== '' && item.text !== '').flatMap(photoTextBounds);
  const recordBottom = numberBoxes.length ? Math.max(...numberBoxes.map(box => box.bottom)) : 0;
  const headMinY = recordBottom + h * .02;
  // 기록 아래의 여백과 길 상자 안에서 경로가 오르내릴 공간을 함께 남긴다.
  const fitted = Math.min(strength, .75 - headMinY / h);
  const short = Number.isFinite(data.route?.totalM) && data.route.totalM - (data.route.hiddenM ?? 0) < 300;
  const { posed, layers, hasLine } = passingScene(short ? { ...data, route: null } : data, h, color, {
    strength: fitted, shown, headMinY, top: .64, bottom: .78, footMaxY: h * .80, tap: true,
    standingSize: RUNNER_SIZES.large, standingHeadMinY: recordBottom + h * .01, center: .58 * 1080, apart: true,
  });
  // ‘없음’에서도 같은 자리에서 다시 러너를 꺼낼 수 있게 미리보기의 누를 자리를 남긴다.
  const tapBox = posed ? runnerBox({ ...posed, pet: null }) : null;
  return { ...design(background, ...records, ...layers,
    copy('title', titleOf(data, 'title'), left, h * .15, h * .028, color,
      { ...style, inkHeight: h * .028, maxWidth: right - left - .20 * 1080 }),
    copy('date', [date, nth].filter(Boolean).join(' · '), left, h * .188, h * .018, color,
      { ...style, weight: 500, inkHeight: h * .018 }),
    copy('week', weekText(data), hasLine ? left : right, h * (hasLine ? .442 : .40), h * .017, color,
      hasLine ? style : { ...style, align: 'right', maxWidth: 1080 * .25 }),
    brand(right, h * .155, color, { size: h * .015, align: 'right', topAligned: true }),
    data.medalMark && layer('medal', 'image', right - h * .044, h * .188, { size: h * .044, image: data.medalMark })),
    tapBox, largeRunnerOnly: !hasLine };
}

function week(data, size) {
  const { h, left, right } = safeArea(size);
  const color = INK;
  const { week, km = 0, count = 0, streak = 0, runDays = [] } = data.weekSummary ?? {};
  const row = h * .345;
  const radius = h * .008;
  const stride = 1080 * .083;
  const label = week ? SHARE.weekTitle(shortDay(week), shortDay(shiftDay(week, 6))) : SHARE.chips.week;
  const text = { topAligned: true, maxWidth: 1080 * .66, maxLines: 1 };
  const records = [
    copy('title', label, left, h * .148, h * .026, color, text),
    metric('distance', `${Number(km.toFixed(2))} km`, left, h * .300, h * .094, color, {
      maxWidth: right - left, reserveValue: '99.99', inkHeight: h * .094,
      unitSize: h * .042, unitInkHeight: h * .042, unitGap: h * .007,
    }),
    copy('runs', SHARE.weekRuns(count), left, h * .310, h * .019, color, text),
    streak > 0 && copy('streak', SHARE.weekStreak(streak), right, h * .310, h * .019, color,
      { ...text, maxWidth: 1080 * .18, align: 'right', weight: 600 }),
    ...SHARE.weekdays.flatMap((label, i) => {
      const x = left + radius + i * stride;
      const ran = runDays.includes((i + 1) % 7);
      return [
        layer('weekday-dot-' + i, 'day-dot', x, row, { radius, color, filled: ran, width: radius * .17 }),
        copy('weekday-' + i, label, x, row + h * .012, h * .016, color, { topAligned: true, align: 'center' }),
      ];
    }),
  ];
  const headMinY = Math.max(row + radius, ...records
    .filter(item => item && (item.value || item.text)).flatMap(photoTextBounds).map(box => box.bottom)) + h * .02;
  const { layers } = passingScene(data, h, color, { strength: RUNNER_SIZES.large, shown: true,
    headMinY, top: .55, bottom: .78, exactEnd: true });
  return design(paper([SHARE_PAPER]), ...records, ...layers,
    brand(right, h * .155, color, { size: h * .015, align: 'right', topAligned: true }),
    data.medalMark && layer('medal', 'image', right - h * .044, h * .188, { size: h * .044, image: data.medalMark }));
}

function shortRecordDate(run) {
  const day = recordDay(run);
  return day ? `${shortDay(day)} ${compactDate.format(dayTime(day))}` : '';
}

function stackDots(days, currentWeek, left, right, top, bandHeight, color) {
  const width = right - left;
  let group = 1;
  const strideFor = count => width / Math.max(count, 8);
  if (strideFor(days.length) * .72 < 12) {
    group = 2;
    while (strideFor(Math.ceil(days.length / group)) * .72 < 12) group *= 2;
  }
  const columns = [];
  for (const [i, count] of days.entries()) {
    const column = Math.floor(i / group);
    columns[column] = (columns[column] ?? 0) + count;
  }
  const stride = strideFor(columns.length);
  const tallest = columns.reduce((max, count) => Math.max(max, count), 0);
  const diameterFor = rows => Math.min(stride * .72, bandHeight / Math.max(7, rows) * .8, 44);
  const unit = group > 1 && diameterFor(tallest) < 12 ? 2 : 1;
  const rows = Math.ceil(tallest / unit);
  const diameter = diameterFor(rows);
  const rowStep = diameter / .8;
  const bottom = top + (rows ? diameter + rowStep * (rows - 1) : 0);
  const today = Math.floor(currentWeek / group);
  const dots = columns.flatMap((count, column) => {
    const height = Math.ceil(count / unit);
    return Array.from({ length: height }, (_, row) =>
      layer('stack-dot-' + column + '-' + row, 'day-dot', left + stride * (column + .5), bottom - diameter / 2 - rowStep * row, {
        radius: diameter / 2, color: column === today && row === height - 1 ? ACCENT : color, filled: true,
      }));
  });
  return { dots, bottom, group, unit };
}

function stackRunner(data, h, footLimit, bandBottom, records) {
  if (!data.character?.run) return null;
  const edit = data.edit ?? {};
  const strength = RUNNER_SIZES[edit.runnerSize] || RUNNER_SIZES.large;
  const boxes = records.filter(item => item.text).flatMap(photoTextBounds);
  const gap = h * .02;
  const atScale = scale => {
    const figure = runner(data, 0, 0, h * strength * scale, {
      align: 'foot', flip: Boolean(edit.flip), silhouette: edit.silhouette ? WHITE : null,
      pet: edit.petHidden || edit.silhouette ? null : data.petRun ?? data.pet,
      petHeight: h * .095 * strength / RUNNER_SIZES.large * scale,
      petGap: h * .014 * strength / RUNNER_SIZES.large * scale, petAtHeel: true,
    });
    figure.x = passingFootX(figure, .68 * 1080);
    return figure;
  };
  const figure = atScale(1);
  const body = runnerBox({ ...figure, pet: null });
  const group = runnerBox(figure);
  if (!body || !group) return null;
  const headMinY = Math.max(bandBottom, ...boxes
    .filter(box => box.left < body.right && box.right > body.left).map(box => box.bottom)) + gap;
  const scale = Math.max(.75, Math.min(1, (footLimit - headMinY) / (group.bottom - body.top)));
  const posed = scale < 1 ? atScale(scale) : figure;
  return { ...posed, y: footLimit - runnerBox(posed).bottom };
}

function stack(data, size) {
  const { h, left, right } = safeArea(size);
  const { count, firstDay, lastDay, km, stage, weeks, weeklyDays = [], currentWeek = weeks - 1 } = data.stack ?? {};
  const color = WHITE;
  const text = { topAligned: true, maxWidth: 1080 * .70, maxLines: 1 };
  const period = copy('period', firstDay && lastDay ? SHARE.stackPeriod(shortDay(firstDay), count, shortDay(lastDay)) : '',
    left, h * .202, h * .019, color, text);
  const periodBottom = photoTextBounds(period)[0]?.bottom ?? h * .223;
  const { dots, bottom: bandBottom, group, unit } = stackDots(weeklyDays, currentWeek,
    left, right, periodBottom + h * .05, h * .18, color);
  const detailsY = bandBottom + h * .022;
  const dotKey = [group > 1 ? SHARE.stackWeekGroup(group) : '', unit === 2 ? SHARE.stackDotPair : '']
    .filter(Boolean).join(' · ');
  const stageName = STAGES.find(item => item.n === stage)?.name;
  const records = [
    copy('title', count ? SHARE.totalRuns(count, weeks) : '', left, h * .15, h * .036, color, { ...text, weight: 800 }),
    period,
    copy('dot-key', dotKey, right, bandBottom + h * .006, h * .011, color,
      { ...text, align: 'right', maxWidth: 1080 * .32 }),
    copy('distance', Number.isFinite(km) ? SHARE.stackDistance(Number(km.toFixed(1))) : '',
      left, detailsY, h * .024, color, { ...text, maxWidth: 1080 * .52, weight: 700 }),
    copy('stage', stageName ? SHARE.stackStage(stage, stageName) : '', left, detailsY + h * .033, h * .016, color,
      { ...text, maxWidth: 1080 * .52 }),
  ];
  const edit = data.edit ?? {};
  // 4:5와 정사각형은 종전의 아래 여백을 쓴다.
  const posed = stackRunner(data, h, h * (h >= 1080 * 16 / 9 ? .80 : .88), bandBottom, records);
  const shown = edit.runnerSize !== 'none' && !data.runnerHidden && !edit.runnerHidden;
  return { ...design(paper([passingColors[night]]), ...records, ...dots,
    layer('stack-baseline', 'badge', left, bandBottom, { w: right - left, h: 1, fill: '#6D7480' }),
    shown && posed,
    brand(right, h * .155, color, { size: h * .015, align: 'right', topAligned: true }),
    data.medalMark && layer('medal', 'image', right - h * .044, h * .188, { size: h * .044, image: data.medalMark })),
    tapBox: posed ? runnerBox({ ...posed, pet: null }) : null };
}

function monthLine(longest, privacy, window, inset) {
  if (privacy?.hideAll || isPastRun(longest) || !longest?.route?.length) return null;
  const prepared = prepareRoute(longest.route);
  if (!prepared.ok) return null;
  const shape = shareTrailShape(shareRoute(longest, prepared, { hideEndsM: 200, ...privacy }));
  return shape && fitPassingTrail(shape.projected, window, inset);
}

const monthDistanceLevel = meters => meters >= 12000 ? 3 : meters >= 6000 ? 2 : 1;
const monthKm = meters => (meters / 1000).toFixed(1) + ' km';
const monthDayText = day => SHARE.monthRouteDay(shortDay(day.date), monthKm(day.meters));

function monthRouteMark(id, day, privacy, window, { color, accent, shadow, width, radius, dotRadius, dotY }) {
  const { x, y, w, h } = window;
  const projected = monthLine(day.longest, privacy, window, Math.max(radius, width / 2) + 1);
  if (!projected) {
    return layer(id, 'day-dot', x + w / 2, dotY ?? y + h / 2, { radius: dotRadius, filled: true, color: accent });
  }
  return trail(null, x, y, w, h, { id, projected, width, color, shadow, arrival: { radius, color: accent, shadow: false } });
}

function monthInkStamp(id, day, x, y, radius, accent, shadow, rim) {
  const seed = (Math.imul(day.day, 2654435761) ^ Date.parse(day.date)) >>> 0;
  // 날짜별로 각도 구간을 나누고, 같은 날은 같은 잉크 결로 찍는다.
  const slot = day.day * 13 % 31;
  const rotation = ((slot + seed / 2 ** 32) / 31 * 20 - 10) * Math.PI / 180;
  const past = day.pastCount === day.count;
  return layer(id, 'ink-stamp', x, y, {
    radius, innerRadius: radius * .78, value: (day.meters / 1000).toFixed(1),
    caption: rim ? 'km' : `km · ${shortDay(day.date)}`,
    rim: rim ? `RUNEE · ${day.date.replaceAll('-', '.')}` : null,
    seed, rotation, color: accent, alpha: past ? .48 : 1, singleRing: past,
    shadow: past ? undefined : shadow, monthDay: day.day,
  });
}

function monthMarks(id, mode, day, date, color, accent, shadow, privacy, distanceLabels) {
  const { x, y, w, h } = date.cell;
  const edge = Math.min(w, h);
  const distance = (day.meters / 1000).toFixed(1);
  const dot = (x, y, radius) => layer(id, 'day-dot', x, y, { radius, filled: true, color: accent, shadow });
  if (mode === 'route') {
    const span = Math.min(edge * .68, edge - 12);
    const window = { x: x + (w - span) / 2, y: y + (h - span) / 2, w: span, h: span };
    const width = edge * .034;
    const radius = edge * .034;
    const projected = monthLine(day.longest, privacy, window, radius + 1);
    return [
      projected ? trail(null, window.x, window.y, window.w, window.h, {
        id, projected, width, color, shadow, arrival: { radius, color: accent },
      }) : dot(x + w / 2, y + h * .5, edge * .052),
      copy(id + '-km', distance + ' km', x + w / 2, y + h * .83, edge * .15, color, {
        align: 'center', topAligned: true, maxWidth: w * .7, weight: 500, alpha: .73, shadow,
      }),
    ];
  }
  const level = monthDistanceLevel(day.meters);
  if (mode === 'route-calendar') {
    const inset = 8;
    const top = Math.max(y + inset, photoTextBounds(date)[0].bottom + 2);
    const label = distanceLabels && copy(id + '-km', monthKm(day.meters), x + w / 2, y + h * .86, edge * .115, color, {
      align: 'center', topAligned: true, maxWidth: w * .8, alpha: .64, weight: 500, shadow,
    });
    const bottom = Math.min(y + h - inset, label ? label.y - 2 : Infinity);
    const window = { x: x + inset, y: top, w: w - 2 * inset, h: bottom - top };
    const mark = monthRouteMark(id, day, privacy, window, {
      color, accent, shadow, width: 6.5, radius: 5.5, dotRadius: 5 + 3 * level,
      dotY: y + h * (distanceLabels ? .46 : .50),
    });
    return label ? [mark, label] : [mark];
  }
  if (mode === 'poster') {
    return [dot(x + w * .5, y + h * .69, edge * (.045 + level * .025))];
  }
  // 띠에서는 길이로 그날의 거리를 가볍게 구분한다.
  const width = w * (.16 + level * .12);
  return [layer(id, 'badge', x + (w - width) / 2, y + h * .64, {
    w: width, h: Math.min(6, edge * .1625), fill: accent, shadow,
  })];
}

function monthCalendar(summary, mode, color, shadow, privacy, { x, y, w, h, header, distanceLabels, stampRim }) {
  const column = w / 7;
  const row = (h - header) / summary.rows;
  const edge = Math.min(column, row);
  const centered = mode === 'poster' || mode === 'free';
  const ink = mode === 'ink';
  const routeCalendar = mode === 'route-calendar';
  const dates = SHARE.weekdays.map((label, i) => copy('month-weekday-' + i, label,
    x + i * column + column * .5, y, edge * (ink ? .145 : routeCalendar ? .155 : .21), color,
    { topAligned: true, align: 'center', alpha: ink ? .32 : routeCalendar ? .36 : .54,
      weight: 600, shadow: ink ? undefined : shadow, calendar: true }));
  for (const day of summary.days) {
    const id = 'month-day-' + day.day;
    const cell = { x: x + day.column * column, y: y + header + day.row * row, w: column, h: row };
    if (ink) {
      const cx = cell.x + column / 2;
      const cy = cell.y + row / 2;
      const accent = day.date === summary.currentDay ? ACCENT : color;
      dates.push(day.count
        ? { ...monthInkStamp(id + '-mark', day, cx, cy, edge * .425, accent, shadow, stampRim), calendar: true }
        : copy(id, String(day.day), cx, cy - edge * .085, edge * .16, color,
          { topAligned: true, align: 'center', alpha: .27, weight: 500, calendar: true, monthDay: day.day, cell }));
      continue;
    }
    const dateSize = routeCalendar ? .14 : mode === 'poster' ? .27 : centered ? .31 : .18;
    const dateAlpha = routeCalendar ? (day.count ? .33 : .22) : day.count && centered ? .62 : .32;
    const date = copy(id, String(day.day), cell.x + column * (centered ? .5 : .042),
      cell.y + row * (centered ? .08 : .04), edge * dateSize, color, {
        topAligned: true, align: centered ? 'center' : 'left', alpha: dateAlpha,
        weight: mode === 'free' && day.count ? 800 : 500, shadow, calendar: true, monthDay: day.day, cell,
      });
    dates.push(date);
    if (day.count) {
      const accent = day.date === summary.currentDay ? ACCENT : color;
      dates.push(...monthMarks(id + '-mark', mode, day, date, color, accent, shadow, privacy, distanceLabels)
        .map(mark => ({ ...mark, calendar: true, monthDay: day.day })));
    }
  }
  return dates;
}

export function monthMarkBounds(mark) {
  if (mark.kind === 'ink-stamp' || mark.kind === 'day-dot') {
    const { x, y, radius } = mark;
    return [{ left: x - radius, right: x + radius, top: y - radius, bottom: y + radius }];
  }
  if (mark.kind === 'badge') {
    return [{ left: mark.x, right: mark.x + mark.w, top: mark.y, bottom: mark.y + mark.h }];
  }
  if (mark.kind === 'route') {
    const { left, right, top, bottom } = trailBounds(mark.projected);
    const stroke = mark.width / 2;
    const tip = mark.projected.at(-1).at(-1);
    const { radius } = mark.arrival;
    return [{ left: mark.x + Math.min(left - stroke, tip.x - radius), right: mark.x + Math.max(right + stroke, tip.x + radius),
      top: mark.y + Math.min(top - stroke, tip.y - radius), bottom: mark.y + Math.max(bottom + stroke, tip.y + radius) }];
  }
  return photoTextBounds(mark);
}

function showsMonthRunner(data) {
  return data.character?.run && !data.runnerHidden && !data.edit?.runnerHidden && data.edit?.runnerSize !== 'none';
}

function monthRunner(data, calendar, { h, left, right, foot, height, side, current, strict = false,
  footShadow = true, scales = [1, .95, .90, .85, .80, .75], silhouette = WHITE }) {
  const edit = data.edit ?? {};
  if (!showsMonthRunner(data)) return null;
  const figure = runner(data, 0, 0, h * height, {
    align: 'foot', flip: Boolean(edit.flip), silhouette: edit.silhouette ? silhouette : null,
    pet: edit.petHidden === false && !edit.silhouette ? data.petRun ?? data.pet : null,
    petGap: 10, petScale: .25, petAtHeel: true, footShadow,
  });
  const limit = side ?? right;
  const available = limit - left;
  const body = runnerBox(figure);
  if (!body) return null;
  if (body.right - body.left > available) figure.height *= (available - (figure.pet ? figure.petGap : 0)) / (body.right - body.left);

  const marks = calendar.filter(item => item.monthDay && !item.cell)
    .flatMap(item => monthMarkBounds(item).map(box => ({ ...box, day: item.monthDay })));
  const lastCell = calendar.findLast(item => item.cell)?.cell;
  const positions = side ? [(left + side) / 2] : [right, left];
  if (!side && lastCell) {
    for (let x = lastCell.x + lastCell.w * 1.5; x < right; x += lastCell.w) positions.push(x);
  }
  if (strict && side) positions.push(left, side);
  let best = null;
  let fewest = Infinity;
  let latestCovered = Infinity;
  for (const scale of scales) {
    const candidate = { ...figure, height: figure.height * scale };
    const box = runnerBox(candidate);
    if (box.right - box.left > available) continue;
    candidate.y = foot - Math.max(0, box.bottom);
    const nearby = marks.filter(mark => candidate.y + box.top < mark.bottom && candidate.y + box.bottom > mark.top);
    const anchors = positions.map(center => center - (box.left + box.right) / 2);
    // 모서리와 마지막 줄 빈칸에 자리가 없으면 표시 사이의 빈 폭도 살핀다.
    if (!side || strict) for (const mark of nearby) anchors.push(mark.left - box.right - 1, mark.right - box.left + 1);
    for (const anchor of anchors) {
      const x = Math.min(limit - box.right, Math.max(left - box.left, anchor));
      const days = new Set(nearby.filter(mark => x + box.left < mark.right && x + box.right > mark.left).map(mark => mark.day));
      if (!days.size) return { ...candidate, x };
      if (strict || days.has(current)) continue;
      // 가리는 날 수가 같으면 최근 기록이 더 잘 보이는 자리를 고른다.
      const latest = Math.max(...days);
      if (days.size < fewest || days.size === fewest && latest < latestCovered) {
        best = { ...candidate, x };
        fewest = days.size;
        latestCovered = latest;
      }
    }
  }
  return best;
}

function monthSparseRoutes(summary, data, { h, left, right }, color, shadow) {
  const days = summary.days.filter(day => day.count);
  const column = (right - left) / Math.max(1, days.length);
  const span = Math.min(column * .78, h * .154);
  return days.flatMap((day, i) => {
    const center = left + column * (i + .5);
    const id = 'month-sparse-' + day.day;
    const window = { x: center - span / 2, y: h * .437 - span / 2, w: span, h: span };
    const mark = monthRouteMark(id, day, data.routePrivacy, window, {
      color, accent: day.date === summary.currentDay ? ACCENT : color, shadow,
      width: 12, radius: 9, dotRadius: 3 * (5 + 3 * monthDistanceLevel(day.meters)),
    });
    const label = copy(id + '-label', monthDayText(day), center, h * .532, h * .015, color, {
      align: 'center', topAligned: true, maxWidth: column * .94, maxLines: 1, weight: 600, shadow,
    });
    return [mark, label].map(item => ({ ...item, monthDay: day.day }));
  });
}

function monthInk(data, { h, left, right, top }, background, color, shadow) {
  const summary = data.monthSummary;
  const sparse = summary.count <= 3;
  const text = { topAligned: true, maxLines: 1, shadow };
  const hero = metric('distance', monthKm(summary.meters), left, h * .202, h * .128, color, {
    ...text, maxWidth: right - left, inkHeight: h * (sparse ? .108 : .09),
  });
  const calendarTop = hero.y + hero.inkHeight + h * .046;
  const radius = 1080 * .13;
  const row = Math.max(h * .445, hero.y + hero.inkHeight + h * .034 + radius);
  const days = summary.days.filter(day => day.count);
  const marks = sparse
    ? days.map((day, i) => {
      const x = 1080 * .5 + (i - (days.length - 1) / 2) * 1080 * .29;
      const accent = day.date === summary.currentDay ? ACCENT : color;
      return monthInkStamp('month-sparse-' + day.day, day, x, row, radius, accent, shadow, data.monthStampRim);
    })
    : monthCalendar(summary, 'ink', color, shadow, null, {
      x: left, y: calendarTop, w: right - left, h: h * .728 - calendarTop, header: h * .023,
      stampRim: data.monthStampRim,
    });
  const size = data.edit?.runnerSize;
  const height = size === 'small' || size === 'medium' ? RUNNER_SIZES[size]
    : sparse ? .30 : summary.rows === 6 ? .245 : .275;
  const runnerOptions = {
    h, left, right, foot: h * .799, height, silhouette: color,
    current: Number(summary.currentDay.slice(-2)), strict: true,
    scales: [1, .95, .90, .85, .80, .75, .70, .65, .60],
  };
  const figure = monthRunner(data, marks, runnerOptions) ?? monthRunner(data, marks, {
    ...runnerOptions, strict: false, scales: [.85, .80, .75, .70, .65, .60],
  });
  return design(background, ...marks, hero, figure,
    copy('month-title', SHARE.monthRouteTitle(summary.month, summary.count), left, top + h * .012, h * .022, color,
      { ...text, weight: 700, maxWidth: 1080 * .68 }),
    brand(right, top + h * .012, color, { ...text, align: 'right', size: h * .016 }));
}

function monthRouteCalendar(data, safe, background, color, shadow) {
  const { h, left, right, top } = safe;
  const summary = data.monthSummary;
  const sparse = summary.count <= 3;
  const text = { topAligned: true, maxLines: 1, shadow };
  const title = copy('month-title', SHARE.monthRouteTitle(summary.month, summary.count), left, top + h * .012, h * .022, color,
    { ...text, weight: 700, maxWidth: 1080 * .68 });
  const hero = metric('distance', monthKm(summary.meters), left, h * .19, h * .128, color, {
    ...text, maxWidth: right - left, tabular: true, inkHeight: h * (sparse ? .108 : .102),
  });
  const runnerOptions = {
    h, left, right, foot: h * .799, height: .27, side: 1080 * .51, current: Number(summary.currentDay.slice(-2)),
    strict: true, footShadow: !data.sticker, scales: [1, .26 / .27, .25 / .27, .24 / .27],
  };
  const calendarTop = hero.y + hero.inkHeight + h * .032;
  const makeCalendar = bottom => monthCalendar(summary, 'route-calendar', color, shadow, data.routePrivacy, {
    x: left, y: calendarTop, w: right - left, h: bottom - calendarTop, header: h * .019,
    distanceLabels: data.monthDistanceLabels,
  });
  let calendarBottom = h * .64;
  let marks = sparse ? monthSparseRoutes(summary, data, safe, color, shadow) : makeCalendar(calendarBottom);
  let figure = monthRunner(data, marks, runnerOptions);
  if (!sparse && !figure && showsMonthRunner(data)) {
    // 반대쪽에서 길을 피할 자리를 먼저 찾고, 양쪽이 차면 달력 간격을 줄인다.
    figure = monthRunner(data, marks, { ...runnerOptions, left: runnerOptions.side, side: null });
    for (const bottom of [.62, .606, .55]) {
      if (figure) break;
      calendarBottom = h * bottom;
      marks = makeCalendar(calendarBottom);
      figure = monthRunner(data, marks, runnerOptions);
    }
  }
  let details = null;
  if (!sparse) {
    const longest = summary.days.reduce((best, day) => day.count && (!best || day.meters > best.meters) ? day : best, null);
    details = copy('month-longest', SHARE.monthLongestDay(monthDayText(longest)), right, calendarBottom + h * .025, h * .016, color,
      { ...text, align: 'right', weight: 500, alpha: .76, maxWidth: right - runnerOptions.side });
    const body = runnerBox(figure);
    const [label] = photoTextBounds(details);
    if (body && body.left < label.right && body.right > label.left && body.top < label.bottom && body.bottom > label.top) {
      details = { ...details, x: left, align: 'left' };
    }
  }
  return design(background, ...marks, title, hero, figure, details,
    brand(right, top + h * .012, color, { ...text, align: 'right', size: h * .016 }));
}

function monthPanel(data, size, template) {
  const safe = safeArea(size);
  const { h, left, right, top } = safe;
  const summary = data.monthSummary;
  const mode = template.id.slice('month-'.length);
  const tone = data.tone ?? template.tone;
  const color = (data.sticker ? data.sticker === 'ink' : tone === '밝은') ? INK : PAPER_TEXT;
  const background = data.sticker ? { kind: 'none' } : paper([color === INK ? SHARE_PAPER : passingColors[night]], 90, color === INK);
  if (!summary) return design(background);
  const shadow = data.sticker === 'white' ? { color: '#141B2A72', blur: 4, offset: 1 } : undefined;
  if (mode === 'ink') return monthInk(data, safe, background, color, shadow);
  if (mode === 'route-calendar') return monthRouteCalendar(data, safe, background, color, shadow);
  const sparse = summary.count <= 3;
  const poster = mode === 'poster';
  const strip = mode === 'free';
  const compact = poster || strip;
  const stripSticker = strip && data.sticker;
  const story = h >= 1920;
  const km = (summary.meters / 1000).toFixed(1);
  const title = poster ? SHARE.monthFacts(summary.month, summary.count, km)
    : mode === 'route' ? SHARE.monthDistance(summary.month, km) : SHARE.monthRuns(summary.month, summary.count);
  const text = { topAligned: true, maxWidth: right - left, shadow };
  const hero = poster
    ? copy('month-number', String(summary.month).padStart(2, '0'), left, h * .206, h * .32, color, {
      ...text, weight: 900, inkHeight: h * (sparse ? .253 : .241),
    })
    : metric('distance', mode === 'route' ? String(summary.count) : km + ' km', left,
      h * (compact ? .206 : .202), h * .128, color, {
      ...text, inkHeight: h * (sparse ? .108 : strip ? .102 : .09),
      ...(mode === 'route' && { unit: '번', unitSize: h * .04, unitInkHeight: h * .025, unitGap: 10 }),
    });
  const calendarX = poster ? 1080 * .354 : strip ? 1080 * (sparse ? .49 : .433) : left;
  const calendarTop = h * (poster ? .484 : strip ? .358 : .338);
  const calendarBottom = h * (stripSticker ? .564 : strip ? .608 : .795);
  const calendar = monthCalendar(summary, mode, color, shadow, data.routePrivacy, {
    x: calendarX, y: calendarTop, w: right - calendarX, h: calendarBottom - calendarTop,
    header: h * (compact ? .025 : story ? .026 : .028),
  });
  const figure = monthRunner(data, calendar, {
    h, left: mode === 'route' ? 1080 * .02 : left, right: mode === 'route' ? 1080 * .98 : right,
    foot: h * (stripSticker ? .654 : .799), height: sparse ? .30 : !compact && summary.rows === 6 ? .245 : .275,
    side: compact ? calendarX - 10 : null, current: Number(summary.currentDay.slice(-2)),
    scales: compact ? undefined : [1, .95, .90, .85, .80, .75, .70, .65, .60],
  });
  return design(background, ...calendar, hero, figure,
    copy('month-title', title, left, top + h * .012, h * .022, color, { ...text, weight: 700, maxWidth: 1080 * .68 }),
    brand(right, top + h * .012, color, { ...text, align: 'right', size: h * .016 }));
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
  const sky = Object.hasOwn(skies, data.sky) ? data.sky
    : skyForMoment[timeOfDay(data.run?.startedAt, undefined, data.run?.utcOffsetMinutes)] ?? 'day';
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
const uniformLight = 30;
export const PHOTO_MIN_CONTRAST = 3;
const linear = Array.from({ length: 256 }, (_, byte) => {
  const srgb = byte / 255;
  return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
});
const luminance = (r, g, b) => .2126 * linear[r] + .7152 * linear[g] + .0722 * linear[b];
const toneLight = Object.fromEntries([INK, PAPER_TEXT].map(color => [
  color, luminance(...color.slice(1).match(/../g).map(byte => parseInt(byte, 16))),
]));
// 견본 달리기 그림과 앱의 달리기 컷은 오른쪽을 보고 있다.
const RUN_SPRITE_FACES_LEFT = false;
const compactDate = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' });

function photoLight(sample, { left, right, top, bottom }, opacity = 0, plate = 0, step = 1) {
  const { width, height, data } = sample;
  const blend = opacity ? byte => Math.round(byte * (1 - opacity) + plate * opacity) : byte => byte;
  let mean = 0, difference = 0, count = 0;
  let darkest = 1, lightest = 0;
  const endX = Math.min(width, Math.ceil(right * width)), endY = Math.min(height, Math.ceil(bottom * height));
  for (let row = Math.max(0, Math.floor(top * height)); row < endY; row += step) {
    for (let col = Math.max(0, Math.floor(left * width)); col < endX; col += step) {
      const i = (row * width + col) * 4;
      const r = blend(data[i]), g = blend(data[i + 1]), b = blend(data[i + 2]);
      const light = .2126 * r + .7152 * g + .0722 * b;
      const delta = light - mean;
      mean += delta / ++count;
      difference += delta * (light - mean);
      const relative = luminance(r, g, b);
      darkest = Math.min(darkest, relative);
      lightest = Math.max(lightest, relative);
    }
  }
  return { mean, deviation: Math.sqrt(difference / (count || 1)), darkest, lightest };
}

function contrast(color, { darkest, lightest }) {
  const foreground = toneLight[color];
  const nearest = Math.max(darkest, Math.min(lightest, foreground));
  return (Math.max(foreground, nearest) + .05) / (Math.min(foreground, nearest) + .05);
}

export function photoChoice(sample, edit = {}, { box, lines, margin = 0 }) {
  const forced = edit.lettering === 'ink' ? INK : edit.lettering === 'white' ? PAPER_TEXT : null;
  const safeX = x => Math.max(SAFE.left - box.left, Math.min(SAFE.right - box.right, x));
  const safeY = y => Math.max(SAFE.top - box.top + margin, Math.min(SAFE.bottom - box.bottom - margin, y));
  const at = (bounds, x, y) => ({
    ...bounds, left: bounds.left + x, right: bounds.right + x, top: bounds.top + y, bottom: bounds.bottom + y,
  });
  const score = (index, x, y) => {
    x = safeX(x);
    y = safeY(y);
    const rows = lines.map(bounds => at(bounds, x, y));
    if (!sample) return { index, x, y, rows, score: 0, even: true, color: forced ?? PAPER_TEXT, readings: [] };
    // 자리 전체는 성기게 읽고 글줄 상자는 저장 크기의 픽셀을 모두 읽는다.
    const whole = photoLight(sample, at(box, x, y), 0, 0, 5);
    const readings = rows.map(row => photoLight(sample, row));
    const means = readings.map(row => row.mean);
    const textSpread = Math.max(...readings.map(row => row.deviation), (Math.max(...means) - Math.min(...means)) / 2);
    const color = forced ?? (means.reduce((sum, value) => sum + value, 0) / means.length >= 128 ? INK : PAPER_TEXT);
    return { index, x, y, rows, readings, color, score: whole.deviation + 3 * textSpread,
      even: whole.deviation <= uniformLight && textSpread <= uniformLight };
  };
  const passes = ({ readings }, color) => readings.every(row => contrast(color, row) >= PHOTO_MIN_CONTRAST);
  const ranked = PHOTO_PLACES.map(({ x, y }, index) => score(index, x, y)).sort((a, b) => a.score - b.score);
  const upperLeft = ranked.find(place => place.index === 0);
  const otherColor = color => color === INK ? PAPER_TEXT : INK;
  // 고른 하늘에 전부 들어가면 위 왼쪽을 우선한다. 다른 자리를 살핀 뒤에 글자색을 뒤집는다.
  const automatic = (upperLeft.even && passes(upperLeft, upperLeft.color) ? upperLeft : null)
    ?? ranked.find(place => place.even && passes(place, place.color))
    ?? ranked.find(place => passes(place, place.color))
    ?? (!forced && ranked.find(place => passes(place, otherColor(place.color)))) ?? ranked[0];
  const order = [automatic, ...ranked.filter(place => place !== automatic)];
  let place = order[(edit.photoPlace ?? 0) % order.length];
  if (edit.lockupX != null || edit.lockupY != null) {
    place = score(place.index, edit.lockupX ?? place.x, edit.lockupY ?? place.y);
  }
  let { color, readings } = place;
  if (!forced && !passes(place, color) && passes(place, otherColor(color))) color = otherColor(color);
  let opacity = 0;
  if (!passes(place, color)) {
    const plate = color === INK ? 255 : 0;
    for (opacity of [.35, .40, .45]) {
      readings = place.rows.map(row => photoLight(sample, row, opacity, plate));
      if (readings.every(row => contrast(color, row) >= PHOTO_MIN_CONTRAST)) break;
    }
  }
  return { index: place.index, x: place.x, y: place.y, color, backing: opacity > 0, opacity,
    lines: readings.map((row, i) => ({ ...place.rows[i], contrast: contrast(color, row) })) };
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

const paceLine = pace => pace && pace !== '–' ? pace + '/km' : pace;

function lockupStrip(data, x, y, w, h, color, shadow, strength = RUNNER_SIZES.small) {
  const edit = data.edit ?? {};
  const baseHeight = h * strength;
  const shown = baseHeight && !edit.runnerHidden && edit.runnerSize !== 'none' && data.character?.run;
  const height = shown ? Math.min(baseHeight * 1.8, Math.max(baseHeight * .6, edit.runnerHeight ?? baseHeight)) : 0;
  const figure = shown && runner(data, 0, 0, height, {
    record: true, align: 'foot', defaultHeight: baseHeight, pet: edit.petHidden === false ? data.pet : null,
    petHeight: h * .03, petGap: h * .009, footShadow: false, silhouette: edit.silhouette ? color : null,
  });
  const width = Math.max(4, h * .0035);
  const dot = h * .005;
  const shape = shareTrailShape(data.route);
  function withoutTrail() {
    if (!figure) return { layers: [], height: 0 };
    const flip = Boolean(edit.flip);
    const box = runnerBox({ ...figure, flip });
    return { layers: [{ ...figure, x: x - (box?.left ?? 0), y: y - (box?.top ?? -height), flip }],
      height: box ? box.bottom - box.top : height };
  }
  if (!shape) return withoutTrail();
  const parts = shape.projected;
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
    trail(data.route, x + left, y, stripWidth, band, { projected, width: width * shape.widthScale,
      tangled: shape.tangled, color, shadow, record: true,
      arrival: { radius: dot, color: ACCENT } }),
    figure && { ...figure, x: x + left + end.x, y: y + end.y, flip },
  ] };
}

export function runnerLockup(data, size, { x, y, color, shadow, strength,
  distanceHeight = .065, width = lockupWidth, includeTrail = true }) {
  const { h } = safeArea(size);
  const w = 1080 * width;
  const n = numberText(data);
  const date = n.date ? shortRecordDate(data.run) : '';
  const nth = data.isSampleRoute ? SHARE.sample : data.runNth ? SHARE.runOrdinal(data.runNth) : '';
  const line = [date, chosenTitle(data) || nth].filter(Boolean).join(' · ');
  const strip = includeTrail ? lockupStrip(data, x, y, w, h, color, shadow, strength) : { height: 0, layers: [] };
  const time = [n.time, paceLine(n.pace)].filter(Boolean).join(' · ');
  const style = { maxWidth: w, topAligned: true, shadow, record: true };
  const numsY = y + strip.height + (strip.height ? h * .012 : 0);
  const timeY = numsY + (n.distance ? h * (distanceHeight + .010) : 0);
  const dateY = timeY + (time ? h * (.020 + .007) : 0);
  const signY = dateY + (line ? h * (.018 + .014) : 0);
  return design({ kind: 'none' },
    ...strip.layers,
    metric('distance', n.distance, x, numsY, h * .084, color, { ...style, tabular: true, reserveValue: '10.09',
      inkHeight: h * distanceHeight, unitInkHeight: h * .024, unitSize: h * .03, unitGap: h * .006 }),
    copy('time', time, x, timeY, h * .022, color, { ...style, inkHeight: h * .020, maxLines: 1, tabular: true }),
    copy('date', line, x, dateY, h * .017, color, { ...style, inkHeight: h * .018, weight: 500, maxLines: 1 }),
    brand(x, signY, color, { ...style, inkHeight: h * .012, size: h * .013 }),
    data.medalMark && layer('medal', 'image', x + w - 48, signY - 24,
      { size: 48, image: data.medalMark, record: true }));
}

function softBacking(id, rows, h, color, alpha) {
  const { left, top, right, bottom } = layerBounds(rows);
  const padding = Math.max(3, h * .003);
  const feather = h * .018;
  const edge = padding + feather + 2;
  return layer(id, 'soft-backing', left - edge, top - edge, {
    w: right - left + 2 * edge, h: bottom - top + 2 * edge, rows, padding, feather, color, alpha,
  });
}

function photo(data, size) {
  const { h } = safeArea(size);
  const sample = samplePhoto(data.photo, h);
  const lockup = runnerLockup(data, size, { x: 0, y: 0, color: PAPER_TEXT });
  const text = lockup.layers.flatMap(photoTextBoundsForLine);
  const box = lockupBounds(lockup.layers, item => text.filter(box => box.id === item.id));
  const relative = ({ left, right, top, bottom, id }) => ({
    id, left: left / 1080, right: right / 1080, top: top / h, bottom: bottom / h,
  });
  const choice = photoChoice(sample, data.edit, { box: relative(box), lines: text.map(relative), margin: 12 / h });
  const { color, opacity, x, y } = choice;
  const shadow = opacity ? { color: color === INK ? '#ffffff4d' : '#00000059', blur: 8, offset: 0 } : undefined;
  const layers = lockup.layers.map(item => ({
    ...item, x: item.x + x * 1080, y: item.y + y * h, ...(item.color && { color, shadow }),
    ...(item.silhouette && { silhouette: color }),
  }));
  if (opacity) {
    const channel = color === INK ? 255 : 0;
    const rows = layers.flatMap(photoTextBoundsForLine);
    layers.unshift(softBacking('record-plate', rows, h, [channel, channel, channel], opacity));
  }
  return { background: { kind: 'photo', image: data.photo }, layers, photoChoice: choice };
}

const photoTextBoundsForLine = item => ['metric', 'text', 'brand'].includes(item.kind) ? photoTextBounds(item) : [];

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
    silhouette: data.edit?.silhouette ? INK : null,
    pet: data.edit?.petHidden || data.edit?.silhouette || data.runnerHidden ? null : data.pet });
  const strength = RUNNER_SIZES[data.edit?.runnerSize];
  const baseFigure = { ...figure, height: strength ? h * strength : height };
  const arrival = segments.length && diaryView(segments, window.w, window.h, baseFigure, Boolean(data.edit?.flip));
  const map = arrival && !arrival.view.gridOnly ? data.map : null;
  const shape = arrival && shareTrailShape(data.route);
  const tip = shape && shape.projected.at(-1).at(-1);
  const scale = shape && shape.mpp / arrival.view.mpp;
  const line = shape && { width: 10 * shape.widthScale, tangled: shape.tangled,
    projected: shape.projected.map(part => part.map(({ x, y }) => ({
      x: arrival.feet.x + (x - tip.x) * scale, y: arrival.feet.y + (y - tip.y) * scale,
    }))) };
  const week = weekText(data);
  const stacked = data.edit?.layout === 'stack' && !square;
  const details = stacked ? detailY + 13 : detailY;
  return design(paper([PAPER], 90, true),
    date(n, x, dateY, INK, { topAligned: true, maxWidth: square ? 174 : 500 }),
    ...dateMarks(data, dateY),
    copy('note', title, x, titleY, story ? 80 : square ? 72 : 76, INK,
      { family: 'serif', weight: 600, maxWidth, maxLines: square ? 2 : 1, topAligned: square, tracking: -.024 }),
    arrival && layer('window', 'map-window', window.x, window.y, { ...window,
      view: arrival.view, map, theme: data.theme ?? 'light', paper: true, showPlace: data.showPlace }),
    line && trail(data.route, window.x, window.y, window.w, window.h,
      { ...line, view: arrival.view, radius: window.radius, color: INK,
        arrival: { radius: h * .005, color: ACCENT } }),
    map && credit(map, window.x, mapBottom + 12, INK, window.w, { topAligned: true }),
    arrival && { ...figure, x: window.x + arrival.feet.x, y: window.y + arrival.feet.y, flip: arrival.feet.flip },
    !arrival && runner(data, window.x + window.w / 2, window.y + (window.h + height) / 2, height,
      { silhouette: figure.silhouette, pet: figure.pet }),
    ...recordMetrics(data, n, INK, { x, y: distanceY, stackY: distanceY + (n.distance && n.time ? (square ? 56 : 66) : 0),
      width: maxWidth, compact: square ? 46 : 56, textStyle: { topAligned: true },
      large: [
        metric('distance', n.distance, x, distanceY, square ? 103 : 116, INK,
          { maxWidth: square ? maxWidth : 535, topAligned: true }),
        metric('time', n.time, square ? 1008 : window.x + window.w, timeY, 58, INK,
          { maxWidth: square ? maxWidth : 358, align: 'right', topAligned: true }),
      ] }),
    copy('pace', paceLine(n.pace), x, details, 32, INK, { maxWidth: 175, weight: 800 }),
    copy('week', week, x + (n.pace ? 183 : 0), details, 25, INK,
      { weight: 500, maxWidth: square && n.pace ? maxWidth - 183 : maxWidth }),
    footerBrand(story, bottom, INK));
}

function proof(data, size) {
  const { h, left, right } = safeArea(size);
  const w = right - left;
  const { run } = data;
  const nums = numberText({ ...data, numbers: { pace: true, ...data.numbers } });
  const day = nums.date && recordDay(run);
  const date = day ? `${day.replaceAll('-', '.')} (${compactDate.format(dayTime(day))})` : '';
  const moment = day && timeOfDay(run.startedAt, 'passing', run.utcOffsetMinutes);
  const clock = recordClock(run?.startedAt, run?.utcOffsetMinutes);
  const start = moment ? SHARE.proofStart(moment,
    `${clock.getUTCHours() % 12 || 12}:${String(clock.getUTCMinutes()).padStart(2, '0')}`) : '';
  const figure = !data.runnerHidden && data.edit?.runnerSize === 'small' && data.character?.run
    && runner(data, right - w * .09, h * .83, h * .09, { align: 'foot', pet: null, footShadow: false,
      silhouette: data.edit.silhouette ? INK : null });
  const window = { x: left, y: h * .657, w, h: h * .25, radius: h * .013 };
  const points = visibleSegments(data).flat();
  const view = data.map && points.length && fitView(points, w, window.h, h * (figure ? .102 : .044));
  const scene = view && !view.gridOnly && { ...window, view, map: data.map, theme: data.theme ?? 'light',
    showPlace: data.showPlace === true, flatGround: true };
  const label = (id, value, x, y) => copy(id, value, x, y, h * .021, INK, { topAligned: true, weight: 600 });
  const shift = scene ? 0 : .035;
  const y = at => (at + shift) * h;
  const paceX = left + w * .50;
  const end = scene && routeEnd(projectTrail({ ...scene, route: data.route, width: h * .006 }));
  const tucked = figure && (end ? { ...figure, x: left + end.x, y: window.y + end.y, flip: end.flip } : figure);
  const lineWidth = h * .006;
  return design(paper([SHARE_PAPER]),
    scene && layer('window', 'map-window', left, window.y, scene),
    scene && trail(data.route, left, window.y, w, window.h, { view, radius: window.radius,
      color: INK, width: lineWidth, edge: { color: '#FAF8F39C', width: h * .0015 },
      arrival: { radius: lineWidth, color: ACCENT } }),
    tucked,
    copy('title', titleOf(data), left, y(.146), h * .025, INK,
      { topAligned: true, maxWidth: 1080 * .66, maxLines: 1 }),
    brand(right, y(.151), INK, { align: 'right', topAligned: true, size: h * .018 }),
    data.medalMark && layer('medal', 'image', right - h * .044, y(.188), { size: h * .044, image: data.medalMark }),
    copy('date', date, left, y(.183), h * .048, INK, { topAligned: true, inkHeight: h * .045, weight: 900, maxWidth: w * .84, maxLines: 1 }),
    copy('start', start, left, y(.241), h * .025, INK, { topAligned: true, weight: 800, maxWidth: w, maxLines: 1 }),
    nums.distance && label('distance-label', SHARE.distance, left, y(.282)),
    metric('distance', nums.distance, left, y(.455), h * .145, INK, { inkHeight: h * .145, tabular: true,
      reserveValue: '10.09', unitSize: h * .055, unitInkHeight: h * .048, unitGap: h * .009, maxWidth: w }),
    nums.time && label('time-label', SHARE.time, left, y(.474)),
    metric('time', nums.time, left, y(.567), h * .065, INK, { inkHeight: h * .065, maxWidth: w * .47, tabular: true }),
    nums.pace && label('pace-label', SHARE.proofPace, paceX, y(.474)),
    copy('pace', paceLine(nums.pace), paceX, y(.567), h * .065, INK, {
      inkHeight: h * .065, maxWidth: w * .50, maxLines: 1, weight: 900, tabular: true,
    }),
    scene && credit(data.map, right, h * .64, INK, w * .52, { align: 'right', size: h * .015, maxLines: 1 }),
    data.route?.hiddenM > 0 && copy('privacy', SHARE.proofPrivacy, left, h * .64, h * .016, INK,
      { weight: 600, maxWidth: w * .46, maxLines: 1 }));
}

function trailTouches(parts, box, margin) {
  const left = box.x - margin, right = box.x + box.w + margin;
  const top = box.y - margin, bottom = box.y + box.h + margin;
  return parts.some(part => part.slice(1).some((b, i) => {
    const a = part[i];
    if (Math.max(a.x, b.x) < left || Math.min(a.x, b.x) > right) return false;
    const dx = b.x - a.x;
    const from = dx ? (Math.max(left, Math.min(a.x, b.x)) - a.x) / dx : 0;
    const to = dx ? (Math.min(right, Math.max(a.x, b.x)) - a.x) / dx : 1;
    const y1 = a.y + (b.y - a.y) * from;
    const y2 = a.y + (b.y - a.y) * to;
    return Math.max(y1, y2) >= top && Math.min(y1, y2) <= bottom;
  }));
}

function routeCredit(map, h, left, right, color, land, line) {
  const padding = h * .005;
  const at = (x, align) => {
    const label = credit(map, x, h * .628, color, 1080 * .48,
      { align, size: h * .015, maxLines: 1 });
    const plate = softBacking('credit-plate', photoTextBounds(label), h, land, .40);
    return [plate, label];
  };
  const preferred = at(right - padding, 'right');
  const { left: x, top: y, right: endX, bottom: endY } = layerBounds(preferred[0].rows);
  const core = { x: x - padding, y: y - padding, w: endX - x + 2 * padding, h: endY - y + 2 * padding };
  const parts = projectTrail(line);
  const tip = parts.at(-1)?.at(-1);
  const stroke = (line.width + (line.edge?.width ?? 0) * 2) / 2;
  if (trailTouches(parts, core, stroke)
      || (tip && trailTouches([[tip, tip]], core, line.arrival.radius))) {
    return at(left + padding, 'left');
  }
  return preferred;
}

function route(data, size) {
  const { h, left, right } = safeArea(size);
  const box = { x: 108, y: h * .40, w: 1080 * .76, h: h * .32 };
  const points = visibleSegments(data).flat();
  const base = points.length && fitView(points, box.w, box.h, h * .011);
  const view = base && panView(base, box.x + box.w / 2 - 540, box.y + box.h / 2 - h / 2);
  const map = view && !view.gridOnly && data.map;
  const theme = data.theme ?? 'light';
  const land = (themes[theme] ?? themes.game).osm.land;
  const ground = `rgb(${land.join(',')})`;
  const mapAlpha = .65;
  const opacity = .40;
  const landWeight = 1 - mapAlpha * (1 - opacity);
  const tone = { darkest: luminance(...land.map(byte => Math.round(byte * landWeight))),
    lightest: luminance(...land.map(byte => Math.round(byte * landWeight + 255 * (1 - landWeight)))) };
  const color = map && contrast(WHITE, tone) > contrast(INK, tone) ? WHITE : INK;
  const lockup = runnerLockup(data, size, { x: left, y: h * .15, color,
    distanceHeight: .08, width: .52, includeTrail: false });
  const rows = lockup.layers.flatMap(photoTextBoundsForLine);
  const numbers = layerBounds(rows);
  const padding = .02 * 1080;
  const plate = map && numbers && softBacking('record-plate', rows, h, land, opacity);
  const edit = data.edit ?? {};
  const strength = edit.runnerSize === 'small' ? RUNNER_SIZES.small : RUNNER_SIZES.medium;
  const edge = map ? { color: color === INK ? '#FAF8F380' : '#1C1F2480', width: h * .0016 } : null;
  const figureAt = end => end && data.character?.run && !data.runnerHidden && edit.runnerSize !== 'none'
    && runner(data, end.x, end.y, h * strength, { align: 'foot', flip: end.flip, footShadow: false, petAtHeel: true,
      pet: edit.petHidden || edit.silhouette ? null : data.petRun ?? data.pet,
      silhouette: edit.silhouette ? color : null });
  let line = view && trail(data.route, 0, 0, 1080, h, { view, color, width: h * .006, edge,
    arrival: { radius: h * .009, color: ACCENT } });
  let figure = line && figureAt(routeEnd(projectTrail(line)));
  const body = runnerBox(figure && { ...figure, pet: null });
  const group = runnerBox(figure);
  let shift;
  if (body && group && numbers) {
    const inset = .018 * 1080;
    const dx = Math.max(0, inset - group.left) - Math.max(0, group.right - 1080 + inset);
    const overlaps = body.right + dx > numbers.left - padding && body.left + dx < numbers.right + padding;
    const dy = overlaps ? Math.max(0, numbers.bottom + h * .02 - body.top) : 0;
    if (dx || dy) {
      // 지도와 길을 함께 옮겨 지지발이 실제 끝점에 닿게 한다.
      shift = { x: dx, y: dy };
      line = { ...line, shift };
      figure = { ...figure, x: figure.x + dx, y: figure.y + dy };
    }
  }
  const scene = { map, theme, view, shift, showPlace: false, flatGround: true, mapAlpha, featherCoverage: true };
  return design(map ? { kind: 'map', ...scene, colors: [ground] } : paper([SHARE_PAPER]),
    plate, ...lockup.layers, line, figure,
    ...(map ? routeCredit(map, h, left, right, color, land, line) : []));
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
    metric('time', n.time, x, timeY, timeSize, ink, { maxWidth: story && n.pace ? 226 : stats.w - 2 * (x - stats.x) }),
    metric('pace', n.pace, story ? x + 248 : x, timeY + (story ? 0 : 42), 32, muted,
      { maxWidth: story ? stats.w - 2 * (x - stats.x) - 248 : stats.w - 2 * (x - stats.x) }),
    data.photo && visibleSegments(data).length > 0 && layer('outline-route', 'route', x, routeY,
      { route: data.route, w: 140, h: routeH, color: ink, width: 6,
        sticker: true }),
    footerBrand(story, bottom, muted));
}

export const MONTH_TEMPLATES = SHARE.monthTemplates.map(template => ({
  ...template, make: (data, size) => monthPanel(data, size, template),
}));
const inkMonth = MONTH_TEMPLATES.find(template => template.id === 'month-ink');
const month = (data, size) => inkMonth.make({ ...data, monthStampRim: false }, size);
const makers = { poster, diary, photo, split, passing, proof, route, week, month, 'then-now': stack };
export const TEMPLATES = SHARE.templates.map(template => ({ ...template, make: makers[template.id] }));
export const ARCHIVED_TEMPLATES = { type, map: mapSheet };
