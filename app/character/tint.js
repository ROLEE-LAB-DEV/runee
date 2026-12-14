// 머리색·피부색 칠하기 (아트 디렉터 방, 2026-11-23 시험). art/전신/도구/recolor.py와 같은 셈.
//   칠할 자리 지도(마스크)는 그림마다 미리(오프라인) 만들어 둔다: R = 머리(0~255), G = 피부(0~255), 경계는 부드럽다.
//   칠하는 법(Lab 색 공간): 밝기의 높낮이(주름·명암)는 그대로, 머리는 평균 밝기·색을 목표로 옮기고, 피부는 고른 피부와 그린 피부의 차이만큼 옮긴다.
//   tintCanvas(canvas, maskImage, { hair, skin, base, stats }) → 같은 캔버스에 칠한다. 기본 머리(black)·같은 피부면 아무것도 안 한다.
//   아직 앱의 기본 경로에 붙이지 않았다(시험용). 붙일지는 본기지 결정.

export const HAIR = {
  black: null,
  brown: { L: 34, g: 1.35, a: 12, b: 20 },
  ash: { L: 40, g: 1.4, a: 6, b: 13 },
  gray: { L: 46, g: 2.1, a: 0, b: 2 },
};
export const SKIN_HEX = { s1: '#f6d3bd', s2: '#e9b896', s3: '#c98e68' };

// sRGB(0~1) ↔ CIE Lab(D65). OpenCV의 실수 RGB2Lab과 같은 식
const Xn = 0.950456, Zn = 1.088754;
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const gam = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fi = t => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
function rgb2lab(r, g, b, out) {
  r = lin(r); g = lin(g); b = lin(b);
  const x = (0.412453 * r + 0.357580 * g + 0.180423 * b) / Xn;
  const y = 0.212671 * r + 0.715160 * g + 0.072169 * b;
  const z = (0.019334 * r + 0.119193 * g + 0.950227 * b) / Zn;
  const fy = f(y);
  out[0] = y > 0.008856 ? 116 * fy - 16 : 903.3 * y;
  out[1] = 500 * (f(x) - fy); out[2] = 200 * (fy - f(z));
}
function lab2rgb(L, a, b, out) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const x = fi(fx) * Xn, y = L > 7.9996 ? fy * fy * fy : L / 903.3, z = fi(fz) * Zn;
  out[0] = gam(3.240479 * x - 1.53715 * y - 0.498535 * z);
  out[1] = gam(-0.969256 * x + 1.875991 * y + 0.041556 * z);
  out[2] = gam(0.055648 * x - 0.204043 * y + 1.057311 * z);
}
const hexLab = h => { const o = [0, 0, 0]; rgb2lab(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255, o); return o; };

export function tintCanvas(canvas, mask, { hair = 'black', skin, base, stats = [15, 4, 3] } = {}) {
  const t = HAIR[hair];
  const d = skin && base && skin !== base ? hexLab(SKIN_HEX[skin]).map((v, i) => (v - hexLab(SKIN_HEX[base])[i]) * (i ? 0.55 : 1)) : null;   // 색(a·b)은 덜 옮긴다(recolor.py와 같음)
  if (!t && !d) return canvas;
  const w = canvas.width, h = canvas.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, w, h), px = img.data;
  const mc = document.createElement('canvas'); mc.width = w; mc.height = h;
  const mg = mc.getContext('2d', { willReadFrequently: true });
  mg.imageSmoothingQuality = 'high';
  mg.drawImage(mask, 0, 0, w, h);
  const mk = mg.getImageData(0, 0, w, h).data;
  const lab = [0, 0, 0], rgb = [0, 0, 0];
  const [Lm, Am, Bm] = stats;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const wh = t ? mk[i] / 255 : 0, ws = d ? mk[i + 1] / 255 : 0;
    if (wh < 0.004 && ws < 0.004) continue;
    rgb2lab(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, lab);
    let [L, A, B] = lab;
    // 머리 지도 가장자리에는 살갗·바탕이 섞인 밝은 점이 있다. 그대로 밝기를 늘리면(회색 g 2.1) 하얗게 타서 이마선·머리 둘레에 흰 테가 생긴다.
    //   머리카락 밝기(L 45 아래)는 그대로, 그보다 밝을수록 덜 칠하고 L 70부터는 칠하지 않는다(2026-11-26 폰 확인).
    const whEdge = L <= 45 ? wh : L >= 70 ? 0 : wh * (70 - L) / 25;
    if (whEdge > 0) {
      const wh = whEdge;
      let Lt = t.L + (L - Lm) * t.g;
      if (Lt > 74) Lt = 74 + (Lt - 74) * 0.3;   // 머리 윤기도 하얗게 타지 않게 위쪽을 눌러 준다(회색은 최대 L 82쯤)
      L = L * (1 - wh) + Lt * wh;
      A = A * (1 - wh) + (t.a + (A - Am) * 0.4) * wh;
      B = B * (1 - wh) + (t.b + (B - Bm) * 0.4) * wh;
    }
    if (ws > 0) { L += d[0] * ws; A += d[1] * ws; B += d[2] * ws; }
    lab2rgb(Math.min(100, Math.max(0, L)), A, B, rgb);
    px[i] = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255);
    px[i + 1] = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255);
    px[i + 2] = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255);
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

// ── 옷·신발 배색 (2026-11-23 시범 1, research/50) ──
//   칠할 자리 지도 whole/<id>-cloth.webp (R 상의, G 하의, B 신발), whole/<id>-zone.webp (R 상의 어깨·소매, G 하의 밑단)
//   배색: [상의 주색, 상의 어깨·소매, 하의 주색, 하의 밑단, 신발] 의 Lab 목표. null이면 그 구역은 그대로.
//   art/전신/도구/cloth.py의 paint_lab과 같은 셈(깊은 그늘은 부드럽게 눌러 밝은 색에서 얼룩이 되지 않게).
export const OUTFIT_PALETTES = {
  basic: null,
  jacket: null,   // 높은 깃 재킷: 그림이 따로라 칠하지 않는다. 나중에 재킷 배색을 입힐 때 이 자리에 Lab 목표를 적는다(jacket.js)
  // 재킷 배색 3종(2026-11-24 준비만, 상품으로는 아직 안 냄. 재킷 옷 지도(-jacket-cloth/-zone)로 시험해 잘 칠해짐: 주황 지퍼선·남색 반바지 유지). 상품을 낼 때 카탈로그에 key 'jacket-forest' 등을 가진 아이템만 더하면 된다.
  'jacket-forest': [[34, -22, 8], [46, -16, 8], null, null, null],     // 숲 초록
  'jacket-charcoal': [[30, 0, 0], [44, 0, 2], null, null, null],       // 숯 회색
  'jacket-wine': [[30, 30, 10], [42, 26, 12], null, null, null],       // 와인
  // 레이스 킷 기념색(2026-12-14 사용자 결정, design/A9 tint-race-gold): 8단계 첫 달성 때 받는다. 팔지 않는다.
  //   레이스 킷 옷 지도(-race-cloth/-zone)에서 상의(몸판·가슴 위)만 금빛으로, 남색 반바지·흰 테두리는 그대로 둔다.
  'race-gold': [[72, 15, 68], [74, 14, 66], null, null, null],
  // 배색 러닝복 6종(2026-11-24 밤샘 그림 2차, 상점). [상의 몸판, 어깨·소매, 하의, 밑단, 신발]
  'river-mint': [[81, -26, 2], [96, -1, 2], [26, -1, -13], [81, -26, 2], null],        // 강변 민트
  'cherry-pink': [[81, 23, 3], [96, 2, 3], [34, 5, -16], [81, 23, 3], null],           // 벚꽃 분홍
  maple: [[62, 34, 50], [91, 2, 15], [25, 1, -2], [62, 34, 50], null],                 // 단풍 주황
  'dawn-slate': [[60, -3, -14], [88, -1, -4], [21, 0, -9], [84, -2, -6], null],        // 새벽 회청
  forest: [[47, -22, 13], [90, -5, 6], [23, -6, 3], [76, -17, 18], null],              // 숲길 초록
  'city-mono': [[18, 1, -2], [95, 0, 0], [12, 1, -2], [95, 0, 0], null],               // 도심 흑백
  dawn: [[70, 2, -22], [88, 0, -6], [30, 4, -26], [85, 0, -4], null],     // 새벽: 하늘색 몸판 + 흰 어깨, 남색 하의 + 흰 밑단
  sunset: [[66, 38, 36], [86, 6, 18], [28, 6, -24], [68, 36, 34], null],  // 노을: 산호색 몸판 + 모래색 어깨, 남색 하의 + 산호 밑단
  winter: [[30, 4, -26], [80, 0, -6], [22, 0, -4], [62, -6, -24], null],  // 겨울: 짙은 남색 몸판 + 밝은 회색 어깨, 먹색 하의 + 하늘 밑단
};
export const hexToLab = hexLab;

function paintRegion(L, A, B, w, t, s) {
  // 한 픽셀: w(0~1) 비율로 목표 t=[L,a,b]로 옮긴다. s=[Lm,Am,Bm] 그 구역 가운데 값
  const up = t[0] - s[0] > 35;
  const k = up ? 14 : 30, gain = up ? 1.5 : 1;
  const nL = Math.min(100, Math.max(0, t[0] + k * Math.tanh((L - s[0]) / k) * gain));
  const nA = t[1] + (A - s[1]) * 0.3, nB = t[2] + (B - s[2]) * 0.3;
  return [L * (1 - w) + nL * w, A * (1 - w) + nA * w, B * (1 - w) + nB * w];
}

// 코디(2026-11-26, 코디꼴.md 3장): sole = 밑창 색(Lab, zone B 지도), socks = 양말 색(Lab, mask B 지도, mask 그림을 함께 넘긴다).
//   신발 갑피는 cloth B × (1 − zone B)로 칠해 밑창 띠를 남긴다(밑창 지도가 없는 옛 옷은 zone B가 0이라 예전과 같다).
//   밑창·양말의 기준(그 구역 가운데 값)은 자료에 없어서 그림마다 한 번 재어 쓴다.
export function tintCloth(canvas, cloth, zone, { palette, shoe, sole = null, socks = null, mask = null, stats }) {
  const P = palette ? [...palette] : [null, null, null, null, null];
  if (shoe) P[4] = shoe;
  if (!mask) socks = null;
  if ((!P.some(Boolean) && !sole && !socks) || !stats) return canvas;
  const w = canvas.width, h = canvas.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(0, 0, w, h), px = img.data;
  const read = im => { const c = document.createElement('canvas'); c.width = w; c.height = h; const cg = c.getContext('2d', { willReadFrequently: true }); cg.imageSmoothingQuality = 'high'; cg.drawImage(im, 0, 0, w, h); return cg.getImageData(0, 0, w, h).data; };
  const cm = read(cloth), zm = read(zone), mm = socks ? read(mask) : null;
  const lab = [0, 0, 0], rgb = [0, 0, 0];
  // 밑창·양말 기준값: 그 구역이 진한(0.5 넘는) 픽셀의 Lab 평균
  const extra = [];
  if (sole || socks) {
    const sum = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (let i = 0; i < px.length; i += 4) {
      if (!px[i + 3]) continue;
      const ws = sole ? (cm[i + 2] / 255) * (zm[i + 2] / 255) : 0, wk = socks ? mm[i + 2] / 255 : 0;
      if (ws < 0.5 && wk < 0.5) continue;
      rgb2lab(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, lab);
      const t = ws >= 0.5 ? sum[0] : sum[1];
      t[0] += lab[0]; t[1] += lab[1]; t[2] += lab[2]; t[3]++;
    }
    extra[0] = sole && sum[0][3] ? [sum[0][0] / sum[0][3], sum[0][1] / sum[0][3], sum[0][2] / sum[0][3]] : null;
    extra[1] = socks && sum[1][3] ? [sum[1][0] / sum[1][3], sum[1][1] / sum[1][3], sum[1][2] / sum[1][3]] : null;
  }
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const top = cm[i] / 255, bot = cm[i + 1] / 255, sh = cm[i + 2] / 255, sk = mm ? mm[i + 2] / 255 : 0;
    if (top < 0.004 && bot < 0.004 && sh < 0.004 && sk < 0.004) continue;
    const zt = zm[i] / 255, zb = zm[i + 1] / 255, zs = zm[i + 2] / 255;
    const ws = [top * (1 - zt), top * zt, bot * (1 - zb), bot * zb, sh * (1 - zs)];
    rgb2lab(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, lab);
    let [L, A, B] = lab, changed = false;
    for (let r = 0; r < 5; r++) {
      if (!P[r] || !stats[r] || ws[r] < 0.004) continue;
      [L, A, B] = paintRegion(L, A, B, ws[r], P[r], stats[r]); changed = true;
    }
    if (sole && extra[0] && sh * zs >= 0.004) { [L, A, B] = paintRegion(L, A, B, sh * zs, sole, extra[0]); changed = true; }
    if (socks && extra[1] && sk >= 0.004) { [L, A, B] = paintRegion(L, A, B, sk, socks, extra[1]); changed = true; }
    if (!changed) continue;
    lab2rgb(Math.min(100, Math.max(0, L)), A, B, rgb);
    px[i] = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255);
    px[i + 1] = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255);
    px[i + 2] = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255);
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

// 가슴 패치(2026-11-24 밤샘 그림): 번호표와 같은 자리·같은 기울기로 얹는다. 패치 그림(<id>-stand|run.webp)은 번호표 그림의 기울기에 맞춰 만들어져 있다.
//   폭은 번호표 폭의 55~65%(번호표보다 작아야 패치로 읽힌다)로 번호표 중심에 맞춘다. 상의 지도 밖(앞으로 나온 팔 위)은 지운다.
export const PATCH_SCALE = 0.42;   // 번호표 너비에 대한 패치 너비(2026-12-06 0.6 → 0.42)
// 2026-12-06: 예전에는 번호표 자리 한가운데(배)에 붙여 "위치가 이상하다"는 지적을 받았다. 크루 패치처럼 왼쪽 가슴(보는 쪽 오른쪽 위)에 작게 붙인다.
export const PATCH_AT = [0.68, -0.32];   // 패치 가운데: 번호표 상자의 너비·높이 비율(위쪽은 음수)
export function drawPatch(canvas, patchImg, bibImg, cloth, box) {
  const s = canvas.height / 1080;
  const [x, y, bw] = box.map(v => v * s), bh = bw * bibImg.naturalHeight / bibImg.naturalWidth;
  const pw = bw * PATCH_SCALE, ph = pw * patchImg.naturalHeight / patchImg.naturalWidth;
  // 반대 걸음 컷(run2)은 앞으로 흔드는 팔이 이 자리를 가려 패치가 팔 뒤로 숨는다(실제 옷처럼). 컷마다 자리를 옮기면 패치가 뛰어 보여 옮기지 않는다(2026-12-06 검수)
  return drawOnChest(canvas, patchImg, cloth, x + bw * PATCH_AT[0] - pw / 2, y + bh * PATCH_AT[1] - ph / 2, pw, ph, null);
}

// 가슴 번호표: 번호표 그림을 [x, y, w](큰 그림 1080 좌표) 자리에 얹고 번호를 찍는다. 상의 지도 밖(앞으로 나온 팔 위)은 지운다.
export function drawBib(canvas, bibImg, cloth, box, num) {
  const s = canvas.height / 1080;
  const [x, y, bw] = box.map(v => v * s), bh = bw * bibImg.naturalHeight / bibImg.naturalWidth;
  const t = document.createElement('canvas'); t.width = canvas.width; t.height = canvas.height;
  const tg = t.getContext('2d', { willReadFrequently: true });
  tg.imageSmoothingQuality = 'high';
  tg.drawImage(bibImg, x, y, bw, bh);
  tg.fillStyle = 'rgba(40,44,60,0.92)'; tg.textAlign = 'center'; tg.textBaseline = 'middle';
  tg.font = `700 ${Math.round(bh * 0.42)}px system-ui, sans-serif`;
  tg.fillText(String(num), x + bw / 2, y + bh * 0.58);
  return clipToTop(canvas, t, tg, cloth, x, y, bw, bh);
}
function drawOnChest(canvas, img, cloth, x, y, w, h) {
  const t = document.createElement('canvas'); t.width = canvas.width; t.height = canvas.height;
  const tg = t.getContext('2d', { willReadFrequently: true });
  tg.imageSmoothingQuality = 'high';
  tg.drawImage(img, x, y, w, h);
  return clipToTop(canvas, t, tg, cloth, x, y, w, h);
}
function clipToTop(canvas, t, tg, cloth, x, y, bw, bh) {
  // 상의 지도(R)로 잘라 내기
  const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y)), x1 = Math.min(t.width, Math.ceil(x + bw)), y1 = Math.min(t.height, Math.ceil(y + bh));
  if (x1 <= x0 || y1 <= y0) return canvas;
  const m = document.createElement('canvas'); m.width = t.width; m.height = t.height;
  const mg = m.getContext('2d', { willReadFrequently: true }); mg.drawImage(cloth, 0, 0, t.width, t.height);
  const md = mg.getImageData(x0, y0, x1 - x0, y1 - y0).data, td = tg.getImageData(x0, y0, x1 - x0, y1 - y0);
  for (let i = 0; i < td.data.length; i += 4) td.data[i + 3] = td.data[i + 3] * Math.min(1, md[i] / 200);
  tg.putImageData(td, x0, y0);
  canvas.getContext('2d').drawImage(t, 0, 0);
  return canvas;
}
