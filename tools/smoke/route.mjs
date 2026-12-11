// 가짜 달리기 길: 강변을 따라 동쪽으로 가다 완만하게 휘는 길. 개발 도구 프로토콜의 위치 덮어쓰기로 한 점씩 흘려 보낸다.
import { setTimeout as delay } from 'node:timers/promises';

const START = { latitude: 37.5285, longitude: 126.9340 };   // 여의도 한강공원 부근(가짜)

/** km 길이, stepM 간격의 점 목록 */
export function makeRoute({ km = 3, stepM = 12, start = START } = {}) {
  const points = [];
  const total = Math.max(2, Math.round((km * 1000) / stepM));
  let lat = start.latitude;
  let lon = start.longitude;
  for (let i = 0; i < total; i++) {
    const heading = Math.sin(i / 40) * 0.5;            // 라디안, 동쪽 기준 좌우로 완만하게
    lat += (stepM * Math.sin(heading)) / 111_320;
    lon += (stepM * Math.cos(heading)) / (111_320 * Math.cos((lat * Math.PI) / 180));
    points.push({ latitude: lat, longitude: lon, accuracy: 8 });
  }
  return points;
}

/** 점을 intervalMs 간격으로 흘려 보낸다. send(method, params) 는 Cdp.send 같은 것 */
export async function driveRoute(send, points, { intervalMs = 1000, onStep } = {}) {
  let index = 0;
  for (const point of points) {
    await send('Emulation.setGeolocationOverride', point);
    onStep?.(++index, points.length);
    await delay(intervalMs);
  }
}
