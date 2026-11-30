import { haversineM } from './geo.js';

const LAYERS = ['water', 'waterway', 'park', 'building', 'road_major', 'road_minor', 'path'];
const POLYGONS = new Set(['water', 'park', 'building']);
const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary']);
const MINOR = new Set(['tertiary', 'residential', 'unclassified', 'living_street', 'service']);
const LEISURE = new Set(['park', 'garden', 'pitch', 'track', 'stadium']);
const LANDUSE = new Set(['grass', 'forest', 'recreation_ground', 'meadow']);
const AT_LEAST_M = 0.8;
const M_PER_DEGREE = 111195;
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const encoder = new TextEncoder();

function classify(tags) {
  if (tags.highway) {
    if (tags.highway === 'service' && ['parking_aisle', 'driveway'].includes(tags.service)) return null;
    if (MAJOR.has(tags.highway)) return 'road_major';
    if (MINOR.has(tags.highway)) return 'road_minor';
    return 'path';
  }
  if (tags.natural === 'water' || tags.water) return 'water';
  if (tags.waterway) return 'waterway';
  if (LEISURE.has(tags.leisure) || LANDUSE.has(tags.landuse) || tags.natural === 'wood') return 'park';
  return tags.building ? 'building' : null;
}

const equal = (a, b) => a.lat === b.lat && a.lon === b.lon;
const rounded = (value) => Number(value.toFixed(5));

function xy(points) {
  const first = points[0];
  const scale = M_PER_DEGREE * Math.cos(first.lat * Math.PI / 180);
  return points.map(({ lat, lon }) => [(lon - first.lon) * scale, (lat - first.lat) * M_PER_DEGREE]);
}

function areaOf(points) {
  const plane = xy(points);
  let sum = 0;
  for (let i = 1; i < plane.length; i++) {
    const [x, y] = plane[i - 1];
    const [nextX, nextY] = plane[i];
    sum += x * nextY - y * nextX;
  }
  return Math.abs(sum) / 2;
}

function pointSegmentDistanceSq([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx ** 2 + dy ** 2;
  const fraction = lengthSq ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / lengthSq)) : 0;
  return (x - ax - fraction * dx) ** 2 + (y - ay - fraction * dy) ** 2;
}

function simplify(points) {
  const plane = xy(points);
  const last = points.length - 1;
  const keep = new Set([0, last]);
  const pending = [[0, last]];
  while (pending.length) {
    const [a, b] = pending.pop();
    let farthest = a;
    let max = AT_LEAST_M ** 2;
    for (let i = a + 1; i < b; i++) {
      const distance = pointSegmentDistanceSq(plane[i], plane[a], plane[b]);
      if (distance > max) {
        farthest = i;
        max = distance;
      }
    }
    if (farthest === a) continue;
    keep.add(farthest);
    pending.push([a, farthest], [farthest, b]);
  }
  return points.filter((_, i) => keep.has(i));
}

function flatten(points) {
  const flat = [];
  for (const point of points) {
    const lat = rounded(point.lat);
    const lon = rounded(point.lon);
    if (flat.at(-2) !== lat || flat.at(-1) !== lon) flat.push(lat, lon);
  }
  return flat;
}

function clean(geometry) {
  return geometry?.length && geometry.every((point) =>
    Number.isFinite(point?.lat) && Number.isFinite(point?.lon)) ? geometry : [];
}

function outerRings(members) {
  const parts = members.filter(({ role }) => role === 'outer')
    .map(({ geometry }) => clean(geometry)).filter((geometry) => geometry.length >= 2);
  const rings = [];
  while (parts.length) {
    let ring = parts.shift();
    while (!equal(ring[0], ring.at(-1))) {
      const end = ring.at(-1);
      const i = parts.findIndex((part) => equal(part[0], end) || equal(part.at(-1), end));
      if (i < 0) break;
      const [part] = parts.splice(i, 1);
      const oriented = equal(part[0], end) ? part : part.slice().reverse();
      ring = ring.concat(oriented.slice(1));
    }
    if (equal(ring[0], ring.at(-1))) rings.push(ring);
  }
  return rings;
}

function lineLength(points) {
  let m = 0;
  for (let i = 1; i < points.length && m < 40; i++) m += haversineM(points[i - 1], points[i]);
  return m;
}

// 지도 묶음 제작 도구(tools/maptiles/)가 같은 단순화·작은 건물 버리기 규칙을 쓰도록 내보낸다(2026-11-29).
export const COMPACT_LAYERS = LAYERS;
export const compactRules = { simplify, flatten, areaOf, lineLength, minBuildingM2: 30 };

export function toCompact(overpassJson, { name = '', bbox, maxBytes = 1500000 } = {}) {
  const timestamp = new Date(overpassJson.osm3s?.timestamp_osm_base ?? Date.now());
  const compact = {
    v: 1, bbox, source: 'osm', fetchedAt: timestamp.toISOString(), name,
    attribution: '© OpenStreetMap contributors',
    layers: Object.fromEntries(LAYERS.map((layer) => [layer, []])),
    names: { roads: [], places: [] },
  };
  const buildings = [];
  for (const element of overpassJson.elements ?? []) {
    const tags = element.tags ?? {};
    const label = tags['name:ko'] || tags.name;
    if (element.type === 'node' && tags.place && label && Number.isFinite(element.lat) && Number.isFinite(element.lon)) {
      compact.names.places.push({ name: label, lat: rounded(element.lat), lon: rounded(element.lon), kind: tags.place });
      continue;
    }
    const layer = classify(tags);
    if (!layer) continue;
    const polygon = POLYGONS.has(layer);
    const geometries = element.type === 'way' ? [clean(element.geometry)] :
      element.type === 'relation' && polygon ? outerRings(element.members ?? []) : [];
    for (const points of geometries) {
      if (points.length < 2 || (polygon && (points.length < 4 || !equal(points[0], points.at(-1))))) continue;
      const area = layer === 'building' ? areaOf(points) : 0;
      if (layer === 'building' && area < 30) continue;
      let p = flatten(simplify(points));
      if (polygon && p.length < 8) p = flatten(points);
      if (p.length < (polygon ? 8 : 4)) continue;
      if (layer === 'building') buildings.push({ area, p });
      else compact.layers[layer].push(p);
      if (tags.highway && label && lineLength(points) >= 40) compact.names.roads.push({ name: label, p });
    }
  }

  let bytes = encoder.encode(JSON.stringify(compact)).length;
  const kept = compact.layers.building;
  // Keep larger buildings first. Positive serialized costs make the cutoff exact in UTF-8.
  buildings.sort((a, b) => b.area - a.area);
  for (const { p } of buildings) {
    const cost = JSON.stringify(p).length + (kept.length ? 1 : 0);
    if (bytes + cost > maxBytes) break;
    kept.push(p);
    bytes += cost;
  }
  if (bytes > maxBytes) throw new RangeError('지도 자료가 너무 커요. 더 좁은 구역으로 다시 시도해 주세요.');
  return compact;
}

export function bboxForRoute(points, { padRatio = 0.45, minPadLat = 0.004, minPadLon = 0.005, q = 0.002 } = {}) {
  if (!points.length) return null;
  let s = Infinity;
  let w = Infinity;
  let n = -Infinity;
  let e = -Infinity;
  for (const { lat, lon } of points) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    s = Math.min(s, lat);
    w = Math.min(w, lon);
    n = Math.max(n, lat);
    e = Math.max(e, lon);
  }
  if (e - w > 180) return null;
  const latPad = Math.max((n - s) * padRatio, minPadLat);
  const lonPad = Math.max((e - w) * padRatio, minPadLon);
  const lower = (value) => Number((Math.floor(value / q) * q).toFixed(12));
  const upper = (value) => Number((Math.ceil(value / q) * q).toFixed(12));
  const bbox = [Math.max(-90, lower(s - latPad)), Math.max(-180, lower(w - lonPad)),
    Math.min(90, upper(n + latPad)), Math.min(180, upper(e + lonPad))];
  const height = Number((bbox[2] - bbox[0]).toFixed(12));
  const width = Number((bbox[3] - bbox[1]).toFixed(12));
  return height * width <= 0.25 ? bbox : null;
}

// 지도 자료를 요청하는 범위(2026-11-29 2차: 모든 달리기에 같은 규칙). 서버에 가는 것은 이 사각형뿐이다.
// 약 1km 격자(위도 0.01°≈1.11km, 경도 0.0125°≈1.1km@37.5°)에서 길 한가운데가 든 칸을 고르고, 그 칸을 위·아래(왼·오른)로
// "길이 퍼진 반 폭 + 여백"이 들어갈 만큼 반 칸 단위로 넓힌다. 여백은 길의 퍼진 정도로만 정한다(긴 쪽의 40%, 적어도 약 450m):
// 인증 그림(스토리·피드·정사각)과 오늘의 훈련 지도에서 길 둘레에 남기는 테두리(지도 칸의 22%, 최대 160px)보다 넓게.
// 넓히는 폭이 위치와 상관없으므로 사각형을 보고 알 수 있는 것은 "길 한가운데가 가운데 칸(약 1.1km × 1.1km) 안 어딘가"와
// 길이 대략 얼마나 퍼졌는지뿐이다. 출발·도착 지점은 1km 칸보다 좁게 짐작할 수 없다.
// 경도↔위도 환산은 위치에 따라 달라지지 않게 한국 가운데 위도(37.5°)의 값으로 고정한다.
// (길 끝을 격자 바깥 선에 맞추는 방식은 길이 격자 선에 걸칠 때 칸 수가 하나 늘어 선 근처라는 것이 드러나서 쓰지 않았다.)
const LON_TO_LAT = Math.cos(37.5 * Math.PI / 180);
export function coarseBboxForRoute(points, { cellLat = 0.01, cellLon = 0.0125, marginRatio = 0.4, minMarginLat = 0.004 } = {}) {
  if (!points?.length) return null;
  let s = Infinity;
  let w = Infinity;
  let n = -Infinity;
  let e = -Infinity;
  for (const { lat, lon } of points) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    s = Math.min(s, lat);
    w = Math.min(w, lon);
    n = Math.max(n, lat);
    e = Math.max(e, lon);
  }
  if (e - w > 180) return null;
  // 여백(위도 도 단위): 길의 긴 쪽 폭의 marginRatio, 적어도 minMarginLat(약 450m)
  const marginLat = Math.max(minMarginLat, marginRatio * Math.max(n - s, (e - w) * LON_TO_LAT));
  const axis = (low, high, cell, margin) => {
    const k = Math.floor(Number((((low + high) / 2) / cell).toFixed(9)));
    const need = (high - low) / 2 + margin;
    const grow = Math.max(0.5, Math.ceil(Number((need / (cell / 2)).toFixed(9))) / 2);
    return [Number(((k - grow) * cell).toFixed(12)), Number(((k + 1 + grow) * cell).toFixed(12))];
  };
  const [south, north] = axis(s, n, cellLat, marginLat);
  const [west, east] = axis(w, e, cellLon, marginLat / LON_TO_LAT);
  const bbox = [Math.max(-90, south), Math.max(-180, west), Math.min(90, north), Math.min(180, east)];
  const height = Number((bbox[2] - bbox[0]).toFixed(12));
  const width = Number((bbox[3] - bbox[1]).toFixed(12));
  return height * width <= 0.25 ? bbox : null;
}

export function overpassQuery(bbox) {
  if (bbox?.length !== 4 || !bbox.every(Number.isFinite)) throw new TypeError('지도 범위를 확인해 주세요.');
  const box = `(${bbox.join(',')})`;
  const features = [
    'way["highway"]["highway"!="service"]',
    'way["highway"="service"]["service"!~"^(parking_aisle|driveway)$"]',
    'nwr["natural"="water"]', 'nwr["water"]', 'way["waterway"]',
    'wr["leisure"~"^(park|garden|pitch|track|stadium)$"]',
    'wr["landuse"~"^(grass|forest|recreation_ground|meadow)$"]', 'wr["natural"="wood"]',
    'wr["building"]', 'node["place"]',
  ];
  return `[out:json][timeout:25];(${features.map((feature) => `${feature}${box};`).join('')});out geom;`;
}

export async function fetchOsm(bbox, { fetchFn = globalThis.fetch, endpoints = ENDPOINTS, timeoutMs = 20000, signal } = {}) {
  if (bbox?.length !== 4 || !bbox.every(Number.isFinite)) {
    return { ok: false, message: '지도 범위를 확인해 주세요.' };
  }
  const body = new URLSearchParams({ data: overpassQuery(bbox) });
  for (const endpoint of endpoints) {
    if (signal?.aborted) break;
    const controller = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let onAbort;
    try {
      const cancelled = new Promise((_, reject) => {
        onAbort = () => reject(requestSignal.reason);
        requestSignal.addEventListener('abort', onAbort, { once: true });
      });
      const request = async () => {
        requestSignal.throwIfAborted();
        const response = await fetchFn(endpoint, { method: 'POST', body, signal: requestSignal });
        if (!response.ok) throw new Error('Overpass request failed');
        const data = await response.json();
        if (!Array.isArray(data?.elements) || data.remark) throw new Error('Incomplete Overpass response');
        return data;
      };
      const data = await Promise.race([request(), cancelled]);
      requestSignal.throwIfAborted();
      return { ok: true, data };
    } catch {
      // Try the next endpoint.
    } finally {
      clearTimeout(timer);
      requestSignal.removeEventListener('abort', onAbort);
    }
  }
  return { ok: false, message: '지도 자료를 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
}
