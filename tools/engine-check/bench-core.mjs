// 엔진 속도 재기 본체(node와 브라우저 둘 다에서 돈다). bench.mjs(node)·bench-phone.mjs(4배 느린 크롬)가 부른다.
// 기록 N개(시드 고정, 앞에서부터 N개)로 앱이 부르는 장면을 잰다. 밀리초, 여러 번 잰 가운데값.
//  - cold: 기억을 비우고 새로 얼린 길 사본으로 홈 한 벌(rebuildBody·growthBattery·weeklyStreak·giftDays·officialEntry) = 앱을 새로 연 첫 계산
//  - again: 같은 입력으로 홈 한 벌 다시(기억이 맞는 경우)
//  - newRun: N-1개로 홈을 그린 뒤 새 기록 하나 → checkRun + applyRun + 홈 한 벌
//  - batch5: 기록 5개를 몰아 반영(applyRun 다섯 번 + 마지막에 홈 한 벌)
//  - lateOld: 늦게 들어온 옛 기록 하나(가운데 날짜) → applyRun + 홈 한 벌
import { frozenRuns, makeHistory } from './gen.mjs';

// form: 'frozen' = 기록 객체와 길을 모두 얼림, 'app' = 앱 저장소처럼 길만 얼리고 기록 객체는 부를 때마다 새로 만든다(store.get('runs')가 매번 JSON에서 새 객체를 만든다)
export function runBench(engine, clear, sizes = [100, 300, 600], reps = 5, log = () => {}, form = 'frozen') {
  const { runs: all, joinedAt } = makeHistory({ seed: 23, days: 365 * 4 });
  const ordered = frozenRuns(all).toSorted((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const profile = { joinedAt, growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } };
  const endOf = (r) => Date.parse(r.startedAt) + r.durationSec * 1000;
  const optionsFor = (list) => ({ now: new Date(Math.max(...list.map(endOf)) + 3_600_000).toISOString(), profile });
  const fresh = (list) => (form === 'app' ? list.map((run) => ({ ...run })) : list);
  const homeSet = (input, options) => {
    const list = fresh(input);
    engine.rebuildBody(list, options); engine.growthBattery(list, options); engine.weeklyStreak(list, options);
    engine.giftDays(list, options); engine.officialEntry(list, options);
  };
  const median = (xs) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)];
  const time = (fn) => { const t0 = performance.now(); fn(); return performance.now() - t0; };
  const repeat = (fn) => median(Array.from({ length: reps }, fn));

  const results = [];
  for (const n of sizes) {
    const runs = ordered.slice(0, n);
    const options = optionsFor(runs);
    const prev = runs.slice(0, -1);
    const prevOptions = optionsFor(prev);
    const row = { n };
    // 앱을 새로 열면 길도 저장소에서 새로 읽혀 새 배열이 된다. 그래서 처음 계산마다 새로 얼린 사본을 쓴다(길 구간 기억까지 빈 상태)
    row.cold = repeat(() => { const copy = frozenRuns(runs); clear?.(); return time(() => homeSet(copy, options)); });
    homeSet(runs, options);
    row.again = repeat(() => time(() => homeSet(runs, options)));
    row.newRun = repeat(() => {
      clear?.(); homeSet(prev, prevOptions);
      const body = engine.rebuildBody(prev, prevOptions);
      return time(() => { engine.checkRun(runs.at(-1), prev, options); engine.applyRun(body, runs.at(-1), prev, options); homeSet(runs, options); });
    });
    row.batch5 = repeat(() => {
      const base = runs.slice(0, -5);
      clear?.(); homeSet(base, optionsFor(base));
      let body = engine.rebuildBody(base, optionsFor(base));
      return time(() => {
        for (let k = 5; k >= 1; k--) body = engine.applyRun(body, runs.at(-k), runs.slice(0, -k), options).body;
        homeSet(runs, options);
      });
    });
    row.lateOld = repeat(() => {
      const mid = Math.floor(n / 2);
      const without = runs.filter((_, i) => i !== mid);
      clear?.(); homeSet(without, options);
      const body = engine.rebuildBody(without, options);
      return time(() => { engine.applyRun(body, runs[mid], without, options); homeSet(runs, options); });
    });
    for (const k of Object.keys(row)) if (k !== 'n') row[k] = Math.round(row[k] * 10) / 10;
    results.push(row);
    log(row);
  }
  return results;
}
