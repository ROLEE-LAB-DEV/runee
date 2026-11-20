// 상점에서 사는 인증 틀·미니맵 테마를 인증 그림에 실제로 입히는 곳 (2026-11-19 화면 다듬기 1차).
// 고른 값은 store 'skins' = { frame: 'none'|틀 아이템 id, theme: 'default'|테마 아이템 id }.
// 기본 틀·테마(고르지 않음)는 지금 모습 그대로다. 그림 파일 없이 코드(색·테두리·무늬)로만 그린다.
export const FRAMES = [
  { id: 'none', name: '기본', owned: true },
  { id: 'frame-cloud', name: '구름 틀' },
  { id: 'frame-cherry-s', name: '벚꽃 틀' },
  // 2차 한정 틀(숨은 배지 "열 장의 길" 보상, 팔지 않는다): 가졌을 때만 고르는 목록에 나온다. 그림 파일 app/assets/ui/frame-dawn.webp(1080×1920, 가운데 투명)
  { id: 'frame-dawn', name: '새벽빛 틀', reward: true },
];
export const MAP_THEMES = [
  { id: 'default', name: '기본', theme: 'game', owned: true },
  { id: 'frame-night-s', name: '야경', theme: 'night' },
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
  const frame = isFrameId(frameId) && owned.has(frameId) ? frameId : 'none';
  const theme = isThemeId(themeId) && owned.has(themeId) ? themeId : 'default';
  return { frame, theme };
}
export const themeName = id => MAP_THEMES.find(t => t.id === id)?.theme ?? 'game';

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

// 그림 파일로 된 틀(frame-dawn)은 미리 받아 둔다. 받기 전에 그리면 그 틀은 건너뛰고, 받은 뒤 다시 그리면 나온다.
const FRAME_ART = { 'frame-dawn': new URL('../../assets/ui/frame-dawn.webp', import.meta.url).href };
const frameImages = {};
/** 틀 그림을 받는다. 다 받으면 이미지를 돌려주고, 못 받아도 거부하지 않고 null (그림 없이 기본 모습). Image가 없는 환경(시험)에서는 null */
export function preloadFrameSkin(id) {
  if (!FRAME_ART[id] || typeof Image === 'undefined') return Promise.resolve(null);
  if (!frameImages[id]) frameImages[id] = new Promise(resolve => { const img = new Image(); img.onload = () => { frameImages[id] = img; resolve(img); }; img.onerror = () => resolve(null); img.src = FRAME_ART[id]; });
  return Promise.resolve(frameImages[id]);
}
/** 카드 맨 위에 틀을 덧그린다. id가 'none'이거나 모르는 값이면 아무것도 하지 않는다. */
export function drawFrameSkin(ctx, id, w, h) {
  if (id === 'frame-cloud') cloud(ctx, w, h);
  else if (id === 'frame-cherry-s') cherry(ctx, w, h);
  else if (FRAME_ART[id]) { const img = frameImages[id]; if (img?.complete && img.naturalWidth > 0) ctx.drawImage(img, 0, 0, w, h); else preloadFrameSkin(id); }
}
