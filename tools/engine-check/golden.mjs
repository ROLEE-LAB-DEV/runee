// 엔진 출력 고정본(골든 값) 만들기·견주기(2026-12-17, briefs/개발-엔진-오래쓴사람-계산.md)
//   node tools/engine-check/golden.mjs --write          바꾸기 전 엔진으로 고정본을 쓴다(engine/test/golden/*.jsonl.gz)
//   node tools/engine-check/golden.mjs                  지금 엔진 출력이 고정본과 한 자리도 다르지 않은지 본다
//   --set 1y|3y|small (여러 번 가능, 기본 1y·3y) --engine <index.js 경로>(앞 판과 견줄 때)
//   --summary 전체를 길 요약으로, --mixed 앞 절반만 길 요약으로 바꿔 같은 고정본과 견준다.
//   --report <파일> 바뀐 줄마다 처음 다른 자리의 앞뒤를 JSON으로 남긴다.
//   --appform 엔진을 부를 때마다 기록 본문만 새로 복사한다. 얼린 길은 공유한다.
// 앱이 부르는 차례를 흉내 낸다: 기록을 하나씩 더하며 applyRun → 홈이 부르는 growthBattery·weeklyStreak·giftDays·officialEntry·checkRun,
// 중간에 몸 다시 세기(rebuildBody), 늦게 들어온 옛 기록, 기록 지우기, 시계만 바꾸기, 가입 시각 없음, 얼리지 않은 길, 기억 비우고 다시.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { frozenRuns, makeHistory } from './gen.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const GOLDEN_DIR = join(ROOT, 'engine/test/golden');

// 숫자 하나 순서 하나까지 견주려고 -0·NaN·Infinity·undefined도 글자로 남긴다
const replacer = (key, value) => {
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))) return { $n: String(Object.is(value, -0) ? '-0' : value) };
  if (value === undefined && key !== '') return { $u: 1 };
  if (value instanceof Map) return { $map: Array.from(value) };
  return value;
};
export const canon = (value) => JSON.stringify(value, replacer);

export const SETS = {
  small: { seed: 7, days: 120, stride: 1 },
  '1y': { seed: 11, days: 365, stride: 1 },
  '3y': { seed: 23, days: 365 * 3, stride: 3 },
};

/** 한 벌의 시나리오를 돌려 [이름, 출력] 줄을 차례로 낸다 */
export function* scenario(engine, setName, { clear, summary = false, mixed = false, appform = false } = {}) {
  const { seed, days, stride } = SETS[setName];
  const { runs: original, joinedAt, now } = makeHistory({ seed, days });
  const count = mixed ? Math.floor(original.length / 2) : summary ? original.length : 0;
  const plain = original.map((run, i) => {
    if (i >= count) return run;
    const { route, ...rest } = run;
    return { ...rest, growthRoute: JSON.parse(JSON.stringify(engine.growthRoute(run))) };
  });
  // 얼리지 않은 벌의 배열은 그대로 두고 사본만 얼린다.
  const runs = frozenRuns(plain.map((run) => {
    if (!run.growthRoute) return run;
    const copy = { ...run.growthRoute };
    if (copy.v === 1 && copy.td) copy.td = Object.freeze(copy.td.slice());
    return { ...run, growthRoute: Object.freeze(copy) };
  }));
  const start = { cardio: 1.2, tempo: 0.8, endurance: 1.4, sprint: 0.6, legs: 1 };
  const profile = { joinedAt, growth: { start } };
  const endOf = (r) => Date.parse(r.startedAt) + r.durationSec * 1000;
  const at = (ms) => new Date(ms).toISOString();
  const freshRun = (run) => appform ? { ...run } : run;
  const fresh = (list) => appform ? list.map(freshRun) : list;
  const home = (list, options, tag) => [
    [tag + ':battery', engine.growthBattery(fresh(list), options)],
    [tag + ':streak', engine.weeklyStreak(fresh(list), options)],
    [tag + ':gifts', engine.giftDays(fresh(list), options)],
    [tag + ':entry', engine.officialEntry(fresh(list), options)],
  ];

  // ① 기록을 하나씩 더한다(앱이 새 기록을 받을 때마다). stride마다 홈 함수들도 부른다.
  let body = null;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const before = runs.slice(0, i);
    const options = { now: at(Math.max(endOf(run), ...before.slice(-3).map(endOf)) + 3_600_000), profile };
    if (i % stride === 0 || i === runs.length - 1) yield [`add${i}:check`, engine.checkRun(freshRun(run), fresh(before), options)];
    const result = engine.applyRun(body, freshRun(run), fresh(before), options);
    body = result.body;
    yield [`add${i}:apply`, result];
    if (i % stride === 0 || i === runs.length - 1) yield* home(runs.slice(0, i + 1), options, `add${i}`);
    if (i % (stride * 25) === 0) yield [`add${i}:rebuild`, engine.rebuildBody(fresh(runs.slice(0, i + 1)), options)];
    if (clear && i % (stride * 40) === 17) clear();
  }

  // ② 끝에서: 몸 다시 세기, 시계만 며칠씩 미루기(쉼으로 줄어드는 몸)
  const last = Date.parse(now);
  for (const later of [0, 1, 6, 29, 50, 90]) {
    const options = { now: at(last + later * 86_400_000), profile };
    yield [`late${later}:rebuild`, engine.rebuildBody(fresh(runs), options)];
    yield* home(runs, options, `late${later}`);
  }
  const endOptions = { now, profile };
  // 날짜만 준 시계, 시계 없음
  yield ['dateonly:rebuild', engine.rebuildBody(fresh(runs), { now: now.slice(0, 10), profile })];
  yield ['noclock:rebuild', engine.rebuildBody(fresh(runs), { profile })];

  // ③ 늦게 들어온 옛 기록(가운데 날짜)과 기록 지우기
  const middle = runs[Math.floor(runs.length / 2)];
  const others = runs.filter((r) => r !== middle);
  yield ['middle:apply', engine.applyRun(null, freshRun(middle), fresh(others), endOptions)];
  yield ['middle:check', engine.checkRun(freshRun(middle), fresh(others), endOptions)];
  for (const k of [3, Math.floor(runs.length / 3), runs.length - 5]) {
    const removed = runs.filter((_, i) => i !== k);
    yield [`remove${k}:rebuild`, engine.rebuildBody(fresh(removed), endOptions)];
    yield* home(removed, endOptions, `remove${k}`);
  }
  // 같은 기록 다시 넣기(겹침)
  yield ['dup:apply', engine.applyRun(body, freshRun(runs.at(-1)), fresh(runs), endOptions)];

  // ④ 가입 시각 없음·시작 몫 없음, 다른 기본 시간대
  yield ['nojoin:rebuild', engine.rebuildBody(fresh(runs), { now })];
  yield* home(runs, { now }, 'nojoin');
  yield ['nojoin:apply', engine.applyRun(null, freshRun(runs.at(-1)), fresh(runs.slice(0, -1)), { now })];
  yield ['tz:rebuild', engine.rebuildBody(fresh(runs), { now, profile, utcOffsetMinutes: -300 })];
  yield* home(runs, { now, profile, utcOffsetMinutes: -300 }, 'tz');

  // ⑤ 얼리지 않은 길(앱 밖에서 부를 때)과 기억을 비운 뒤
  yield ['plain:rebuild', engine.rebuildBody(fresh(plain), endOptions)];
  yield* home(plain, endOptions, 'plain');
  yield ['plain:apply', engine.applyRun(null, freshRun(plain.at(-1)), fresh(plain.slice(0, -1)), endOptions)];
  if (clear) clear();
  yield ['cold:rebuild', engine.rebuildBody(fresh(runs), endOptions)];
  yield* home(runs, endOptions, 'cold');
  yield ['cold:apply', engine.applyRun(null, freshRun(runs.at(-1)), fresh(runs.slice(0, -1)), endOptions)];
}

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export async function loadEngine(path = join(ROOT, 'engine/index.js')) {
  const url = pathToFileURL(resolve(path)).href;
  const engine = await import(url);
  let clear = null;
  try { clear = (await import(new URL('./lib/growth.js', url).href)).clearGrowthCache; } catch { /* 앞 판에는 없을 수 있다 */ }
  return { engine, clear };
}

/** 고정본 쓰기. 줄마다 [이름, 해시, 출력 전체] */
export function writeGolden(engine, clear, setName) {
  mkdirSync(GOLDEN_DIR, { recursive: true });
  const lines = [];
  for (const [name, value] of scenario(engine, setName, { clear })) {
    const text = canon(value);
    lines.push(JSON.stringify([name, hash(text), text]));
  }
  writeFileSync(join(GOLDEN_DIR, `${setName}.jsonl.gz`), gzipSync(lines.join('\n') + '\n', { level: 9 }));
  return lines.length;
}

/** 고정본과 견주기. 다른 줄을 돌려준다(처음 몇 개는 앞 글자까지) */
export function checkGolden(engine, clear, setName, { limit = 5, summary, mixed, appform } = {}) {
  const file = join(GOLDEN_DIR, `${setName}.jsonl.gz`);
  if (!existsSync(file)) throw new Error(`고정본이 없다: ${file}`);
  const golden = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n').map((line) => JSON.parse(line));
  const diffs = [];
  let i = 0;
  for (const [name, value] of scenario(engine, setName, { clear, summary, mixed, appform })) {
    const want = golden[i++];
    const text = canon(value);
    if (!want || want[0] !== name || want[1] !== hash(text) || want[2] !== text) {
      diffs.push({ index: i - 1, name, want: want?.[0], detail: diffs.length < limit ? firstDiff(want?.[2] ?? '', text) : undefined });
    }
  }
  if (i !== golden.length) diffs.push({ index: i, name: '(줄 수)', detail: `고정본 ${golden.length}줄, 지금 ${i}줄` });
  return { lines: i, diffs };
}

function firstDiff(a, b) {
  let k = 0;
  while (k < a.length && a[k] === b[k]) k++;
  return { at: k, want: a.slice(Math.max(0, k - 80), k + 80), got: b.slice(Math.max(0, k - 80), k + 80) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const sets = [];
  const summary = args.includes('--summary');
  const mixed = args.includes('--mixed');
  const appform = args.includes('--appform');
  const mode = (appform ? '앱 꼴 ' : '') + (mixed ? '섞인 벌 ' : summary ? '요약판 ' : '');
  let write = false;
  let enginePath, report;
  const results = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--write') write = true;
    else if (args[i] === '--set') sets.push(args[++i]);
    else if (args[i] === '--engine') enginePath = args[++i];
    else if (args[i] === '--report') {
      report = args[++i];
      if (!report || report.startsWith('--')) throw new Error('보고서 파일 경로가 필요합니다.');
    }
  }
  if (report && write) throw new Error('보고서는 비교할 때만 쓸 수 있습니다.');
  if (write && (summary || mixed || appform)) throw new Error('변형한 기록은 기존 고정본과 비교만 할 수 있습니다.');
  if (!sets.length) sets.push('1y', '3y');
  const { engine, clear } = await loadEngine(enginePath);
  let bad = 0;
  for (const set of sets) {
    const t0 = performance.now();
    if (write) {
      const n = writeGolden(engine, clear, set);
      console.log(`${set}: 고정본 ${n}줄 저장 (${Math.round(performance.now() - t0)}ms)`);
    } else {
      const { lines, diffs } = checkGolden(engine, clear, set, { summary, mixed, appform, limit: report ? Infinity : 5 });
      if (report) results.push({ set, lines, diffs });
      bad += diffs.length;
      console.log(`${mode}${set}: ${lines}줄 견줌, 다른 줄 ${diffs.length}개 (${Math.round(performance.now() - t0)}ms)`);
      for (const d of diffs.slice(0, 5)) console.log(JSON.stringify(d, null, 1));
    }
  }
  if (report) writeFileSync(report, JSON.stringify({ summary, mixed, appform, results }, null, 2) + '\n', { flag: 'wx' });
  process.exitCode = bad ? 1 : 0;
}
