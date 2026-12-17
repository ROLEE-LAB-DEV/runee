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
import { SHOE_TINTS } from './shoe-tints.js';
import { assetUrl } from './asset-url.js';
import { personOf, wholeSrc, wholeId, maskSrc, glassesSrc, glassesBox, clothSrc, zoneSrc, bibSrc, statsOf, clothStatsOf, bibOf, cutHeadOf, setWholeMode, wholeModeOf, runnersOf, nearestPerson, lookForPerson, extrasOf, kitsOf, cutsOf, PEOPLE as WHOLE_PEOPLE } from './whole.js';
import { tintCanvas, tintCloth, drawBib, drawPatch, OUTFIT_PALETTES, hexToLab } from './tint.js';
import { hasKit, kitOfOutfit, isKitBase, KITS, jacketReady, setJacketData, kitReady } from './jacket.js';
import { coordiOf, isHead, headSrc, COORDI, HEADS } from './coordi.js';
import { runPose, shadowOf, cssKeyframes, cutAt, cutKey, cutKeyframes, AMP, TILT, STRIDE_MS } from './run-motion.js';
import { hasCutId, cutDy, setCutIds } from './run-cuts.js';
import * as packs from './packs.js';
import { trimHatHair } from './hat-trim.js';
import { kitPackId, headPackId } from './pack-files.js';
import { faceFor, facePose, faceStage, faceSwap, faceHasId, faceStats, faceGlasses } from './face-art.js';   // 닮은 러너(2026-12-16, design/A18 5장)
export { setFaceArt, faceArt, faceFor, onFaceArt } from './face-art.js';
export { packs };
export { runPose, cutAt, setCutIds };
export { kitReady, COORDI, HEADS };
export { jacketReady, setJacketData };
export { setWholeMode, wholeModeOf, WHOLE_PEOPLE, personOf, runnersOf, nearestPerson, lookForPerson, extrasOf, kitsOf, cutsOf, assetUrl };
// 전신 완성 그림(whole.js)은 달리기 8컷 돌림을 쓰지 않는다(대표 동작 1장 + 몸 흔들림)
// 고를 수 있는 그림 묶음 (설정 화면용). 'default'는 지금 그림체(T5 "우리 동네 러너", 2026-11-19 확정).
// S4·S25 미리보기는 그림체가 정해져 설정 화면에서 뺐다(묶음 파일과 setArtPack('s4'|'s25')은 개발 확인용으로 남김).
export const artPacks = [{ id: 'default', name: '기본' }];
export const setArtPack = () => {};   // 조립 그림을 없애서(2026-11-23) 그림 묶음은 하나뿐이다. 옛 호출이 깨지지 않게 이름만 남김
export const artPackOf = () => 'default';
// 작은 크기(높이 200 이하) 지도·인증용 밝은 윤곽선. image(ch, pose, { outline: true|false })로 한 번씩, setOutline()으로 기본값을 바꾼다(기본 켬).
let outlineDefault = true;   // 2026-11-19 본기지 결정: 작은 크기(높이 200 이하)에서 기본으로 켬
export function setOutline(on) { outlineDefault = !!on; }
export function outlineOf() { return outlineDefault; }

export const options = opts;
export const version = 'v4-whole';

// 가슴 패치 그림(번호표 기울기에 맞춰 만든 <id>-stand|run.webp)
const patchSrc = (id, pose) => new URL(`../assets/items/${id}-${String(pose).startsWith('run') ? 'run' : 'stand'}.webp`, import.meta.url).href;
const SMALL_LIMIT = 200; // 이 높이(픽셀) 이하로 그릴 때는 작은 그림을 쓴다

const POSES = ['stand', 'run', 'run1b', 'run-mid', 'run2', 'run-mid2', 'portrait', 'rest'];   // run1b(움직일 때 쓰는 첫 컷)·run-mid·run2·run-mid2: 달리기 컷. 그림이 있는 id만(run-cuts.js, runCutsOf)
const RUN_COUNT = 12;   // runFrames 기본 컷 수(한 주기 = 두 걸음, 걸음마다 6컷). 예전 8

function normalize(ch) {
  const d = opts.defaultCharacter;
  ch = ch || {};
  return {
    ...d, ...ch,
    look: { ...d.look, ...(ch.look || {}) },
    equipped: { ...d.equipped, ...(ch.equipped || {}) },
    stage: ch.bodyChangeVisible === false ? 1 : Math.min(9, Math.max(1, Math.round(ch.stage || 1))),   // 외형 9단계(2026-12-09). 그림 이름은 whole.js artToken
  };  // 몸 변화 표현을 끄면(설정) 단계와 상관없이 고른 체형의 처음 모습(1단계)으로 그린다(본기지 결정)
}

// 이 캐릭터를 그릴 재료: 전신 인물 그림과 칠하기 값. 인물은 look.person → 속성 순으로 찾는다(whole.js personOf).
export function resolve(ch, pose = 'stand', size = 400) {
  ch = normalize(ch);
  if (!POSES.includes(pose)) pose = 'stand';
  // 닮은 러너(face-art.js): 묶음에 있는 자세·단계·옷으로 맞춘다. 피부·머리 소품은 그림에 그린 그대로 둔다.
  //   (12-18 섞은 안) 머리색·안경은 고른 대로: 칠하기 기준값과 안경 층·자리는 묶음 것(아래 face 칸). "검정"은 칠하지 않아 그린 머리색 그대로("내 머리색")
  const face = faceFor(ch);
  if (face) {
    const fpose = facePose(face, pose);
    const kitN = kitOfOutfit(ch.outfit);
    const kitStage = kitN ? faceStage(face, ch.stage, fpose, KITS[kitN]?.suffix.slice(1)) : null;
    const stage = kitStage ?? faceStage(face, ch.stage, fpose) ?? ch.stage;
    ch = { ...ch, stage, outfit: kitN && kitStage == null ? 'basic' : ch.outfit, head: null };
    if (CUT_POSE_SET.has(pose)) pose = fpose;
  }
  const person = personOf(ch);
  const preview = !!ch.artPreview;   // 처음 설정 "다 큰 모습" 예시만(저장하지 않는 임시 자료): 앱 안에 남긴 L9 서기 그림을 쓴다(packs.js bodyArtStage)
  const P = WHOLE_PEOPLE[person], id = wholeId(person, ch.stage, pose, preview);
  // 안경은 선글라스를 껴도 그대로 둔다(2026-11-23). 선글라스 겉모습이 생기면 안경 덧그림의 렌즈 색만 바꿔 쓸 자리: r.lens
  // 높은 깃 재킷(ch.outfit = 'jacket'): 재킷 그림이 있는 id면 그 그림·지도·자료를 쓰고, 없으면 기본 옷으로 그린다(깨지지 않는다)
  //   레이스 킷('race')·하프집('halfzip')도 같다. 한 벌 옷 이름이면 그 옷의 그림이 있는 id에서만 쓴다.
  // 내 인물 꾸러미(2026-11-28, packs.js): 저장소 주소가 있고 그 인물 몫을 아직 안 받았으면 그 옷·소품은 빼고 그린다(missing에 적는다).
  //   입은 옷을 바꾸는 쪽(꾸미기)은 받기에 성공한 뒤에만 옷을 바꾸므로, 여기서 빠지는 것은 백업을 되살린 폰·대결 상대·받은 꾸러미가 사라진 때뿐이다.
  const missing = [];
  const kitWant = kitOfOutfit(ch.outfit) && hasKit(kitOfOutfit(ch.outfit), id) ? kitOfOutfit(ch.outfit) : null;
  if (kitWant && !packs.kitReadyFor(person, kitWant)) missing.push(kitPackId(person, kitWant));
  const kitName = kitOfOutfit(ch.outfit), kit = kitWant && !missing.length ? kitName : null;
  const jacket = !!kit;   // (옛 이름: 한 벌 옷을 입고 있는가. 재킷만이 아니다)
  const rid = kit ? id + KITS[kit].suffix : id;
  const glasses = ch.look.eyewear === 'glasses' && !!glassesSrc(rid);
  const hairColor = ch.look.hairColor || 'black', skin = ch.look.skin || P.skin;
  // 옷 배색(ch.outfit = 'basic'|'dawn'|'sunset'|'winter')·신발 색(겉모습 skinColors.shoes, 없으면 성능 신발 색)·가슴 번호표(ch.bib = 번호)
  const outfit = kit ? (OUTFIT_PALETTES[ch.outfit] ? ch.outfit : KITS[kit].outfit) : (!kitName && OUTFIT_PALETTES[ch.outfit] ? ch.outfit : 'basic');   // 한 벌 옷의 배색 이름은 그 옷 그림이 있을 때만 쓴다
  // 코디(2026-11-26): 한 벌 옷에 맞춘 신발·밑창·양말 색. 이용자가 고른 신발·양말 색(겉모습)이 있으면 그것이 먼저다(신발 색을 바꾸면 밑창 색은 뺀다).
  const coordi = kit ? coordiOf(KITS[kit].outfit) : null;
  const pickedShoes = ch.skinColors?.shoes ?? null;
  const shoeHex = (clothStatsOf(rid) && (pickedShoes ?? coordi?.shoes ?? SHOE_TINTS[ch.equipped?.shoes])) || null;
  const soleHex = clothStatsOf(rid) && !pickedShoes ? coordi?.sole ?? null : null;
  const socksHex = (clothStatsOf(rid) && (ch.skinColors?.socks ?? coordi?.socks)) || null;
  // 머리 소품(ch.head = 'beanie-ivory'|'cap-black'|'cap-cream'): 모든 옷에서 같은 덧그림을 얹는다
  let head = isHead(ch.head) && extrasOf(person) ? ch.head : null;   // 머리 소품 그림이 없는 인물(PEOPLE의 extras: false)은 빼고 그린다(2026-12-05 저녁부터는 32명 모두 있음)
  if (head && !packs.headReadyFor(person, head)) { missing.push(headPackId(person, head)); head = null; }
  // 가슴 패치(ch.patch = 카탈로그 patch-* id)는 번호표와 같은 자리라 하나만 그린다(패치가 먼저). 번호표 자리가 없는 그림이면 달지 않는다.
  const patch = ch.patch && /^patch-[a-z0-9-]+$/.test(ch.patch) && bibOf(rid) ? ch.patch : null;
  const bib = !patch && ch.bib && bibOf(rid) ? String(ch.bib).slice(0, 5) : null;
  const r = { whole: true, person, id: rid, baseId: id, jacket, kit, patch, missing, soleHex, socksHex, head, src: wholeSrc(person, ch.stage, pose, false, kit, preview), srcSmall: wholeSrc(person, ch.stage, pose, true, kit, preview), baseSrc: wholeSrc(person, ch.stage, pose, false, false, preview), baseSrcSmall: wholeSrc(person, ch.stage, pose, true, false, preview), pose, character: ch,
    hairColor, skin, baseSkin: P.skin, glasses, lens: null, outfit, shoeHex, bib, exactLook: (ch.look.eyewear !== 'glasses' || glasses) };
  if (face) {
    r.face = face;
    r.skin = r.baseSkin;
    const fg = ch.look.eyewear === 'glasses' ? faceGlasses(face, rid) : null;   // 묶음에 그 그림의 안경 층이 없으면 안경 없이
    r.glasses = !!fg; r.faceGlasses = fg; r.exactLook = ch.look.eyewear !== 'glasses' || !!fg;
    r.tintStats = faceStats(face, rid, id);
    for (const k of ['src', 'srcSmall', 'baseSrc', 'baseSrcSmall']) r[k] = faceSwap(face, r[k]) ?? r[k];
  }
  return r;
}
const CUT_POSE_SET = new Set(['run1b', 'run-mid', 'run2', 'run-mid2']);
// 닮은 러너의 겹 그림(칠할 자리·옷 자리·안경): 묶음에 있으면 묶음 것, 없으면 기본 인물 것(몸은 같다)
const fx = (r, url) => (r.face ? faceSwap(r.face, url) ?? url : url);

const cache = new Map();
function loadImg(src) {
  if (!cache.has(src)) {
    cache.set(src, new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => { cache.delete(src); rej(new Error('캐릭터 그림을 못 불러옴: ' + src)); };   // 실패는 기억하지 않는다(다음에 다시 받기)
      // 다른 출처 그림(개발 브라우저의 꾸러미 저장소·폰 흉내 점검의 가짜 자료 폴더)은 CORS로 읽어야 칠하기·인증 저장 때 캔버스가 더럽혀지지 않는다.
      //   폰의 받은 꾸러미는 convertFileSrc 주소라 앱과 같은 출처다(이 줄이 필요 없다).
      try { if (typeof location !== 'undefined' && new URL(src, location.href).origin !== location.origin) im.crossOrigin = 'anonymous'; } catch { /* 그대로 */ }
      im.src = src;
    }));
  }
  return cache.get(src);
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
// 전신 완성 그림 → 캔버스. 키(heightScale)는 그림 전체를 같은 비율로 키우고 줄인다(머리만 따로 늘이지 않는다).
// 상반신은 서기 그림의 위쪽(머리~허리)을 자른다. 발 아래에 옅은 그림자를 그린다(o.shadow: false로 끔, 작은 크기는 기본 끔).
// 고른 머리색·피부·안경을 입힌 전신 그림(캔버스). 모습을 바꿀 때 한 번 칠해 기억해 둔다(본기지 결정 2026-11-23).
//   칠할 자리 지도(마스크)는 그림마다 미리 만든 것(whole/<id>-mask.webp), 안경은 얼굴 둘레 덧그림(whole/<id>-glasses.webp).
const lookCache = new Map();   // 키: 그림 경로|머리색|피부|안경 → Promise<캔버스 또는 그림>
const LOOK_CACHE_MAX = 48;
function wholeLook(r, small) {
  const src = small ? r.srcSmall : r.src;
  const dressed = (r.outfit !== 'basic' && !isKitBase(r.outfit)) || r.shoeHex || r.soleHex || r.socksHex || r.bib || r.patch;   // 재킷은 그림 자체가 다르다(배색 칠하기는 아직 없음)
  const plain = r.hairColor === 'black' && r.skin === r.baseSkin && !r.glasses && !dressed && !r.head;
  if (plain) return loadImg(src);
  const key = [src, r.hairColor, r.skin, r.glasses ? 'g' : '', r.jacket ? 'j:' + r.outfit : r.outfit, r.shoeHex || '', r.soleHex || '', r.socksHex || '', r.head || '', r.bib || '', r.patch || ''].join('|');
  if (!lookCache.has(key)) {
    const job = (async () => {
      const [im, mask, gl] = await Promise.all([loadImg(src), loadImg(fx(r, maskSrc(r.id))), r.glasses ? loadImg(r.faceGlasses ? r.faceGlasses.src : glassesSrc(r.id)) : null]);
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      if (gl) { const [x, y, w, h] = r.faceGlasses ? r.faceGlasses.box : glassesBox(r.id), s = c.height / 1080; g.drawImage(gl, x * s, y * s, w * s, h * s); }
      tintCanvas(c, mask, { hair: r.hairColor, skin: r.skin, base: r.baseSkin, stats: r.tintStats || statsOf(r.id) || undefined });
      if (dressed && clothStatsOf(r.id)) {
        const [cloth, zone, bibImg, patchImg] = await Promise.all([loadImg(fx(r, clothSrc(r.id))), loadImg(fx(r, zoneSrc(r.id))),
          r.bib || r.patch ? loadImg(bibSrc(r.pose)) : null, r.patch ? loadImg(patchSrc(r.patch, r.pose)).catch(() => null) : null]);
        tintCloth(c, cloth, zone, { palette: OUTFIT_PALETTES[r.outfit], shoe: r.shoeHex ? hexToLab(r.shoeHex) : null,
          sole: r.soleHex ? hexToLab(r.soleHex) : null, socks: r.socksHex ? hexToLab(r.socksHex) : null, mask, stats: clothStatsOf(r.id) });
        if (bibImg && r.bib) drawBib(c, bibImg, cloth, bibOf(r.id), r.bib);
        else if (bibImg && patchImg) drawPatch(c, patchImg, bibImg, cloth, bibOf(r.id));   // 패치 그림이 안 불러와지면 패치만 빠진다
      }
      if (r.head) {   // 머리 소품은 맨 위(안경 테 위로). 덧그림이 안 불러와지면 소품만 빠진다
        // 달리기 가운데·반대 걸음 컷은 첫 컷의 덧그림을 그 컷의 머리 자리로 옮겨 얹는다(2026-12-06, whole-cut-extras.js)
        const move = cutHeadOf(r.baseId);
        const hd = await loadImg(headSrc(move ? r.baseId.replace(/-(run-mid2?|run1b|run2)$/, '-run') : r.baseId, r.head)).catch(() => null);
        if (hd) {
          const ht = document.createElement('canvas'); ht.width = c.width; ht.height = c.height;
          const hg = ht.getContext('2d');
          if (move) { const [ox, oy, sc] = move, s = c.height / 1080; hg.drawImage(hd, ox * s, oy * s, c.width * sc, c.height * sc); }
          else hg.drawImage(hd, 0, 0, c.width, c.height);
          try { trimHatHair(c, mask, ht); } catch { /* 지우기에 실패해도 모자는 얹는다 */ }   // 모자 밖으로 삐져나온 가는 머리 띠(hat-trim.js)
          g.drawImage(ht, 0, 0);
        }
      }
      return c;
    })();
    job.catch(() => lookCache.delete(key));
    lookCache.set(key, job);
    if (lookCache.size > LOOK_CACHE_MAX) lookCache.delete(lookCache.keys().next().value);   // 오래된 것부터 잊는다
  }
  return lookCache.get(key);
}

async function wholeImage(r, px, k, size, pose, heightScale, o) {
  let im;
  try { im = await wholeLook(r, px * heightScale <= 360); }
  catch {   // 마스크가 없으면 그린 그대로. 재킷 그림 자체가 안 불러와지면 기본 옷 그림으로(깨진 그림이 나가지 않게)
    const small = px * heightScale <= 360;
    try { im = await loadImg(small ? r.srcSmall : r.src); }
    catch (e) { if (!r.jacket) throw e; im = await loadImg(small ? r.baseSrcSmall : r.baseSrc); }
  }
  const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height;
  let sy = 0, sh = H;
  if (pose === 'portrait') { sy = Math.round(H * 0.13); sh = Math.round(H * 0.47); }
  const hh = pose === 'portrait' ? px : px * heightScale;
  let c = document.createElement('canvas');
  c.height = Math.max(1, Math.round(hh)); c.width = Math.max(1, Math.round(W * hh / sh));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const shadow = o.shadow ?? size > 200;
  if (shadow && pose !== 'portrait') {
    const cx = c.width / 2, cy = c.height * 0.982, rx = c.width * (String(pose).startsWith('run') ? 0.36 : 0.4), ry = c.height * 0.016;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
    gr.addColorStop(0, 'rgba(30,30,50,0.22)'); gr.addColorStop(1, 'rgba(30,30,50,0)');
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.translate(-cx, -cy);
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rx, 0, Math.PI * 2); g.fill(); g.restore();
  }
  // 많이 줄일 때는 두 번에 나눠 줄여야 덜 거칠다
  let src = im, sx = 0, sw = W;
  if (sh / c.height > 2.5) {
    const mid = document.createElement('canvas');
    mid.width = Math.round(sw / 2); mid.height = Math.round(sh / 2);
    const mg = mid.getContext('2d'); mg.imageSmoothingQuality = 'high';
    mg.drawImage(im, 0, sy, sw, sh, 0, 0, mid.width, mid.height);
    src = mid; sy = 0; sw = mid.width; sh = mid.height;
  }
  g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const outline = o.outline ?? outlineDefault;
  if (outline && size <= 200) c = whiteEdge(c, Math.max(1.5, size / 60) * k, o.outlineColor);
  c.dataset.whole = r.person;
  return c;
}

export async function image(ch, pose = 'stand', o = {}) {
  const size = o.size || 400;
  const n = normalize(ch);
  const k = Math.min(4, Math.max(1, o.scale || 1)), px = size * k;
  const heightScale = pose === 'portrait' ? 1 : opts.heightScale(n);
  const r = resolve(n, pose, size);
  const c = await wholeImage(r, px, k, size, pose, heightScale, o);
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
  const size = o.size || 160, count = o.count || RUN_COUNT;
  const k = Math.min(4, Math.max(1, o.scale || 1));
  const n = normalize(ch);
  let out;
  {   // 전신 인물: 달리기 그림(가운데·둘째 컷이 있으면 3컷 4박)을 run-motion.js 곡선으로 움직인다. 몸 그림은 늘이거나 줄이지 않는다(2026-11-26·27)
    const io = { size, scale: k, outline: o.outline, outlineColor: o.outlineColor, shadow: false };
    const cuts = await runCutImages(n, io);
    const base = cuts.run, has = hasOfImages(cuts);
    const px = base.height, W = Math.max(...Object.values(cuts).map(c => c.width));
    const top = Math.ceil(px * AMP) + 1;                               // 가장 높이 뜰 자리
    const side = Math.ceil(px * Math.sin(TILT * Math.PI / 180)) + 1;  // 기울 때 머리가 나갈 자리
    const shadow = o.shadow ?? size > 200;
    out = [];
    for (let i = 0; i < count; i++) {
      const phase = i / count, q = runPose(phase), cut = cutAt(phase, has), im = cuts[cut];
      const c = document.createElement('canvas');
      c.width = W + side * 2; c.height = px + top;
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      const cx = c.width / 2, foot = c.height;
      if (shadow) {   // 땅 그림자: 땅에 붙으면 크고 진하게, 뜨면 작고 옅게
        const sh = shadowOf(phase), rx = W * 0.36 * sh.scale, ry = px * 0.016 * sh.scale, cy = foot - px * 0.018;
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
        gr.addColorStop(0, `rgba(30,30,50,${(0.22 * sh.alpha).toFixed(3)})`); gr.addColorStop(1, 'rgba(30,30,50,0)');
        g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.translate(-cx, -cy);
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rx, 0, Math.PI * 2); g.fill(); g.restore();
      }
      g.save();
      g.translate(cx, foot - q.lift * AMP * px);    // 발 자리를 축으로
      g.rotate(q.tilt * Math.PI / 180);
      g.drawImage(im, -im.width / 2, -px + (im.dy || 0));
      g.restore();
      c.dataset.step = String(q.step);
      c.dataset.cut = cut;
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
// 이 캐릭터의 전신 그림 주소 (달리기 결과·성장 화면처럼 <img>로 바로 쓰는 곳용). 색 칠하기(머리색·옷 배색)는 안 된 그린 그대로의 그림.
export function figureSrc(ch, pose = 'stand', small = false) {
  const n = normalize(ch);
  if (faceFor(n)) { const r = resolve(n, pose); return small ? r.srcSmall : r.src; }   // 닮은 러너: 묶음의 그림
  const person = personOf(n);
  const kit = kitOfOutfit(n.outfit);
  return wholeSrc(person, n.stage, pose, small, kit && hasKit(kit, wholeId(person, n.stage, pose)) && packs.kitReadyFor(person, kit) ? kit : false);
}

// 내 인물 꾸러미(2026-11-28): 이 차림을 그리는 데 필요한 꾸러미 id(받았든 안 받았든). o.person으로 다른 인물(헤어를 바꾸려 할 때)을 물을 수 있다.
//   o.outfits·o.heads: 더 받아 둘 옷 이름(ch.outfit 값)·머리 소품 이름(가진 옷들). 저장소 주소가 비어 있으면 늘 [].
export function packsForLook(ch, o = {}) {
  if (!packs.enabled()) return [];
  const n = normalize(ch);
  const person = o.person || personOf(n);
  const kitOf = outfit => { const k = kitOfOutfit(outfit); return k && hasKit(k, wholeId(person, 1, 'stand')) ? k : null; };
  return packs.packsFor(person, {
    kits: [kitOf(n.outfit), ...(o.outfits || []).map(kitOf)],
    heads: extrasOf(person) ? [isHead(n.head) ? n.head : null, ...(o.heads || []).filter(isHead)] : [],   // 소품 그림이 없는 인물은 받을 꾸러미도 없다
  });
}
// 이 차림에서 아직 안 받아 빠지는 꾸러미 id
export const missingPacks = (ch, o = {}) => packsForLook(ch, o).filter(id => !packs.ready(id));
export function hasRunCycle(_ch) { return false; }   // 대결 화면(game/lib/watch.js)이 쓴다. 컷마다 다른 동작 그림이 생기면 true로(그때 대결 화면의 CSS 튕김이 꺼진다)

// 이 캐릭터의 지금 차림으로 쓸 수 있는 달리기 컷 (2026-11-26·27). → { first: 움직일 때 첫 컷(run1b), mid: 가운데(run-mid), run2: 둘째(run2), mid2: 반대 가운데(run-mid2) }
//   그림이 있는 id(run-cuts.js)이고 첫 컷과 똑같은 차림을 그릴 수 있을 때만 그 컷을 쓴다. 아니면 빼고, 둘 다 빠지면 한 장(두 컷이 서로 달라 깜빡이지 않게).
//   한 벌 옷은 컷용 그림이 아직 없어 뺀다. 안경·머리 소품·번호표·패치·옷 배색·신발 색은 그 컷의 자료가 있을 때만
//   (2026-12-06: 안경 whole-cut-glasses.js, 머리 소품·번호표 whole-cut-extras.js 자료가 생겼다).
export function runCutsOf(ch) {
  const r = resolve(ch, 'run');
  const none = { first: false, mid: false, run2: false, mid2: false };
  if (r.kit) return none;
  const ok = id => {
    if (!hasCutId(id)) return false;
    if (r.face && !faceHasId(r.face, id)) return false;   // 닮은 러너: 묶음에 그 컷이 있을 때만
    if (r.glasses && !(r.face ? faceGlasses(r.face, id) : glassesBox(id))) return false;
    if (r.head && !cutHeadOf(id)) return false;
    if ((r.bib || r.patch) && !bibOf(id)) return false;
    const dressed = r.outfit !== 'basic' || r.shoeHex || r.soleHex || r.socksHex || r.bib || r.patch;
    return !dressed || !!clothStatsOf(id);
  };
  const has = { mid: ok(r.baseId + '-mid'), run2: ok(r.baseId + '2'), mid2: ok(r.baseId + '-mid2') };
  // 첫 컷 바꿔 끼우기(run1b)는 다른 컷이 있어 컷으로 움직일 때만(cutAt과 같은 규칙)
  return { first: (has.mid || has.run2 || has.mid2) && ok(r.baseId + '1b'), ...has };
}
export const run2Of = ch => runCutsOf(ch).run2;   // (11-26 이름, 남겨 둠)

// 달리기 컷 그림들 → { run, run1b?, 'run-mid'?, run2?, 'run-mid2'? } (캔버스). 못 불러오거나 첫 컷과 높이가 다른 컷은 뺀다. 컷마다 세로 보정(.dy, 캔버스 px)
const CUT_POSES = [['run1b', 'first'], ['run-mid', 'mid'], ['run2', 'run2'], ['run-mid2', 'mid2']];
const hasOfImages = cuts => {
  const has = Object.fromEntries(CUT_POSES.map(([cut, key]) => [key, !!cuts[cut]]));
  if (!has.mid && !has.run2 && !has.mid2) has.first = false;   // 다른 컷이 다 빠지면 바꿔 끼운 첫 컷도 쓰지 않는다(멈춘 그림과 같은 한 장)
  return has;
};
async function runCutImages(n, io) {
  const out = { run: await image(n, 'run', io) };
  const has = runCutsOf(n), base = resolve(n, 'run').baseId;
  for (const [cut, key] of CUT_POSES) {
    const on = has[key];
    if (!on) continue;
    try {
      const c = await image(n, cut, io);
      if (c.height !== out.run.height) continue;
      c.dy = cutDy(base.replace(/-run$/, '-' + cut)) * c.height / 1080;   // 그림 틀 높이 1080 기준 값을 이 캔버스 크기로
      out[cut] = c;
    } catch { /* 이 컷만 빼고 간다 */ }
  }
  return out;
}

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
  return assetUrl(file);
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
    loadImg(assetUrl(`${P.base}-run-${i + 1}${suf}.webp`))));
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

// 아직 안 만난 펫의 실루엣 (2026-11-22). 그 품종의 다 큰 서 있기 그림(높이 240)의 모양(알파)만 써서 캔버스로 그린다.
//   예전: 작은 그림(높이 96)에 CSS brightness(0) opacity(.3) → 폰(배율 3)에서 뿌옇고, 털 가장자리의 반투명 찌꺼기·바닥 그림자가 얼룩으로 남고,
//   배경색에 따라 진하기가 달라졌다. 지금: 가장자리를 다듬은 불투명한 한 덩어리 + 위에서 오는 은은한 빛 + 바깥 테두리 빛.
//   size = CSS 높이(px), scale = 기기 배율(기본 pixelScale()). 캔버스의 style.height를 size로 둔다. 색은 그림 안의 값(화면 토큰과 무관).
const silCache = new Map();
export async function petSilhouette(petId, o = {}) {
  const size = o.size || 96, k = Math.min(3, Math.max(1, o.scale || pixelScale()));
  const src = petImageSrc(PET_SET[petId] ? petId : 'pet-dog', { stage: 3, pose: 'stand' });
  const key = [src, size, k].join('|');
  if (!silCache.has(key)) silCache.set(key, (async () => {
    const im = await loadImg(src);
    const pad = Math.round(size * 0.05 * k);                   // 테두리 빛 자리
    const ph = Math.round(size * k) - pad * 2, pw = Math.max(1, Math.round(im.naturalWidth * ph / im.naturalHeight));
    // 1) 모양: 알파를 살짝 흐리게 한 뒤 문턱으로 다시 세운다 → 털 끝 찌꺼기·작은 구멍이 정리되고 가장자리가 매끈
    const a = document.createElement('canvas'); a.width = pw + pad * 2; a.height = ph + pad * 2;
    const ag = a.getContext('2d', { willReadFrequently: true });
    ag.filter = `blur(${(0.9 * k).toFixed(1)}px)`;
    ag.drawImage(im, pad, pad, pw, ph);
    ag.filter = 'none';
    const d = ag.getImageData(0, 0, a.width, a.height), px = d.data;
    for (let i = 3; i < px.length; i += 4) { const t = Math.min(1, Math.max(0, (px[i] / 255 - 0.38) / 0.24)); px[i] = 255 * t * t * (3 - 2 * t); }
    ag.putImageData(d, 0, 0);
    // 2) 채우기: 위는 조금 밝은 남색 → 아래는 짙게 (모든 품종 같은 색·같은 밝기)
    const fill = document.createElement('canvas'); fill.width = a.width; fill.height = a.height;
    const fg = fill.getContext('2d');
    fg.drawImage(a, 0, 0);
    fg.globalCompositeOperation = 'source-in';
    const gr = fg.createLinearGradient(0, pad, 0, pad + ph);
    gr.addColorStop(0, '#5b6384'); gr.addColorStop(1, '#2e3349');
    fg.fillStyle = gr; fg.fillRect(0, 0, fill.width, fill.height);
    //    등줄기 쪽 은은한 빛: 모양을 아래로 조금 밀어 빼면 위쪽 가장자리만 남는다
    const rim = document.createElement('canvas'); rim.width = a.width; rim.height = a.height;
    const rg = rim.getContext('2d');
    rg.drawImage(a, 0, 0); rg.globalCompositeOperation = 'destination-out'; rg.drawImage(a, 0, Math.max(1, 1.6 * k));
    rg.globalCompositeOperation = 'source-in'; rg.fillStyle = 'rgba(214,222,255,0.55)'; rg.fillRect(0, 0, rim.width, rim.height);
    fg.globalCompositeOperation = 'source-atop'; fg.drawImage(rim, 0, 0);
    // 3) 바깥 테두리 빛(따뜻한 색, 흐리게) → "누구일까" 하는 느낌. 배경이 밝든 어둡든 모양이 읽힌다
    const out = document.createElement('canvas'); out.width = a.width; out.height = a.height;
    const og = out.getContext('2d');
    og.filter = `blur(${(2.4 * k).toFixed(1)}px)`;
    const glow = document.createElement('canvas'); glow.width = a.width; glow.height = a.height;
    const gg = glow.getContext('2d'); gg.drawImage(a, 0, 0); gg.globalCompositeOperation = 'source-in'; gg.fillStyle = 'rgba(255,196,110,0.75)'; gg.fillRect(0, 0, glow.width, glow.height);
    og.drawImage(glow, 0, 0);
    og.filter = 'none';
    og.drawImage(fill, 0, 0);
    return out;
  })());
  const job = silCache.get(key);
  job.catch(() => silCache.delete(key));
  const base = await job;
  const c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
  c.getContext('2d').drawImage(base, 0, 0);
  c.style.height = size + 'px'; c.style.width = 'auto'; c.style.maxWidth = '100%'; c.style.objectFit = 'contain';
  c.dataset.silhouette = petId;
  return c;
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
.rn-char.rn-run>canvas{animation:rn-stride ${STRIDE_MS}ms linear infinite;transform-origin:50% 100%;}
.rn-char.rn-run>canvas.rn-cut-extra{position:absolute;left:0;right:0;bottom:0;margin:0 auto;}
.rn-char.rn-run>.rn-shadow{position:absolute;left:50%;bottom:.2%;width:72%;height:3.2%;border-radius:50%;background:radial-gradient(closest-side,rgba(30,30,50,.22),rgba(30,30,50,0));animation:rn-stride-shadow ${STRIDE_MS}ms linear infinite;pointer-events:none;}
${cssKeyframes()}
@media (prefers-reduced-motion: reduce){.rn-char.rn-run>canvas,.rn-char.rn-run>.rn-shadow{animation:none!important}.rn-char.rn-run>canvas.rn-cut-extra{display:none}}
.rn-char .rn-pet{position:absolute;bottom:0;right:-40%;height:24%;}
.rn-char .rn-pet--cat{height:36%;right:-36%;}
.rn-char .rn-pet--run{right:auto;left:-22%;width:auto;z-index:-1;}
.rn-char.rn-whole .rn-pet{right:-62%;}
.rn-char.rn-whole .rn-pet--cat{right:-50%;}
.rn-char.rn-whole .rn-pet--run{right:auto;left:-46%;}
`;
  document.head.appendChild(s);
}

// 컷 묶음마다 opacity 박자 @keyframes를 한 번씩 넣는다(run-motion.js cutKeyframes)
const cutStyled = new Set();
function cutStyle(has) {
  const key = cutKey(has);
  if (cutStyled.has(key)) return; cutStyled.add(key);
  const s = document.createElement('style'); s.textContent = cutKeyframes(has); document.head.appendChild(s);
}

// el 안에 캐릭터를 그린다. 돌려받은 객체로 바꾸거나 지운다.
// 달리기 자세(2026-11-26): 달리기 그림을 run-motion.js 곡선(인증 영상과 같은 움직임)으로 CSS가 움직인다(0.7초에 두 걸음).
//   땅 그림자는 따로 두어 뜨면 작아지고, 가운데·둘째·반대 가운데 컷 그림(runCutsOf)이 있으면 3·4컷으로 번갈아 보인다. 펫 컷은 같은 주기로 넘긴다.
// 움직임 줄이기 설정(prefers-reduced-motion)에서는 그림자를 그린 멈춘 그림 한 장.
const STEP_MS = STRIDE_MS / 8;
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
    const cycle = false;
    // 폰 화면은 픽셀이 2~3배라 캔버스를 그만큼 크게 그리고 CSS 크기는 그대로 둔다(2026-11-20 품질 올리기: 예전에는 1배로 그려 흐렸다)
    const k = o.scale || pixelScale();
    const frames = cycle ? await runFrames(data, { size: state.size, scale: k, count: 8 }) : null;
    const stride = !frames && state.pose === 'run' && !reduced;   // CSS로 움직이는 달리기(그림자는 따로 그린다)
    const c = frames ? frames[0] : await image(data, state.pose, { size: state.size, scale: k, ...(stride ? { shadow: false } : {}) });
    // 가운데·둘째 컷(3컷 4박, run-motion.js cutAt). 못 불러온 컷은 빠진다
    const extra = stride ? await runCutImages(n, { size: state.size, scale: k, shadow: false }) : null;
    const has = extra ? hasOfImages(extra) : null;
    const combo = has && (has.mid || has.run2 || has.mid2) ? cutKey(has) : '';
    if (combo) cutStyle(has);
    const petId = n.equipped.pet;
    const petCuts = state.pose === 'run' && petId && hasPetFrames(petId)
      ? await petFrames(petId, { size: Math.round(state.size * 0.3), scale: k, count: 8, outline: false, stage: o.petStage, wear: o.petWear }) : null;
    if (my !== token) return;
    stop();
    const hs = state.pose === 'portrait' ? 1 : opts.heightScale(n);
    const show = (cv) => { cv.style.height = (cv.height === c.height ? state.size * hs : cv.height / c.height * state.size * hs) + 'px'; cv.style.width = 'auto'; return cv; };
    box.className = 'rn-char' + (stride ? ' rn-run' : '') + (combo ? ' rn-cuts' : '') + (c.dataset.whole ? ' rn-whole' : '');   // 전신 그림은 발 폭이 넓어 펫을 조금 더 떨어뜨린다
    box.replaceChildren(show(c));
    if (stride) {
      if (state.size > 200) { const sh = document.createElement('span'); sh.className = 'rn-shadow'; box.prepend(sh); }   // 큰 그림만 그림자(image()와 같은 기준)
      if (combo) {   // 첫 컷은 제자리, 다른 컷은 겹쳐 두고 opacity 박자로 번갈아 보인다(몸 움직임은 모두 같은 rn-stride)
        const cutAnim = cut => `rn-stride ${STRIDE_MS}ms linear infinite, rn-c-${combo}-${cut} ${STRIDE_MS}ms step-end infinite`;
        c.style.animation = cutAnim('run');   // 첫 컷(run1b가 있으면 늘 감춰지고 run1b가 그 박자에 보인다)
        for (const [cut] of CUT_POSES) {
          const cv = extra[cut]; if (!cv) continue;
          cv.classList.add('rn-cut-extra'); cv.dataset.cut = cut;
          cv.style.height = state.size * hs + 'px'; cv.style.width = 'auto';
          if (cv.dy) cv.style.bottom = -(cv.dy / cv.height * state.size * hs) + 'px';
          cv.style.animation = cutAnim(cut);
          box.appendChild(cv);
        }
      }
    }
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
    update(newData, newOpts = {}) { if (newData) data = newData; state = { ...state, ...newOpts }; o = { ...o, ...newOpts }; return draw(); },   // o도 바꾼다: 펫 모습·꾸미기(o.petStage·o.petWear)를 바꿔도 미리보기에 옛 반다나가 남았다(2026-12-06)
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
//   stage: 캐릭터 자료의 단계(1~9), shown: 지금 그림에 쓰인 단계(몸 변화 표현을 끄면 1)
export function stageOf(ch) {
  const stage = Math.min(9, Math.max(1, Math.round((ch && ch.stage) || 1)));
  const shown = ch && ch.bodyChangeVisible === false ? 1 : stage;
  return { stage, shown, total: 9, name: opts.stage[stage - 1].name };
}

// 머리만 (작은 얼굴 그림용). 전신 그림의 얼굴 둘레를 잘라 쓴다(옛 머리 조립 그림은 없앴다, 2026-11-23).
//   고른 머리색·피부·안경이 반영된 서 있는 그림(1~9단계 중 캐릭터의 단계)에서 머리 부분만 정사각형으로 자른다.
//   size: 캔버스 높이(픽셀). o.scale: image()와 같음. o.accessory는 더 이상 쓰지 않는다(머리 소품은 전신 그림에 그려져 있지 않다).
export async function headImage(ch, o = {}) {
  const n = normalize(ch);
  const px = Math.round((o.size || 160) * Math.min(4, Math.max(1, o.scale || 1)));
  const r = resolve(n, 'stand', px);
  let im;
  try { im = await wholeLook(r, false); } catch { im = await loadImg(r.src); }
  const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height;
  // 머리는 그림 높이의 위쪽 12%~40% 근처, 가로는 가운데. 정사각형으로 자른다.
  const sh = Math.round(H * 0.3), sy = Math.round(H * 0.1), sw = Math.min(W, sh), sx = Math.round((W - sw) / 2);
  const c = document.createElement('canvas');
  c.width = px; c.height = px;
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(im, sx, sy, sw, sh, 0, 0, px, px);
  c.dataset.head = r.person;
  return c;
}

// 그림 파일로 내려받기·공유용 (PNG Blob). 캐릭터는 부품 번호·색 번호(store 'character')로 저장되므로 언제든 다시 만들 수 있다.
export async function toPngBlob(ch, pose = 'stand', o = {}) {
  const c = await image(ch, pose, { size: o.size || 1024 });
  return (await import('../core/png.js')).pngBlob(c);   // 바로 압축(core/png.js)
}
