// runee 캐릭터 모듈 (캐릭터 방). 약속은 app/README.md 5번.
//   character.options                         선택지 목록
//   character.render(el, ch, { pose, size })  el 안에 캐릭터를 그린다 → { update(ch, opts), destroy() }
//   character.image(ch, pose, { size })       Promise<캔버스>. 지도·경주·인증 그림에 그려 넣을 때
//   character.runFrames(ch, { size, count })  Promise<캔버스[]>. 달리는 움직임 컷(GIF·영상용)
// 판: v1 (2026-11-18). 그림은 app/assets/character/ 아래, 무엇이 있는지는 manifest.js가 알려 준다.
// 바깥 라이브러리 없이 돌아간다.

import * as opts from './options.js';
import { manifest } from './manifest.js';
import { parts } from './parts.js';
import { assemble, partsFor, ACCESSORY_PATCH, headCanvas, PACKS, setArtPack, artPackOf } from './assemble.js';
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
      im.onerror = () => rej(new Error('캐릭터 그림을 못 불러옴: ' + src));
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

export async function image(ch, pose = 'stand', o = {}) {
  const size = o.size || 400;
  const n = normalize(ch);
  const r = resolve(n, pose, size);
  let c;
  if (r.assembled) {
    const A = await assemble(n, pose, parts.tints);
    const f = A.frame;
    c = document.createElement('canvas');
    c.height = Math.round(size); c.width = Math.max(1, Math.round(f.w * size / f.h));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    // 많이 줄일 때는 두 번에 나눠 줄여야 덜 거칠다
    let src = A.canvas, sx = f.x, sy = f.y, sw = f.w, sh = f.h;
    if (sh / size > 2.5) {
      const mid = document.createElement('canvas');
      mid.width = Math.round(sw / 2); mid.height = Math.round(sh / 2);
      const mg = mid.getContext('2d'); mg.imageSmoothingQuality = 'high';
      mg.drawImage(src, sx, sy, sw, sh, 0, 0, mid.width, mid.height);
      src = mid; sx = 0; sy = 0; sw = mid.width; sh = mid.height;
    }
    g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const outline = o.outline ?? (A.edge || outlineDefault);
    if (outline && size <= 200) c = whiteEdge(c, Math.max(1.5, size / 60), o.outlineColor);   // 지도·대결 크기에서 배경과 떨어져 보이게
  } else {
    c = await compose(r, size);
  }
  c.dataset.pose = pose;
  return c;
}

// 달리는 움직임 컷. 그림 컷이 있으면 그것을, 없으면 위아래로 튀는 효과로 만든다.
export async function runFrames(ch, o = {}) {
  const size = o.size || 160, count = o.count || 8;
  const base = await image(ch, 'run', { size, outline: o.outline, outlineColor: o.outlineColor });
  const pad = Math.round(size * 0.08);
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const bounce = Math.abs(Math.sin(t * Math.PI * 2)) * pad;      // 한 바퀴에 두 번 튄다
    const squash = 1 - 0.03 * Math.cos(t * Math.PI * 4);
    const c = document.createElement('canvas');
    c.width = base.width; c.height = size + pad;
    const g = c.getContext('2d');
    const h = size * squash;
    g.drawImage(base, 0, pad - bounce + (size - h), base.width, h);
    out.push(c);
  }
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
`;
  document.head.appendChild(s);
}

// el 안에 캐릭터를 그린다. 돌려받은 객체로 바꾸거나 지운다.
export function render(el, chData, o = {}) {
  ensureStyle();
  let state = { pose: o.pose || 'stand', size: o.size || 240 };
  let data = chData;
  const box = document.createElement('div');
  box.className = 'rn-char';
  box.setAttribute('role', 'img');
  el.appendChild(box);
  let token = 0;
  async function draw() {
    const my = ++token;
    const c = await image(data, state.pose, { size: state.size });
    if (my !== token) return;
    c.style.height = state.size + 'px';
    c.style.width = 'auto';
    box.className = 'rn-char' + (state.pose === 'run' ? ' rn-run' : '');
    box.replaceChildren(c);
    const n = normalize(data);
    box.setAttribute('aria-label', `${n.name || '내 캐릭터'} 캐릭터`);
    const pet = n.equipped.pet && petSrc(n.equipped.pet);
    if (pet && state.pose !== 'portrait') {
      const p = document.createElement('img');
      p.className = 'rn-pet'; p.src = pet; p.alt = '';
      box.appendChild(p);
    }
  }
  const ready = draw();
  return {
    ready,
    el: box,
    update(newData, newOpts = {}) { if (newData) data = newData; state = { ...state, ...newOpts }; return draw(); },
    destroy() { token++; box.remove(); },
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
  return headCanvas(n, o.size || 160);
}

// 그림 파일로 내려받기·공유용 (PNG Blob). 캐릭터는 부품 번호·색 번호(store 'character')로 저장되므로 언제든 다시 만들 수 있다.
export async function toPngBlob(ch, pose = 'stand', o = {}) {
  const c = await image(ch, pose, { size: o.size || 1024 });
  return new Promise(res => c.toBlob(res, 'image/png'));
}
