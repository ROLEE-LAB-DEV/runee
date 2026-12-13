// 상점에서 사는 인증 틀·미니맵 테마를 인증 그림에 실제로 입히는 곳 (2026-11-19 화면 다듬기 1차).
// 고른 값은 store 'skins' = { frame: 'none'|틀 아이템 id, theme: 'default'|테마 아이템 id }.
// 기본 틀·테마(고르지 않음)는 지금 모습 그대로다. 그림 파일 없이 코드(색·테두리·무늬)로만 그린다.
import { LADDER_FRAMES } from '../../copy/economy.js';
export const FRAMES = [
  { id: 'none', name: '기본', owned: true },
  // 담백한 틀 2종(2026-11-24 5차): 그림 없이 코드로 그린 얇은 선. 기본 틀과 같이 늘 쓸 수 있다(무료). 세 비율 모두 같은 코드로 그린다.
  { id: 'frame-line-cream', name: '크림 선 틀', owned: true, line: '#f4ead2' },
  { id: 'frame-line-navy', name: '남색 선 틀', owned: true, line: '#1d2b4f' },
  { id: 'frame-cloud', name: '구름 틀' },
  { id: 'frame-cherry-s', name: '벚꽃 틀' },
  { id: 'frame-night-river', name: '강변 야경 틀' },
  { id: 'frame-first-snow', name: '첫눈 틀' },
  { id: 'frame-autumn-leaves', name: '단풍 틀' },
  // 2차 한정 틀(숨은 배지 "열 장의 길" 보상, 팔지 않는다): 가졌을 때만 고르는 목록에 나온다. 그림 파일 app/assets/ui/frame-dawn.webp(1080×1920, 가운데 투명)
  { id: 'frame-dawn', name: '새벽빛 틀', reward: true },
  // 테스터 기념 틀(2026-12-07, core/tester.js): 서로 다른 날 인증 5번 저장. 가졌을 때만 보이고, 그림 파일 없이 코드로 그린다(금빛 선 + 아래 "첫 시험 · 2026.12" 띠)
  { id: 'frame-first-test', name: '첫 시험 틀', reward: true },
  // 고마움 틀(2026-12-08, design/A16 본기지 판단 4): 점검 사과 같은 "모두에게 드리는 선물"용 행사 전용 틀. 가졌을 때만 보이고 코드로 그린다(복숭아빛 선 + 아래 "runee · 고마워요" 띠)
  { id: 'frame-thanks', name: '고마움 틀', reward: true },
  // 주간 목표 사다리 기념 틀(2026-12-13 경제 정리 2차): 가졌을 때만 보이고 코드로 그린다(선 두 겹 + 아래 "runee · 주간 목표 N번" 띠)
  ...[['frame-goal-12', '#8fd6c3', '#1f3d36'], ['frame-goal-16', '#8fc3ee', '#1d2b4f'], ['frame-goal-20', '#f2c14e', '#3a2a12']].map(([id, line, fill]) =>
    ({ id, name: LADDER_FRAMES[id].name, reward: true, band: { label: LADDER_FRAMES[id].band, line, fill } })),
];
export const MAP_THEMES = [
  { id: 'default', name: '기본', theme: 'game', owned: true },
  { id: 'frame-night-s', name: '야경', theme: 'night' },
  // 2026-11-24 밤샘 그림의 지도 테마 3종(땀방울 상점, 야경과 같은 값). id는 frame- 으로 시작해 상점·미리보기가 야경과 같은 길을 쓴다
  { id: 'frame-map-dawn', name: '새벽', theme: 'dawn' },
  { id: 'frame-map-sunset', name: '노을', theme: 'sunset' },
  { id: 'frame-map-snow', name: '눈길', theme: 'snow' },
  // 미니어처 마을(2026-12-11 사용자 결정, 땀방울 상점, 다른 지도 테마와 같은 값): 색 테마 'diorama'(theme.js)에 그림 방식이 붙어 있다.
  //   고르면 인증 그림·영상·오늘의 훈련 지도·달리는 중 지도가 밝은 미니어처 마을 지도로 그려진다. 아이콘은 그림 파일 없이 코드로 그린다(drawMapThemeIcon).
  { id: 'frame-map-diorama', name: '미니어처 마을', theme: 'diorama', mapStyle: 'diorama', codeIcon: true },
];
export const SKIN_IDS = [...FRAMES, ...MAP_THEMES].filter(x => !x.owned).map(x => x.id);
/** 고르는 목록에 보일 항목: 보상(reward) 틀은 가졌을 때만, 나머지는 늘 */
export const visibleSkins = (list, owned) => list.filter(item => !item.reward || owned.has(item.id));

// 돈 상점 견본 목록의 옛 id(frame-night, frame-cherry)도 같은 상품으로 본다
export const canonicalSkinId = id => id === 'frame-night' ? 'frame-night-s' : id === 'frame-cherry' ? 'frame-cherry-s' : id;
export const ownedSkinIds = inventory => new Set((inventory ?? []).map(item => canonicalSkinId(item?.id)));
export const isFrameId = id => FRAMES.some(f => f.id === id);
export const isThemeId = id => MAP_THEMES.some(t => t.id === id);

/** 가진 것만 고를 수 있다. 없는 것을 고른 값은 기본으로 돌린다. */
export function resolveSkins(saved, inventory) {
  const owned = ownedSkinIds(inventory);
  const frameId = canonicalSkinId(saved?.frame);
  const themeId = canonicalSkinId(saved?.theme);
  const frame = isFrameId(frameId) && (owned.has(frameId) || FRAMES.find(f => f.id === frameId)?.owned) ? frameId : 'none';
  const theme = isThemeId(themeId) && owned.has(themeId) ? themeId : 'default';
  return { frame, theme };
}
export const themeName = id => MAP_THEMES.find(t => t.id === id)?.theme ?? 'game';
/** 고른 지도 테마의 그림 방식. 고르지 않았거나 가지지 않은 테마, 그림 방식이 없는 테마는 'flat'(지금 모습) */
export function mapStyleOfSkins(saved, inventory) {
  const { theme } = resolveSkins(saved, inventory);
  return MAP_THEMES.find(t => t.id === theme)?.mapStyle ?? 'flat';
}
/** 달리는 중 지도에 쓸 색 테마: 그림 방식이 붙은 테마(미니어처 마을)만 바꾸고, 나머지는 지금처럼 'game'(어두운 지도) */
export const liveThemeName = theme => (theme && MAP_THEMES.some(t => t.theme === theme && t.mapStyle) ? theme : 'game');

export function watchMapTheme(store, signal, redraw) {
  let saved = store.get('skins');
  let inventory = store.get('inventory');
  const resolve = () => {
    const { theme } = resolveSkins(saved, inventory);
    return theme === 'default' ? null : themeName(theme);
  };
  let current = resolve();
  function refresh() {
    const next = resolve();
    if (next === current) return;
    current = next;
    redraw?.();
  }
  if (!signal.aborted && store.subscribe) {
    const offSkins = store.subscribe('skins', value => { saved = value; refresh(); });
    const offInventory = store.subscribe('inventory', value => { inventory = value; refresh(); });
    signal.addEventListener('abort', () => { offSkins(); offInventory(); }, { once: true });
  }
  return () => current;
}

// ---- 코드로 그린 지도 테마 아이콘 (그림 파일 없이, 다른 지도 테마 아이콘처럼 세운 지도 카드 한 장) ----
/** 상점 카드에 쓸 아이콘을 ctx에 그린다. 아는 테마면 true */
export function drawMapThemeIcon(ctx, id, w, h) {
  if (id !== 'frame-map-diorama') return false;
  const k = Math.min(w, h) / 100;
  const cw = 58 * k, ch = 86 * k, x0 = (w - cw) / 2, y0 = (h - ch) / 2;
  const P = (x, y) => [x0 + x * cw, y0 + y * ch];
  ctx.save();
  // 카드 그림자와 두께
  ctx.fillStyle = 'rgba(70,64,80,.18)';
  ctx.beginPath(); ctx.roundRect(x0 + 3 * k, y0 + 4 * k, cw, ch, 9 * k); ctx.fill();
  ctx.fillStyle = '#e9dcc4';
  ctx.beginPath(); ctx.roundRect(x0, y0, cw, ch, 9 * k); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x0 + 3 * k, y0 + 3 * k, cw - 6 * k, ch - 6 * k, 7 * k); ctx.clip();
  // 땅
  const ground = ctx.createLinearGradient(x0, y0, x0 + cw * 0.3, y0 + ch);
  ground.addColorStop(0, 'rgb(232,224,200)'); ground.addColorStop(1, 'rgb(220,210,186)');
  ctx.fillStyle = ground; ctx.fillRect(x0, y0, cw, ch);
  const curve = (pts, color, width) => {
    ctx.beginPath(); ctx.moveTo(...P(...pts[0]));
    for (let i = 1; i < pts.length; i += 2) ctx.quadraticCurveTo(...P(...pts[i]), ...P(...pts[i + 1]));
    ctx.strokeStyle = color; ctx.lineWidth = width * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  };
  // 큰길(그림자 → 길)
  for (const road of [[[0, 0.62], [0.5, 0.56], [1, 0.66]], [[0.62, 0], [0.56, 0.5], [0.66, 1]]]) {
    ctx.save(); ctx.translate(0, 1.4 * k); curve(road, 'rgba(70,64,80,.16)', 7); ctx.restore();
    curve(road, 'rgb(248,243,232)', 6);
  }
  // 강(물가 거품 → 물)
  const river = [[0.08, -0.05], [0.34, 0.2], [0.14, 0.42], [-0.06, 0.62], [0.1, 1.05]];
  curve(river, 'rgba(234,248,250,.9)', 15);
  curve(river, 'rgb(120,186,208)', 11);
  // 공원과 둥근 나무
  ctx.fillStyle = 'rgb(188,214,150)';
  ctx.beginPath(); ctx.ellipse(...P(0.78, 0.82), 15 * k, 10 * k, -0.3, 0, Math.PI * 2); ctx.fill();
  for (const [x, y, r] of [[0.7, 0.8, 3.4], [0.84, 0.76, 3], [0.8, 0.88, 3.2], [0.32, 0.86, 3], [0.9, 0.36, 2.8]]) {
    const [cx, cy] = P(x, y);
    ctx.fillStyle = 'rgba(74,116,70,.55)'; ctx.beginPath(); ctx.arc(cx + 0.8 * k, cy + 1.2 * k, r * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgb(120,170,94)'; ctx.beginPath(); ctx.arc(cx, cy, r * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(178,214,134,.9)'; ctx.beginPath(); ctx.arc(cx - r * 0.3 * k, cy - r * 0.35 * k, r * 0.45 * k, 0, Math.PI * 2); ctx.fill();
  }
  // 옆면이 보이는 작은 건물
  for (const [x, y, bw, bh, tall] of [[0.74, 0.1, 10, 8, 4], [0.86, 0.22, 8, 7, 3], [0.36, 0.08, 9, 7, 3], [0.74, 0.4, 9, 8, 5], [0.42, 0.7, 8, 6, 3]]) {
    const [bx, by] = P(x, y);
    ctx.fillStyle = 'rgba(70,64,80,.2)'; ctx.fillRect(bx + 1.5 * k, by + 1.5 * k, bw * k, (bh + tall) * k);
    ctx.fillStyle = 'rgb(204,188,170)'; ctx.fillRect(bx, by + bh * k, bw * k, tall * k);
    ctx.fillStyle = 'rgb(252,247,238)'; ctx.fillRect(bx, by, bw * k, bh * k);
  }
  // 달린 길(진한 테두리 → 주황)
  const run = [[0.2, 0.94], [0.5, 0.82], [0.48, 0.6], [0.46, 0.36], [0.78, 0.3]];
  curve(run, 'rgb(64,40,46)', 5.4);
  curve(run, 'rgb(255,98,52)', 3.2);
  const [ex, ey] = P(0.78, 0.3);
  ctx.fillStyle = 'rgb(255,98,52)'; ctx.strokeStyle = 'rgb(64,40,46)'; ctx.lineWidth = 1.4 * k;
  ctx.beginPath(); ctx.arc(ex, ey, 3.2 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
  return true;
}

// ---- 틀 그리기 (카드 좌표: 폭 1080, 가장자리 안쪽 56px 안은 글이 있으니 바깥 40px 띠에만 그린다) ----
function ring(ctx, w, h, inset) {
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, 22);
}

function cloud(ctx, w, h) {
  ctx.save();
  ring(ctx, w, h, 26);
  ctx.clip('evenodd');
  ctx.fillStyle = 'rgba(244,250,255,.96)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  ctx.save();
  ctx.fillStyle = 'rgba(244,250,255,.96)';
  const bump = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
  for (let x = 20, i = 0; x < w; x += 54, i++) { bump(x, 18, 26 + (i % 3) * 3); bump(x + 14, h - 18, 26 + ((i + 1) % 3) * 3); }
  for (let y = 40, i = 0; y < h; y += 54, i++) { bump(18, y, 25 + (i % 3) * 3); bump(w - 18, y + 14, 25 + ((i + 2) % 3) * 3); }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(140,196,246,.95)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(36, 36, w - 72, h - 72, 16);
  ctx.stroke();
  ctx.restore();
}

function petal(ctx, x, y, size, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * .9, -size * .9, size * .8, size * .6, 0, size);
  ctx.bezierCurveTo(-size * .8, size * .6, -size * .9, -size * .9, 0, -size);
  ctx.fill();
  ctx.restore();
}

function cherry(ctx, w, h) {
  ctx.save();
  ring(ctx, w, h, 22);
  ctx.clip('evenodd');
  ctx.fillStyle = 'rgba(255,224,232,.96)';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(244,138,170,.95)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(30, 30, w - 60, h - 60, 16);
  ctx.stroke();
  ctx.restore();
  // 같은 그림이 나오도록 씨앗이 있는 난수
  let seed = 20260419;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const colors = ['#ffb3c7', '#ff93b0', '#ffd0dc', '#ffffff'];
  const count = Math.round((w + h) / 24);
  for (let i = 0; i < count; i++) {
    const side = Math.floor(random() * 4);
    const along = random();
    const band = 10 + random() * 24;
    const [x, y] = side === 0 ? [along * w, band] : side === 1 ? [along * w, h - band] : side === 2 ? [band, along * h] : [w - band, along * h];
    petal(ctx, x, y, 9 + random() * 8, random() * Math.PI * 2, colors[Math.floor(random() * colors.length)]);
  }
}

// 그림 파일로 된 틀: 카드 비율(스토리 1080×1920 · 피드 1080×1350 · 정사각 1080²)마다 따로 그린 그림을 쓴다(2026-11-24 밤샘 그림. 늘려 그리지 않는다).
//   구름·벚꽃은 그림이 오기 전까지 쓰던 코드 도형(cloud()·cherry())을 그림을 못 받았을 때의 대체로 남긴다.
const ui = file => new URL('../../assets/ui/' + file, import.meta.url).href;
const FRAME_ART = {
  'frame-dawn': { story: ui('frame-dawn.webp'), feed: ui('frame-dawn-feed.webp'), square: ui('frame-dawn-square.webp') },
  'frame-cloud': { story: ui('frame-cloud-story.webp'), feed: ui('frame-cloud-feed.webp'), square: ui('frame-cloud-square.webp') },
  'frame-night-river': { story: ui('frame-night-river-story.webp'), feed: ui('frame-night-river-feed.webp'), square: ui('frame-night-river-square.webp') },
  'frame-first-snow': { story: ui('frame-first-snow-story.webp'), feed: ui('frame-first-snow-feed.webp'), square: ui('frame-first-snow-square.webp') },
  'frame-autumn-leaves': { story: ui('frame-autumn-leaves-story.webp'), feed: ui('frame-autumn-leaves-feed.webp'), square: ui('frame-autumn-leaves-square.webp') },
  'frame-cherry-s': { story: ui('frame-cherry-story.webp'), feed: ui('frame-cherry-feed.webp'), square: ui('frame-cherry-square.webp') },
};
const RATIOS = { story: 1080 / 1920, feed: 1080 / 1350, square: 1 };
/** 카드 크기에 가장 가까운 비율의 이름 */
export function frameKind(w, h) {
  const r = w / h;
  return Object.keys(RATIOS).reduce((best, k) => (Math.abs(RATIOS[k] - r) < Math.abs(RATIOS[best] - r) ? k : best), 'story');
}
const frameImages = {};   // id|kind → Promise<이미지|null> 가 받으면 이미지로 바뀐다
function loadFrame(id, kind) {
  const key = id + '|' + kind;
  if (!FRAME_ART[id]?.[kind] || typeof Image === 'undefined') return Promise.resolve(null);
  if (!frameImages[key]) frameImages[key] = new Promise(resolve => { const img = new Image(); img.onload = () => { frameImages[key] = img; resolve(img); }; img.onerror = () => { frameImages[key] = null; resolve(null); }; img.src = FRAME_ART[id][kind]; });
  return Promise.resolve(frameImages[key]);
}
/** 틀 그림을 비율별로 모두 받는다. 다 받으면 이미지를 돌려주고, 못 받아도 거부하지 않고 null (그림 없이 기본 모습). Image가 없는 환경(시험)에서는 null */
export function preloadFrameSkin(id) {
  if (!FRAME_ART[id] || typeof Image === 'undefined') return Promise.resolve(null);
  return Promise.all(Object.keys(RATIOS).map(kind => loadFrame(id, kind))).then(list => list.find(Boolean) || null);
}
/**
 * 그림 틀의 안전 구역(카드 좌표): 틀 그림의 투명한 가운데 창. 카드 내용(로고·거리·시간·날짜)을 이 안에 줄여 넣고 틀을 맨 위에 덮어 글자가 가려지지 않게 한다(2026-11-24).
 * 그림을 아직 못 받았거나 틀이 코드 도형·선이면 null(내용은 카드 전체에 그대로).
 */
const safeCache = new Map();
export function frameSafe(id, w, h) {
  if (!FRAME_ART[id] || typeof document === 'undefined') return null;
  const kind = frameKind(w, h), key = id + '|' + kind;
  const img = frameImages[key];
  if (!(img && img.complete && img.naturalWidth > 0)) return null;
  const cacheKey = key + '|' + w + 'x' + h;
  if (safeCache.has(cacheKey)) return safeCache.get(cacheKey);
  let safe = null;
  try {
    const scale = 1 / 6, cw = Math.round(img.naturalWidth * scale), ch = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, cw, ch);
    const clear = (x, y) => g.getImageData(x, y, 1, 1).data[3] < 24;
    const mx = Math.floor(cw / 2), my = Math.floor(ch / 2);
    let left = 0, right = cw - 1, top = 0, bottom = ch - 1;
    while (left < mx && !clear(left, my)) left++;
    while (right > mx && !clear(right, my)) right--;
    while (top < my && !clear(mx, top)) top++;
    while (bottom > my && !clear(mx, bottom)) bottom--;
    const kx = w / cw, ky = h / ch, pad = 10;   // 창 가장자리에 붙지 않게 조금 안쪽으로
    const x = left * kx + pad, y = top * ky + pad;
    const sw = (right - left) * kx - pad * 2, sh = (bottom - top) * ky - pad * 2;
    if (sw > w * 0.4 && sh > h * 0.4) safe = { x, y, w: sw, h: sh };
  } catch { safe = null; }
  safeCache.set(cacheKey, safe);
  return safe;
}

// 담백한 선 틀: 가장자리 안쪽에 얇은 선 하나 + 더 안쪽에 가는 선 하나(글이 있는 안쪽 56px 밖에만 그린다)
function thinLine(ctx, w, h, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineJoin = 'round';
  ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(22, 22, w - 44, h - 44, 18); ctx.stroke();
  ctx.lineWidth = 1.5; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.roundRect(34, 34, w - 68, h - 68, 12); ctx.stroke();
  ctx.restore();
}

/** 카드 맨 위에 틀을 덧그린다. id가 'none'이거나 모르는 값이면 아무것도 하지 않는다. 그림을 아직 못 받았으면 구름·벚꽃은 코드 도형으로 그린다. */
export function drawFrameSkin(ctx, id, w, h) {
  if (FRAME_ART[id]) {
    const kind = frameKind(w, h), img = frameImages[id + '|' + kind];
    if (img && img.complete && img.naturalWidth > 0) { ctx.drawImage(img, 0, 0, w, h); return; }
    preloadFrameSkin(id);
  }
  const line = FRAMES.find(f => f.id === id)?.line;
  if (line) thinLine(ctx, w, h, line);
  else if (id === 'frame-cloud') cloud(ctx, w, h);
  else if (id === 'frame-cherry-s') cherry(ctx, w, h);
  else if (id === 'frame-first-test') firstTest(ctx, w, h);
  else if (id === 'frame-thanks') thanks(ctx, w, h);
  else { const band = FRAMES.find(f => f.id === id)?.band; if (band) bandFrame(ctx, w, h, band); }
}

const FONT = '"Pretendard", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const TESTER_GOLD = '#f2c14e', TESTER_NAVY = '#1d2b4f';

// 첫 시험 틀: 금빛 선 두 겹 + 아래 가장자리 가운데에 "runee 첫 시험 · 2026.12" 띠(바깥 40px 띠 안에만)
function firstTest(ctx, w, h) {
  thinLine(ctx, w, h, TESTER_GOLD);
  ctx.save();
  const k = w / 1080, label = 'runee 첫 시험 · 2026.12';   // 미리보기 캔버스가 작아도 같은 비율로 보이게 카드 폭에 맞춘다
  ctx.font = `800 ${22 * k}px ${FONT}`;
  const pw = ctx.measureText(label).width + 40 * k, ph = 34 * k, cy = h - 22 * k;
  ctx.fillStyle = TESTER_NAVY;
  ctx.strokeStyle = TESTER_GOLD; ctx.lineWidth = 3 * k;
  ctx.beginPath(); ctx.roundRect((w - pw) / 2, cy - ph / 2, pw, ph, ph / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = TESTER_GOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, cy + k);
  ctx.restore();
}

// 띠 틀(주간 목표 사다리 기념): 첫 시험 틀과 같은 자리·크기, 색과 글만 다르다
function bandFrame(ctx, w, h, { label, line, fill }) {
  thinLine(ctx, w, h, line);
  ctx.save();
  const k = w / 1080;
  ctx.font = `800 ${22 * k}px ${FONT}`;
  const pw = ctx.measureText(label).width + 40 * k, ph = 34 * k, cy = h - 22 * k;
  ctx.fillStyle = fill;
  ctx.strokeStyle = line; ctx.lineWidth = 3 * k;
  ctx.beginPath(); ctx.roundRect((w - pw) / 2, cy - ph / 2, pw, ph, ph / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = line; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, cy + k);
  ctx.restore();
}

// 고마움 틀: 복숭아빛 선 두 겹 + 아래 가장자리 가운데에 "runee · 고마워요" 띠(첫 시험 틀과 같은 자리·크기, 색만 다르다)
const THANKS_PEACH = '#f3c6a5', THANKS_BROWN = '#5a3b2e';
function thanks(ctx, w, h) {
  thinLine(ctx, w, h, THANKS_PEACH);
  ctx.save();
  const k = w / 1080, label = 'runee · 고마워요';
  ctx.font = `800 ${22 * k}px ${FONT}`;
  const pw = ctx.measureText(label).width + 40 * k, ph = 34 * k, cy = h - 22 * k;
  ctx.fillStyle = THANKS_BROWN;
  ctx.strokeStyle = THANKS_PEACH; ctx.lineWidth = 3 * k;
  ctx.beginPath(); ctx.roundRect((w - pw) / 2, cy - ph / 2, pw, ph, ph / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = THANKS_PEACH; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, cy + k);
  ctx.restore();
}
