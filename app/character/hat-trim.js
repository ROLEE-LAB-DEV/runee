// 모자 둘레로 삐져나온 가는 머리 띠 지우기 (2026-12-06 본기지, 사용자 지적 "모자 씌웠는데 머리가 삐져나온다")
//   모자 덧그림이 원래 머리 윤곽보다 조금 작거나(첫 컷), 컷마다 머리 모양이 달라(가운데·반대 걸음 컷) 모자 가장자리 밖으로
//   머리카락이 가는 띠로 비쳤다. 새 그림 없이, 그림을 칠할 때 아래 두 가지 머리만 지운다(투명하게).
//   ① 모자 꼭대기 윤곽보다 위로 나온 가는 머리(두꺼운 뭉치 = 올림머리·반묶음 뭉치는 남긴다)
//   ② 모자 바깥 윤곽 밖에서, 모자 옆을 따라(가로로 바로 옆) 붙어 배경에 닿은 가는 머리. 모자 높이 위쪽 80% 안에서만
//      (앞머리는 얼굴에 닿아, 챙 밑·챙과 몸통 사이 머리는 윤곽 안이라, 목덜미 머리는 아래쪽이라 걸리지 않는다)
//   검수 기록: briefs/점검-2026-12-06-대결캐릭터.md 9절(32명 × 모자 3종 × 서기·달리기 세 컷을 확대해 봄).
const D = 26;   // ① 모자에서 이만큼(1080 틀 px) 안의 머리만 본다
const K = 16;   // 이보다 굵은 머리 뭉치는 남긴다(열기 연산 크기). 34면 서기 그림의 작은 올림머리 뭉치까지 지웠다
const E = 8;    // ② 배경·모자에서 이만큼 안

// 정사각 창 최대(팽창)·최소(침식). 값은 0/1
function morph(src, w, h, r, grow) {
  if (r <= 0) return src.slice();
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {   // 가로
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let v = grow ? 0 : 1;
      const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
      for (let i = a; i <= b; i++) { const s = src[row + i]; if (grow ? s : !s) { v = grow ? 1 : 0; break; } }
      tmp[row + x] = v;
    }
  }
  for (let x = 0; x < w; x++) {   // 세로
    for (let y = 0; y < h; y++) {
      let v = grow ? 0 : 1;
      const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
      for (let i = a; i <= b; i++) { const s = tmp[i * w + x]; if (grow ? s : !s) { v = grow ? 1 : 0; break; } }
      out[y * w + x] = v;
    }
  }
  return out;
}
const dilate = (m, w, h, r) => morph(m, w, h, r, true);
function dilateX(m, w, h, r) {   // 가로로만 팽창
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
    for (let i = a; i <= b; i++) if (m[y * w + i]) { out[y * w + x] = 1; break; }
  }
  return out;
}
const open = (m, w, h, r) => dilate(morph(m, w, h, r, false), w, h, r);

// 볼록 둘레 안쪽 = 1 (줄마다 가장 왼쪽·오른쪽 점으로 볼록 껍질을 만들어 채운다)
function convexHullMask(m, w, h) {
  const pts = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (m[y * w + x]) { if (a < 0) a = x; b = x; }
    if (a >= 0) { pts.push([a, y]); if (b !== a) pts.push([b, y]); }
  }
  const out = new Uint8Array(w * h);
  if (pts.length < 3) return out;
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  const poly = lower.slice(0, -1).concat(upper.slice(0, -1));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.beginPath(); poly.forEach(([x, y], i) => (i ? g.lineTo(x + 0.5, y + 0.5) : g.moveTo(x + 0.5, y + 0.5))); g.closePath(); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
  const d = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) out[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return out;
}

// canvas: 칠한 전신 그림(모자 얹기 전). mask: 그 그림의 칠할 자리 지도(R = 머리). hat: canvas와 같은 크기에 모자만 그린 캔버스
export function trimHatHair(canvas, mask, hat) {
  const W = canvas.width, H = canvas.height, s = H / 1080;
  const hg = hat.getContext('2d', { willReadFrequently: true });
  const hatAll = hg.getImageData(0, 0, W, H).data;
  let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (hatAll[(y * W + x) * 4 + 3] > 20) {
    if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
  }
  if (bx1 < 0) return;
  const d = Math.max(3, Math.round(D * s)), k = Math.max(1, Math.round(K * s / 2)), e = Math.max(2, Math.round(E * s));
  const far = Math.max(3, Math.round(70 * s)), m = Math.max(d + k, far) + 4;   // 작은 조각 찾기(모자에서 70px 안)까지 담는다
  const rx = Math.max(0, bx0 - m), ry = Math.max(0, by0 - m), rw = Math.min(W, bx1 + m + 1) - rx, rh = Math.min(H, by1 + m + 1) - ry;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const img = g.getImageData(rx, ry, rw, rh);
  const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
  const mg = mc.getContext('2d', { willReadFrequently: true }); mg.drawImage(mask, 0, 0, W, H);
  const mk = mg.getImageData(rx, ry, rw, rh).data;
  const n = rw * rh, ha = new Uint8Array(n), hair = new Uint8Array(n), bg = new Uint8Array(n);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const i = y * rw + x, j = i * 4, a = img.data[j + 3];
    ha[i] = hatAll[((y + ry) * W + x + rx) * 4 + 3] > 20 ? 1 : 0;
    bg[i] = a < 10 ? 1 : 0;
    // 머리 지도가 머리 가장자리를 다 못 덮어(비니 둘레 검은 테두리의 약 70%), 얼굴이 아닌 어두운 픽셀도 머리로 본다
    const lum = (img.data[j] + img.data[j + 1] + img.data[j + 2]) / 3;
    hair[i] = a > 0 && (mk[j] > 100 || (lum < 90 && mk[j + 1] < 100)) ? 1 : 0;
  }
  // ①: 열마다 모자 꼭대기(가장 위 모자 픽셀)보다 위의 머리. 모자가 없는 열은 보지 않는다(챙과 몸통 사이 머리는 꼭대기 아래라 남는다)
  const ytop = new Int32Array(rw).fill(-1);
  for (let x = 0; x < rw; x++) for (let y = 0; y < rh; y++) if (ha[y * rw + x]) { ytop[x] = y; break; }
  let hy0 = rh, hy1 = -1;
  for (let i = 0; i < n; i++) if (ha[i]) { const y = (i / rw) | 0; if (y < hy0) hy0 = y; if (y > hy1) hy1 = y; }
  const upperY = hy0 + 0.8 * (hy1 - hy0);   // ②는 모자 높이의 위쪽 80% 안에서만(목덜미 머리는 남긴다)
  const above = new Uint8Array(n), out = new Uint8Array(n);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const i = y * rw + x;
    out[i] = hair[i] && !ha[i] ? 1 : 0;
    above[i] = out[i] && ytop[x] >= 0 && y < ytop[x] - 3 * s ? 1 : 0;
  }
  // 모자 바깥 윤곽(볼록 둘레). ②는 이 밖에서만(챙과 몸통 사이 오목한 자리의 머리는 남긴다)
  const hull = convexHullMask(ha, rw, rh);
  const near = dilate(ha, rw, rh, d), near2 = dilateX(ha, rw, rh, e + 1), bgNear = dilate(bg, rw, rh, e);   // ②는 모자가 가로로 바로 옆일 때만(챙 밑 머리는 남긴다)
  // 굵기는 모자 밖 머리 전체로 판단한다(모자 위 칸만 보면 굵은 포니테일도 그 칸 안에서는 가늘어 세로로 잘렸다)
  const thickAll = dilate(open(out, rw, rh, k), rw, rh, 2);
  let kill = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const y = (i / rw) | 0;
    kill[i] = (above[i] && near[i] && !thickAll[i]) || (out[i] && near2[i] && bgNear[i] && !thickAll[i] && y < upperY && !hull[i]) ? 1 : 0;
  }
  kill = dilate(kill, rw, rh, 2);
  for (let i = 0; i < n; i++) if (ha[i] || !near[i] || thickAll[i]) kill[i] = 0;
  // 두꺼운 머리 뭉치 바로 옆의 가는 머리는 남긴다(지우면 뭉치와 모자 사이가 파여 배경이 보인다: 히피펌 모자 왼쪽 위)
  const thickNear = dilate(thickAll, rw, rh, Math.max(2, Math.round(10 * s)));
  for (let i = 0; i < n; i++) if (thickNear[i]) kill[i] = 0;
  // 지우고 남은 작은 조각(섬): 모자 윤곽 밖에서 배경에 닿은 작은 덩어리(머리 지도 밖 옅은 가닥 포함)도 지운다.
  //   앞머리·귀 그늘은 윤곽 안이거나 배경에 닿지 않아 남는다
  const nearFar = dilate(ha, rw, rh, far), bgTouch = dilate(bg, rw, rh, 2);
  const lab = new Int32Array(n), maxArea = 250 * s * s, stack = [];
  let label = 0;
  for (let i0 = 0; i0 < n; i0++) {
    if (lab[i0] || bg[i0] || ha[i0] || kill[i0] || !nearFar[i0] || hull[i0]) continue;
    label++; lab[i0] = label; stack.push(i0);
    const members = []; let touch = false;
    while (stack.length) {
      const i = stack.pop(); members.push(i); if (bgTouch[i]) touch = true;
      const x = i % rw, y = (i / rw) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= rw || yy >= rh) continue;
        const j = yy * rw + xx;
        if (lab[j] || bg[j] || ha[j] || kill[j] || !nearFar[j] || hull[j]) continue;
        lab[j] = label; stack.push(j);
      }
    }
    if (touch && members.length < maxArea) for (const i of members) kill[i] = 1;
  }
  // 가장자리를 부드럽게(3×3 평균) 지운다
  let any = false;
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    let sum = 0, cnt = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy < 0 || yy >= rh || xx < 0 || xx >= rw) continue;
      sum += kill[yy * rw + xx]; cnt++;
    }
    if (!sum) continue;
    any = true;
    const j = (y * rw + x) * 4 + 3;
    img.data[j] = Math.round(img.data[j] * (1 - Math.min(1, 1.6 * sum / cnt)));
  }
  if (any) g.putImageData(img, rx, ry);
}
