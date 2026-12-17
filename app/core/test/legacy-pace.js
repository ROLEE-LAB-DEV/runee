// 한도 시험과 route-size 도구가 같은 옛 이용자 자료를 쓴다.
export const nextRun = { id: 'new', startedAt: '2026-12-17T08:00:00Z', durationSec: 1800,
  distanceM: 5000, source: 'health', applied: false };

export function oldHealthRuns() {
  return Array.from({ length: 800 }, (_, i) => ({
    id: 'health-' + i, source: 'health', activity: 'run', startedAt: new Date(Date.UTC(2021, 0, 1 + i * 2, 9)).toISOString(),
    durationSec: 1800, distanceM: 5000, applied: true, route: null,
    pace: Array.from({ length: 181 }, (_, k) => [k * 10, k ? 27.5 + Math.sin(k + i) : 0]),
  }));
}

// 옛 저장소의 월별 {raw: 숫자 쌍}과 목차를 만든다. 꼬리표는 시각·난수 자릿수만 맞춘다.
export function oldPaceSlots() {
  const months = new Map();
  const body = oldHealthRuns().map(run => {
    const month = run.startedAt.slice(0, 7);
    if (!months.has(month)) months.set(month, {});
    months.get(month)[run.id] = { raw: run.pace };
    return { ...run, pace: '@p:' + month + ':' + run.id };
  });
  let seq = 0;
  const tag = () => '12345678' + (seq++).toString(36) + 'abcd';
  const head = { v: 2, keys: { runs: tag() }, routes: {} };
  const slots = { ['runee.v2.k.runs~' + head.keys.runs]: JSON.stringify(body) };
  for (const [month, items] of months) {
    const id = tag();
    head.routes['p.' + month] = id;
    slots['runee.v2.r.p.' + month + '~' + id] = JSON.stringify(items);
  }
  slots['runee.v2.head'] = JSON.stringify(head);
  return slots;
}
