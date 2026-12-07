#!/usr/bin/env node
// 한국 권역(시·도) 범위표 만들기(2026-12-07, briefs/개발-지도공급-권역묶음-결과.md).
//
//   node tools/maptiles/regions.mjs [--out app/run/mapdata/regions.json] [--png <확인용 그림.png>]
//
// OpenFreeMap 자체 호스팅용 행성 파일(btrfs.openfreemap.com)의 z8 칸 몇십 장(약 2.5MB)에서 시·도 경계선(admin_level 4)과
// 나라 경계선(admin_level 2), 바다 면을 읽어 약 1km 격자에 벽으로 그리고, 시·도마다 정한 씨앗 점(시청·도청, 섬)에서 채워 나간다.
// 결과는 z13 칸(약 4km)마다 권역 하나를 적은 표다. 앱은 이 표로 "지금 위치가 어느 권역인가"를 폰 안에서만 계산한다.
// 경기는 커서 한강 줄기를 따라 북부·남부로 나눈다(대략선). 서울은 앱에 넣은 묶음을 그대로 쓴다(bundled).
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { openPmtiles, rangeSource } from './pmtiles.js';
import { decodeTile } from './mvt.js';
import { tableModule } from './region-table.mjs';

const DEFAULT_BUILD = '20261122_124456_pt';
const planetUrl = build => `https://btrfs.openfreemap.com/areas/planet/${build}/tiles.pmtiles`;

// 권역 목록. code는 표에 쓰는 글자 하나. bundled: 앱에 이미 든 지역(받지 않음).
// 씨앗: 시청·도청, 섬, 그리고 광역시 둘레의 시·군·구 청사(광역시 경계가 시·도 경계선으로 안 들어온 곳이 있어 이웃 시·군을 지키려고).
export const REGIONS = [
  { id: 'seoul', code: 'A', name: '서울', bundled: true, seeds: [[37.5665, 126.978]] },
  { id: 'busan', code: 'B', name: '부산', seeds: [[35.1796, 129.0756], [35.244, 129.222], [35.212, 128.98], [35.243, 129.092], [35.104, 128.975]] },
  { id: 'daegu', code: 'C', name: '대구', seeds: [[35.8714, 128.6014], [35.775, 128.431], [36.243, 128.573]] },
  { id: 'incheon', code: 'D', name: '인천', seeds: [[37.4563, 126.7052], [37.747, 126.488], [37.49, 126.49], [37.966, 124.68], [37.665, 125.70], [37.23, 126.14]] },
  { id: 'gwangju', code: 'E', name: '광주', seeds: [[35.1595, 126.8526], [35.146, 126.923], [35.152, 126.89], [35.133, 126.902], [35.174, 126.912], [35.139, 126.793]] },
  { id: 'daejeon', code: 'F', name: '대전', seeds: [[36.3504, 127.3845], [36.362, 127.356], [36.346, 127.415]] },
  { id: 'ulsan', code: 'G', name: '울산', seeds: [[35.5384, 129.3114], [35.562, 129.243], [35.583, 129.361]] },
  { id: 'sejong', code: 'H', name: '세종', seeds: [[36.48, 127.289]] },
  { id: 'gyeonggi-south', code: 'I', name: '경기 남부', seeds: [[37.2636, 127.0286]] },
  { id: 'gyeonggi-north', code: 'J', name: '경기 북부', seeds: [] },   // 경기에서 나눔선 위쪽
  { id: 'gangwon', code: 'K', name: '강원', seeds: [[37.8813, 127.7298]] },
  { id: 'chungbuk', code: 'L', name: '충북', seeds: [[36.6424, 127.489], [36.306, 127.571]] },
  { id: 'chungnam', code: 'M', name: '충남', seeds: [[36.6588, 126.6728], [36.274, 127.249], [36.446, 127.119], [36.109, 127.488]] },
  { id: 'jeonbuk', code: 'N', name: '전북', seeds: [[35.8242, 127.148]] },
  { id: 'jeonnam', code: 'O', name: '전남', seeds: [[34.8161, 126.4629], [35.016, 126.711], [35.321, 126.988], [35.064, 126.987], [35.302, 126.785], [35.066, 126.517], [35.277, 126.512]] },
  { id: 'gyeongbuk', code: 'P', name: '경북', seeds: [[36.576, 128.5056], [37.484, 130.905], [35.856, 129.225], [35.825, 128.741], [35.995, 128.402], [35.973, 128.939], [35.726, 128.263], [35.647, 128.734]] },
  { id: 'gyeongnam', code: 'Q', name: '경남', seeds: [[35.2383, 128.6925], [35.228, 128.889], [35.335, 129.037]] },
  { id: 'jeju', code: 'R', name: '제주', seeds: [[33.4996, 126.5312]] },
];
// 북쪽(권역 없음): 휴전선 위 땅이 한국 권역으로 새지 않게 씨앗을 둔다
const NONE_SEEDS = [[37.97, 126.55], [39.03, 125.75], [38.04, 125.71], [39.15, 127.44], [38.65, 128.2], [38.5, 127.2], [38.7, 126.9]];
// 경기 북부·남부 나눔선(한강 줄기를 따라 대략). 경도마다 이 위도보다 북쪽이면 북부. 김포·하남·양평은 남부, 고양·파주·남양주·가평은 북부.
const GYEONGGI_SPLIT = [[126.3, 37.85], [126.55, 37.77], [126.68, 37.68], [126.80, 37.61], [126.95, 37.59], [127.10, 37.58], [127.25, 37.555], [127.45, 37.56], [127.60, 37.65], [128.0, 37.70]];

const BOUNDS = { s: 32.9, w: 124.0, n: 38.95, e: 131.95 };
const PZ = 15;          // 격자 한 칸 = z15 칸(약 1km). z13 칸 하나 = 4×4
const CELL_Z = 13;
const SEA_REACH = 25;   // 땅에서 이만큼(격자 칸, 약 25km) 넘는 바다는 권역 없음

const tileX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const tileY = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
const latOf = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
const lonOf = (x, z) => x / 2 ** z * 360 - 180;

function splitLat(lon) {
  const L = GYEONGGI_SPLIT;
  if (lon <= L[0][0]) return L[0][1];
  for (let i = 1; i < L.length; i++) {
    if (lon <= L[i][0]) { const [x0, y0] = L[i - 1], [x1, y1] = L[i]; return y0 + (y1 - y0) * (lon - x0) / (x1 - x0); }
  }
  return L[L.length - 1][1];
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
  return out;
}

async function main() {
  const a = args(process.argv.slice(2));
  const build = a.build ?? DEFAULT_BUILD;
  const pm = await openPmtiles(rangeSource(a.source ?? planetUrl(build)));
  const Z = Number(a.z ?? 10);
  const list = [];
  for (let x = Math.floor(tileX(BOUNDS.w, Z)); x <= Math.floor(tileX(BOUNDS.e, Z)); x++)
    for (let y = Math.floor(tileY(BOUNDS.n, Z)); y <= Math.floor(tileY(BOUNDS.s, Z)); y++) list.push({ z: Z, x, y });
  const tiles = await pm.readTiles(list);

  // 격자: z15 칸 좌표로 (gx0, gy0)부터 W×H
  const gx0 = Math.floor(tileX(BOUNDS.w, PZ)), gy0 = Math.floor(tileY(BOUNDS.n, PZ));
  const W = Math.ceil(tileX(BOUNDS.e, PZ)) - gx0, H = Math.ceil(tileY(BOUNDS.s, PZ)) - gy0;
  const wall = new Uint8Array(W * H);   // 1 시·도·나라 경계선, 2 바다, 3 시·군·구 경계선(넘을 수 있지만 비쌈)
  const S = 2 ** (PZ - Z);              // z8 칸 하나 = z15 128칸
  const mark = (px, py, v) => { const x = Math.floor(px), y = Math.floor(py); if (x >= 0 && y >= 0 && x < W && y < H && (wall[y * W + x] === 0 || wall[y * W + x] === 3 || v === 1)) wall[y * W + x] = v; };

  for (const [key, buf] of tiles) {
    const [, tx, ty] = key.split('/').map(Number);
    const t = decodeTile(buf, new Set(['boundary', 'water']));
    const to = (extent, [x, y]) => [(tx + x / extent) * S - gx0, (ty + y / extent) * S - gy0];
    // 바다 면 채우기(짝홀 규칙, 칸 가운데 기준)
    for (const f of t.water?.features ?? []) {
      if (f.type !== 3 || f.props.class !== 'ocean') continue;
      const rings = f.parts.map(r => r.map(p => to(t.water.extent, p)));
      let minY = Infinity, maxY = -Infinity;
      for (const r of rings) for (const [, y] of r) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
        const cy = y + 0.5, xs = [];
        for (const r of rings) for (let i = 1; i < r.length; i++) {
          const [x0, y0] = r[i - 1], [x1, y1] = r[i];
          if ((y0 <= cy) !== (y1 <= cy)) xs.push(x0 + (cy - y0) * (x1 - x0) / (y1 - y0));
        }
        xs.sort((p, q) => p - q);
        for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x <= Math.min(W - 1, Math.floor(xs[i + 1] - 0.5)); x++) if (!wall[y * W + x]) wall[y * W + x] = 2;
      }
    }
    for (const f of t.boundary?.features ?? []) {
      // 시·도 경계(바다 위 maritime 포함: 강어귀로 새지 않게)는 막는 벽. 광역시 둘레가 4로 안 들어온 곳(광주 등)이 있어
      // 시·군·구 경계(6)도 "넘으면 비싼" 벽으로 그린다. 그러면 씨앗이 없는 시·군은 경계를 덜 넘는 쪽(가까운 씨앗)으로 간다.
      if (f.type !== 2 || !(f.props.admin_level <= 4 || (f.props.admin_level <= 6 && f.props.maritime !== 1))) continue;
      const v = f.props.admin_level <= 4 ? 1 : 3;
      for (const part of f.parts) {
        const pts = part.map(p => to(t.boundary.extent, p));
        for (let i = 1; i < pts.length; i++) {
          const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
          const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4) + 1;
          for (let k = 0; k <= n; k++) mark(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, v);
        }
      }
    }
  }

  // 1) 씨앗에서 채우기(4방향). 시·도 경계·바다는 넘지 않고, 시·군·구 경계는 CROSS 칸만큼 비싸게 넘는다(다익스트라, 값 통)
  const label = new Int16Array(W * H).fill(-1);   // 권역 번호, NONE = REGIONS.length
  const NONE = REGIONS.length;
  let queue = [];
  const seed = (lat, lon, r) => {
    const x = Math.floor(tileX(lon, PZ)) - gx0, y = Math.floor(tileY(lat, PZ)) - gy0;
    // 씨앗이 벽·바다에 떨어지면 가까운 땅 칸으로 옮긴다
    for (let d = 0; d < 6; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      const i = (y + dy) * W + (x + dx);
      if (!wall[i] && label[i] < 0) { label[i] = r; queue.push(i); return; }
    }
  };
  REGIONS.forEach((r, n) => r.seeds.forEach(([lat, lon]) => seed(lat, lon, n)));
  NONE_SEEDS.forEach(([lat, lon]) => seed(lat, lon, NONE));
  const spread = (passWalls, limit = Infinity) => {
    const dist = new Int32Array(W * H).fill(0);
    for (let step = 0; queue.length && step < limit; step++) {
      const next = [];
      for (const i of queue) {
        const x = i % W, y = (i - x) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (label[j] >= 0 || (!passWalls && wall[j])) continue;
          label[j] = label[i]; dist[j] = step + 1; next.push(j);
        }
      }
      queue = next;
    }
  };
  {
    const CROSS = 60;
    const cost = new Int32Array(W * H).fill(-1);
    const buckets = [queue.slice()];
    for (const i of queue) cost[i] = 0;
    for (let c = 0; c < buckets.length; c++) {
      for (const i of buckets[c] ?? []) {
        if (cost[i] !== c) continue;
        const x = i % W, y = (i - x) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (wall[j] === 1 || wall[j] === 2) continue;
          const nc = c + (wall[j] === 3 ? CROSS : 1);
          if (cost[j] >= 0 && cost[j] <= nc) continue;
          cost[j] = nc; label[j] = label[i];
          (buckets[nc] ??= []).push(j);
        }
      }
      buckets[c] = null;
    }
  }
  // 2) 씨앗이 없는 땅(섬)·경계선 칸·바닷가: 가장 가까운 권역으로(SEA_REACH 안에서만)
  queue = [];
  for (let i = 0; i < W * H; i++) if (label[i] >= 0) queue.push(i);
  const landUnseeded = [];
  for (let i = 0; i < W * H; i++) if (label[i] < 0 && wall[i] !== 2) landUnseeded.push(i);
  spread(true, SEA_REACH);
  // 3) 경기 나누기
  const gs = REGIONS.findIndex(r => r.id === 'gyeonggi-south'), gn = REGIONS.findIndex(r => r.id === 'gyeonggi-north');
  for (let i = 0; i < W * H; i++) {
    if (label[i] !== gs) continue;
    const x = i % W, y = (i - x) / W;
    if (latOf(gy0 + y + 0.5, PZ) > splitLat(lonOf(gx0 + x + 0.5, PZ))) label[i] = gn;
  }

  // 4) z13 칸마다 권역: 16칸 가운데 땅(바다 아님) 칸의 다수, 땅이 없으면 전체 다수
  const k = 2 ** (PZ - CELL_Z);
  const cx0 = Math.floor(gx0 / k), cy0 = Math.floor(gy0 / k);
  const CW = Math.ceil((gx0 + W) / k) - cx0, CH = Math.ceil((gy0 + H) / k) - cy0;
  const rows = [];
  const count = Object.fromEntries(REGIONS.map(r => [r.id, 0]));
  for (let cy = 0; cy < CH; cy++) {
    let row = '';
    for (let cx = 0; cx < CW; cx++) {
      const land = new Map(), all = new Map();
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
        const x = (cx0 + cx) * k + dx - gx0, y = (cy0 + cy) * k + dy - gy0;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x, l = label[i];
        if (l < 0) continue;
        all.set(l, (all.get(l) ?? 0) + 1);
        if (wall[i] !== 2) land.set(l, (land.get(l) ?? 0) + 1);
      }
      const pick = m => [...m].sort((p, q) => q[1] - p[1])[0]?.[0];
      const l = pick(land) ?? pick(all);
      if (l === undefined || l === NONE) row += '.';
      else { row += REGIONS[l].code; count[REGIONS[l].id]++; }
    }
    rows.push(row);
  }
  // 줄마다 같은 글자 이어짐을 "글자+개수"로 줄인다(예: ".12A3B1")
  const rle = row => row.replace(/(.)\1*/g, run => run[0] + run.length);
  const out = {
    fmt: 1, z: CELL_Z, x0: cx0, y0: cy0, w: CW, h: CH,
    source: `OpenMapTiles boundary(admin_level 2·4)·water(ocean) z${Z}, build ${build}`,
    note: '시·도 경계를 약 1km 격자로 그려 z13 칸(약 4km)마다 권역 하나. 경계 가까이는 이웃 시·도로 잡힐 수 있다(이름 안내용). 경기 북부·남부는 한강 줄기 대략선.',
    regions: REGIONS.map(({ id, code, name, bundled }) => ({ id, code, name, ...(bundled && { bundled: true }), cells: count[id] })),
    rows: rows.map(rle),
  };
  const path = resolve(a.out ?? 'app/run/mapdata/regions.json');
  await writeFile(path, JSON.stringify(out));
  await writeFile(path.replace(/\.json$/, '.js'), tableModule(out));
  console.log(JSON.stringify({ path, w: CW, h: CH, cells: count, downloadMB: +(pm.stats.bytes / 1048576).toFixed(2), unseededLandPixels: landUnseeded.length }));

  if (a.png) {
    // 확인용 그림(PPM → 파이썬 Pillow로 PNG). 권역마다 색, 경계선 검정, 바다 흰색
    const pal = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#008080', '#9a6324', '#e6beff', '#800000', '#aaffc3', '#808000', '#000075', '#fabebe', '#ffd8b1'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    const px = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      const c = wall[i] === 1 ? [0, 0, 0] : label[i] < 0 || label[i] === NONE ? (wall[i] === 2 ? [255, 255, 255] : [200, 200, 200]) : pal[label[i]].map(v => wall[i] === 2 ? Math.round(v * 0.4 + 153) : v);
      px.set(c, i * 3);
    }
    await writeFile(a.png + '.ppm', Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), px]));
    console.log('ppm', a.png + '.ppm');
  }
}

main().catch(error => { console.error(error); process.exit(1); });
