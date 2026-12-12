// 엔진 계산 기억(2026-12-12, briefs/개발-3달째이후-경험.md). 엔진 파일은 고치지 않는다.
// 엔진의 rebuildBody·growthBattery·weeklyStreak·giftDays·officialEntry는 부를 때마다 모든 기록을 분 단위로 처음부터 다시 센다
// (기록 300개면 한 번에 약 0.4초, 4배 느린 폰에서 1.6초). 홈을 한 번 그릴 때 이것이 여러 번 불려서, 기록이 쌓일수록 앱이 느려졌다.
// 그래서 "같은 기록 + 같은 설정 + 같은 날"이면 앞 결과를 다시 쓴다. 결과는 늘 사본으로 돌려준다(받은 쪽이 고쳐도 기억은 그대로).
//  - 기록 열쇠: 기록 전체를 글로 바꾸되 달린 길(route)은 점 개수·처음·끝 점으로 줄인다(저장한 길은 바뀌지 않는다).
//  - 시각: 모든 기록이 지금보다 앞서 끝났으면 엔진 결과는 "그날"에만 달려 있으므로(엔진 calculationDays) 날짜로 줄인다.
export const MEMO_FUNCTIONS = ['rebuildBody', 'growthBattery', 'weeklyStreak', 'giftDays', 'officialEntry'];
const KST_MIN = 540;

const routeSig = route => { const a = route[0], b = route.at(-1); return `route:${route.length}:${a?.t}:${a?.lat}:${a?.lon}:${b?.t}:${b?.lat}:${b?.lon}`; };
/** 기록 목록의 열쇠(달린 길은 줄여서) */
export const runsKey = runs => JSON.stringify(runs, (key, value) => (key === 'route' && Array.isArray(value) ? routeSig(value) : value));

/** 설정의 열쇠: now는 모든 기록이 앞서 끝났으면 그 지역 날짜로 줄인다 */
export function optionsKey(runs, options) {
  if (!options || typeof options !== 'object') return JSON.stringify(options ?? null);
  const { now, ...rest } = options;
  let nowKey = now;
  const time = typeof now === 'string' && now.length > 10 ? Date.parse(now) : NaN;
  if (Number.isFinite(time)) {
    let lastEnd = -Infinity;
    for (const run of Array.isArray(runs) ? runs : []) {
      const end = Date.parse(run?.startedAt) + (Number(run?.durationSec) || 0) * 1000;
      if (Number.isFinite(end) && end > lastEnd) lastEnd = end;
    }
    const offset = (Number.isFinite(options.utcOffsetMinutes) ? options.utcOffsetMinutes : KST_MIN) * 60000;
    // 자정 바로 그 순간은 엔진이 앞날로 센다(lastDay = 지금 - 1ms)라서 열쇠도 그렇게
    if (time > lastEnd) nowKey = 'day:' + new Date(time - 1 + offset).toISOString().slice(0, 10) + ':' + new Date(time + offset).toISOString().slice(0, 10);
  }
  return JSON.stringify(rest) + '|' + nowKey;
}

/**
 * 엔진 사본을 돌려준다. MEMO_FUNCTIONS만 기억을 거치고 나머지 함수는 그대로다.
 * size: 함수마다 기억할 결과 수(가장 오래 안 쓴 것부터 버린다). stats: { hit, miss }
 */
export function memoEngine(engine, { size = 6 } = {}) {
  if (!engine || engine.__memo) return engine;
  const out = { ...engine };
  const stats = { hit: 0, miss: 0 };
  for (const name of MEMO_FUNCTIONS) {
    const fn = engine[name];
    if (typeof fn !== 'function') continue;
    const cache = new Map();
    out[name] = function memoized(runs, options, ...more) {
      if (more.length) return fn.call(engine, runs, options, ...more);
      let key;
      try { key = runsKey(runs) + '|' + optionsKey(runs, options); } catch { return fn.call(engine, runs, options); }
      if (cache.has(key)) {
        stats.hit++;
        const value = cache.get(key);
        cache.delete(key); cache.set(key, value);   // 가장 최근에 쓴 것으로
        return structuredClone(value);
      }
      stats.miss++;
      const value = fn.call(engine, runs, options);
      try { cache.set(key, structuredClone(value)); } catch { return value; }
      if (cache.size > size) cache.delete(cache.keys().next().value);
      return value;
    };
  }
  Object.defineProperty(out, '__memo', { value: stats });
  return out;
}
