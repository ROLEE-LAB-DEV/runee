// 머리 + 몸 조립과 색 바꾸기 (방식 가 + 라). index.js가 부른다.
// 재료: app/assets/character/body/<체형>-<단계>-<자세>.webp, head/<머리>.webp, 각각의 -mask.webp(R 머리카락·상의, G 피부, B 신발)
//   (2026-11-19 4차: 기본 그림은 WebP. 옛 미리보기 묶음 s4·s25는 PNG 그대로)
// 기준점과 크기: parts.js (art/캐릭터만들기/도구/build.py가 만든다)

import { parts } from './parts.js';
import { manifest } from './manifest.js';
import { full as FULL } from './full.js';

// ---- 그림 묶음(그림체) 갈아 끼우기 ----
// setArtPack()·ch.artPack: 없거나 'default' = 지금 그림체(T5), 's4'·'s25' = 옛 미리보기(개발 확인용). 묶음에 없는 그림은 지금 그림체로 물러선다.
// 묶음의 머리는 덧그림이 아니라 통째로 바꾸는 그림이다(안경·수염 포함 그림을 따로 그렸다).
export const PACKS = {
  // 옛 미리보기 묶음(개발 확인용)의 좌표는 쓸 때만 불러온다(2026-11-19 4차: 첫 화면에서 받지 않게). 불러오기 전에는 기본 그림으로 그린다.
  s4: { name: '미리보기: 한국 이모티콘풍', parts: null, load: () => import('./packs/s4.js'), base: new URL('../assets/character/s4/', import.meta.url), sink: 0.014, padTop: 0.18, edge: true },
  s25: { name: '미리보기: 스티커 캐릭터', parts: null, load: () => import('./packs/s25.js'), base: new URL('../assets/character/s25/', import.meta.url), sink: 0.014, padTop: 0.18, edge: true },
};
function loadPack(name) {
  const K = PACKS[name];
  if (!K || K.parts || K.loading) return K?.loading || Promise.resolve();
  K.loading = K.load().then(m => { K.parts = m.parts; fullCache.clear(); }).catch(() => { K.loading = null; });
  return K.loading;
}
let packOverride = null;
export function setArtPack(name) { packOverride = name || null; fullCache.clear(); return loadPack(packOverride); }   // 묶음 좌표를 다 불러오면 끝나는 Promise
export function artPackOf(ch) {
  // 2026-11-19 그림체를 T5로 확정해 설정 화면에서 S4·S25를 뺐다. 예전에 저장된 settings.artPack('s4' 등)은 읽지 않는다
  // (고를 칸이 없어 되돌릴 수 없게 되므로). 개발 확인은 setArtPack('s4'|'s25') 또는 ch.artPack으로 한다.
  const p = packOverride || (ch && ch.artPack);
  if (!PACKS[p]) return 'default';
  if (!PACKS[p].parts) { loadPack(p); return 'default'; }
  return p;
}

function packPartsFor(ch, pose, name) {
  const K = PACKS[name], PP = K.parts;
  let bp = pose === 'portrait' ? 'stand' : pose;
  if (bp === 'rest') bp = 'stand';
  const pre = ch.look.build === 'b' ? 'f-' : '';
  const bodyId = `${pre}${ch.bodyType}-${ch.stage}-${bp}`;
  const body = PP.bodies[bodyId];
  const hair = ch.look.hair;
  const g = ch.look.eyewear === 'glasses', b = ch.look.beard === 'stubble';
  const want = [g && b && 'glasses-stubble', g && 'glasses', b && 'stubble'].filter(Boolean);
  const tries = [...want.map(t => `${hair}-${t}`), ...(g ? [`${hair}-glasses-stubble`] : []), hair];
  const hId = tries.find(t => PP.heads[t]);
  if (!body || !hId) return null;
  const acc = ACCESSORY_PATCH[(ch.equipped || {}).accessory];
  const missing = [];
  if (want.length && hId !== `${hair}-${want[0]}`) missing.push(want[0]);
  if (acc) missing.push(acc);
  return { pack: name, ext: 'png', url: p => new URL(p, K.base).href, bodyId, headId: hair, hName: hId, face: 'f1', patches: [], missing,
           exact: missing.length === 0, body, head: PP.heads[hId], pose, bp, sx: 1, sy: 1,
           headScale: B => B.faceW / PP.heads[hId].faceW, sink: K.sink, padTop: K.padTop, edge: K.edge };
}

const BASE = new URL('../assets/character/', import.meta.url);

// 자세별 머리 크기: 몸 그림(높이 900) 안에서 얼굴 너비(픽셀). 디즈니 모드의 큰 머리 비율
const FACE_TARGET = { stand: 158, run: 158, rest: 158 };
// 머리마다 손으로 맞춘 크기 보정 (그림을 보고 고친 값)
const HEAD_FIX = { buzz: 1.02, 'short-curly': 0.98, 'wavy-short': 1.1, 'long-straight': 1.0, ponytail: 1.0, bob: 1.0, 'short-up': 0.9, 'side-part': 0.98 };
// 목이 옷깃 안으로 들어가는 정도(몸 높이 비율)
const NECK_SINK = 0.012;
// 머리카락이 들어갈 위·옆 여백 (몸 그림 비율). 모든 캐릭터가 같은 틀이라 크기가 들쭉날쭉하지 않다
const PAD_TOP = 0.2, PAD_SIDE = 0.16;

const HAIR_RAMP = {           // 검정 그림을 이 색의 어두운 끝 → 밝은 끝으로 바꾼다
  black: null,
  brown: [[58, 34, 22], [190, 128, 86]],
  ash:   [[62, 56, 52], [186, 176, 166]],
  gray:  [[96, 94, 92], [236, 234, 230]],
};
const SKIN_MUL = { s1: [1.05, 1.04, 1.05], s2: [1, 1, 1], s3: [0.86, 0.77, 0.7] };

// 단계가 작은 크기에서도 보이도록 몸에 더하는 보조 표현: 몸 폭(가로)과 키(바른 자세). 머리는 그대로
const STAGE_SX = { round: [1.02, 1.0, 0.98, 0.96, 0.94], slim: [0.95, 0.97, 1.0, 1.02, 1.04] };
const STAGE_SY = [0.99, 1.0, 1.01, 1.02, 1.03];
// 액세서리 아이템 → 머리 덧그림
// 2차 한정 겉모습(B3 1-4): 새벽빛 러닝 캡 = 'cap-dawn', 새해 머리띠 = 'headband-newyear'. 아이템 id로도, ch.accessoryLook(core/appearance.js shownCharacter)으로도 고른다.
export const ACCESSORY_PATCH = { 'acc-cap': 'cap', 'acc-headband': 'headband', 'acc-sunglasses': 'sunglasses', 'acc-dawn-cap': 'cap-dawn', 'acc-newyear-band': 'headband-newyear' };
const accessoryPatchOf = ch => (ch.accessoryLook && ACCESSORY_PATCH_LOOKS.includes(ch.accessoryLook) ? ch.accessoryLook : null)
  ?? ACCESSORY_PATCH[ch.equipped?.accessory] ?? (ch.skinColors?.accessory ? 'cap' : null);
const ACCESSORY_PATCH_LOOKS = ['cap-dawn', 'headband-newyear'];

export function available() {
  return { heads: Object.keys(parts.heads), bodies: Object.keys(parts.bodies) };
}

// 그릴 재료 고르기. 머리 = 헤어 + 얼굴 변형, 위에 수염·안경·액세서리 덧그림
// 달리기 움직임 컷 수 (방식 ①, 2026-11-19). 몸 그림 <몸id>@1..n 이 있으면 n, 없으면 0
export function cycleOf(ch) {
  if (artPackOf(ch) !== 'default') return 0;
  const pre = ch.look.build === 'b' ? 'f-' : '';
  const id = `${pre}${ch.bodyType}-${ch.stage}-run`;
  let n = 0;
  while (parts.bodies[`${id}@${n + 1}`]) n++;
  return n;
}

// 머리 크기는 몸 그림 높이 900 기준. 움직임 컷(높이 600 WebP)은 B.h / 900으로 맞춘다.
export function partsFor(ch, pose, frame = 0) {
  const pk = artPackOf(ch);
  if (pk !== 'default') { const Q = packPartsFor(ch, pose, pk); if (Q) return Q; }   // 묶음에 없으면 지금 그림체로
  let bp = pose === 'portrait' ? 'stand' : pose;
  const pre = ch.look.build === 'b' ? 'f-' : '';
  if (bp === 'rest' && !parts.bodies[`${pre}${ch.bodyType}-${ch.stage}-rest`]) bp = 'stand';   // 쉬는 자세 그림이 없으면 서 있기
  let bodyId = `${pre}${ch.bodyType}-${ch.stage}-${bp}`;
  // 겉모습 옷: 몸 그림 이름 끝에 ~옷id가 붙은 그림이 있으면 그것을 쓴다(예: round-1-stand~singlet). 없으면 기본 러닝복
  if (ch.outfit && ch.outfit !== 'basic' && parts.bodies[`${bodyId}~${ch.outfit}`]) bodyId = `${bodyId}~${ch.outfit}`;
  else if (frame && bp === 'run' && parts.bodies[`${bodyId}@${frame}`]) bodyId = `${bodyId}@${frame}`;   // 움직임 컷
  const body = parts.bodies[bodyId];
  const hair = ch.look.hair;
  const H = parts.heads[hair];
  if (!body || !H) return null;
  const face = H.faces.includes(ch.look.face) ? ch.look.face : 'f1';
  const patches = [];
  const missing = [];
  const want = (k, cond) => { if (!cond) return; if (H.patches.includes(k)) patches.push(k); else missing.push(k); };
  const acc = accessoryPatchOf(ch);
  want('stubble', ch.look.beard === 'stubble');
  want('glasses', ch.look.eyewear === 'glasses' && acc !== 'sunglasses');
  want(acc, !!acc);
  return { pack: 'default', ext: 'webp', url, hName: face === 'f1' ? hair : `${hair}--${face}`, bodyId, headId: hair, face, patches, accessoryPatch: acc, missing, exact: missing.length === 0 && face === (ch.look.face || 'f1'),
           body, head: H, pose, bp, headScale: B => FACE_TARGET[bp] / H.faceW * (HEAD_FIX[hair] || 1) * (B.h / 900), sink: NECK_SINK, padTop: PAD_TOP, sx: STAGE_SX[ch.bodyType]?.[ch.stage - 1] ?? 1, sy: STAGE_SY[ch.stage - 1] ?? 1 };
}

const imgCache = new Map();
function load(src) {
  if (!imgCache.has(src)) imgCache.set(src, new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    // 한 번 실패한 그림을 기억해 두면 그 페이지에서는 영영 못 그린다(일시적 네트워크·파일 교체 중 실패) → 지우고 다음에 다시 받는다
    im.onerror = () => { imgCache.delete(src); rej(new Error('캐릭터 그림을 못 불러옴: ' + src)); };
    im.src = src;
  }));
  return imgCache.get(src);
}
const url = p => new URL(p, BASE).href;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

// 그림 + 마스크 → 색을 바꾼 캔버스
function recolor(img, mask, o) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;   // 캔버스도 받는다(한 장 완성 그림의 머리색 두 번째 칠)
  const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  if (!o.hair && !o.skin && !o.shirt && !o.shoes && !o.tint) return c;
  const m = canvas(w, h).getContext('2d', { willReadFrequently: true });
  m.drawImage(mask, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), px = d.data, mk = m.getImageData(0, 0, w, h).data;
  const hr = o.hair, sk = o.skin, sh = o.shirt, so = o.shoes;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    let r = px[i], gg = px[i + 1], b = px[i + 2];
    const mr = mk[i] / 255, mg = mk[i + 1] / 255, mb = mk[i + 2] / 255;
    if (mr > 0.01 && hr) {           // 머리카락: 밝기에 따라 색 사다리
      const L = (r * 0.3 + gg * 0.59 + b * 0.11) / 255;
      const t = Math.min(1, L / 0.55);
      const [d0, d1] = hr;
      r += (d0[0] + (d1[0] - d0[0]) * t - r) * mr;
      gg += (d0[1] + (d1[1] - d0[1]) * t - gg) * mr;
      b += (d0[2] + (d1[2] - d0[2]) * t - b) * mr;
    }
    if (mr > 0.01 && sh) {           // 상의(흰색): 곱하기로 물들이기
      r += (r * sh[0] / 255 - r) * mr; gg += (gg * sh[1] / 255 - gg) * mr; b += (b * sh[2] / 255 - b) * mr;
    }
    if (mg > 0.01 && sk) {           // 피부: 통째로 조금 밝게·어둡게
      r += (r * sk[0] - r) * mg; gg += (gg * sk[1] - gg) * mg; b += (b * sk[2] - b) * mg;
    }
    if (mb > 0.01 && so) {           // 신발(회색): 밝기 × 아이템 색
      const L = (r + gg + b) / 765;
      const k = Math.min(1.35, L * 1.45);
      r += (so[0] * k - r) * mb; gg += (so[1] * k - gg) * mb; b += (so[2] * k - b) * mb;
    }
    if (o.tint) {
      const k = 0.4 + (r * 0.3 + gg * 0.59 + b * 0.11) / 255;
      [r, gg, b] = o.tint.map(channel => channel * k);
    }
    px[i] = r; px[i + 1] = gg; px[i + 2] = b;
  }
  g.putImageData(d, 0, 0);
  return c;
}

// 마스크의 한 채널(0 R, 1 G, 2 B)을 투명도로 써서 그 부분만 남긴 캔버스
function onlyMask(src, mask, ch) {
  const w = src.width, h = src.height;
  const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0);
  const m = canvas(w, h).getContext('2d', { willReadFrequently: true });
  m.drawImage(mask, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), mk = m.getImageData(0, 0, w, h).data;
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i + 3] * mk[i + ch] / 255;
  g.putImageData(d, 0, 0);
  return c;
}

// onlyMask의 한 띠(y0~y1)만 계산하는 판(목 이음새 v2용, 빠르게). 띠 밖은 비어 있다
function onlyMaskBand(src, mask, ch, y0, y1) {
  const w = src.width, h = Math.max(1, y1 - y0);
  const c = canvas(w, src.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, y0, w, h, 0, y0, w, h);
  const m = canvas(w, h).getContext('2d', { willReadFrequently: true });
  m.drawImage(mask, 0, y0 * mask.height / src.height, mask.width, h * mask.height / src.height, 0, 0, w, h);
  const d = g.getImageData(0, y0, w, h), mk = m.getImageData(0, 0, w, h).data;
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i + 3] * mk[i + ch] / 255;
  g.putImageData(d, 0, y0);
  return c;
}

const fullCache = new Map();

// 몸 그림 크기(높이 900)의 조립 캔버스. 결과는 { canvas, frame } — frame은 몸 좌표계에서의 틀
// ---- 큰 화면용 한 장 완성 그림 (방식 나, 2026-11-20 밤) ----
// 머리·몸을 한 장으로 그린 그림(full.js 목록)이 있는 조합만, 서 있기·상반신에서, 덧그림(얼굴 2·3, 안경, 수염, 모자류)과 옷 그림이 없을 때 쓴다.
// 머리색·피부·상의·신발 색과 훈장은 그대로 반영한다. 없거나 조건이 안 맞으면 조립(v2)으로 그린다. 작은 화면은 index.js가 조립을 고른다.
let fullOn = true;
export function setFullMode(on) { fullOn = !!on; fullCache.clear(); }
export function fullFor(ch, pose, frame = 0) {
  if (!fullOn || frame || !(pose === 'stand' || pose === 'portrait') || artPackOf(ch) !== 'default') return null;
  const L = ch.look || {};
  if ((L.face && L.face !== 'f1') || L.eyewear === 'glasses' || L.beard === 'stubble' || accessoryPatchOf(ch)) return null;
  if (ch.outfit && ch.outfit !== 'basic') return null;
  const id = `${L.build === 'b' ? 'f-' : ''}${ch.bodyType}-${ch.stage}-${L.hair}`;
  const F = FULL[id];
  return F && parts.bodies[F.body] ? { id, ...F } : null;
}

async function assembleFull(ch, pose, tints, F) {
  const eq = ch.equipped || {};
  const shirtHex = eq.top && tints[eq.top] ? tints[eq.top] : null;
  const shoeHex = ch.skinColors?.shoes ?? tints[eq.shoes] ?? null;
  const key = ['full', F.id, ch.look.hairColor, ch.look.skin, shirtHex, shoeHex, pose, eq.medal || ''].join('|');
  if (fullCache.has(key)) return fullCache.get(key);
  const job = (async () => {
    const [img, mask, hairMask] = await Promise.all([
      load(url(`full/${F.id}.webp`)), load(url(`full/${F.id}-mask.webp`)), load(url(`full/${F.id}-hair.webp`))]);
    const skin = SKIN_MUL[ch.look.skin] && ch.look.skin !== 's2' ? SKIN_MUL[ch.look.skin] : null;
    const hairRamp = HAIR_RAMP[ch.look.hairColor] || null;
    let pic = recolor(img, mask, { skin, shirt: shirtHex && hexRgb(shirtHex), shoes: shoeHex && hexRgb(shoeHex) });
    if (hairRamp) pic = recolor(pic, hairMask, { hair: hairRamp });
    const B = parts.bodies[F.body];
    const W = B.w, Hh = B.h, padT = Math.round(Hh * PAD_TOP), padS = Math.round(W * PAD_SIDE);
    const out = canvas(W + padS * 2, Hh + padT), g = out.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const sx = STAGE_SX[ch.bodyType]?.[ch.stage - 1] ?? 1, sy = STAGE_SY[ch.stage - 1] ?? 1, cx = B.collar[0];
    const tx = x => padS + cx + (x - cx) * sx, ty = y => padT + Hh - (Hh - y) * sy;
    g.drawImage(pic, tx(-F.ox), ty(-F.oy), F.w * sx, F.h * sy);
    if (eq.medal && manifest.items[eq.medal]) {
      try {
        const m = await load(new URL(`../assets/items/${eq.medal}.png`, import.meta.url).href);
        const mw = W * 0.2 * sx, mh = mw * m.naturalHeight / m.naturalWidth;
        g.drawImage(m, tx(B.collar[0]) - mw / 2, ty(B.collar[1]) + Hh * 0.01, mw, mh);
      } catch (e) { /* 그림이 없으면 건너뜀 */ }
    }
    let frame = { x: 0, y: 0, w: out.width, h: out.height };
    if (pose === 'portrait') frame = { x: 0, y: 0, w: out.width, h: ty(B.waist) + Hh * 0.04 };
    return { canvas: out, frame, neckY: ty(B.collar[1]), parts: { pack: 'default', full: F.id, bodyId: F.body, headId: ch.look.hair }, edge: false, full: true };
  })();
  fullCache.set(key, job);
  job.catch(() => fullCache.delete(key));
  return job;
}

// o.full: true면 한 장 완성 그림이 있는 조합은 그것으로 그린다(큰 화면). 기본은 조립
export async function assemble(ch, pose, tints = {}, frame = 0, o = {}) {
  const F = o.full ? fullFor(ch, pose, frame) : null;
  if (F) { try { return await assembleFull(ch, pose, tints, F); } catch (e) { /* 그림을 못 받으면 조립으로 */ } }
  const P = partsFor(ch, pose, frame);
  if (!P) return null;
  const eq = ch.equipped || {};
  const shirtHex = eq.top && tints[eq.top] ? tints[eq.top] : null;
  const shoeHex = ch.skinColors?.shoes ?? tints[eq.shoes] ?? null;
  const accessoryHex = ch.skinColors?.accessory;
  const key = [P.pack, P.bodyId, P.hName, P.face, P.patches.join('+'), ch.look.hairColor, ch.look.skin, shirtHex, shoeHex, accessoryHex, pose, eq.medal || ''].join('|');
  if (fullCache.has(key)) return fullCache.get(key);
  const job = (async () => {
    const hName = P.hName, url = P.url;
    const [bImg, bMask, cImg, hImg, hMask, ...pImgs] = await Promise.all([
      load(url(`body/${P.bodyId}.${P.ext}`)), load(url(`body/${P.bodyId}-mask.${P.ext}`)), load(url(`body/${P.bodyId}-collar.${P.ext}`)),
      load(url(`head/${hName}.${P.ext}`)), load(url(`head/${hName}-mask.${P.ext}`)),
      ...P.patches.flatMap(k => [load(url(`head/${P.headId}.${k}.${P.ext}`)), load(url(`head/${P.headId}.${k}-mask.${P.ext}`))]),
    ]);
    const skin = SKIN_MUL[ch.look.skin] && ch.look.skin !== 's2' ? SKIN_MUL[ch.look.skin] : null;
    const hairRamp = HAIR_RAMP[ch.look.hairColor] || null;
    const body = recolor(bImg, bMask, { skin, shirt: shirtHex && hexRgb(shirtHex), shoes: shoeHex && hexRgb(shoeHex) });
    const head = recolor(hImg, hMask, { skin, hair: hairRamp });
    const hg = head.getContext('2d');
    drawPatches(hg, P, pImgs, { skin, hair: hairRamp }, accessoryHex);
    const B = P.body, H = P.head;
    const W = B.w, Hh = B.h;
    const padT = Math.round(Hh * P.padTop), padS = Math.round(W * PAD_SIDE);
    const out = canvas(W + padS * 2, Hh + padT);
    const g = out.getContext('2d');
    g.imageSmoothingQuality = 'high';
    // 몸: 단계 보조 표현(폭·키)을 옷깃 가운데·발바닥 기준으로 적용
    const cx = B.collar[0], sx = P.sx, sy = P.sy;
    const tx = x => padS + cx + (x - cx) * sx;
    const ty = y => padT + Hh - (Hh - y) * sy;
    const drawBody = (img, x0 = 0, y0 = 0) => {
      g.drawImage(img, tx(x0), ty(y0), img.width * sx, img.height * sy);
    };
    const s = P.headScale(B);
    const hx = tx(B.collar[0]) - H.neck[0] * s;
    const hy = ty(B.collar[1]) + Hh * P.sink - H.neck[1] * s;
    // v2는 목 정보(옷깃·목 폭)와 캔버스 기능(그라디언트·필터)이 있을 때만. 없거나 도중에 실패하면 v1로 그린다
    // (seamV2는 마지막에야 g에 그리므로 실패해도 g는 깨끗하다)
    let seamDone = false;
    if (SEAM === 'v2' && P.pack === 'default' && seamReady(g, body, bMask, B, H)) {
      try { seamV2(g, { out, body, bMask, head, hMask, B, H, s, hx, hy, tx, ty, sx, sy, Hh, W, padS, padT, run: P.bp === 'run' }); seamDone = true; }
      catch (e) { seamDone = false; }
    }
    if (!seamDone) {
      drawBody(body);
      g.drawImage(head, hx, hy, H.w * s, H.h * s);
      // 옷깃 덮개: 색을 바꾼 몸에서 옷깃 부분만 머리 위에 다시 그린다
      const cp = B.collarPart;
      const col = canvas(cImg.naturalWidth, cImg.naturalHeight), cg = col.getContext('2d');
      cg.drawImage(body, cp.x, cp.y, col.width, col.height, 0, 0, col.width, col.height);
      cg.globalCompositeOperation = 'destination-in';
      cg.drawImage(cImg, 0, 0);
      drawBody(col, cp.x, cp.y);
    }
    // 머리카락(과 덧그림)은 옷깃보다 앞에 (어깨로 내려오는 긴 머리)
    g.drawImage(onlyMask(head, hMask, 0), hx, hy, H.w * s, H.h * s);
    // 훈장: 옷깃 아래 가슴에 건다(서 있기·상반신)
    // 그림이 없는 훈장 id(예: catalog의 medal-steady-1)는 불러오지 않는다(콘솔 404 방지, 2026-11-19)
    if (eq.medal && manifest.items[eq.medal] && (P.bp === 'stand' || P.bp === 'rest')) {
      try {
        const m = await load(new URL(`../assets/items/${eq.medal}.png`, import.meta.url).href);
        const mw = W * 0.2 * sx, mh = mw * m.naturalHeight / m.naturalWidth;
        g.drawImage(m, tx(B.collar[0]) - mw / 2, ty(B.collar[1]) + Hh * 0.01, mw, mh);
      } catch (e) { /* 그림이 없으면 건너뜀 */ }
    }
    let frame = { x: 0, y: 0, w: out.width, h: out.height };
    if (pose === 'portrait') frame = { x: 0, y: 0, w: out.width, h: ty(B.waist) + Hh * 0.04 };
    return { canvas: out, frame, neckY: ty(B.collar[1]), parts: P, edge: !!P.edge };
  })();
  fullCache.set(key, job);
  job.catch(() => fullCache.delete(key));
  return job;
}

// ---- 목 이음새 (2026-11-20 품질 올리기) ----
// v1(옛): 몸 → 머리 → 옷깃 덮개. 머리 그림의 목이 옷깃 바로 위에서 수평으로 끊기고, 몸에 남은 목 토막과 폭·색이 달라 계단이 생겼다.
// v2: 목을 옷 속까지 이어 그리고(머리 그림 목 아랫단을 늘임) 몸(옷)을 그 위에 덮는다. 몸의 목 토막은 머리 목 색에 맞춰 밑에 깔고,
//     옷깃 바로 위 목에 옷이 드리우는 옅은 그늘을 넣는다. 옷깃 덮개 그림(-collar)은 쓰지 않는다.
let SEAM = 'v2';
export function setSeamMode(m) { SEAM = m === 'v1' ? 'v1' : 'v2'; fullCache.clear(); }

function seamReady(g, body, bMask, B, H) {
  const num = v => Number.isFinite(v);
  return !!(g && typeof g.createLinearGradient === 'function' && typeof g.fillRect === 'function'
    && body && num(body.width) && num(body.height) && bMask
    && B && Array.isArray(B.collar) && num(B.collar[0]) && num(B.collar[1]) && B.neckW > 0
    && H && Array.isArray(H.neck) && num(H.neck[0]) && num(H.neck[1]) && H.w > 0 && H.h > 0);
}

function seamV2(g, o) {
  const { out, body, bMask, head, hMask, B, H, s, hx, hy, tx, ty, sx, sy, Hh } = o;
  const OW = out.width, OH = out.height;
  const bw = body.width, bh = body.height;
  // 1) 몸을 "목 토막(옷깃 근처 피부)"과 나머지로 나눈다
  const yLim = Math.min(bh, Math.round(B.collar[1] + bh * 0.02));   // 목 토막은 옷깃 높이 위에만 있다 → 그 위만 읽는다
  const mk = canvas(bw, yLim).getContext('2d', { willReadFrequently: true });
  mk.drawImage(bMask, 0, 0, bw, bh);
  const md = mk.getImageData(0, 0, bw, yLim).data;
  // 늘인 목이 옷 밖(달리기 자세의 옆구리 등)으로 삐져나오지 않게: 몸 윤곽 ∪ 목 자리(잘린 선 위)로 자른다
  const clip = canvas(OW, OH), cg2 = clip.getContext('2d');
  cg2.fillRect(0, 0, OW, ty(B.cut ?? B.collar[1]));
  cg2.drawImage(body, tx(0), ty(0), bw * sx, bh * sy);
  const bg = body.getContext('2d', { willReadFrequently: true });
  const bd = bg.getImageData(0, 0, bw, yLim), bp = bd.data;
  const stub = canvas(bw, yLim), sgx = stub.getContext('2d');
  const sd = sgx.createImageData(bw, yLim), sp = sd.data;
  const xr = Math.max(B.neckW, bw * 0.12) * 1.3;
  const x0 = Math.max(0, Math.round(B.collar[0] - xr)), x1 = Math.min(bw, Math.round(B.collar[0] + xr));
  let sr = 0, sgc = 0, sb = 0, sn = 0;
  for (let y = 0; y < yLim; y++) for (let x = x0; x < x1; x++) {
    const i = (y * bw + x) * 4;
    if (bp[i + 3] === 0 || md[i + 1] < 40) continue;
    sp[i] = bp[i]; sp[i + 1] = bp[i + 1]; sp[i + 2] = bp[i + 2]; sp[i + 3] = bp[i + 3];
    if (bp[i + 3] > 250) { sr += bp[i]; sgc += bp[i + 1]; sb += bp[i + 2]; sn++; }
    bp[i + 3] = 0;
  }
  bg.putImageData(bd, 0, 0);
  // 2) 머리 그림의 목 아랫단(피부만, 흐려지기 전 구간)
  const by1 = Math.round(H.neck[1] - H.h * 0.04), by0 = Math.round(by1 - H.h * 0.03);
  const hs = onlyMaskBand(head, hMask, 1, by0, by1);   // 목 아랫단 줄만(피부만)
  const hd = hs.getContext('2d', { willReadFrequently: true }).getImageData(0, by0, hs.width, by1 - by0).data;
  // 목 가운데에서 좌우로 이어진 피부만 잰다(떨어진 귀걸이·머리카락 틈의 피부는 빼고)
  let nx0 = hs.width, nx1 = -1, hr = 0, hgc = 0, hb = 0, hn = 0;
  const ncx = Math.round(H.neck[0]);
  for (let y = 0; y < by1 - by0; y++) {
    const at = x => hd[(y * hs.width + x) * 4 + 3] >= 200;
    if (!at(ncx)) continue;
    let a = ncx, b = ncx;
    while (a > 0 && at(a - 1)) a--;
    while (b < hs.width - 1 && at(b + 1)) b++;
    if (a < nx0) nx0 = a; if (b > nx1) nx1 = b;
    for (let x = a; x <= b; x++) { const i = (y * hs.width + x) * 4; hr += hd[i]; hgc += hd[i + 1]; hb += hd[i + 2]; hn++; }
  }
  // 3) 목 토막을 머리 목 색에 맞춘다
  if (sn && hn) {
    const k = [hr / hn / (sr / sn), hgc / hn / (sgc / sn), hb / hn / (sb / sn)].map(v => Math.min(1.3, Math.max(0.77, v)));
    for (let i = 0; i < sp.length; i += 4) if (sp[i + 3]) { sp[i] = Math.min(255, sp[i] * k[0]); sp[i + 1] = Math.min(255, sp[i + 1] * k[1]); sp[i + 2] = Math.min(255, sp[i + 2] * k[2]); }
  }
  sgx.putImageData(sd, 0, 0);
  // 4) 목 층: 목 토막 → 늘인 목 → 머리
  const L = canvas(OW, OH), lg = L.getContext('2d');
  lg.imageSmoothingQuality = 'high';
  lg.drawImage(stub, tx(0), ty(0), bw * sx, yLim * sy);
  const collarY = ty(B.collar[1]);
  if (nx1 > nx0) {
    const srcW = nx1 - nx0 + 1;
    const dw = Math.max(srcW * s * 0.98, B.neckW * sx * 1.05);
    const cxN = hx + (nx0 + nx1) / 2 * s;
    const yA = hy + by0 * s, yB = collarY + Hh * 0.035;
    if (yB > yA) {
      const E = canvas(OW, OH), eg = E.getContext('2d');
      eg.imageSmoothingQuality = 'high';
      eg.drawImage(hs, nx0, by0, srcW, by1 - by0, cxN - dw / 2, yA, dw, yB - yA);
      eg.globalCompositeOperation = 'destination-in';
      eg.drawImage(clip, 0, 0);
      lg.drawImage(E, 0, 0);
    }
  }
  lg.drawImage(head, hx, hy, H.w * s, H.h * s);
  // 5) 옷깃 바로 위 목에 옅은 그늘(목 층 안에서만)
  lg.globalCompositeOperation = 'source-atop';
  const gr = lg.createLinearGradient(0, collarY - Hh * 0.035, 0, collarY + Hh * 0.01);
  gr.addColorStop(0, 'rgba(120,52,30,0)'); gr.addColorStop(1, 'rgba(120,52,30,0.22)');
  lg.fillStyle = gr;
  const nx = tx(B.collar[0]), nw = Math.max(B.neckW, bw * 0.12) * sx * 1.4;
  lg.fillRect(nx - nw, collarY - Hh * 0.035, nw * 2, Hh * 0.08);
  //    옷이 목에 드리우는 그늘: 옷 윤곽을 흐리게 위로 조금 올려 찍는다
  const shH = Math.min(bh, Math.round(B.collar[1] + bh * 0.08));   // 그늘은 옷깃 근처만
  const sh = canvas(bw, shH), shg = sh.getContext('2d');
  shg.drawImage(body, 0, 0); shg.globalCompositeOperation = 'source-in'; shg.fillStyle = '#6a3424'; shg.fillRect(0, 0, bw, shH);
  lg.globalAlpha = 0.32;
  lg.filter = `blur(${Math.max(1, Hh * 0.004).toFixed(1)}px)`;
  lg.drawImage(sh, tx(0), ty(0) - Hh * 0.006, bw * sx, shH * sy);
  lg.filter = 'none'; lg.globalAlpha = 1;
  // 달리기(3/4 옆모습)는 머리 그림의 목 아랫단이 좁은 어깨 밖으로 삐져나온다 → 옷깃 높이 아래는 몸 윤곽 안만 남긴다
  if (o.run) {
    const c2 = canvas(OW, OH), q = c2.getContext('2d');
    q.fillRect(0, 0, OW, collarY - Hh * 0.004);
    q.drawImage(clip, 0, 0);
    lg.globalCompositeOperation = 'destination-in';
    lg.drawImage(c2, 0, 0);
  }
  lg.globalCompositeOperation = 'source-over';
  g.drawImage(L, 0, 0);
  // 6) 옷(몸 나머지)을 목 위에 덮는다
  g.drawImage(body, tx(0), ty(0), bw * sx, bh * sy);
}

function drawPatches(context, parts, images, colors, accessoryHex) {
  parts.patches.forEach((patch, i) => {
    const tint = patch === parts.accessoryPatch && accessoryHex ? hexRgb(accessoryHex) : null;
    context.drawImage(recolor(images[i * 2], images[i * 2 + 1], { ...colors, tint }), 0, 0);
  });
}

// 머리만 그린 캔버스. 얼굴 너비를 같게 맞춰 헤어마다 크기가 들쭉날쭉하지 않다
export async function headCanvas(ch, size = 160) {
  const P = partsFor({ ...ch, bodyType: ch.bodyType || 'round', stage: 1 }, 'stand');
  if (!P) return canvas(1, 1);
  const hName = P.hName, url = P.url;
  const [hImg, hMask, ...pImgs] = await Promise.all([
    load(url(`head/${hName}.${P.ext}`)), load(url(`head/${hName}-mask.${P.ext}`)),
    ...P.patches.flatMap(k => [load(url(`head/${P.headId}.${k}.${P.ext}`)), load(url(`head/${P.headId}.${k}-mask.${P.ext}`))]),
  ]);
  const skin = SKIN_MUL[ch.look.skin] && ch.look.skin !== 's2' ? SKIN_MUL[ch.look.skin] : null;
  const hairRamp = HAIR_RAMP[ch.look.hairColor] || null;
  const head = recolor(hImg, hMask, { skin, hair: hairRamp });
  const hg = head.getContext('2d');
  drawPatches(hg, P, pImgs, { skin, hair: hairRamp }, ch.skinColors?.accessory);
  // 같은 틀: 얼굴 너비가 틀 너비의 45%가 되게, 목이 틀 맨 아래
  const H = P.head, s0 = P.pack === 'default' ? (HEAD_FIX[P.headId] || 1) / H.faceW : 1 / H.faceW;
  const box = 1 / 0.45;                     // 틀 너비 = 얼굴 너비 × 2.22
  const out = canvas(size, size), g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const k = size / box * s0;                 // 머리 그림 1픽셀 → 틀 픽셀
  g.drawImage(head, size / 2 - H.neck[0] * k, size - H.neck[1] * k, H.w * k, H.h * k);
  return out;
}
