// 벡터 타일(OpenMapTiles 꼴) → 러니 압축 꼴(app/run/lib/osmcompact.js의 toCompact가 내는 꼴).
// 칸 하나(z14)를 풀어 칸 테두리에 맞게 자르고, 여러 칸을 z13 한 칸 묶음으로 합친다.
// 정해 둔 것(2026-11-29, briefs/개발-지도공급-1단계.md):
//  - 물·공원은 z14 칸 테두리에 딱 맞게 자른다. 잘린 변은 테두리 위에 놓이므로 앱(mapdraw.js)이 map.clip을 보고
//    그 변에는 물가·공원 테두리 선을 긋지 않는다(직선 이음매 없음). 채우기는 이웃 칸과 정확히 맞닿는다.
//  - 구멍 고리(한강의 섬, 공원 안 호수)는 map.holes[층]에 따로 담는다. 앱은 같은 층의 면과 반대 방향으로 그려 뚫는다.
//  - 건물은 자르지 않고, 가운데가 든 칸에만 넣는다(여백에 겹쳐 든 중복 없음). 곳 이름도 그 점이 든 칸에만.
//  - 길은 칸 테두리에서 잘린 조각으로 두고 억지로 잇지 않는다.
//  - 군사 구역(OpenMapTiles landuse class=military) 안의 건물·길·이름은 뺀다(국가공간정보 기본법 제35조의6 보안처리 기본값).
import { decodeTile } from './mvt.js';
import { compactRules, COMPACT_LAYERS } from '../../app/run/lib/osmcompact.js';

const { simplify, flatten, areaOf, lineLength, minBuildingM2 } = compactRules;
export const FORMAT = 1;                 // 러니 묶음 꼴 판
export const TOOL = 'runee-maptiles 1';  // 제작 도구 판
export const ATTRIBUTION = '© OpenMapTiles © OpenStreetMap contributors';
export const SECURITY_RULE = 'OpenMapTiles landuse class=military 안의 건물·길·길 이름·곳 이름을 뺌';
const WANTED = new Set(['water', 'waterway', 'park', 'landcover', 'landuse', 'building', 'transportation', 'transportation_name', 'place']);

const WATER = new Set(['lake', 'pond', 'river', 'ocean', 'dock', 'basin']);
const WATERWAY = new Set(['river', 'stream', 'canal', 'drain', 'ditch']);
const GRASS = new Set(['park', 'garden', 'grass', 'meadow', 'recreation_ground', 'village_green']);
const LANDUSE_PARK = new Set(['pitch', 'track', 'stadium', 'recreation_ground', 'grass']);
const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary']);
const MINOR = new Set(['tertiary', 'minor', 'service']);
const SKIP_PATH = new Set(['corridor', 'platform']);

export function roadLayer(props) {
  if (props.brunnel === 'tunnel') return null;   // 땅속 길은 그리지 않는다
  const c = props.class;
  if (MAJOR.has(c)) return 'road_major';
  if (MINOR.has(c)) return c === 'service' && ['driveway', 'parking_aisle'].includes(props.service) ? null : 'road_minor';
  if (c === 'track' || (c === 'path' && !SKIP_PATH.has(props.subclass))) return 'path';
  return null;
}

function areaLayer(layer, props) {
  if (layer === 'water') return WATER.has(props.class) ? 'water' : null;
  if (layer === 'landcover') return (props.class === 'grass' && GRASS.has(props.subclass)) || props.class === 'wood' ? 'park' : null;
  if (layer === 'landuse') return LANDUSE_PARK.has(props.class) ? 'park' : null;
  return null;
}

const rounded = v => Number(v.toFixed(5));

export function tileBounds(z, x, y) {
  const n = 2 ** z;
  const lat = t => Math.atan(Math.sinh(Math.PI * (1 - 2 * t / n))) * 180 / Math.PI;
  return [lat(y + 1), x / n * 360 - 180, lat(y), (x + 1) / n * 360 - 180];   // [남, 서, 북, 동]
}

function projector(z, x, y, extent) {
  const n = 2 ** z;
  return ([px, py]) => ({
    lon: (x + px / extent) / n * 360 - 180,
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + py / extent) / n))) * 180 / Math.PI,
  });
}

const signedArea = ring => {
  let s = 0;
  for (let i = 1; i < ring.length; i++) s += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
  return s / 2;
};

/** 고리들을 [바깥, 구멍...] 묶음으로. MVT에서 첫 고리는 늘 바깥이고, 바깥과 방향이 반대인 고리가 구멍이다. */
export function polygons(parts) {
  const out = [];
  let outerSign = 0;
  for (const ring of parts) {
    const a = signedArea(ring);
    if (!a) continue;
    if (!outerSign) outerSign = Math.sign(a);
    if (Math.sign(a) === outerSign || !out.length) out.push([ring]);
    else out.at(-1).push(ring);
  }
  return out;
}

function cut(a, b, axis, bound) {
  const t = (bound - a[axis]) / (b[axis] - a[axis]);
  const p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  p[axis] = bound;
  return p;
}

/** 닫힌 고리를 [0, extent] 사각형에 맞게 자른다(Sutherland–Hodgman). 잘린 변은 정확히 테두리 위에 놓인다. */
export function clipRing(ring, extent) {
  let pts = ring.slice(0, -1);
  for (const [axis, bound, low] of [[0, 0, true], [0, extent, false], [1, 0, true], [1, extent, false]]) {
    if (!pts.length) break;
    const inside = p => (low ? p[axis] >= bound : p[axis] <= bound);
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const prev = pts[(i + pts.length - 1) % pts.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cut(prev, cur, axis, bound));
        out.push(cur);
      } else if (inside(prev)) out.push(cut(prev, cur, axis, bound));
    }
    pts = out;
  }
  if (pts.length < 3) return null;
  pts.push(pts[0]);
  return Math.abs(signedArea(pts)) > 0 ? pts : null;
}

function clipSegment(a, b, extent) {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, extent - a[0]], [-dy, a[1]], [dy, extent - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  const at = t => (t === 0 ? a : t === 1 ? b : [a[0] + t * dx, a[1] + t * dy]);
  return [at(t0), at(t1)];
}

/** 선을 [0, extent] 사각형에 맞게 잘라 조각 목록으로 */
export function clipLine(line, extent) {
  const out = [];
  let cur = null;
  for (let i = 1; i < line.length; i++) {
    const seg = clipSegment(line[i - 1], line[i], extent);
    if (!seg) { cur = null; continue; }
    const [p, q] = seg;
    if (cur && cur.at(-1)[0] === p[0] && cur.at(-1)[1] === p[1]) cur.push(q);
    else { cur = [p, q]; out.push(cur); }
  }
  return out;
}

function ringToFlat(ring, project) {
  const points = ring.map(project);
  let p = flatten(simplify(points));
  if (p.length < 8) p = flatten(points);
  return p.length >= 8 ? p : null;
}

function lineToFlat(line, project) {
  const points = line.map(project);
  const p = flatten(simplify(points));
  return p.length >= 4 ? { p, points } : null;
}

const inRect = ([px, py], extent) => px >= 0 && px < extent && py >= 0 && py < extent;

function pointInRing(lat, lon, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if ((a.lat > lat) !== (b.lat > lat) && lon < (b.lon - a.lon) * (lat - a.lat) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

export function insideZones(zones, lat, lon) {
  return zones.some(({ outer, holes, box }) => lat >= box[0] && lat <= box[2] && lon >= box[1] && lon <= box[3]
    && pointInRing(lat, lon, outer) && !holes.some(h => pointInRing(lat, lon, h)));
}

function zone(rings) {
  const [outer, ...holes] = rings;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { lat, lon } of outer) {
    box[0] = Math.min(box[0], lat); box[1] = Math.min(box[1], lon);
    box[2] = Math.max(box[2], lat); box[3] = Math.max(box[3], lon);
  }
  return { outer, holes, box };
}

const boxHit = (zones, a, b) => zones.some(({ box }) => Math.max(a[0], b[0]) >= box[0] && Math.min(a[0], b[0]) <= box[2]
  && Math.max(a[1], b[1]) >= box[1] && Math.min(a[1], b[1]) <= box[3]);

/**
 * 평평한 [lat, lon, ...] 선에서 군사 구역 안을 지나는 부분을 빼고 남은 조각들(두 점 이상)을 돌려준다.
 * 단순화로 긴 직선이 된 길이 구역을 가로지를 수 있으므로, 구역 네모에 걸친 변은 약 5m 간격으로 나눠 본다.
 */
export function splitOutside(p, zones) {
  const pieces = [];
  let cur = [];
  let removed = 0;
  const visit = (lat, lon, keepVertex) => {
    if (insideZones(zones, lat, lon)) {
      removed++;
      if (cur.length >= 4) pieces.push(cur);
      cur = [];
    } else if (keepVertex || !cur.length) cur.push(rounded(lat), rounded(lon));
  };
  for (let i = 0; i < p.length; i += 2) {
    if (i >= 2 && boxHit(zones, [p[i - 2], p[i - 1]], [p[i], p[i + 1]])) {
      const dLat = p[i] - p[i - 2];
      const dLon = p[i + 1] - p[i - 1];
      const meters = Math.hypot(dLat * 111320, dLon * 111320 * Math.cos(p[i] * Math.PI / 180));
      const steps = Math.min(2000, Math.ceil(meters / 5));
      let wasInside = insideZones(zones, p[i - 2], p[i - 1]);
      for (let k = 1; k < steps; k++) {
        const lat = p[i - 2] + dLat * k / steps;
        const lon = p[i - 1] + dLon * k / steps;
        const inside = insideZones(zones, lat, lon);
        // 구역에 드나드는 자리에서만 점을 남긴다(나머지 사이 점은 버림)
        if (inside !== wasInside) visit(lat, lon, true);
        else if (inside) removed++;
        wasInside = inside;
      }
    }
    visit(p[i], p[i + 1], true);
  }
  if (cur.length >= 4) pieces.push(cur);
  return { pieces, removed };
}

const label = props => props['name:ko'] || props.name || '';

/** z14 칸 하나를 풀어 러니 압축 꼴 조각으로. 군사 구역은 빼고, 뺀 수를 센다. */
export function convertTile(buf, { z, x, y }) {
  const tile = decodeTile(buf, WANTED);
  const layers = Object.fromEntries(COMPACT_LAYERS.map(k => [k, []]));
  const holes = { water: [], park: [] };
  const roads = [];
  const places = [];
  const buildings = [];
  const zones = [];
  for (const [name, { extent, features }] of Object.entries(tile)) {
    const project = projector(z, x, y, extent);
    for (const { type, props, parts } of features) {
      if (type === 3 && name === 'landuse' && props.class === 'military') {
        for (const rings of polygons(parts)) zones.push(zone(rings.map(r => r.map(project))));
        continue;
      }
      if (type === 3 && name === 'building') {
        const outer = polygons(parts).map(([ring]) => ring);
        const first = outer[0];
        if (!first) continue;
        const c = first.slice(0, -1).reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0]).map(v => v / Math.max(1, first.length - 1));
        if (!inRect(c, extent)) continue;   // 가운데가 든 칸에만 넣는다
        for (const ring of outer) {
          const points = ring.map(project);
          if (points.length < 4) continue;
          const area = areaOf(points);
          if (area < minBuildingM2) continue;
          const p = ringToFlat(ring, project);
          if (p) buildings.push({ area, p, c: project(c) });
        }
        continue;
      }
      const kind = type === 3 ? areaLayer(name, props) : null;
      if (kind) {
        for (const [outer, ...inner] of polygons(parts)) {
          const clipped = clipRing(outer, extent);
          if (!clipped) continue;
          const p = ringToFlat(clipped, project);
          if (!p) continue;
          layers[kind].push(p);
          for (const h of inner) {
            const ch = clipRing(h, extent);
            const hp = ch && ringToFlat(ch, project);
            if (hp) holes[kind].push(hp);
          }
        }
        continue;
      }
      if (type === 2 && (name === 'waterway' || name === 'transportation' || name === 'transportation_name')) {
        const target = name === 'waterway' ? (WATERWAY.has(props.class) && props.brunnel !== 'tunnel' ? 'waterway' : null) : roadLayer(props);
        if (!target) continue;
        for (const line of parts) {
          for (const piece of clipLine(line, extent)) {
            const flat = lineToFlat(piece, project);
            if (!flat) continue;
            if (name === 'transportation_name') {
              const text = label(props);
              if (text && lineLength(flat.points) >= 40) roads.push({ name: text, p: flat.p });
            } else layers[target].push(flat.p);
          }
        }
        continue;
      }
      if (type === 1 && name === 'place') {
        const text = label(props);
        for (const [pt] of parts) {
          if (!text || !inRect(pt, extent)) continue;
          const { lat, lon } = project(pt);
          places.push({ name: text, lat: rounded(lat), lon: rounded(lon), kind: props.class });
        }
      }
    }
  }

  // 보안처리: 군사 구역 안의 건물·길·이름을 뺀다
  const removed = { building: 0, road: 0, roadName: 0, place: 0 };
  if (zones.length) {
    const keptBuildings = buildings.filter(b => !insideZones(zones, b.c.lat, b.c.lon));
    removed.building = buildings.length - keptBuildings.length;
    buildings.splice(0, buildings.length, ...keptBuildings);
    for (const kind of ['road_major', 'road_minor', 'path']) {
      const next = [];
      for (const p of layers[kind]) {
        const { pieces, removed: n } = splitOutside(p, zones);
        removed.road += n;
        next.push(...pieces);
      }
      layers[kind] = next;
    }
    const nextRoads = [];
    for (const r of roads) {
      const { pieces, removed: n } = splitOutside(r.p, zones);
      if (n) removed.roadName++;
      for (const p of pieces) nextRoads.push({ name: r.name, p });
    }
    roads.splice(0, roads.length, ...nextRoads);
    const keptPlaces = places.filter(pl => !insideZones(zones, pl.lat, pl.lon));
    removed.place = places.length - keptPlaces.length;
    places.splice(0, places.length, ...keptPlaces);
  }
  layers.building = buildings.sort((a, b) => b.area - a.area).map(b => b.p);
  return { layers, holes, names: { roads, places }, security: { zones: zones.length, removed } };
}

const flatLength = p => {
  let m = 0;
  for (let i = 2; i < p.length; i += 2) m += Math.hypot(p[i] - p[i - 2], (p[i + 1] - p[i - 1]) * Math.cos(p[i] * Math.PI / 180));
  return m;
};

/** z14 조각(최대 4개)을 z13 한 칸 묶음 파일로. meta: { data, build, area } */
export function assembleCell(z13x, z13y, parts, meta = {}) {
  const layers = Object.fromEntries(COMPACT_LAYERS.map(k => [k, []]));
  const holes = { water: [], park: [] };
  const roadsByName = new Map();
  const places = [];
  const security = { rule: SECURITY_RULE, zones: 0, removed: { building: 0, road: 0, roadName: 0, place: 0 } };
  for (const part of parts) {
    for (const k of COMPACT_LAYERS) layers[k].push(...part.layers[k]);
    for (const k of Object.keys(holes)) holes[k].push(...part.holes[k]);
    for (const r of part.names.roads) {
      if (!roadsByName.has(r.name)) roadsByName.set(r.name, []);
      roadsByName.get(r.name).push(r);
    }
    for (const pl of part.names.places) {
      // 같은 이름이 아주 가까이(약 200m 안) 또 있으면 하나만 둔다
      if (!places.some(o => o.name === pl.name && Math.abs(o.lat - pl.lat) < 0.002 && Math.abs(o.lon - pl.lon) < 0.0025)) places.push(pl);
    }
    security.zones += part.security.zones;
    for (const [k, v] of Object.entries(part.security.removed)) security.removed[k] += v;
  }
  // 길 이름은 이름마다 긴 조각 몇 개만(앱은 한 화면에 같은 이름을 한 번만 쓴다)
  const roads = [];
  for (const list of roadsByName.values()) {
    list.sort((a, b) => flatLength(b.p) - flatLength(a.p));
    roads.push(...list.slice(0, 3));
  }
  const bbox = tileBounds(13, z13x, z13y).map(rounded);
  return {
    v: 1, fmt: FORMAT, tool: TOOL, source: 'openmaptiles', detail: 'detail', clip: 14,
    tile: { z: 13, x: z13x, y: z13y }, bbox, name: meta.area ?? '',
    fetchedAt: meta.data ? new Date(`${meta.data}T00:00:00Z`).toISOString() : undefined,
    data: meta.data, build: meta.build, attribution: ATTRIBUTION,
    ...(parts.length < 4 && { partial: true }),
    layers, holes, names: { roads, places }, security,
  };
}

/** [남, 서, 북, 동] 범위에 걸치는 z13 칸 목록 */
export function cellsForBbox([s, w, n, e], z = 13) {
  const N = 2 ** z;
  const tx = lon => Math.floor((lon + 180) / 360 * N);
  const ty = lat => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * N);
  const cells = [];
  for (let x = tx(w); x <= tx(e); x++) for (let y = ty(n); y <= ty(s); y++) cells.push({ x, y });
  return cells;
}

function delta(p) {
  const out = new Array(p.length);
  let a = 0;
  let b = 0;
  for (let i = 0; i < p.length; i += 2) {
    const x = Math.round(p[i] * 1e5);
    const y = Math.round(p[i + 1] * 1e5);
    out[i] = x - a;
    out[i + 1] = y - b;
    a = x;
    b = y;
  }
  return out;
}

/** 묶음 파일로 쓸 꼴: 좌표를 1e-5도 정수 차이로(enc 'd5'). 앱의 unpackTile(app/run/lib/maptiles.js)이 되돌린다. */
export function packCell(file) {
  const pack = obj => Object.fromEntries(Object.entries(obj).map(([k, items]) => [k, items.map(delta)]));
  return { ...file, enc: 'd5', layers: pack(file.layers), holes: pack(file.holes),
    names: { roads: file.names.roads.map(r => ({ ...r, p: delta(r.p) })), places: file.names.places } };
}
