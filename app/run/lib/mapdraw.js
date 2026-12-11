import { css, themes } from './theme.js';
import { bboxForRoute } from './osmcompact.js';
import { routeSegments, segmentAt } from './geo.js';
import { frameAt } from './sprite.js';
import { runPose, AMP as RUN_AMP } from '../../character/run-motion.js';
import { drawRunnerSpot, drawStyledGround, drawStyledOsm, drawStyledVignette, resolveMapStyle, styledTheme } from './mapstyle.js';

const METERS_PER_DEGREE = 111320;
const RAD = Math.PI / 180;
const FONT = '"Pretendard","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
const ATTRIBUTION = '© OpenStreetMap contributors';
// 지도 출처는 지도마다 다르다(2026-11-29). 지도에 적힌 것이 없으면 예전 문구를 쓴다.
export const creditOf = map => (typeof map?.attribution === 'string' && map.attribution.trim()) || ATTRIBUTION;
const geometry = new WeakMap();
const gridSteps = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const scaleSteps = [50, 100, 250, 500, 1000, 2000];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function longitudeDelta(lon, origin) {
  const delta = lon - origin;
  return Math.abs(delta) <= 180 ? delta : (((delta + 180) % 360) + 360) % 360 - 180;
}

function routeLongitude(view, lon) {
  return view.wrapLongitude ? view.lon + longitudeDelta(lon, view.lon) : lon;
}

function lonMeters(lat) {
  return METERS_PER_DEGREE * Math.max(1e-9, Math.cos(lat * RAD));
}

export function fitView(points, w, h, margin = 24) {
  if (!points?.length) return { lat: 0, lon: 0, mpp: 1 };
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const { lat, lon } of points) {
    south = Math.min(south, lat);
    west = Math.min(west, lon);
    north = Math.max(north, lat);
    east = Math.max(east, lon);
  }
  const wrapLongitude = east - west > 180;
  if (wrapLongitude) {
    west = Infinity;
    east = -Infinity;
    for (const { lon } of points) {
      const shifted = lon < 0 ? lon + 360 : lon;
      west = Math.min(west, shifted);
      east = Math.max(east, shifted);
    }
  }
  const lat = (south + north) / 2;
  const lon = (west + east) / 2;
  const pad = clamp(margin, 0, Math.max(0, (Math.min(w, h) - 1) / 2));
  const mpp = Math.max(
    0.2,
    (east - west) * lonMeters(lat) / Math.max(1, w - 2 * pad),
    (north - south) * METERS_PER_DEGREE / Math.max(1, h - 2 * pad),
  );
  return { lat, lon, mpp, ...(wrapLongitude && { wrapLongitude }),
    ...(!bboxForRoute(points) && { gridOnly: true }) };
}

export function project(view, w, h, lat, lon) {
  return {
    x: w / 2 + (routeLongitude(view, lon) - view.lon) * lonMeters(view.lat) / view.mpp,
    y: h / 2 - (lat - view.lat) * METERS_PER_DEGREE / view.mpp,
  };
}

export function unproject(view, w, h, x, y) {
  return {
    lat: view.lat - (y - h / 2) * view.mpp / METERS_PER_DEGREE,
    lon: view.lon + (x - w / 2) * view.mpp / lonMeters(view.lat),
  };
}

export function panView(view, dxPx, dyPx) {
  return centerOn(view, view.mpp, dxPx, dyPx);
}

function centerOn(anchor, mpp, dx, dy) {
  const lat = anchor.lat + dy * mpp / METERS_PER_DEGREE;
  return { ...anchor, lat, lon: anchor.lon - dx * mpp / lonMeters(lat), mpp };
}

export function zoomView(view, factor, anchorX, anchorY, w, h) {
  const mpp = clamp(view.mpp / factor, 0.2, 200);
  return centerOn({ ...view, ...unproject(view, w, h, anchorX, anchorY) }, mpp, anchorX - w / 2, anchorY - h / 2);
}

// Find the first point at or after d, optionally skipping stops with the same distance.
function distanceIndex(pts, distance, skipEqual = true) {
  let lo = 0;
  let hi = pts.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (pts[mid].d < distance || (skipEqual && pts[mid].d === distance)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function atDistance(a, b, distance) {
  if (distance <= a.d) return a;
  if (distance >= b.d) return b;
  const t = (distance - a.d) / (b.d - a.d);
  const lon = a.lon + longitudeDelta(b.lon, a.lon) * t;
  return { lat: a.lat + (b.lat - a.lat) * t, lon: longitudeDelta(lon, 0) };
}

export function pointAt(route, distanceM) {
  const segment = segmentAt(route, distanceM);
  return segment ? pointOnSegment(segment, distanceM) : null;
}

function pointOnSegment(pts, distanceM) {
  if (pts.length === 1) {
    const { lat, lon } = pts[0];
    return { lat, lon, bearingDeg: 0 };
  }
  const first = pts[0];
  const last = pts.at(-1);
  const distance = clamp(distanceM, first.d, last.d);
  const atFinish = distance === last.d;
  const i = clamp(distanceIndex(pts, distance, !atFinish), 1, pts.length - 1);
  const a = pts[i - 1];
  const b = pts[i];
  const point = distanceM < first.d ? first : atFinish ? last : atDistance(a, b, distance);
  const { lat, lon } = point;
  const east = longitudeDelta(b.lon, a.lon) * lonMeters((a.lat + b.lat) / 2);
  const north = (b.lat - a.lat) * METERS_PER_DEGREE;
  const bearingDeg = a.d === b.d ? 0 : (Math.atan2(east, north) / RAD + 360) % 360;
  return { lat, lon, bearingDeg };
}

function viewport(view, w, h) {
  const xScale = lonMeters(view.lat) / view.mpp;
  const yScale = METERS_PER_DEGREE / view.mpp;
  const x = lon => w / 2 + (lon - view.lon) * xScale;
  const y = lat => h / 2 - (lat - view.lat) * yScale;
  return {
    x, y, xScale, yScale, routeLon: lon => routeLongitude(view, lon),
    point: ({ lat, lon }) => ({ x: x(routeLongitude(view, lon)), y: y(lat) }),
    bounds: pad => [
      view.lat - (h / 2 + pad) / yScale,
      view.lon - (w / 2 + pad) / xScale,
      view.lat + (h / 2 + pad) / yScale,
      view.lon + (w / 2 + pad) / xScale,
    ],
    onScreen: (x, y, pad = 0) => x >= -pad && x <= w + pad && y >= -pad && y <= h + pad,
  };
}

function circle(ctx, x, y, r) {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, 2 * Math.PI);
}

function stroke(ctx, color, width, alpha = 1) {
  ctx.strokeStyle = css(color, alpha);
  ctx.lineWidth = width;
  ctx.stroke();
}

function fill(ctx, color, alpha = 1) {
  ctx.fillStyle = css(color, alpha);
  ctx.fill();
}

function font(ctx, size, weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

function label(ctx, text, x, y, color, outline) {
  if (outline) {
    ctx.strokeStyle = css(outline, 0.94);
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = css(color);
  ctx.fillText(text, x, y);
}

function drawGround(ctx, w, h, view, screen, theme, map, options) {
  const gradient = ctx.createLinearGradient(0, 0, w * 0.25, h);
  gradient.addColorStop(0, css(map ? theme.osm.land : theme.map_bg));
  gradient.addColorStop(1, css(theme.map_bg2));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  if (options.grid === false) return;

  const minimum = Math.max(w, h) * view.mpp / 9;
  const step = gridSteps.find(value => value >= minimum) ?? 50_000 * Math.ceil(minimum / 50_000);
  const dx = step / view.mpp;
  const dy = dx;
  const southWest = unproject(view, w, h, 0, h);
  const northEast = unproject(view, w, h, w, 0);
  const lonStep = step / lonMeters(view.lat);
  const latStep = step / METERS_PER_DEGREE;
  const x0 = screen.x(Math.ceil(southWest.lon / lonStep) * lonStep);
  const y0 = screen.y(Math.floor(northEast.lat / latStep) * latStep);

  ctx.beginPath();
  for (let x = x0; x <= w; x += dx) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = y0; y <= h; y += dy) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  stroke(ctx, theme.grid, Math.max(0.7, 1 / (options.dpr || 1)), map ? 0.56 : 0.9);
  ctx.beginPath();
  for (let y = y0; y <= h; y += dy) {
    for (let x = x0; x <= w; x += dx) circle(ctx, x, y, 1.7);
  }
  fill(ctx, theme.grid_dot, map ? 0.56 : 0.9);
}

function shape(p) {
  let info = geometry.get(p);
  if (info) return info;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  let area = 0;
  for (let i = 0; i < p.length; i += 2) {
    const lat = p[i];
    const lon = p[i + 1];
    south = Math.min(south, lat);
    west = Math.min(west, lon);
    north = Math.max(north, lat);
    east = Math.max(east, lon);
    if (i) area += (p[i - 1] - p[1]) * (lat - p[0]) - (lon - p[1]) * (p[i - 2] - p[0]);
  }
  info = { south, west, north, east, reverse: area < 0 };
  geometry.set(p, info);
  return info;
}

function overlaps({ south, west, north, east }, [s, w, n, e]) {
  return south <= n && north >= s && west <= e && east >= w;
}

function visibleGeometry(items, box, screen, minSize = 0) {
  if (!items) return [];
  return items.filter(p => {
    if (p.length < 4 || p.length % 2 !== 0) return false;
    const bounds = shape(p);
    return overlaps(bounds, box) && Math.max(
      (bounds.east - bounds.west) * screen.xScale,
      (bounds.north - bounds.south) * screen.yScale,
    ) >= minSize;
  });
}

function traceGeometry(ctx, items, screen, closed = false, dx = 0, dy = 0, holes = null) {
  ctx.beginPath();
  for (const p of items) traceRing(ctx, p, screen, closed, dx, dy, false);
  // 구멍 고리(섬, 공원 안 호수)는 면과 반대 방향으로 그려 한 번의 채우기(nonzero)에서 뚫린다.
  // 다른 면이 그 자리를 덮고 있으면 그 면은 그대로 채워진다(evenodd처럼 겹친 면이 지워지지 않는다).
  for (const p of holes ?? []) traceRing(ctx, p, screen, true, dx, dy, true);
}

// z14 칸 테두리 위의 변인가(묶음 지도 map.clip === 14). 제작 도구가 물·공원을 칸 테두리에 딱 맞게 잘라 두었다.
const TILE_N = 2 ** 14;
const tileX = lon => (lon + 180) / 360 * TILE_N;
const tileY = lat => {
  const r = lat * RAD;
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * TILE_N;
};
const onGrid = v => Math.abs(v - Math.round(v)) < 4e-4;
export function onTileEdge(lat1, lon1, lat2, lon2) {
  return (lat1 === lat2 && onGrid(tileY(lat1))) || (lon1 === lon2 && onGrid(tileX(lon1)));
}

// 면의 테두리 선. 칸 테두리에서 잘린 변은 건너뛴다(직선 이음매가 보이지 않게).
function traceEdges(ctx, items, screen, clip) {
  ctx.beginPath();
  for (const p of items) {
    let pen = false;
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = screen.x(p[i + 1]);
      const y = screen.y(p[i]);
      const cut = i >= 2 && clip && onTileEdge(p[i - 2], p[i - 1], p[i], p[i + 1]);
      if (!pen || cut) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      pen = true;
    }
  }
}

function traceRing(ctx, p, screen, closed, dx, dy, hole) {
  // Keep polygon winding consistent so overlapping areas can be filled in one operation.
  const reverse = closed && (hole ? !shape(p).reverse : shape(p).reverse);
  const first = reverse ? p.length - 2 : 0;
  const end = reverse ? -2 : p.length;
  const step = reverse ? -2 : 2;
  ctx.moveTo(screen.x(p[first + 1]) + dx, screen.y(p[first]) + dy);
  for (let i = first + step; i !== end; i += step) {
    ctx.lineTo(screen.x(p[i + 1]) + dx, screen.y(p[i]) + dy);
  }
  if (closed) ctx.closePath();
}

// 시안 그리기(mapstyle.js)가 쓰는 도우미. 층을 고르는 방법은 drawOsm과 같게 둔다.
const STYLE_GEO = { visible: visibleGeometry, trace: traceGeometry, edges: traceEdges, clamp };

function drawOsm(ctx, map, screen, mpp, ui, colors) {
  const layers = map.layers;
  const waterWidth = clamp(12 / mpp, 1.6, 26);
  const box = screen.bounds(Math.max(18, waterWidth / 2 + 2));
  const area = (kind, edge) => {
    const items = visibleGeometry(layers[kind], box, screen);
    if (!items.length) return;
    const holes = visibleGeometry(map.holes?.[kind], box, screen);
    traceGeometry(ctx, items, screen, true, 0, 0, holes);
    fill(ctx, colors[kind]);
    if (map.clip === 14) traceEdges(ctx, [...items, ...holes], screen, true);
    else if (holes.length) traceGeometry(ctx, [...items, ...holes], screen, true);
    stroke(ctx, colors[edge], Math.max(1, ui * 3), 0.8);
  };
  area('park', 'park_edge');
  area('water', 'water_edge');
  const streams = visibleGeometry(layers.waterway, box, screen);
  if (streams.length) {
    traceGeometry(ctx, streams, screen);
    stroke(ctx, colors.water_edge, waterWidth + 1.5, 0.7);
    stroke(ctx, colors.water, waterWidth);
  }

  if (mpp <= 3) {
    const buildings = visibleGeometry(layers.building, box, screen, 1.5);
    if (buildings.length) {
      const lift = Math.max(0.8, ui * 2.5);
      traceGeometry(ctx, buildings, screen, true, lift, lift * 1.2);
      fill(ctx, colors.building_shadow, 0.55);
      traceGeometry(ctx, buildings, screen, true);
      fill(ctx, colors.building);
      traceGeometry(ctx, buildings, screen, true, -lift * 0.32, -lift * 0.4);
      fill(ctx, colors.building_top, 0.7);
    }
  }

  for (const [kind, meters, minimum, maxMpp] of [
    ['path', 4, 1.3, 3], ['road_minor', 9, 1.8, 8], ['road_major', 18, 2.3, Infinity],
  ]) {
    if (mpp > maxMpp) continue;
    const items = visibleGeometry(layers[kind], box, screen);
    if (!items.length) continue;
    const width = clamp(meters / mpp, minimum, meters * 1.6);
    traceGeometry(ctx, items, screen);
    stroke(ctx, colors.road_casing, width + Math.max(1.2, ui * 3), 0.82);
    stroke(ctx, colors[kind], width, kind === 'path' ? 0.78 : 0.96);
  }
}

function clipLine(x0, y0, x1, y1, w, h) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let start = 0;
  let end = 1;
  for (const [step, room] of [[-dx, x0], [dx, w - x0], [-dy, y0], [dy, h - y0]]) {
    if (!step) {
      if (room < 0) return null;
      continue;
    }
    const t = room / step;
    if (step < 0) start = Math.max(start, t);
    else end = Math.min(end, t);
    if (start >= end) return null;
  }
  return [x0 + dx * start, y0 + dy * start, x0 + dx * end, y0 + dy * end];
}

function pixelAt(run, distance) {
  for (let i = 1; i < run.length; i += 1) {
    const b = run[i];
    if (b.d < distance) continue;
    const a = run[i - 1];
    const t = (distance - a.d) / (b.d - a.d);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  return run.at(-1);
}

function roadLabelAnchor(p, screen, w, h, span) {
  let longest = [];
  let longestLength = 0;
  let run = [];
  let x = screen.x(p[1]);
  let y = screen.y(p[0]);
  for (let i = 2; i < p.length; i += 2) {
    const nextX = screen.x(p[i + 1]);
    const nextY = screen.y(p[i]);
    const segment = clipLine(x, y, nextX, nextY, w, h);
    x = nextX;
    y = nextY;
    if (!segment) {
      run = [];
      continue;
    }
    const [x0, y0, x1, y1] = segment;
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (length === 0) continue;
    const previous = run.at(-1);
    if (!previous || Math.hypot(previous.x - x0, previous.y - y0) > 0.01) {
      run = [{ x: x0, y: y0, d: 0 }];
    }
    const d = run.at(-1).d + length;
    run.push({ x: x1, y: y1, d });
    if (d > longestLength) {
      longest = run;
      longestLength = d;
    }
  }
  if (longestLength < span) return null;
  const middle = longestLength / 2;
  const a = pixelAt(longest, middle - span / 2);
  const b = pixelAt(longest, middle + span / 2);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < span * 0.88) return null;
  const angle = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
  return { ...pixelAt(longest, middle), angle };
}

// 곳 이름의 크기 차례와 보이기 시작하는 축척(m/px). 예전 지도(Overpass)의 kind도 같은 이름(OSM place=*)이다.
const PLACE_RANK = { city: 0, town: 1, borough: 1, suburb: 2, village: 2, quarter: 3, neighbourhood: 4, hamlet: 4, isolated_dwelling: 5 };
const PLACE_MAX_MPP = { city: 18, town: 18, borough: 18, suburb: 7, village: 7, quarter: 3, neighbourhood: 1.8, hamlet: 1.8, isolated_dwelling: 1.2 };
const MAX_PLACE_LABELS = 8;

function drawNames(ctx, names, screen, w, h, mpp, ui, theme) {
  const occupied = [];
  function keep(x, y, width, height, angle = 0, inset = 4) {
    const dx = (Math.abs(width * Math.cos(angle)) + Math.abs(height * Math.sin(angle))) / 2 + 3;
    const dy = (Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle))) / 2 + 3;
    const box = { west: x - dx, north: y + dy, east: x + dx, south: y - dy };
    if (box.west < inset || box.east > w - inset || box.south < inset || box.north > h - inset
        || occupied.some(other => overlaps(box, [other.south, other.west, other.north, other.east]))) {
      return false;
    }
    occupied.push(box);
    return true;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (mpp <= 2.5) {
    const roadSize = Math.max(10, Math.round(ui * 21));
    const box = screen.bounds(0);
    const labeled = new Set();
    font(ctx, roadSize, 600);
    for (const { name, p } of names.roads ?? []) {
      if (!name || labeled.has(name) || !p || p.length < 4 || !overlaps(shape(p), box)) continue;
      const width = ctx.measureText(name).width;
      const anchor = roadLabelAnchor(p, screen, w, h, width + 10);
      if (!anchor) continue;
      const offset = roadSize * 0.62;
      const x = anchor.x + Math.sin(anchor.angle) * offset;
      const y = anchor.y - Math.cos(anchor.angle) * offset;
      if (!keep(x, y, width, roadSize, anchor.angle)) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(anchor.angle);
      label(ctx, name, 0, 0, theme.osm.credit, theme.map_bg2);
      ctx.restore();
      labeled.add(name);
    }
  }
  if (mpp <= 18) {
    const placeSize = Math.max(12, Math.round(ui * 24));
    const placeInset = Math.max(16, Math.round(Math.min(w, h) * 0.06));
    font(ctx, placeSize, 800);
    // 곳 이름은 큰 곳부터, 작은 동네 이름은 가까이 볼 때만(2026-11-29: 묶음 지도에 동 이름이 많아 인증 그림이 이름으로 덮였다)
    const places = (names.places ?? []).filter(place => mpp <= (PLACE_MAX_MPP[place.kind] ?? 18))
      .sort((a, b) => (PLACE_RANK[a.kind] ?? 3) - (PLACE_RANK[b.kind] ?? 3));
    let shown = 0;
    for (const place of places) {
      if (shown >= MAX_PLACE_LABELS) break;
      const { x, y } = screen.point(place);
      if (place.name && screen.onScreen(x, y) && keep(x, y, ctx.measureText(place.name).width, placeSize, 0, placeInset)) {
        label(ctx, place.name, x, y, theme.text, theme.map_bg2);
        shown++;
      }
    }
  }
}

function traceRoute(ctx, pts, screen, from, to, pad) {
  if (from >= to) return false;
  const first = Math.max(1, distanceIndex(pts, from));
  const last = Math.min(pts.length - 1, distanceIndex(pts, to));
  const [south, west, north, east] = screen.bounds(pad);
  let connected = false;
  let traced = false;
  for (let i = first; i <= last && pts[i - 1].d < to; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.d === b.d) {
      if (a.lat !== b.lat || a.lon !== b.lon) connected = false;
      continue;
    }
    const start = atDistance(a, b, from);
    const end = atDistance(a, b, to);
    const startLon = screen.routeLon(start.lon);
    const endLon = screen.routeLon(end.lon);
    if (Math.min(start.lat, end.lat) > north || Math.max(start.lat, end.lat) < south
      || Math.min(startLon, endLon) > east || Math.max(startLon, endLon) < west) {
      connected = false;
      continue;
    }
    if (!connected) ctx.moveTo(screen.x(startLon), screen.y(start.lat));
    ctx.lineTo(screen.x(endLon), screen.y(end.lat));
    connected = true;
    traced = true;
  }
  return traced;
}

function drawFade(ctx, screen, styles, dashLength, segment, from, to, fadeFrom, fadeTo, rising) {
  if (from >= to) return;
  const alphaAt = distance => (rising ? distance - fadeFrom : fadeTo - distance) / (fadeTo - fadeFrom);
  let dashOffset = 0;
  for (let i = Math.max(1, distanceIndex(segment, from)); i < segment.length && segment[i - 1].d < to; i++) {
    const a = segment[i - 1];
    const b = segment[i];
    if (a.d === b.d) continue;
    const start = atDistance(a, b, from);
    const end = atDistance(a, b, to);
    const p = screen.point(start);
    const q = screen.point(end);
    const pixelLength = Math.hypot(q.x - p.x, q.y - p.y);
    if (!pixelLength) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    if (dashLength) {
      ctx.lineDashOffset = -dashOffset;
      dashOffset = (dashOffset + pixelLength) % dashLength;
    }
    for (const [color, width, opacity = 1] of styles) {
      const gradient = ctx.createLinearGradient(p.x, p.y, q.x, q.y);
      gradient.addColorStop(0, css(color, opacity * alphaAt(Math.max(a.d, from))));
      gradient.addColorStop(1, css(color, opacity * alphaAt(Math.min(b.d, to))));
      ctx.strokeStyle = gradient;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  if (dashLength) ctx.lineDashOffset = 0;
}

function drawRoutePass(ctx, route, segments, screen, progress, pad, completed, styles, dashLength = 0) {
  let traced = false;
  const fades = [];
  ctx.beginPath();
  for (const [i, segment] of segments.entries()) {
    const start = segment[0].d;
    const end = segment.at(-1).d;
    const from = completed ? start : Math.max(start, progress);
    const to = completed ? Math.min(end, progress) : end;
    if (from >= to) continue;
    const fade = route.segmentFades?.[i];
    const startFade = fade?.startFadeM ?? (i === 0 && route.startHidden ? route.startFadeM : 0);
    const endFade = fade?.endFadeM ?? (i === segments.length - 1 && route.endHidden ? route.endFadeM : 0);
    const risingEnd = start + (startFade || 0);
    const fallingStart = end - (endFade || 0);
    traced = traceRoute(ctx, segment, screen, Math.max(from, risingEnd), Math.min(to, fallingStart), pad) || traced;
    if (from < risingEnd) fades.push([segment, from, Math.min(to, risingEnd), start, risingEnd, true]);
    if (to > fallingStart) fades.push([segment, Math.max(from, fallingStart), to, fallingStart, end, false]);
  }
  if (traced) {
    for (const [color, width, opacity] of styles) stroke(ctx, color, width, opacity);
  }
  for (const fade of fades) drawFade(ctx, screen, styles, dashLength, ...fade);
}

/** 위치가 끊겼다 이어진 추정 구간은 실선 대신 점선으로 보인다(끊긴 곳에는 실선을 긋지 않는다) */
function drawEstimated(ctx, route, screen, theme, ui, progress) {
  const pts = route?.pts;
  if (!pts?.length || !pts.some(point => point.est)) return;   // 추정 구간이 없으면 아무것도 그리지 않는다
  ctx.save();
  ctx.setLineDash([Math.max(3, 6 * ui), Math.max(4, 8 * ui)]);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.6, 2.4 * ui);
  ctx.strokeStyle = theme.route_core;
  ctx.globalAlpha = 0.85;
  for (let i = 1; i < pts.length; i++) {
    if (!pts[i].est || pts[i].d > progress) continue;
    const a = screen.point(pts[i - 1]);
    const b = screen.point(pts[i]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawProgress(ctx, route, segments, screen, progress, theme, ui, reveal) {
  const core = Math.max(4, 9 * ui);
  if (!reveal && progress < segments.at(-1).at(-1).d) {
    const dash = Math.max(5, 16 * ui);
    const gap = Math.max(4, 11 * ui);
    ctx.setLineDash([dash, gap]);
    drawRoutePass(ctx, route, segments, screen, progress, core, false, [
      [theme.route_future, Math.max(2, 6 * ui), theme.route_future_alpha],
    ], dash + gap);
    ctx.setLineDash([]);
  }
  drawRoutePass(ctx, route, segments, screen, progress, core * 2, true, [
    [theme.route_glow, core * 3.4, 0.13],
    [theme.route_glow, core * 2.15, 0.31],
    [theme.route_done, core],
    [theme.route_core, Math.max(1.2, core * 0.3), 0.92],
  ]);
}

export function kilometerMarks(route, { progressM = Infinity, showNumbers = false, reveal = false } = {}) {
  if (route?.hideAll || route?.allHidden) return [];
  const segments = routeSegments(route);
  const totalM = route?.totalM ?? segments.at(-1)?.at(-1)?.d ?? 0;
  const marks = [];
  for (const [i, segment] of segments.entries()) {
    if (segment.length < 2) continue;
    const first = Math.max(1, Math.ceil(segment[0].d / 1000));
    const end = segment.at(-1).d;
    const nextStart = segments[i + 1]?.[0].d ?? Infinity;
    for (let km = first; km * 1000 <= end && km * 1000 < Math.min(totalM, nextStart); km++) {
      const passed = progressM >= km * 1000;
      if (reveal && !passed) break;
      marks.push({ km, point: pointOnSegment(segment, km * 1000), passed, numbered: showNumbers && passed });
    }
  }
  return marks;
}

function drawKilometers(ctx, marks, screen, theme, ui) {
  const radius = 3.5;
  const textOffset = Math.max(10, 24 * ui);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  font(ctx, Math.max(10, Math.round(23 * ui)), 900);
  for (const { km, point, passed, numbered } of marks) {
    const { x, y } = screen.point(point);
    if (!screen.onScreen(x, y, radius)) continue;
    ctx.beginPath();
    circle(ctx, x, y, radius);
    fill(ctx, passed ? theme.km_line : theme.km_dim_line);
    stroke(ctx, theme.km_fill, 1);
    if (numbered) {
      const direction = point.bearingDeg * RAD;
      label(ctx, String(km), x + Math.cos(direction) * textOffset, y + Math.sin(direction) * textOffset,
        theme.km_text, theme.map_bg2);
    }
  }
}


function drawFlag(ctx, { x, y }, theme, ui, finish, side) {
  const color = finish ? theme.finish : theme.start;
  const top = y - 54 * ui;
  const width = 38 * ui;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, top);
  stroke(ctx, theme.pole, Math.max(1.5, 4 * ui));
  if (finish) {
    const left = side > 0 ? x : x - width;
    const rowHeight = 26 * ui / 3;
    const columnWidth = width / 4;
    ctx.fillStyle = 'rgb(255, 255, 255)';
    ctx.fillRect(left, top, width, 3 * rowHeight);
    ctx.fillStyle = 'rgb(24, 24, 32)';
    for (let row = 0; row < 3; row += 1) {
      for (let col = 1 - row % 2; col < 4; col += 2) {
        ctx.fillRect(left + col * columnWidth, top + row * rowHeight, columnWidth, rowHeight);
      }
    }
    ctx.strokeStyle = css(color);
    ctx.lineWidth = Math.max(1, 2.5 * ui);
    ctx.strokeRect(left, top, width, 3 * rowHeight);
  } else {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x + side * 40 * ui, top + 11 * ui);
    ctx.lineTo(x, top + 24 * ui);
    ctx.closePath();
    fill(ctx, color);
    stroke(ctx, theme.pole, Math.max(0.8, 1.8 * ui));
  }
  ctx.beginPath();
  circle(ctx, x, y, Math.max(2.5, 6 * ui));
  fill(ctx, color);
  stroke(ctx, theme.pole, Math.max(1, 2 * ui));
}

function drawEndpoints(ctx, route, segments, screen, theme, ui, w, reveal) {
  const first = segments[0][0];
  const last = segments.at(-1).at(-1);
  const start = screen.point(first);
  const finish = screen.point(last);
  const reach = 54 * ui;
  const together = first !== last && !route.startHidden && !route.endHidden
    && Math.hypot(start.x - finish.x, start.y - finish.y) < 32 * ui;
  const finishSide = finish.x > w - reach ? -1 : 1;
  const startSide = together ? -finishSide : (start.x > w - reach ? -1 : 1);
  if (!route.startHidden && screen.onScreen(start.x, start.y, reach)) {
    drawFlag(ctx, start, theme, ui, false, startSide);
  }
  if (!route.endHidden && !reveal && first !== last && screen.onScreen(finish.x, finish.y, reach)) {
    drawFlag(ctx, finish, theme, ui, true, finishSide);
  }
}

function drawRunner(ctx, route, screen, view, progress, character, theme, ui) {
  const segment = segmentAt(route, progress);
  const start = segment[0].d;
  progress = clamp(progress, start, segment.at(-1).d);
  const point = pointOnSegment(segment, progress);
  const { x, y } = screen.point(point);
  const { flip, bob = 0 } = character;
  // 움직임 컷(img.frames)이 있으면 phase로 컷을 고르고 위아래로 튀기지 않는다(컷 그림에 튀어 오름이 들어 있다)
  const cut = character.img?.frames?.length ? frameAt(character.img, character.phase ?? 0) : null;
  const img = cut ?? character.img;
  const height = character.heightPx > 0 ? character.heightPx : 128 * ui;
  const imageWidth = img?.naturalWidth ?? img?.videoWidth ?? img?.width;
  const imageHeight = img?.naturalHeight ?? img?.videoHeight ?? img?.height;
  const width = imageWidth > 0 && imageHeight > 0 ? height * imageWidth / imageHeight : 0;
  if (!screen.onScreen(x, y, Math.max(height + 8, width / 2))) return;

  const spacing = Math.max(3, 7 * ui);
  let prior = { x, y };
  for (let i = 1; i <= 9; i += 1) {
    const d = progress - i * spacing * view.mpp;
    if (d < start) break;
    const dot = screen.point(pointOnSegment(segment, d));
    if (Math.hypot(dot.x - prior.x, dot.y - prior.y) > spacing * 2) break;
    prior = dot;
    if (!screen.onScreen(dot.x, dot.y, 4)) continue;
    const intensity = 1 - i / 10;
    ctx.beginPath();
    circle(ctx, dot.x, dot.y, Math.max(1, 7 * ui * intensity));
    fill(ctx, theme.trail, intensity * 0.76);
  }

  const rx = Math.max(8 * ui, Math.min(height * 0.23, 36 * ui));
  ctx.beginPath();
  ctx.ellipse(x, y, rx, rx * 0.35, 0, 0, Math.PI * 2);
  fill(ctx, theme.frame_outer, 0.46);
  stroke(ctx, theme.player_ring, 10 * ui, 0.19);
  stroke(ctx, theme.player_ring, Math.max(1.4, 3 * ui), 0.95);

  if (width > 0 && img.complete !== false) {
    // 컷이 없는 한 장 그림: 캐릭터 방 runFrames와 같은 곡선(run-motion.js, 디딤에 살짝 내려앉고 차고 떠오름 + 작은 앞뒤 기울기)으로 움직인다(2026-11-26)
    const beat = character.phase ?? bob;   // phase = 두 걸음 주기(컷 고르기와 같은 박자). 0이면 멈춤(재생 전·움직임 줄이기)
    const pose = cut || !beat ? null : runPose(beat);
    const lift = pose ? pose.lift * RUN_AMP * height : 0;
    ctx.save();
    ctx.translate(x, y - lift);
    if (flip) ctx.scale(-1, 1);
    if (pose) ctx.rotate(pose.tilt * RAD);
    ctx.drawImage(img, -width / 2, -height, width, height);
    ctx.restore();
  }

  const anchor = Math.max(3.5, 5 * ui);
  ctx.beginPath();
  ctx.ellipse(x, y, anchor, anchor, 0, 0, Math.PI * 2);
  fill(ctx, theme.player_ring);
  stroke(ctx, theme.km_fill, Math.max(1.2, 2 * ui));

  const angle = point.bearingDeg * RAD;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const base = rx + 8 * ui;
  const tip = base + 15 * ui;
  const side = 7 * ui;
  ctx.beginPath();
  ctx.moveTo(x + dx * tip, y + dy * tip);
  ctx.lineTo(x + dx * base - dy * side, y + dy * base + dx * side);
  ctx.lineTo(x + dx * base + dy * side, y + dy * base - dx * side);
  ctx.closePath();
  fill(ctx, theme.player_ring);
  stroke(ctx, theme.map_bg2, Math.max(0.8, 1.5 * ui), 0.8);
}

function drawCompass(ctx, w, theme, ui) {
  const r = 40 * ui;
  const x = w - r - 25 * ui;
  const y = r + 42 * ui;
  ctx.beginPath();
  circle(ctx, x, y, r);
  fill(ctx, theme.compass_fill);
  stroke(ctx, theme.compass_ring, Math.max(1.3, 3.5 * ui));

  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const angle = i * Math.PI / 4;
    const dx = Math.sin(angle);
    const dy = Math.cos(angle);
    const inner = r - (i % 2 === 0 ? 12 : 8) * ui;
    const outer = r - 4 * ui;
    ctx.moveTo(x + dx * inner, y - dy * inner);
    ctx.lineTo(x + dx * outer, y - dy * outer);
  }
  stroke(ctx, theme.compass_ring, Math.max(0.7, 2 * ui), 0.85);
  for (const [direction, color] of [[-1, theme.needle_n], [1, theme.needle_s]]) {
    ctx.beginPath();
    ctx.moveTo(x, y + direction * (r - 11 * ui));
    ctx.lineTo(x - 9.5 * ui, y);
    ctx.lineTo(x + 9.5 * ui, y);
    ctx.closePath();
    fill(ctx, color);
  }
  ctx.beginPath();
  circle(ctx, x, y, 3.4 * ui);
  fill(ctx, theme.compass_ring);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  font(ctx, Math.max(10, Math.round(23 * ui)), 900);
  label(ctx, 'N', x, y - r - 3 * ui, theme.needle_n, theme.map_bg2);
}

function drawScaleBar(ctx, w, h, mpp, theme, ui) {
  const target = w * 0.22 * mpp * 1.15;
  const length = scaleSteps.findLast(value => value <= target) ?? scaleSteps[0];
  const px = length / mpp;
  const x = 32 * ui;
  const y = h - Math.max(24, 45 * ui);
  const size = Math.max(10, Math.round(22 * ui));
  const pad = Math.max(4, 9 * ui);
  if (px + x + pad > w || y - size - pad < 0) return;

  const barHeight = Math.max(3, 9 * ui);
  const text = length >= 1000 ? `${length / 1000} km` : `${length} m`;
  font(ctx, size, 800);
  const boxWidth = Math.max(px, ctx.measureText(text).width) + pad * 2;
  ctx.beginPath();
  ctx.roundRect(x - pad, y - size - pad - 2, boxWidth, size + pad * 2 + barHeight + 2, 9 * ui);
  fill(ctx, theme.compass_fill);
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = css(i % 2 === 0 ? theme.scale_fill : theme.scale_alt);
    ctx.fillRect(x + px * i / 4, y, px / 4, barHeight);
  }
  ctx.strokeStyle = css(theme.scale_fill);
  ctx.lineWidth = Math.max(0.8, 1.5 * ui);
  ctx.strokeRect(x, y, px, barHeight);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  label(ctx, text, x, y - Math.max(2, 4 * ui), theme.scale_fill);
}

function drawFrame(ctx, w, h, radius, width, theme) {
  for (const [inset, lineWidth, color] of [
    [width / 2, width, theme.frame_outer],
    [width * 0.87, width * 0.46, theme.frame],
    [width * 1.38, width * 0.32, theme.frame_inner],
  ]) {
    if (w <= inset * 2 || h <= inset * 2) break;
    ctx.beginPath();
    ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, Math.max(0, radius - inset));
    stroke(ctx, color, lineWidth);
  }
}

export function drawScene(ctx, { w, h, view, map, theme = 'game', route, progressM, runnerDistanceM, character, options = {} }) {
  if (w <= 0 || h <= 0 || !Number.isFinite(view?.mpp) || view.mpp <= 0) return;
  if (view.gridOnly || route?.hideAll || route?.allHidden) map = null;
  const baseColors = typeof theme === 'string' ? (themes[theme] ?? themes.game) : (theme ?? themes.game);
  // 지도 그림 방식(mapstyle.js). 기본 flat이면 지금과 같은 색·같은 그리기 길을 탄다.
  // 넘겨받은 값 → 테마에 붙은 방식(상점 "미니어처 마을" 테마) → 개발용 스위치 순서로 정한다.
  const mapStyle = resolveMapStyle(options.mapStyle ?? baseColors.mapStyle);
  const styled = mapStyle !== 'flat';
  const colors = styled ? styledTheme(baseColors, mapStyle) : baseColors;
  const ui = options.ui ?? clamp(Math.min(w, h) / 960, 0.42, 1.5);
  const frame = options.frame !== false;
  const radius = clamp(options.frameRadius ?? (frame ? colors.radius * ui : 0), 0, Math.min(w, h) / 2);
  const screen = viewport(view, w, h);

  ctx.save();
  try {
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, radius);
    ctx.clip();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    const mapOpacity = clamp(options.mapOpacity ?? 1, 0, 1);
    // options.background === 'skip': 배경(땅·지도·지명)은 그리는 쪽이 미리 그려 둔 그림을 깔았다(배경 한 번만 그리기, 인증 품질 2차)
    const skipBackground = options.background === 'skip';
    if (!skipBackground && (!map || mapOpacity < 1)) {
      if (styled) drawStyledGround(ctx, w, h, screen, colors, ui);
      else drawGround(ctx, w, h, view, screen, colors, null, options);
    }
    if (!skipBackground && map && mapOpacity > 0) {
      ctx.save();
      try {
        ctx.globalAlpha *= mapOpacity;
        if (styled) {
          drawStyledGround(ctx, w, h, screen, colors, ui);
          drawStyledOsm(ctx, map, screen, view.mpp, ui, colors, STYLE_GEO);
          drawStyledVignette(ctx, w, h, colors);
        } else {
          drawGround(ctx, w, h, view, screen, colors, map, options);
          drawOsm(ctx, map, screen, view.mpp, ui, colors.osm);
        }
        if (options.names !== false && map.names) drawNames(ctx, map.names, screen, w, h, view.mpp, ui, colors);
      } finally {
        ctx.restore();
      }
    }


    const segments = routeSegments(route);
    if (route?.hideAll || route?.allHidden) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      font(ctx, Math.max(13, Math.round(28 * ui)), 800);
      label(ctx, '길 숨김', w / 2, h / 2, colors.text, colors.map_bg2);
    } else if (segments.length) {
      const end = segments.at(-1).at(-1).d;
      const progress = progressM ?? end;
      const reveal = options.reveal === true;
      if (styled && character) {
        const spot = pointAt(route, runnerDistanceM ?? progress);
        if (spot) { const { x, y } = screen.point(spot); drawRunnerSpot(ctx, x, y, ui, colors); }
      }
      drawProgress(ctx, route, segments, screen, progress, colors, ui, reveal);
      drawEstimated(ctx, route, screen, colors, ui, progress);
      if (options.km !== false) {
        const marks = kilometerMarks(route, { progressM: progress, showNumbers: options.showKmNumbers, reveal });
        drawKilometers(ctx, marks, screen, colors, ui);
      }
      drawEndpoints(ctx, route, segments, screen, colors, ui, w, reveal);
      if (character) drawRunner(ctx, route, screen, view, runnerDistanceM ?? progress, character, colors, ui);
    }

    if (options.compass !== false) drawCompass(ctx, w, colors, ui);
    if (options.scaleBar !== false) drawScaleBar(ctx, w, h, view.mpp, colors, ui);
    if (map && mapOpacity > 0 && options.credit !== false) {
      const inset = Math.max(8, 17 * ui);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      font(ctx, Math.max(9, Math.round(17 * ui)), 500);
      label(ctx, creditOf(map), w - inset, h - inset, colors.osm.credit, colors.map_bg2);
    }
    if (frame) drawFrame(ctx, w, h, radius, Math.max(2, colors.frame_px * ui), colors);
  } finally {
    ctx.restore();
  }
}
