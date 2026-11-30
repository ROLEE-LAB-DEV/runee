// 앱에 넣은 지도 묶음(2026-11-29, briefs/개발-지도공급-1단계.md). 만드는 곳은 tools/maptiles/.
// 파일 하나 = z13 한 칸 넓이(서울에서 약 3.9km), 안의 자료는 z14 상세. 앱은 길 한가운데에서 가장 가까운
// z13 격자 꼭짓점을 둘러싼 2×2 파일을 통째로 합쳐 쓴다(같은 꼭짓점 둘레 어디서 뛰어도 같은 파일 목록).
// 앱에 넣은 묶음은 통신이 없으므로, 길이 그 2×2 밖으로 나가면 길이 지나는 칸도 더 읽는다(최대 16칸).
// 묶음 파일은 좌표를 1e-5도 단위 정수 차이로 줄여 담는다(enc 'd5'). 읽을 때 지금의 러니 압축 꼴로 되돌린다.

export const TILE_Z = 13;
export const TILE_FORMAT = 1;
const MAX_CELLS = 16;

export function tileXY(lat, lon, z = TILE_Z) {
  const n = 2 ** z;
  const r = lat * Math.PI / 180;
  return { x: (lon + 180) / 360 * n, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n };
}

export function cellBounds(x, y, z = TILE_Z) {
  const n = 2 ** z;
  const lat = t => Math.atan(Math.sinh(Math.PI * (1 - 2 * t / n))) * 180 / Math.PI;
  return [lat(y + 1), x / n * 360 - 180, lat(y), (x + 1) / n * 360 - 180];
}

/** 길 한가운데(범위의 가운데)에서 가장 가까운 격자 꼭짓점 둘레 2×2 칸. bounds: [남, 서, 북, 동] */
export function cellsAround(bounds, z = TILE_Z) {
  const { x, y } = tileXY((bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2, z);
  const X = Math.round(x);
  const Y = Math.round(y);
  return [[X - 1, Y - 1], [X, Y - 1], [X - 1, Y], [X, Y]].map(([cx, cy]) => `${cx}/${cy}`);
}

/** 범위에 걸치는 칸(앱에 넣은 묶음에서만 쓴다) */
export function cellsCovering(bounds, z = TILE_Z) {
  const a = tileXY(bounds[2], bounds[1], z);
  const b = tileXY(bounds[0], bounds[3], z);
  const out = [];
  for (let x = Math.floor(a.x); x <= Math.floor(b.x); x++) {
    for (let y = Math.floor(a.y); y <= Math.floor(b.y); y++) out.push(`${x}/${y}`);
  }
  return out;
}

/** 읽을 칸 목록: 꼭짓점 둘레 2×2(있는 것만) + 길이 지나는 칸(있는 것만). 하나도 없으면 빈 목록. */
export function pickCells(bounds, available) {
  const has = key => Boolean(available?.[key]);
  const around = cellsAround(bounds).filter(has);
  const covering = cellsCovering(bounds);
  if (covering.length > MAX_CELLS * 4) return around;
  const extra = covering.filter(key => has(key) && !around.includes(key));
  return [...around, ...extra].slice(0, MAX_CELLS);
}

function undelta(list) {
  const out = new Array(list.length);
  let a = 0;
  let b = 0;
  for (let i = 0; i < list.length; i += 2) {
    a += list[i];
    b += list[i + 1];
    out[i] = a / 1e5;
    out[i + 1] = b / 1e5;
  }
  return out;
}

/** 묶음 파일 → 러니 압축 꼴(좌표를 [lat, lon, ...] 소수로 되돌림) */
export function unpackTile(file) {
  if (file?.fmt !== TILE_FORMAT || file.v !== 1 || !file.layers) return null;
  if (file.enc !== 'd5') return file;
  const map = (obj = {}) => Object.fromEntries(Object.entries(obj).map(([k, items]) => [k, items.map(undelta)]));
  return {
    ...file, enc: undefined,
    layers: map(file.layers), holes: map(file.holes),
    names: { roads: (file.names?.roads ?? []).map(r => ({ ...r, p: undelta(r.p) })), places: file.names?.places ?? [] },
  };
}

function deepFreeze(map) {
  for (const group of [map.layers, map.holes]) {
    for (const items of Object.values(group ?? {})) {
      for (const item of items) Object.freeze(item);
      Object.freeze(items);
    }
    Object.freeze(group);
  }
  for (const r of map.names.roads) Object.freeze(r.p), Object.freeze(r);
  for (const p of map.names.places) Object.freeze(p);
  Object.freeze(map.names.roads); Object.freeze(map.names.places); Object.freeze(map.names);
  return Object.freeze(map);
}

/** 여러 칸을 한 지도로 합친다. 합친 지도는 얼려 둔다(인증을 내보내는 동안 지도가 바뀌지 않게). */
export function mergeTiles(tiles, { index } = {}) {
  const list = tiles.filter(Boolean);
  if (!list.length) return null;
  const layers = {};
  const holes = {};
  const roads = [];
  const roadCount = new Map();
  const places = [];
  const bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of list) {
    for (const [k, items] of Object.entries(t.layers)) (layers[k] ??= []).push(...items);
    for (const [k, items] of Object.entries(t.holes ?? {})) (holes[k] ??= []).push(...items);
    for (const r of t.names?.roads ?? []) {
      const n = roadCount.get(r.name) ?? 0;
      if (n < 3) roads.push(r);
      roadCount.set(r.name, n + 1);
    }
    for (const p of t.names?.places ?? []) {
      if (!places.some(o => o.name === p.name && Math.abs(o.lat - p.lat) < 0.002 && Math.abs(o.lon - p.lon) < 0.0025)) places.push(p);
    }
    bbox[0] = Math.min(bbox[0], t.bbox[0]); bbox[1] = Math.min(bbox[1], t.bbox[1]);
    bbox[2] = Math.max(bbox[2], t.bbox[2]); bbox[3] = Math.max(bbox[3], t.bbox[3]);
  }
  const first = list[0];
  return deepFreeze({
    v: 1, bbox, source: 'bundled-tiles', name: first.name ?? '',
    fetchedAt: first.fetchedAt, data: first.data ?? index?.data, build: first.build ?? index?.build,
    attribution: first.attribution ?? index?.attribution, detail: first.detail ?? 'detail', clip: first.clip,
    cells: list.map(t => `${t.tile.x}/${t.tile.y}`),
    layers, holes, names: { roads, places },
  });
}
