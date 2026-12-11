// 지도 그림 방식 (2026-12-11 새벽 시안, 지시문 briefs/지도-우리스타일-시안.md).
// 색 테마(theme.js의 game·light·night·dawn·sunset·snow)와 따로 둔다. 같은 지도 자료를 "어떤 붓으로 그릴지"만 바꾼다.
//   flat    : 지금 방식(기본). mapdraw.js의 drawGround·drawOsm을 그대로 탄다.
//   board   : 동네 보드판. 굵은 테두리 도로, 아래로 그림자 진 건물, 나무 점 공원, 잔물결 물.
//   paper   : 종이 지도. 종이 결, 연필로 두 번 그은 듯한 선, 빗금 물, 점선 산책길.
//   diorama : 미니어처 마을. 테두리 없이 부드러운 음영, 옆면이 보이는 건물, 둥근 나무, 물가 거품.
// 이용자 길(2026-12-11 사용자 결정): diorama는 상점 지도 테마 "미니어처 마을"(skins.js MAP_THEMES, theme.js의 diorama 테마)로 산다.
//   그 테마에는 mapStyle: 'diorama'가 붙어 있어, drawScene이 테마를 보고 이 그림 방식을 탄다. 앱 기본은 flat 그대로다.
// board·paper는 이용자 화면·상점에 내놓지 않는다. 아래는 개발용 길이다:
//   - 주소 뒤 ?mapStyle=board (index.html?mapStyle=paper#/home 이나 #/home?mapStyle=diorama 도 된다). 저장하지 않으므로 새로 열면 flat.
//   - 코드에서 setMapStyle('board') 또는 drawScene(..., { options: { mapStyle: 'board' } }).
// 출시 빌드(RELEASE)에서는 주소 스위치를 읽지 않는다.
import { RELEASE } from '../../core/release-flag.js';

export const MAP_STYLES = ['flat', 'board', 'paper', 'diorama'];
export const DEFAULT_MAP_STYLE = 'flat';
export const MAP_STYLE_NAMES = { flat: '지금 방식', board: '동네 보드판', paper: '종이 지도', diorama: '미니어처 마을' };
export const isMapStyle = style => MAP_STYLES.includes(style);

/** 주소의 ?mapStyle= 값을 읽는다. 검색 부분과 # 뒤 부분 모두 본다. 맞는 값이 없으면 null */
export function mapStyleFromUrl(search = globalThis.location?.search ?? '', hash = globalThis.location?.hash ?? '') {
  const params = new URLSearchParams(String(search).replace(/^\?/, ''));
  const q = String(hash).split('?')[1];
  if (q) for (const [k, v] of new URLSearchParams(q)) if (!params.has(k)) params.set(k, v);
  const value = params.get('mapStyle');
  return isMapStyle(value) ? value : null;
}

/** 처음 켜질 방식: 출시 빌드면 주소를 읽지 않고 늘 flat, 아니면 주소 스위치 값(없으면 flat) */
export function initialMapStyle({ release = RELEASE, search, hash } = {}) {
  if (release) return DEFAULT_MAP_STYLE;
  try { return mapStyleFromUrl(search, hash) ?? DEFAULT_MAP_STYLE; } catch { return DEFAULT_MAP_STYLE; }
}
let current = initialMapStyle();
export const getMapStyle = () => current;
export function setMapStyle(style) {
  current = isMapStyle(style) ? style : DEFAULT_MAP_STYLE;
  return current;
}
/** drawScene이 쓸 방식: 넘겨받은 값이 맞으면 그것, 아니면 지금 켜진 방식 */
export const resolveMapStyle = style => (isMapStyle(style) ? style : current);

// ---------- 색 ----------
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];
const mix = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
const light = c => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a * (c[3] ?? 255) / 255})`;

// 기본 색 테마(game·light)일 때 쓰는 시안 고유 색. T5 그림체와 어울리게 따뜻하고 무광에 가까운 색.
const OWN = {
  board: {
    land: [238, 228, 204], land2: [228, 216, 190],
    water: [138, 192, 212], waterEdge: [86, 128, 156], ripple: [236, 248, 250],
    park: [200, 220, 162], parkEdge: [112, 148, 92], tree: [126, 176, 100], treeDark: [80, 122, 72], treeLight: [176, 214, 136],
    building: [248, 240, 226], buildingTop: [255, 250, 240], buildingSide: [214, 196, 174], shadow: [120, 96, 84],
    roadMajor: [255, 251, 242], roadMinor: [252, 247, 236], path: [222, 196, 152], casing: [112, 92, 82],
    ink: [96, 78, 72], label: [74, 58, 56], labelOutline: [250, 244, 230], credit: [96, 78, 72],
  },
  paper: {
    land: [244, 236, 216], land2: [236, 226, 202],
    water: [186, 210, 214], waterEdge: [104, 136, 146], ripple: [120, 156, 166],
    park: [206, 218, 174], parkEdge: [132, 150, 108], tree: [150, 170, 118], treeDark: [116, 136, 96], treeLight: [190, 204, 156],
    building: [230, 218, 194], buildingTop: [236, 226, 204], buildingSide: [206, 190, 164], shadow: [150, 130, 104],
    roadMajor: [252, 247, 234], roadMinor: [250, 245, 232], path: [150, 124, 96], casing: [138, 116, 94],
    ink: [104, 86, 70], label: [86, 70, 58], labelOutline: [246, 238, 220], credit: [104, 86, 70],
  },
  diorama: {
    land: [232, 224, 200], land2: [220, 210, 186],
    water: [120, 186, 208], waterEdge: [92, 156, 184], ripple: [234, 248, 250],
    park: [188, 214, 150], parkEdge: [164, 198, 130], tree: [120, 170, 94], treeDark: [74, 116, 70], treeLight: [178, 214, 134],
    building: [242, 234, 220], buildingTop: [252, 247, 238], buildingSide: [204, 188, 170], shadow: [70, 64, 80],
    roadMajor: [248, 243, 232], roadMinor: [244, 238, 226], path: [224, 204, 166], casing: [190, 178, 160],
    ink: [96, 86, 84], label: [70, 60, 62], labelOutline: [248, 244, 232], credit: [90, 80, 80],
  },
};

const BASE_THEMES = new Set(['어두운 테마', '밝은 테마', '미니어처 마을']);

// 다른 색 테마(야경·새벽·노을·눈길·스포츠)일 때는 그 테마의 지도 색에서 시안의 색을 끌어낸다(밤은 밤대로).
function derived(theme) {
  const o = theme.osm;
  const dark = light(o.land) < 128;
  const lift = dark ? WHITE : BLACK;
  return {
    land: o.land, land2: theme.map_bg2 ?? mix(o.land, BLACK, 0.06),
    water: o.water, waterEdge: o.water_edge, ripple: mix(o.water, WHITE, dark ? 0.28 : 0.5),
    park: o.park, parkEdge: o.park_edge, tree: mix(o.park, lift, 0.12), treeDark: mix(o.park, BLACK, 0.3), treeLight: mix(o.park, WHITE, 0.25),
    building: o.building, buildingTop: o.building_top, buildingSide: mix(o.building, BLACK, 0.25), shadow: o.building_shadow,
    roadMajor: o.road_major, roadMinor: o.road_minor, path: o.path, casing: o.road_casing,
    ink: mix(o.land, lift, 0.55), label: theme.text, labelOutline: theme.map_bg2, credit: o.credit,
  };
}

const paletteCache = new WeakMap();
/** 색 테마 + 그림 방식 → drawScene이 쓰는 색 묶음(길 색은 시안 바탕에 맞게 조금 고친다). flat이면 받은 그대로 */
export function styledTheme(theme, style) {
  if (style === 'flat' || !OWN[style]) return theme;
  let byStyle = paletteCache.get(theme);
  if (!byStyle) paletteCache.set(theme, byStyle = {});
  if (byStyle[style]) return byStyle[style];
  const own = BASE_THEMES.has(theme.name);
  const p = own ? OWN[style] : derived(theme);
  const out = {
    ...theme,
    map_bg: p.land, map_bg2: p.land2, text: p.label,
    osm: { ...theme.osm, land: p.land, credit: p.credit },
    mapStyle: style, mapPalette: p, ownPalette: own,
  };
  if (own) {
    // 밝은 땅 위에서 길이 먼저 보이게: 주황 빛 번짐 대신 진한 테두리(길 둘레 그림자)로 바꾼다.
    Object.assign(out, {
      route_glow: [64, 40, 46], route_done: [255, 98, 52], route_core: [255, 238, 222],
      route_future: [118, 100, 108], route_future_alpha: 0.6, trail: [255, 176, 96],
    });
    out.map_bg2 = p.labelOutline;
  }
  byStyle[style] = out;
  return out;
}

// ---------- 무늬(한 번 만든 작은 그림을 바둑판처럼 깐다) ----------
function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  return null;
}
const patterns = new Map();
// 땅 무늬를 세상 좌표에 붙인다(지도를 끌거나 확대해도 무늬가 미끄러지지 않게).
function anchored(pattern, screen) {
  if (!pattern?.setTransform || typeof DOMMatrix === 'undefined') return pattern;
  const x = screen.x(127) % 4096, y = screen.y(37) % 4096;
  pattern.setTransform(new DOMMatrix([1, 0, 0, 1, x, y]));
  return pattern;
}
function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function tile(ctx, key, size, paint) {
  if (typeof ctx.createPattern !== 'function') return null;
  if (patterns.size > 48) patterns.clear();
  let canvas = patterns.get(key);
  if (canvas === undefined) {
    canvas = makeCanvas(size, size);
    if (canvas) paint(canvas.getContext('2d'), size);
    patterns.set(key, canvas);
  }
  return canvas ? ctx.createPattern(canvas, 'repeat') : null;
}

function treeTile(ctx, style, p, ui) {
  const s = Math.max(24, Math.round((style === 'diorama' ? 72 : 84) * ui));
  return tile(ctx, `tree|${style}|${p.tree}|${s}`, s, (c, n) => {
    const trees = style === 'diorama'
      ? [[0.26, 0.3, 0.15], [0.74, 0.26, 0.12], [0.54, 0.76, 0.16]]
      : [[0.24, 0.3, 0.11], [0.7, 0.62, 0.12], [0.2, 0.82, 0.08]];
    for (const [x, y, r] of trees) {
      const R = r * n;
      c.beginPath();
      c.ellipse(x * n + R * 0.25, y * n + R * 0.55, R * 1.02, R * 0.72, 0, 0, Math.PI * 2);
      c.fillStyle = rgba(p.treeDark, style === 'paper' ? 0.25 : 0.42);
      c.fill();
      c.beginPath();
      c.arc(x * n, y * n, R, 0, Math.PI * 2);
      c.fillStyle = rgba(p.tree, style === 'paper' ? 0.7 : 1);
      c.fill();
      if (style === 'board') {
        c.lineWidth = Math.max(1, R * 0.16);
        c.strokeStyle = rgba(p.treeDark, 0.85);
        c.stroke();
      }
      if (style !== 'paper') {
        c.beginPath();
        c.arc(x * n - R * 0.3, y * n - R * 0.32, R * 0.42, 0, Math.PI * 2);
        c.fillStyle = rgba(p.treeLight, style === 'diorama' ? 0.75 : 0.6);
        c.fill();
      } else {
        // 종이: 작은 동그라미 세 개로 그린 손그림 나무
        c.lineWidth = Math.max(0.8, R * 0.12);
        c.strokeStyle = rgba(p.ink, 0.5);
        c.beginPath();
        c.arc(x * n, y * n, R * 0.9, 0.2, Math.PI * 1.9);
        c.stroke();
      }
    }
  });
}

function waterTile(ctx, style, p, ui) {
  const s = Math.max(14, Math.round((style === 'paper' ? 22 : 46) * ui));
  return tile(ctx, `water|${style}|${p.water}|${s}`, s, (c, n) => {
    c.lineCap = 'round';
    c.strokeStyle = rgba(p.ripple, style === 'paper' ? 0.55 : 0.7);
    if (style === 'paper') {
      // 빗금: 바둑판으로 이어지게 대각선 세 줄
      c.lineWidth = Math.max(0.8, n * 0.06);
      c.beginPath();
      for (const o of [-n, 0, n]) { c.moveTo(o, n); c.lineTo(o + n, 0); }
      c.stroke();
      return;
    }
    c.lineWidth = Math.max(1, n * 0.055);
    c.beginPath();
    for (const [x, y] of [[0.28, 0.3], [0.74, 0.72]]) {
      const r = n * 0.13;
      c.moveTo(x * n - r * 1.6, y * n);
      c.quadraticCurveTo(x * n - r * 0.8, y * n - r, x * n, y * n);
      c.quadraticCurveTo(x * n + r * 0.8, y * n + r, x * n + r * 1.6, y * n);
    }
    c.stroke();
  });
}

function grainTile(ctx, p) {
  const s = 160;
  return tile(ctx, `grain|${p.ink}`, s, (c, n) => {
    const r = seeded(20261211);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = rgba(r() < 0.5 ? p.ink : WHITE, 0.05 + r() * 0.1);
      c.fillRect(r() * n, r() * n, 1 + r() * 1.4, 1 + r() * 1.4);
    }
    // 종이 섬유: 짧고 옅은 선
    c.lineWidth = 0.7;
    for (let i = 0; i < 26; i++) {
      const x = r() * n, y = r() * n, a = r() * Math.PI;
      c.strokeStyle = rgba(p.ink, 0.06);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); c.stroke();
    }
  });
}

// ---------- 그리기 ----------
function fillWith(ctx, style) { ctx.fillStyle = style; ctx.fill(); }
function strokeWith(ctx, color, width, alpha = 1) {
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = width;
  ctx.stroke();
}

/** 땅: 시안의 바탕(격자 없음). 종이는 결, 미니어처는 가장자리를 살짝 어둡게. */
export function drawStyledGround(ctx, w, h, screen, colors, ui) {
  const p = colors.mapPalette;
  const style = colors.mapStyle;
  const gradient = ctx.createLinearGradient(0, 0, w * 0.25, h);
  gradient.addColorStop(0, rgba(p.land));
  gradient.addColorStop(1, rgba(p.land2));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  if (style === 'paper') {
    const grain = anchored(grainTile(ctx, p), screen);
    if (grain) { ctx.fillStyle = grain; ctx.fillRect(0, 0, w, h); }
  }
}

/** 지도 위에 마지막으로 덮는 가장자리 그늘(종이·미니어처). 지도 자료 다음, 길 앞에 그린다. */
export function drawStyledVignette(ctx, w, h, colors) {
  const style = colors.mapStyle;
  if (style === 'board' || typeof ctx.createRadialGradient !== 'function') return;
  const p = colors.mapPalette;
  const r = Math.hypot(w, h) / 2;
  const g = ctx.createRadialGradient(w / 2, h / 2, r * 0.55, w / 2, h / 2, r);
  if (!g) return;
  g.addColorStop(0, rgba(p.ink, 0));
  g.addColorStop(1, rgba(style === 'paper' ? p.ink : p.shadow, style === 'paper' ? 0.16 : 0.22));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/**
 * 지도 자료(OSM 묶음)를 시안 방식으로 그린다. 어떤 층을 언제 그리는지는 drawOsm과 같다(같은 자료, 다른 붓).
 * geo: mapdraw.js가 넘기는 도우미 { visible, trace, edges, clamp }
 */
export function drawStyledOsm(ctx, map, screen, mpp, ui, colors, geo) {
  const p = colors.mapPalette;
  const style = colors.mapStyle;
  const { visible, trace, edges, clamp } = geo;
  const layers = map.layers;
  const waterWidth = clamp(12 / mpp, 1.6, 26);
  const box = screen.bounds(Math.max(18, waterWidth / 2 + 2));
  const line = Math.max(0.8, ui * 3);

  const area = (kind, base, edgeColor, pattern) => {
    const items = visible(layers[kind], box, screen);
    if (!items.length) return;
    const holes = visible(map.holes?.[kind], box, screen);
    trace(ctx, items, screen, true, 0, 0, holes);
    fillWith(ctx, rgba(base));
    if (pattern) fillWith(ctx, anchored(pattern, screen));
    if (map.clip === 14) edges(ctx, [...items, ...holes], screen, true);
    else trace(ctx, [...items, ...holes], screen, true);
    if (style === 'diorama' && kind === 'water') {
      strokeWith(ctx, p.ripple, line * 2.2, 0.55);   // 물가 거품
      strokeWith(ctx, p.waterEdge, line * 0.6, 0.8);
    } else if (style === 'paper') {
      strokeWith(ctx, edgeColor, line * 0.7, 0.75);
    } else {
      strokeWith(ctx, edgeColor, style === 'board' ? line * 1.2 : line * 0.6, style === 'board' ? 0.9 : 0.5);
    }
  };
  area('park', p.park, p.parkEdge, treeTile(ctx, style, p, ui));
  area('water', p.water, p.waterEdge, waterTile(ctx, style, p, ui));
  const streams = visible(layers.waterway, box, screen);
  if (streams.length) {
    trace(ctx, streams, screen);
    strokeWith(ctx, p.waterEdge, waterWidth + (style === 'board' ? line * 1.4 : 1.5), style === 'diorama' ? 0.5 : 0.85);
    strokeWith(ctx, p.water, waterWidth);
  }

  if (mpp <= 3) {
    const buildings = visible(layers.building, box, screen, 1.5);
    if (buildings.length) {
      const lift = Math.max(0.8, ui * 2.5);
      if (style === 'board') {
        trace(ctx, buildings, screen, true, 0, lift * 1.6);
        fillWith(ctx, rgba(p.shadow, 0.42));
        trace(ctx, buildings, screen, true);
        fillWith(ctx, rgba(p.building));
        strokeWith(ctx, p.ink, Math.max(0.7, ui * 1.6), 0.7);
      } else if (style === 'paper') {
        trace(ctx, buildings, screen, true);
        fillWith(ctx, rgba(p.building, 0.92));
        strokeWith(ctx, p.ink, Math.max(0.6, ui * 1.2), 0.6);   // 속도 예산 때문에 건물은 한 번만 긋는다(도로만 두 번)
      } else {
        // 미니어처: 옆면 → 윗면(두 겹).
        // 속도 예산(2026-12-11 다시 잼): 빽빽한 도심 인증 그림이 flat의 1.34~1.35배라, 옆면 아래에 깔던 바닥 그림자 한 겹을 뺐다(→ 약 1.2배).
        //   인증 그림·영상의 지도 바탕은 한 장을 크게 그려 두고 잘라 쓰므로, 영상의 다가간 장면도 같은 그림이다(장면 크기로 나눌 수 없다).
        trace(ctx, buildings, screen, true, 0, lift * 1.4);
        fillWith(ctx, rgba(p.buildingSide));
        trace(ctx, buildings, screen, true);
        fillWith(ctx, rgba(p.buildingTop));
      }
    }
  }

  for (const [kind, meters, minimum, maxMpp] of [
    ['path', 4, 1.3, 3], ['road_minor', 9, 1.8, 8], ['road_major', 18, 2.3, Infinity],
  ]) {
    if (mpp > maxMpp) continue;
    const items = visible(layers[kind], box, screen);
    if (!items.length) continue;
    const width = clamp(meters / mpp, minimum, meters * 1.6);
    const color = kind === 'path' ? p.path : kind === 'road_minor' ? p.roadMinor : p.roadMajor;
    if (kind === 'path') {
      trace(ctx, items, screen);
      if (style === 'paper') {
        ctx.setLineDash([Math.max(2, ui * 6), Math.max(2, ui * 5)]);
        strokeWith(ctx, p.path, Math.max(1, width * 0.6), 0.8);
        ctx.setLineDash([]);
      } else {
        strokeWith(ctx, p.path, width, style === 'board' ? 0.95 : 0.85);
      }
      continue;
    }
    if (style === 'board') {
      trace(ctx, items, screen);
      strokeWith(ctx, p.casing, width + Math.max(1.6, ui * 5), 0.9);
      strokeWith(ctx, color, width);
    } else if (style === 'paper') {
      trace(ctx, items, screen);
      strokeWith(ctx, p.casing, width + Math.max(1.2, ui * 2.4), 0.7);
      strokeWith(ctx, color, width);
      if (kind === 'road_major') {
        trace(ctx, items, screen, false, ui * 1.3, -ui * 0.9);
        strokeWith(ctx, p.ink, Math.max(0.5, ui * 0.9), 0.3);   // 연필로 한 번 더 그은 선
      }
    } else {
      if (kind === 'road_major') {   // 길가 그림자는 큰길만(속도 예산)
        trace(ctx, items, screen, false, 0, Math.max(0.8, ui * 2));
        strokeWith(ctx, p.shadow, width + Math.max(1, ui * 2), 0.2);
      }
      trace(ctx, items, screen);
      strokeWith(ctx, p.casing, width + Math.max(1.2, ui * 2.6), 0.9);
      strokeWith(ctx, color, width);
    }
  }
}

/** 러너 둘레를 살짝 밝혀 캐릭터가 지도보다 먼저 보이게 한다(매 장면, 원 하나라 가볍다). */
export function drawRunnerSpot(ctx, x, y, ui, colors) {
  if (typeof ctx.createRadialGradient !== 'function') return;
  const r = 120 * ui;
  const p = colors.mapPalette;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  if (!g) return;
  const glow = colors.ownPalette ? WHITE : mix(p.land, WHITE, 0.3);
  g.addColorStop(0, rgba(glow, 0.5));
  g.addColorStop(0.55, rgba(glow, 0.22));
  g.addColorStop(1, rgba(glow, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
