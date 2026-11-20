// 경주 관전 배경: 옆에서 보는 화면 (게임·캐릭터 방, 2026-11-19)
// 캐릭터는 왼쪽 → 오른쪽으로 달리고, 배경은 겹 여러 개(먼 배경 → 가로수 → 길)가 다른 빠르기로 오른쪽 → 왼쪽으로 흐른다.
// 코스마다 지형: 강변 5km 평지(강·다리·가로수), 언덕 5km(30~40% 오르막, 40~50% 내리막), 막판 언덕 10km(80~92% 오르막).
// 기울기는 design/A2 3-2와 engine/lib/race.js gradeAt과 같은 규칙(±3%)을 눈에 보이게 EXAG배 키워 그린다.
// 먼 배경 그림(app/assets/game/far-<kind>.jpg)이 있으면 그것을, 없으면 코드 그림을 쓴다.

const EXAG = 7;                 // 높낮이를 눈에 띄게 키우는 배수 (3% → 약 12°)
export const ROAD_BASE = 150;   // 카메라 가운데에서 길(맨 뒤 줄) 윗면의 높이(픽셀, 장면 위에서부터)
export const LANES = [12, 52, 96, 146];  // 길 윗면에서 줄마다 발 위치까지(뒤 → 앞)

const THEME = {
  flat: { sky: ['#bfe3f2', '#ffe9d6'], far: '#a9cdb9', far2: '#c7dccb', ground: '#c9b08f', road: '#d9b994', edge: '#f4e2c8', grass: '#8fc28a', tree: '#6fae72', trunk: '#8a6446' },
  hill: { sky: ['#cfe6f4', '#fff0dc'], far: '#9cc69a', far2: '#bcd8b4', ground: '#b99c7a', road: '#d4b48d', edge: '#f2dfc2', grass: '#84bb7c', tree: '#5f9f66', trunk: '#80593d' },
  finalHill: { sky: ['#f7d4b8', '#ffe9d1'], far: '#a7a7c7', far2: '#c9bfd2', ground: '#b49678', road: '#d2b08a', edge: '#f2ddbf', grass: '#93ba7f', tree: '#6a9a62', trunk: '#7d573c' },
};

// 지형: 거리 비율 → 기울기 (A2 3-2)
export function gradeAt(kind, f) {
  if (kind === 'hill' && f >= 0.3 && f < 0.4) return 0.03;
  if (kind === 'hill' && f >= 0.4 && f < 0.5) return -0.03;
  return kind === 'finalHill' && f >= 0.8 && f < 0.92 ? 0.03 : 0;
}
// 거리(m) → 높이(m). 기울기를 쌓은 값
export function elevation(kind, m, total) {
  const seg = (a, b, g) => Math.max(0, Math.min(m, b * total) - a * total) * g;
  if (kind === 'hill') return seg(0.3, 0.4, 0.03) - seg(0.4, 0.5, 0.03);
  if (kind === 'finalHill') return seg(0.8, 0.92, 0.03);
  return 0;
}

// 결정적인 작은 난수 (나무 크기·건물 모양이 매번 같게)
const rnd = (i, s = 1) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

export function createWorld(canvas, course) {
  const kind = THEME[course.kind] ? course.kind : 'flat';
  const T = THEME[kind];
  const total = course.distanceM;
  const g = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  let far = null;                 // 먼 배경 그림 (불러오면)
  let farTile = null;             // 코드로 그린 먼 배경 (가로로 이어짐)
  const off = { far: 0, mid: 0 };  // 겹마다 쌓인 흐름(픽셀)
  let lastStart = null;

  const img = new Image();
  img.onload = () => { far = img; };
  img.src = new URL(`../../assets/game/far-${kind}.jpg`, import.meta.url).href;
  img.onerror = () => {};

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    canvas.width = W * dpr; canvas.height = H * dpr;
    farTile = drawFarTile(Math.max(W, 360), H);
  }

  // 먼 배경 한 벌(가로로 이어 붙일 수 있게 양 끝이 같은 높이)
  function drawFarTile(w, h) {
    const c = document.createElement('canvas');
    c.width = w * dpr; c.height = h * dpr;
    const q = c.getContext('2d'); q.scale(dpr, dpr);
    const top = ROAD_BASE - 8;
    const wave = (amp, per, base, color, seed) => {
      q.fillStyle = color; q.beginPath(); q.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) {
        const t = x / w * Math.PI * 2;
        q.lineTo(x, base - amp * (0.6 + 0.4 * Math.sin(t * per + seed)) - amp * 0.3 * Math.sin(t * (per + 1) + seed * 2));
      }
      q.lineTo(w, h); q.closePath(); q.fill();
    };
    if (kind === 'finalHill') {        // 먼 산 (끝에 높은 산)
      wave(70, 1, top - 10, T.far, 1.3); wave(34, 3, top, T.far2, 0.4);
      q.fillStyle = '#ffffffb0';
      for (let k = 0; k < 2; k++) { const x = w * (0.25 + k * 0.5); q.beginPath(); q.moveTo(x - 18, top - 66); q.lineTo(x, top - 82); q.lineTo(x + 18, top - 66); q.closePath(); q.fill(); }
    } else if (kind === 'hill') {      // 둥근 언덕들
      wave(46, 2, top - 4, T.far, 0.8); wave(26, 4, top + 4, T.far2, 2.1);
    } else {                           // 강 건너 낮은 건물과 다리
      q.fillStyle = T.far2;
      for (let i = 0; i < 9; i++) {
        const bw = 22 + rnd(i, 3) * 26, bh = 24 + rnd(i, 4) * 46, x = i * w / 9 + rnd(i, 5) * 8;
        q.beginPath(); q.roundRect?.(x, top - 20 - bh, bw, bh + 20, 4); if (!q.roundRect) q.rect(x, top - 20 - bh, bw, bh + 20); q.fill();
      }
      wave(10, 2, top - 6, T.far, 0.2);
      // 다리: 아치 셋
      q.strokeStyle = '#f1e4d4'; q.lineWidth = 4; q.fillStyle = '#efe0cf';
      const bx = w * 0.1, bw2 = w * 0.55, by = top - 30;
      q.fillRect(bx, by - 5, bw2, 6);
      for (let k = 0; k < 3; k++) { q.beginPath(); q.arc(bx + bw2 * (k + 0.5) / 3, by + 22, bw2 / 7, Math.PI * 1.08, Math.PI * 1.92); q.stroke(); }
    }
    return c;
  }

  // 화면 x(px) ↔ 거리(m)
  function draw({ start, width, left, trackW, reduced, finalStretch }) {
    if (!W) resize();
    const pxPerM = trackW / width;
    const xOf = (m) => left + (m - start) * pxPerM;
    const mOf = (x) => start + (x - left) / pxPerM;
    const center = start + width / 2;
    const e0 = elevation(kind, center, total);
    const roadY = (m) => ROAD_BASE - (elevation(kind, Math.max(0, Math.min(total, m)), total) - e0) * EXAG * pxPerM;
    if (lastStart !== null && !reduced) {
      const d = (start - lastStart) * pxPerM;
      off.far += d * 0.12; off.mid += d * 0.5;
    }
    lastStart = start;

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 하늘
    const sky = g.createLinearGradient(0, 0, 0, ROAD_BASE);
    sky.addColorStop(0, T.sky[0]); sky.addColorStop(1, T.sky[1]);
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    if (finalStretch) { g.fillStyle = '#ffd9a033'; g.fillRect(0, 0, W, H); }
    // 먼 배경 (가장 느리게). 지형 높이를 조금만 따라간다
    const lift = (roadY(center) - ROAD_BASE) * 0.15;
    if (far) {
      const fh = ROAD_BASE + 10, fw = far.naturalWidth * fh / far.naturalHeight;
      for (let x = -((off.far % fw) + fw) % fw; x < W; x += fw) g.drawImage(far, x, lift, fw, fh);
    } else if (farTile) {
      const fw = farTile.width / dpr;
      for (let x = -((off.far % fw) + fw) % fw; x < W; x += fw) g.drawImage(farTile, x, lift, fw, farTile.height / dpr);
    }
    // 강 (강변 코스): 먼 배경과 길 사이의 물 띠
    const yAt = (x) => roadY(mOf(x));
    if (kind === 'flat' && !far) {
      g.fillStyle = '#9fd0e3'; g.fillRect(0, ROAD_BASE - 26, W, 26);
      g.strokeStyle = '#e8f6fb'; g.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const x = ((i * 53 - off.mid * 0.6) % (W + 60) + W + 60) % (W + 60) - 30;
        const y = ROAD_BASE - 20 + (i % 3) * 6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14, y); g.stroke();
      }
    }
    // 길 뒤 풀밭 띠 (길 높낮이를 따라)
    g.fillStyle = kind === 'flat' ? '#d8cbb6' : T.grass;      // 강변은 돌 둑, 나머지는 풀밭
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, yAt(x) - (kind === 'flat' ? 6 : 10));
    g.lineTo(W, H); g.closePath(); g.fill();
    // 가로수 (중간 빠르기). 길 높낮이 위에 선다
    const gap = 70;
    for (let k = Math.floor(off.mid / gap) - 1; k * gap - off.mid < W + gap; k++) {
      const x = k * gap - off.mid + rnd(k, 7) * 20;
      const s = 0.8 + rnd(k, 8) * 0.4;
      const base = yAt(x) - 8;
      g.fillStyle = T.trunk; g.fillRect(x - 3 * s, base - 30 * s, 6 * s, 30 * s);
      g.fillStyle = T.tree;
      g.beginPath(); g.ellipse(x, base - 42 * s, 17 * s, 20 * s, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff22';
      g.beginPath(); g.ellipse(x - 5 * s, base - 49 * s, 7 * s, 8 * s, 0, 0, Math.PI * 2); g.fill();
    }
    // 길 (땅에 붙어 흐른다)
    g.fillStyle = T.road;
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, yAt(x));
    g.lineTo(W, H); g.closePath(); g.fill();
    g.strokeStyle = T.edge; g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= W + 8; x += 8) (x ? g.lineTo : g.moveTo).call(g, x, yAt(x));
    g.stroke();
    // 길 위 금: 20m마다(땅과 함께 움직인다)
    g.strokeStyle = '#ffffff70'; g.lineWidth = 2;
    const step = Math.max(20, Math.round(60 / pxPerM / 10) * 10);
    for (let m = Math.ceil(mOf(0) / step) * step; m < mOf(W); m += step) {
      const x = xOf(m), y = roadY(m) + (LANES[1] + LANES[2]) / 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10, y + (roadY(m + 5) - roadY(m))); g.stroke();
    }
    // 길 앞쪽 풀 가장자리 (길과 함께 흐르는 풀 포기)
    g.fillStyle = T.grass;
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, yAt(x) + LANES[3] + 14);
    g.lineTo(W, H); g.closePath(); g.fill();
    g.fillStyle = '#ffffff30';
    const gs = Math.max(7, Math.round(22 / pxPerM));
    for (let m = Math.ceil(mOf(0) / gs) * gs; m < mOf(W); m += gs) {
      const x = xOf(m) + rnd(m, 9) * 10, y = roadY(m) + LANES[3] + 22 + rnd(m, 10) * 12;
      g.beginPath(); g.ellipse(x, y, 4, 2, 0, 0, Math.PI * 2); g.fill();
    }
    // 출발선·결승선
    for (const m of [0, total]) {
      const x = xOf(m);
      if (x < -20 || x > W + 20) continue;
      const y = roadY(m);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#2b2b3a' : '#ffffff';
        const y0 = y + i * (LANES[3] + 6) / 8;
        g.fillRect(x - 3 + (i % 2) * 0, y0, 7, (LANES[3] + 6) / 8);
      }
      if (m === total) {   // 결승 기둥과 깃발 (뒤 줄 쪽 기둥, 앞 줄 쪽 기둥)
        g.fillStyle = '#ff8a5b';
        g.fillRect(x - 3, y - 84, 6, 84 + LANES[0]);
        g.fillStyle = '#ffb547';
        g.beginPath(); g.moveTo(x + 3, y - 84); g.lineTo(x + 26, y - 76); g.lineTo(x + 3, y - 68); g.closePath(); g.fill();
      }
    }
    return { roadY, xOf, slope: (m) => (roadY(m + 1) - roadY(m - 1)) / 2 / pxPerM };
  }

  return { resize, draw, kind };
}
