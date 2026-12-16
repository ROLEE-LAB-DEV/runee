// 오래 쓴 사람의 기록 생성기(2026-12-17, briefs/개발-엔진-오래쓴사람-계산.md)
// 시드를 고정해 1년·3년치 달린 기록을 만든다. 앱이 저장하는 꼴(slimRoute로 줄인 길)을 흉내 낸다.
// 엔진의 까다로운 갈래를 일부러 섞는다: 걷기·손 입력·심박 구간·발걸음 몫·오르막·다른 시간대,
// 15분 안에 둘로 나뉜 기록(둘 다 길 있음 → 엔진이 km를 이어 센다), 같은 id 겹침, 늦게 들어온 옛 기록,
// GPS 튐(초당 10m 넘는 구간), 멈춤(시각이 띄엄띄엄), 가입 전 기록.
import { slimRoute } from '../../app/run/lib/route-slim.js';

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const DAY = 86_400_000;
export const T0 = Date.parse('2025-01-06T19:30:00+09:00');   // 월요일 저녁

/** 1초마다 점 하나인 동네 길 → slimRoute. 속도가 구간마다 바뀌고, 멈춤·GPS 튐이 가끔 있다 */
function makeRoute(rand, seconds, metres, seed) {
  const pts = [];
  const r = metres / (2 * Math.PI) / 111_320;
  const pause = rand() < 0.2 ? { at: Math.floor(rand() * seconds * 0.8), len: 30 + Math.floor(rand() * 120) } : null;
  const jump = rand() < 0.1 ? Math.floor(rand() * seconds) : -1;
  let a = 0;
  const step = 2 * Math.PI / seconds;
  for (let i = 0; i < seconds; i++) {
    if (pause && i >= pause.at && i < pause.at + pause.len) continue;   // 멈춘 동안 점이 없다
    a += step * (0.7 + 0.6 * (0.5 + 0.5 * Math.sin(i / 300 + seed)));
    const wob = Math.sin(i / 37 + seed) * 0.00004 + Math.sin(i / 11 + seed * 3) * 0.00001;
    const p = { lat: 37.52 + (r + wob) * Math.sin(a) + Math.sin(i / 90) * 0.0002,
      lon: 127.0 + (r + wob) * Math.cos(a) / Math.cos(37.5 * Math.PI / 180), t: i, ele: 20 + Math.sin(i / 200) * 3 };
    if (i === jump) p.lat += 0.01;   // 약 1.1km 튐
    pts.push(p);
  }
  return slimRoute(pts);
}

/**
 * @param {{seed?: number, days?: number, routes?: boolean}} [o]
 * @returns {{runs: object[], joinedAt: string, now: string}}
 */
export function makeHistory({ seed = 1, days = 365, routes = true } = {}) {
  const rand = rng(seed);
  const runs = [];
  let n = 0;
  const id = () => 'g' + seed + '-' + (n++);
  // 가입 전 기록 몇 개(헬스 커넥트에서 가져온 지난 기록 흉내)
  for (let i = 0; i < 6; i++) {
    const start = T0 - (40 - i * 6) * DAY;
    runs.push({ id: id(), startedAt: new Date(start).toISOString(), durationSec: 1800 + i * 60, distanceM: 4800 + i * 150, source: 'health', activity: 'run' });
  }
  for (let d = 0; d < days; d++) {
    const week = Math.floor(d / 7);
    const restBlock = (week % 23 === 11) || (week % 41 === 30);   // 가끔 2~5주 쉼
    if (restBlock) continue;
    const dow = d % 7;
    const chance = dow === 5 || dow === 6 ? 0.7 : 0.38;
    if (rand() > chance) continue;
    const start = T0 + d * DAY + Math.floor((rand() - 0.5) * 3 * 3_600_000);
    const long = dow === 6 && rand() < 0.5;
    const minutes = long ? 60 + Math.floor(rand() * 50) : rand() < 0.08 ? 6 + Math.floor(rand() * 6) : 25 + Math.floor(rand() * 35);
    const speed = 2.3 + rand() * 1.1 + Math.min(0.5, d / 1500);
    const seconds = minutes * 60 + Math.floor(rand() * 59);
    const metres = Math.round(seconds * speed);
    const run = { id: id(), startedAt: new Date(start).toISOString(), durationSec: seconds, distanceM: metres, source: 'health' };
    const kind = rand();
    if (kind < 0.05) run.activity = 'walk';
    else if (kind < 0.07) run.source = 'manual';
    else if (kind < 0.6) run.activity = 'run';
    else if (kind < 0.63) run.activity = 'treadmill';
    if (rand() < 0.3) { const z = [0, 0, 0, 0, 0].map(() => rand()); const s = z.reduce((a, b) => a + b, 0); run.zones = z.map((x) => Math.round(x / s * minutes * 10) / 10); }
    if (rand() < 0.06) run.runCadenceShare = Math.round(rand() * 100) / 100;
    if (rand() < 0.2) run.climbM = Math.round(rand() * 90);
    if (rand() < 0.03) run.utcOffsetMinutes = 60;
    const routed = routes && run.activity !== 'treadmill' && run.source !== 'manual' && rand() < 0.85;
    if (routed) run.route = makeRoute(rand, seconds, metres, seed * 1000 + d);
    runs.push(run);
    // 15분 안에 이어진 두 번째 기록(시계가 나눠 저장한 경우)
    if (rand() < 0.05) {
      const s2 = 300 + Math.floor(rand() * 900);
      const m2 = Math.round(s2 * speed * 0.95);
      const second = { id: id(), startedAt: new Date(start + seconds * 1000 + (60 + Math.floor(rand() * 500)) * 1000).toISOString(), durationSec: s2, distanceM: m2, source: 'health', activity: 'run' };
      if (routed) second.route = makeRoute(rand, s2, m2, seed * 1000 + d + 0.5);
      runs.push(second);
    }
    // 같은 id가 두 번(짧은 쪽이 먼저 들어옴)
    if (rand() < 0.02) runs.push({ ...run, durationSec: Math.max(60, seconds - 120), route: undefined });
    // 같은 날 저녁에 한 번 더(짧은 기록)
    if (rand() < 0.04) runs.push({ id: id(), startedAt: new Date(start + 4 * 3_600_000).toISOString(), durationSec: 900, distanceM: 2600, source: 'health', activity: 'run' });
  }
  // 늦게 들어온 옛 기록 몇 개(앞쪽 날짜, 목록 뒤쪽에 붙음)
  for (let i = 0; i < Math.max(2, Math.floor(days / 120)); i++) {
    const d = Math.floor(rand() * (days - 30));
    runs.push({ id: id(), startedAt: new Date(T0 + d * DAY + 7 * 3_600_000).toISOString(), durationSec: 1500, distanceM: 4200, source: 'health', activity: 'run' });
  }
  for (const run of runs) if (run.route === undefined) delete run.route;
  const last = Math.max(...runs.map((r) => Date.parse(r.startedAt) + r.durationSec * 1000));
  return { runs, joinedAt: new Date(T0 - DAY).toISOString(), now: new Date(last + 3 * 3_600_000).toISOString() };
}

/** 앱처럼 길을 얼린 사본(store.get('runs')는 얼린 배열을 준다) */
export const frozenRuns = (runs) => runs.map((run) => (Array.isArray(run.route)
  ? Object.freeze({ ...run, route: Object.freeze(run.route.map((p) => Object.freeze({ ...p }))) }) : Object.freeze({ ...run })));
