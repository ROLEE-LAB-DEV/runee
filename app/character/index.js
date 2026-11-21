// runee 캐릭터 모듈 (캐릭터 방). 약속은 app/README.md 5번.
//   character.options                         선택지 목록
//   character.render(el, ch, { pose, size })  el 안에 캐릭터를 그린다 → { update(ch, opts), destroy() }
//   character.image(ch, pose, { size })       Promise<캔버스>. 지도·경주·인증 그림에 그려 넣을 때
//   character.runFrames(ch, { size, count })  Promise<캔버스[]>. 달리는 움직임 컷(GIF·영상용)
//   character.petFrames(petId, { size, count, stage, wear }) Promise<캔버스[]>. 펫이 달리는 컷 (없으면 [])
//   character.petImageSrc(petId, { stage, wear, pose: 'stand'|'run'|'nap', frame, small }) 펫 그림 경로
// 판: v1 (2026-11-18). 그림은 app/assets/character/ 아래, 무엇이 있는지는 manifest.js가 알려 준다.
// 바깥 라이브러리 없이 돌아간다.

import * as opts from './options.js';
import { manifest } from './manifest.js';
import { parts } from './parts.js';
import { assemble, partsFor, ACCESSORY_PATCH, headCanvas, PACKS, setArtPack, artPackOf, cycleOf } from './assemble.js';
export { setArtPack, artPackOf };
// 고를 수 있는 그림 묶음 (설정 화면용). 'default'는 지금 그림체(T5 "우리 동네 러너", 2026-11-19 확정).
// S4·S25 미리보기는 그림체가 정해져 설정 화면에서 뺐다(묶음 파일과 setArtPack('s4'|'s25')은 개발 확인용으로 남김).
export const artPacks = [{ id: 'default', name: '기본' }];
// 작은 크기(높이 200 이하) 지도·인증용 밝은 윤곽선. image(ch, pose, { outline: true|false })로 한 번씩, setOutline()으로 기본값을 바꾼다(기본 켬).
let outlineDefault = true;   // 2026-11-19 본기지 결정: 작은 크기(높이 200 이하)에서 기본으로 켬
export function setOutline(on) { outlineDefault = !!on; }
export function outlineOf() { return outlineDefault; }
export { ACCESSORY_PATCH };

export const options = opts;
export const version = 'v3-parts';

const BASE = new URL('../assets/character/', import.meta.url);
const FULL_MIN = 200;   // 이 높이(CSS 픽셀) 이상으로 그릴 때 한 장 완성 그림을 쓴다(홈 260·처음 설정 미리보기 등). 그 아래는 조립 v2
const SMALL_LIMIT = 200; // 이 높이(픽셀) 이하로 그릴 때는 작은 그림을 쓴다

const POSES = ['stand', 'run', 'portrait', 'rest'];

function normalize(ch) {
  const d = opts.defaultCharacter;
  ch = ch || {};
  return {
    ...d, ...ch,
    look: { ...d.look, ...(ch.look || {}) },
    equipped: { ...d.equipped, ...(ch.equipped || {}) },
    stage: ch.bodyChangeVisible === false ? 1 : Math.min(5, Math.max(1, Math.round(ch.stage || 1))),
  };  // 몸 변화 표현을 끄면(설정) 단계와 상관없이 고른 체형의 처음 모습(1단계)으로 그린다(본기지 결정)
}

// look이 가장 비슷한 프리셋(그림이 있는 것)을 고른다. 헤어스타일이 가장 중요하다.
function nearestPreset(ch) {
  const w = { hair: 5, eyewear: 2, beard: 1.5, hairColor: 1, face: 0.5, skin: 0.5 };
  let best = null, bestScore = -1;
  for (const p of opts.presets) {
    if (!manifest.presets[p.id]) continue;
    let s = 0;
    for (const k of Object.keys(w)) if ((p.look[k] ?? null) === (ch.look[k] ?? null)) s += w[k];
    if (p.bodyType === ch.bodyType) s += 0.3;
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return best;
}

// 이 캐릭터를 그릴 재료: 겹칠 그림 목록과 보정값
export function resolve(ch, pose = 'stand', size = 400) {
  ch = normalize(ch);
  if (!POSES.includes(pose)) pose = 'stand';
  const small = size <= SMALL_LIMIT;
  const suf = small ? '-s' : '';

  // 1) 머리 + 몸 조립 그림이 있으면 그것을 쓴다 (방식 가)
  const P = partsFor(ch, pose);
  if (P) return { assembled: true, pack: P.pack, bodyId: P.bodyId, headId: P.headId, face: P.face, patches: P.patches, missing: P.missing, exactLook: P.exact, pose, character: ch };

  // 2) 없으면 견본세트 프리셋 그림(임시)
  const p = nearestPreset(ch);
  const src = new URL(`preset/${p.id}/${pose === 'rest' ? 'stand' : pose}${suf}.png`, BASE).href;
  // 체형·단계 그림이 아직 없어 가로 폭만 살짝 바꿔 흉내 낸다(임시). 몸 변화 표현을 끄면 1.
  const sx = ch.bodyChangeVisible === false ? 1
    : (ch.bodyType === 'round' ? [1.12, 1.09, 1.06, 1.03, 1.0] : [0.9, 0.93, 0.96, 0.98, 1.0])[ch.stage - 1];
  return { layers: [{ src }], scaleX: sx, approx: true, presetId: p.id, pose, character: ch };
}

const cache = new Map();
function loadImg(src) {
  if (!cache.has(src)) {
    cache.set(src, new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => { cache.delete(src); rej(new Error('캐릭터 그림을 못 불러옴: ' + src)); };   // 실패는 기억하지 않는다(다음에 다시 받기)
      im.src = src;
    }));
  }
  return cache.get(src);
}

// 겹칠 그림들을 하나의 캔버스로 합친다. layers의 좌표는 첫 그림(바탕) 기준 비율(0~1).
async function compose(r, size) {
  const ims = await Promise.all(r.layers.map(l => loadImg(l.src)));
  const base = ims[0];
  const bw = base.naturalWidth, bh = base.naturalHeight;
  const scale = size / bh;
  const sx = r.scaleX || 1;
  const cw = Math.max(1, Math.round(bw * scale * sx)), ch = Math.max(1, Math.round(size));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  r.layers.forEach((l, i) => {
    const im = ims[i];
    const x = (l.x || 0) * cw, y = (l.y || 0) * ch;
    const w = l.w != null ? l.w * cw : cw, h = l.h != null ? l.h * ch : ch;
    g.save();
    if (l.filter) g.filter = l.filter;
    g.drawImage(im, x, y, w, h);
    g.restore();
  });
  return c;
}

// 흰 테두리(스티커처럼). 그림을 여러 방향으로 흰색으로 찍어 바깥 테두리를 만든다
function whiteEdge(src, r, color = '#fff') {
  const p = Math.ceil(r) + 1;
  const c = document.createElement('canvas'); c.width = src.width + p * 2; c.height = src.height;
  const w = document.createElement('canvas'); w.width = src.width; w.height = src.height;
  const wg = w.getContext('2d'); wg.drawImage(src, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = color; wg.fillRect(0, 0, w.width, w.height);
  const g = c.getContext('2d');
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.drawImage(w, p + Math.cos(a) * r, Math.sin(a) * r); }
  g.drawImage(src, p, 0);
  c.dataset.pose = src.dataset.pose || '';
  return c;
}

// o.scale: 화면 픽셀 배율(폰은 window.devicePixelRatio 2~3). 캔버스를 size × scale 픽셀로 그리고, 테두리·작은 그림 기준은 size(화면 크기)로 정한다.
//   화면에 넣을 때는 CSS 높이를 size로 두면 또렷하다(2026-11-20 품질 올리기). 기본 1 = 예전과 같음.
export const pixelScale = () => Math.min(3, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
function bodyHeight(ctx, src, sx, sy, sw, sh, w, h, neck) {
  const head = Math.round(neck * h / sh);
  const body = ctx.canvas.height - head;
  ctx.drawImage(src, sx, sy, sw, neck, 0, 0, w, head);
  ctx.drawImage(src, sx, sy + neck, sw, sh - neck, 0, head, w, body);
}

export async function image(ch, pose = 'stand', o = {}) {
  const size = o.size || 400;
  const n = normalize(ch);
  const k = Math.min(4, Math.max(1, o.scale || 1)), px = size * k;
  const heightScale = pose === 'portrait' ? 1 : opts.heightScale(n);
  const r = resolve(n, pose, size);
  let c;
  if (r.assembled) {
    // 큰 화면(화면 높이 FULL_MIN 이상)은 한 장 완성 그림이 있으면 그것으로(2026-11-20 밤, 방식 나). o.full: false로 끌 수 있다
    const A = await assemble(n, pose, parts.tints, o.frame || 0, { full: o.full ?? size >= FULL_MIN });
    const f = A.frame;
    c = document.createElement('canvas');
    c.height = Math.round(px * heightScale); c.width = Math.max(1, Math.round(f.w * px / f.h));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    // 많이 줄일 때는 두 번에 나눠 줄여야 덜 거칠다
    let src = A.canvas, sx = f.x, sy = f.y, sw = f.w, sh = f.h;
    if (sh / px > 2.5) {
      const mid = document.createElement('canvas');
      mid.width = Math.round(sw / 2); mid.height = Math.round(sh / 2);
      const mg = mid.getContext('2d'); mg.imageSmoothingQuality = 'high';
      mg.drawImage(src, sx, sy, sw, sh, 0, 0, mid.width, mid.height);
      src = mid; sx = 0; sy = 0; sw = mid.width; sh = mid.height;
    }
    const neck = Math.min(sh - 1, Math.max(1, Math.round((A.neckY - f.y) * sh / f.h)));
    if (heightScale === 1 || !Number.isFinite(neck)) g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    else bodyHeight(g, src, sx, sy, sw, sh, c.width, px, neck);
    const outline = o.outline ?? (A.edge || outlineDefault);
    if (outline && size <= 200) c = whiteEdge(c, Math.max(1.5, size / 60) * k, o.outlineColor);   // 지도·대결 크기에서 배경과 떨어져 보이게
  } else {
    c = await compose(r, px);
    if (heightScale !== 1 && c.height > 2) {
      const adjusted = document.createElement('canvas');
      adjusted.width = c.width;
      adjusted.height = Math.round(c.height * heightScale);
      bodyHeight(adjusted.getContext('2d'), c, 0, 0, c.width, c.height, c.width, c.height, Math.round(c.height * 0.4));
      c = adjusted;
    }
  }
  c.dataset.pose = pose;
  c.dataset.scale = String(k);
  c.dataset.heightScale = String(heightScale);
  return c;
}

// 달리는 움직임 컷.
//  - 그 몸의 움직임 컷 그림(몸/움직임/<몸id>@1..8, 방식 ①)이 있으면 한 걸음 주기를 그 그림으로 만든다. 모든 컷이 같은 크기다.
//  - 없으면 예전처럼 달리기 그림 한 장을 위아래로 튀게 한다(임시. 체형마다 컷을 그리면 저절로 바뀐다).
//  o.withPet: true면 장착한 펫(컷 그림이 있는 것)이 캐릭터 뒤에서 함께 달리는 그림으로 만든다. o.petStage·o.petWear로 펫 모습·꾸미기(petFrames와 같은 값)
export async function runFrames(ch, o = {}) {
  const size = o.size || 160, count = o.count || 8;
  const k = Math.min(4, Math.max(1, o.scale || 1));
  const n = normalize(ch);
  const cyc = cycleOf(n);
  let out;
  if (cyc && !resolve(n, 'run', size).approx) {
    const imgs = await Promise.all(Array.from({ length: cyc }, (_, i) =>
      image(n, 'run', { size, scale: k, outline: o.outline, outlineColor: o.outlineColor, frame: i + 1 })));
    out = Array.from({ length: count }, (_, i) => imgs[Math.floor(i * cyc / count)]);
  } else {
    const base = await image(n, 'run', { size, scale: k, outline: o.outline, outlineColor: o.outlineColor });
    const px = base.height;
    const pad = Math.round(px * 0.08);
    out = [];
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const bounce = Math.abs(Math.sin(t * Math.PI * 2)) * pad;      // 한 바퀴에 두 번 튄다
      const squash = opts.heightScale(n) === 1 ? 1 - 0.03 * Math.cos(t * Math.PI * 4) : 1;
      const c = document.createElement('canvas');
      c.width = base.width; c.height = px + pad;
      const g = c.getContext('2d');
      const h = px * squash;
      g.drawImage(base, 0, pad - bounce + (px - h), base.width, h);
      out.push(c);
    }
  }
  if (o.withPet && n.equipped.pet) {
    const pets = await petFrames(n.equipped.pet, { size: Math.round(size * PET_RATIO), scale: k, count, outline: o.outline, stage: o.petStage, wear: o.petWear });
    if (pets.length) out = out.map((c, i) => withPet(c, pets[i]));
  }
  return out;
}

// 이 캐릭터의 몸에 달리기 움직임 컷 그림이 있는지 (없으면 runFrames는 한 장을 튕긴다)
export function hasRunCycle(ch) { const n = normalize(ch); return cycleOf(n) > 0 && !resolve(n, 'run', 160).approx; }

// 펫 그림 (B3 1차, 2026-11-19). 지금은 믹스견('pet-dog')만. 그림 속 강아지는 늘 하네스를 한다(B3 5-1).
//   모습 stage: 'baby' 아기 | 'young' 어린 | 'adult' 다 큰(기본). 숫자 1·2·3도 된다
//   꾸미기 wear: null(하네스만) | 'bandana-red' | 'bandana-yellow'
//   파일: app/assets/character/pet/<petId>-<stage>[-<wear>]-run-1..8 | -stand (.webp, 높이 240 / 작은 것 -s 높이 96), <petId>-nap(낮잠)
//   B3 2차: 'pet-corgi'(웰시코기, 달리기 8컷 + 서 있기) · 'pet-cat'(코리안 숏헤어, 달리지 않음: 서 있기·앉아 기다리기·마중 2컷).
//   꾸미기 wear: bandana-red | bandana-yellow | bandana-buddy(단짝 반다나, 한정) | vest(러닝 조끼). 고양이 pose: 'stand' | 'sit' | 'greet-1' | 'greet-2'
const WEARS = ['bandana-red', 'bandana-yellow', 'bandana-buddy', 'vest'];
const PET_SET = {
  'pet-dog': { stages: ['baby', 'young', 'adult'], wears: WEARS, run: true },
  'pet-corgi': { stages: ['baby', 'young', 'adult'], wears: WEARS, run: true },
  'pet-cat': { stages: ['baby', 'young', 'adult'], wears: WEARS, run: false, poses: ['stand', 'sit', 'greet-1', 'greet-2'] },
  // A7 새 품종(2026-11-20 밤): 다 큰 모습 한 벌, 하네스만(꾸미기 없음). 강아지는 서 있기 + 달리기 8컷 + 낮잠, 고양이는 네 자세 + 낮잠.
  //   치즈 고양이는 고등어 그림의 색을 바꾼 것(art/캐릭터만들기/도구/breed_build.py). 아이템 아이콘 items/<id>.webp
  ...Object.fromEntries(['pet-maltese', 'pet-shiba', 'pet-jindo', 'pet-labrador', 'pet-poodle', 'pet-collie', 'pet-greyhound', 'pet-samoyed']
    .map(id => [id, { stages: ['adult'], wears: [], run: true }])),
  ...Object.fromEntries(['pet-cat-cheese', 'pet-russian-blue']
    .map(id => [id, { stages: ['adult'], wears: [], run: false, poses: ['stand', 'sit', 'greet-1', 'greet-2'] }])),
};
export function petPoses(petId) { return PET_SET[petId]?.poses || ['stand']; }   // 고양이는 4가지, 강아지는 'stand'(+ run 8컷)
export const petNapSrc = id => PET_SET[id] ? petImageSrc(id, { pose: 'nap', small: id === 'pet-maltese' }) : null;
export function petRuns(petId) { return !!PET_SET[petId]?.run; }                  // 달리기 8컷이 있는가(고양이는 false)
// 모습별 키 배율(다 큰 모습 = 1). petFrames·petImage가 size에 곱한다
export const PET_STAGE_SCALE = { baby: 0.72, young: 0.86, adult: 1 };
// 배지·메달 그림 경로 (B3 1차). id: badge-*, hidden-*, hidden-locked(숨은 배지 실루엣), medal-first-podium·medal-first-win·medal-course-<코스id>
export function badgeSrc(id, o = {}) { return new URL(`../assets/badges/${id}${o.small ? '-s' : ''}.webp`, import.meta.url).href; }
const PET_RATIO = 0.34;          // 캐릭터 키에 대한 (다 큰) 펫 키
export function hasPetFrames(petId) { return !!PET_SET[petId]; }
function petBase(petId, o = {}) {
  const S = PET_SET[petId];
  if (!S) return null;
  const st = typeof o.stage === 'number' ? S.stages[o.stage - 1] : o.stage;   // core/pet.js FORMS의 n(1 아기·2 어린·3 다 큰)도 받는다
  const stage = S.stages.includes(st) ? st : 'adult';
  const wear = S.wears.includes(o.wear) ? '-' + o.wear : '';
  return { stage, base: `pet/${petId}-${stage}${wear}` };
}
// 펫 그림 경로. pose: 'stand' | 'run'(frame 1~8) | 'nap'. small: 높이 96 그림
export function petImageSrc(petId, o = {}) {
  const P = petBase(petId, o);
  if (!P) return petSrc(petId);
  const suf = o.small ? '-s' : '';
  const S = PET_SET[petId];
  const file = o.pose === 'nap' ? `pet/${petId}-nap${suf}.webp`
    : S.poses && S.poses.includes(o.pose) ? `${P.base}-${o.pose}${suf}.webp`
    : o.pose === 'run' && !S.run ? `${P.base}-stand${suf}.webp`
    : o.pose === 'run' ?`${P.base}-run-${Math.min(8, Math.max(1, o.frame || 1))}${suf}.webp` : `${P.base}-stand${suf}.webp`;
  return new URL(file, BASE).href;
}
// 펫이 달리는 컷 8장 → 캔버스[]. size는 다 큰 모습의 높이(모습 배율을 곱해 그린다)
export async function petFrames(petId, o = {}) {
  const P = petBase(petId, o);
  if (!P || !PET_SET[petId].run) return [];   // 고양이는 달리지 않는다(petImageSrc의 pose로 서 있기·기다리기·마중을 쓴다)
  const k = 8, count = o.count || k;
  const size = Math.max(8, Math.round((o.size || 60) * PET_STAGE_SCALE[P.stage]));
  const ks = Math.min(4, Math.max(1, o.scale || 1)), px = size * ks;
  const suf = px <= 96 ? '-s' : '';
  const ims = await Promise.all(Array.from({ length: k }, (_, i) =>
    loadImg(new URL(`${P.base}-run-${i + 1}${suf}.webp`, BASE).href)));
  const cv = ims.map(im => {
    let c = document.createElement('canvas');
    c.height = Math.round(px); c.width = Math.max(1, Math.round(im.naturalWidth * px / im.naturalHeight));
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    if ((o.outline ?? outlineDefault) && size <= 120) c = whiteEdge(c, Math.max(1.2, size / 40) * ks, o.outlineColor);
    return c;
  });
  return Array.from({ length: count }, (_, i) => cv[Math.floor(i * k / count)]);
}

// 캐릭터 컷 + 펫 컷 → 펫이 캐릭터 왼쪽 뒤(달려 온 쪽)에서 따라오는 한 장
function withPet(c, p) {
  const ov = Math.round(p.width * 0.45);           // 캐릭터와 겹치는 폭
  const out = document.createElement('canvas');
  out.width = c.width + p.width - ov; out.height = c.height;
  const g = out.getContext('2d');
  g.drawImage(p, 0, out.height - p.height);
  g.drawImage(c, p.width - ov, 0);
  out.dataset.pose = 'run';
  return out;
}

let styled = false;
function ensureStyle() {
  if (styled) return; styled = true;
  const s = document.createElement('style');
  s.textContent = `
.rn-char{position:relative;display:inline-block;line-height:0;}
.rn-char>canvas{display:block;}
.rn-char.rn-run>canvas{animation:rn-bounce .42s ease-in-out infinite;transform-origin:50% 100%;}
@keyframes rn-bounce{0%,100%{transform:translateY(0) scaleY(1)}25%{transform:translateY(-7%) scaleY(1.02)}50%{transform:translateY(0) scaleY(.97)}75%{transform:translateY(-7%) scaleY(1.02)}}
@media (prefers-reduced-motion: reduce){.rn-char.rn-run>canvas{animation:none}}
.rn-char .rn-pet{position:absolute;bottom:0;right:-40%;height:24%;}
.rn-char .rn-pet--cat{height:36%;right:-36%;}
.rn-char .rn-pet--run{right:auto;left:-22%;width:auto;z-index:-1;}
`;
  document.head.appendChild(s);
}

// el 안에 캐릭터를 그린다. 돌려받은 객체로 바꾸거나 지운다.
// 달리기 자세: 움직임 컷 그림이 있는 몸·펫은 컷을 넘기며 달리고(약 0.68초에 한 걸음 주기), 없으면 예전처럼 위아래로 튄다.
// 움직임 줄이기 설정(prefers-reduced-motion)에서는 첫 컷에 멈춘다.
const STEP_MS = 85;
export function render(el, chData, o = {}) {
  ensureStyle();
  let state = { pose: o.pose || 'stand', size: o.size || 240 };
  let data = chData;
  const box = document.createElement('div');
  box.className = 'rn-char';
  box.setAttribute('role', 'img');
  el.appendChild(box);
  let token = 0, timer = null;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function stop() { if (timer) clearInterval(timer); timer = null; }
  async function draw() {
    const my = ++token;
    const n = normalize(data);
    const cycle = state.pose === 'run' && cycleOf(n) > 0;
    // 폰 화면은 픽셀이 2~3배라 캔버스를 그만큼 크게 그리고 CSS 크기는 그대로 둔다(2026-11-20 품질 올리기: 예전에는 1배로 그려 흐렸다)
    const k = o.scale || pixelScale();
    const frames = cycle ? await runFrames(data, { size: state.size, scale: k, count: 8 }) : null;
    const c = frames ? frames[0] : await image(data, state.pose, { size: state.size, scale: k });
    const petId = n.equipped.pet;
    const petCuts = state.pose === 'run' && petId && hasPetFrames(petId)
      ? await petFrames(petId, { size: Math.round(state.size * 0.3), scale: k, count: 8, outline: false, stage: o.petStage, wear: o.petWear }) : null;
    if (my !== token) return;
    stop();
    const hs = state.pose === 'portrait' ? 1 : opts.heightScale(n);
    const show = (cv) => { cv.style.height = (cv.height === c.height ? state.size * hs : cv.height / c.height * state.size * hs) + 'px'; cv.style.width = 'auto'; return cv; };
    box.className = 'rn-char' + (state.pose === 'run' && !frames ? ' rn-run' : '');
    box.replaceChildren(show(c));
    box.setAttribute('aria-label', `${n.name || '내 캐릭터'} 캐릭터`);
    let petEl = null;
    if (petCuts && petCuts.length) {
      petEl = petCuts[0]; petEl.className = 'rn-pet rn-pet--run'; box.appendChild(petEl);
    } else {
      const pet = petId && (hasPetFrames(petId) ? petImageSrc(petId, { stage: o.petStage, wear: o.petWear, small: state.size * k <= 266, pose: petRuns(petId) ? undefined : (o.petPose || 'sit') }) : petSrc(petId));   // 고양이는 달리지 않고 옆에 앉아 기다린다
      if (pet && state.pose !== 'portrait') {
        const p = document.createElement('img');
        p.className = 'rn-pet' + (petId && hasPetFrames(petId) && !petRuns(petId) ? ' rn-pet--cat' : ''); p.src = pet; p.alt = '';
        box.appendChild(p);
      }
    }
    if (reduced || (!frames && !petEl)) return;
    let i = 0, cur = c, curPet = petEl;
    timer = setInterval(() => {
      if (!box.isConnected) { stop(); return; }
      i = (i + 1) % 8;
      if (frames) { const nx = show(frames[i]); if (nx !== cur) { cur.replaceWith(nx); cur = nx; } }
      if (curPet) { const np = petCuts[i]; if (np !== curPet) { np.className = 'rn-pet rn-pet--run'; curPet.replaceWith(np); curPet = np; } }
    }, STEP_MS);
  }
  const ready = draw();
  return {
    ready,
    el: box,
    update(newData, newOpts = {}) { if (newData) data = newData; state = { ...state, ...newOpts }; return draw(); },
    destroy() { token++; stop(); box.remove(); },
  };
}

// 펫 그림 경로 (아이템 id 또는 'pet-dog' 같은 이름)
export function petSrc(petId) {
  const it = manifest.items[petId];
  return it ? new URL('../assets/items/' + it, import.meta.url).href : null;
}

// 아이템 아이콘 경로 (꾸미기 화면·대결 화면용)
export function itemSrc(itemId) {
  const it = manifest.items[itemId];
  return it ? new URL('../assets/items/' + it, import.meta.url).href : null;
}

// 단계 값 꺼내기 (작은 화면의 단계 표시용). 표시 자체는 화면을 만드는 방이 붙인다.
//   stage: 캐릭터 자료의 단계(1~5), shown: 지금 그림에 쓰인 단계(몸 변화 표현을 끄면 1)
export function stageOf(ch) {
  const stage = Math.min(5, Math.max(1, Math.round((ch && ch.stage) || 1)));
  const shown = ch && ch.bodyChangeVisible === false ? 1 : stage;
  return { stage, shown, total: 5, name: opts.stage[stage - 1].name };
}

// 머리만 (헤어 고르기 칸, 얼굴 고르기 칸, 작은 얼굴 그림용). 고른 머리색·피부·얼굴·안경·수염·머리 액세서리가 반영된다.
//   size: 캔버스 높이(픽셀). 같은 size면 헤어가 달라도 얼굴 크기가 같다.
//   accessory: true면 장착한 모자·헤어밴드·선글라스도 그린다(기본은 빼서 머리 모양이 다 보이게).
export async function headImage(ch, o = {}) {
  const n = normalize(ch);
  if (!o.accessory) n.equipped = { ...n.equipped, accessory: null };
  return headCanvas(n, Math.round((o.size || 160) * Math.min(4, Math.max(1, o.scale || 1))));   // o.scale: image()와 같음
}

// 그림 파일로 내려받기·공유용 (PNG Blob). 캐릭터는 부품 번호·색 번호(store 'character')로 저장되므로 언제든 다시 만들 수 있다.
export async function toPngBlob(ch, pose = 'stand', o = {}) {
  const c = await image(ch, pose, { size: o.size || 1024 });
  return new Promise(res => c.toBlob(res, 'image/png'));
}
