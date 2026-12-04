// 기록 하나(JSON)의 화면 거리·시간이 어떻게 나오는지 나눠 보인다(읽기만, 아무것도 저장하지 않음).
// 쓰는 법: node tools/explain-run-distance.mjs <기록.json>   (기록 객체 하나, 또는 runs 배열 + 두 번째 인자로 id)
// 폰 기록을 저장소에 넣지 말 것: 임시 폴더에 두고 돌린 뒤 지운다.
import { readFileSync } from 'node:fs';
import { runTiming, runDistanceRoute, runDisplayDistanceM, joinStops } from '../app/run/lib/auto-pause.js';
import { prepareRoute, haversineM } from '../app/run/lib/geo.js';

const [file, id] = process.argv.slice(2);
let data = JSON.parse(readFileSync(file, 'utf8'));
if (Array.isArray(data)) data = id ? data.find(r => r.id === id) : data.at(-1);
const run = data;
const timing = runTiming(run, { autoPause: true });
const route = runDistanceRoute(run, timing);
const plain = prepareRoute(run.route ?? []);
const out = {
  stored: { distanceM: run.distanceM, durationSec: run.durationSec, elapsedSec: run.elapsedSec, autoPauseRule: run.autoPauseRule, fastRule: run.fastRule, autoPauses: run.autoPauses?.length },
  timing: { movingSec: timing.movingSec, stoppedSec: timing.stoppedSec, stops: timing.stops?.length, fastSec: timing.fastSec, recomputed: timing.recomputed },
  routePoints: run.route?.length, firstT: run.route?.find(p => Number.isFinite(p.t))?.t, lastT: run.route?.at(-1)?.t,
  routeTotalM_plain: Math.round(plain.totalM ?? 0), routeTotalM_withStops: Math.round(route.totalM ?? 0), stoppedM: Math.round(route.stoppedM ?? 0),
  displayDistanceM: Math.round(runDisplayDistanceM(run, timing, route)),
};
// 멈춤마다 그 안에서 뺀 거리
const stops = joinStops(timing.stops ?? [], Infinity);
const pts = run.route ?? [];
out.perStop = stops.map(s => {
  let m = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i - 1].t >= s.from && pts[i].t <= s.to && !pts[i].segBreak) m += haversineM(pts[i - 1], pts[i]);
  return { from: s.from, to: s.to, sec: Math.round(s.to - s.from), driftM: Math.round(m) };
}).filter(s => s.driftM > 0);
// 300m 넘는 선분(되돌아오기 튐으로 버려질 수 있는 것)
out.longLegs = [];
for (let i = 1; i < pts.length; i++) { const d = haversineM(pts[i - 1], pts[i]); if (d > 300) out.longLegs.push({ i, m: Math.round(d), dt: Math.round(pts[i].t - pts[i - 1].t) }); }
console.log(JSON.stringify(out, null, 2));
