const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { CONFIG, makeRng, course, race, makeField, assignRealRecords, withStartDelays, simulate, analyze } = require("./race-engine.js");

const started = Date.now();
const strategies = Object.keys(CONFIG.strategies);
const samples = CONFIG.samples;
const games = 500;
const experiments = 2000;
const combinedGames = 2000;
const courses = [
  { kind: "평지", dist: 5000, group: "평지" },
  { kind: "언덕", dist: 5000, group: "오르막" },
  { kind: "막판언덕", dist: 5000, group: "오르막" },
  { kind: "평지", dist: 10000, group: "긴 코스" },
  { kind: "언덕", dist: 10000, group: "긴 코스" },
];
const percent = value => (value * 100).toFixed(1) + "%";
const number = value => value.toLocaleString("en-US");
const shapeName = sample => sample.id === "me" ? "균형형" : sample.tagline;
const courseName = ({ dist, kind }) => dist / 1000 + "km " + kind;
const lines = ["# runee 경주 · 계산과 균형 점검", ""];
function table(headers, rows) {
  for (const row of [headers, headers.map(() => "---"), ...rows]) lines.push("| " + row.join(" | ") + " |");
  lines.push("");
}

function perStrategy() {
  return Object.fromEntries(strategies.map(strat => [strat, { games: 0, wins: 0, top3: 0, places: 0 }]));
}

function add(bucket, rank) {
  bucket.games++;
  bucket.wins += Number(rank === 1);
  bucket.top3 += Number(rank <= 3);
  bucket.places += rank;
}

const average = bucket => bucket.places / bucket.games;
const winRate = bucket => bucket.wins / bucket.games;
const formatAverage = bucket => average(bucket).toFixed(3);
function best(group) {
  const first = Math.min(...strategies.map(strat => average(group[strat])));
  return strategies.filter(strat => average(group[strat]) - first <= 0.05 + 1e-12);
}

const candidateLabel = picks => picks.length > 1 ? "공동 후보 (" + picks.join("·") + ")" : picks[0];

function score(group) {
  return strategies.map(strat => percent(winRate(group[strat])) + " / " + formatAverage(group[strat]));
}

lines.push("캐릭터 7명 × 거리·코스 5조건 × 작전 3종 × 500판(" + number(samples.length * courses.length * strategies.length * games) +
  "경주). 같은 판에서는 상대와 경주 씨앗을 공유하고 내 작전만 바꿨습니다. 가장 좋은 평균 순위와의 차이가 0.05칸 이하면 공동 후보로 표시했습니다.", "",
  "## 견본 캐릭터", "",
  "방 A의 52주 초보 평균은 41.8점이며 능력치별 평균은 심폐력 42.2 / 지속력 45.0 / 지구력 45.2 / 스퍼트 33.5 / 각력 43.1입니다. 견본은 모두 합 210점, 평균 42점입니다. 평균과 다른 모양도 볼 수 있게 가장 높은 능력치 한두 개를 살렸습니다.", "");
assert(samples.every(sample => sample.stats.reduce((sum, value) => sum + value, 0) === 210));
table(["캐릭터", "유형", ...CONFIG.statNames], samples.map(sample => [sample.name, shapeName(sample), ...sample.stats]));

const overall = perStrategy();
const byGroup = new Map([...new Set(courses.map(course => course.group))].map(group => [group, perStrategy()]));
const byCourse = courses.map(perStrategy);
const bySample = samples.map(perStrategy);
const byPair = samples.map(() => courses.map(perStrategy));
let changedRanks = 0;
for (const [i, me] of samples.entries()) {
  for (const [j, c] of courses.entries()) {
    const { kind: courseKind, dist, group } = c;
    for (let game = 0; game < games; game++) {
      const seed = 10000 + (i * courses.length + j) * games + game;
      const field = makeField({ me, courseKind, seed });
      const ranks = strategies.map(strat => {
        const rank = simulate({ entrants: [{ ...me, strat }, ...field], courseKind, dist, seed }).order.indexOf(0) + 1;
        for (const bucket of [overall, byGroup.get(group), byCourse[j], bySample[i], byPair[i][j]]) add(bucket[strat], rank);
        return rank;
      });
      changedRanks += Number(new Set(ranks).size > 1);
    }
  }
  console.log("균형 점검 " + (i + 1) + "/" + samples.length + " · " + me.name);
}

lines.push("## 작전별 성적", "");
function performance(label, group) {
  return strategies.map(strat => {
    const bucket = group[strat];
    return [label, strat, percent(winRate(bucket)), percent(bucket.top3 / bucket.games), formatAverage(bucket)];
  });
}
const headers = ["코스", "작전", "승률(1위 비율)", "3위 안 비율", "평균 순위"];
table(headers, [...performance("전체", overall), ...[...byGroup].flatMap(([label, group]) => performance(label, group))]);
table(headers, courses.flatMap((course, i) => performance(courseName(course), byCourse[i])));

lines.push("## 유형별 성적과 최선 작전", "", "작전별 칸은 승률 / 평균 순위입니다.", "");
table(["유형", ...strategies, "평균 순위 최선"], samples.map((sample, i) =>
  [shapeName(sample), ...score(bySample[i]), candidateLabel(best(bySample[i]))]));
const bestCounts = Object.fromEntries(strategies.map(strat => [strat, 0]));
table(["유형", ...courses.map(courseName)], samples.map((sample, i) =>
  [shapeName(sample), ...byPair[i].map(group => {
    const picks = best(group);
    if (picks.length === 1) bestCounts[picks[0]]++;
    return candidateLabel(picks) + " (" + picks.map(strat => formatAverage(group[strat])).join(" / ") + ")";
  })]));

const matchups = samples.length * courses.length;
const means = strategies.map(strat => average(overall[strat]));
const gap = Math.max(...means) - Math.min(...means);
const pairing = number(changedRanks) + "/" + number(matchups * games) + "개 조건(" +
  percent(changedRanks / (matchups * games)) + ")에서 작전만 바꾸면 순위가 달라졌습니다.";
const dominance = "평균 순위 단독 최선 " + matchups + "조건 중 " + strategies.map(strat => strat + " " + bestCounts[strat] + "개").join(", ") + ".";
lines.push(dominance, "전체 평균 순위 차이의 최대 폭은 " + gap.toFixed(3) + "칸입니다." +
  (gap < 0.3 ? " 기존 점검의 경고선인 0.3칸보다 작습니다." : ""), pairing, "");

const sprinter = samples.find(sample => sample.tagline === "스퍼트형");
const endurance = samples.find(sample => sample.tagline === "지구력형");
const roomA = [50, 50, 30, 70, 50];
const previousSprinter = [44, 44, 30, 64, 33];
const oldShapes = [[43, 44, 46, 38, 44], previousSprinter, [44, 46, 64, 24, 37], [40, 42, 45, 25, 63],
  [42, 62, 44, 28, 39], [62, 42, 46, 27, 38], [50, 43, 36, 50, 36]];

function mixedOpponents() {
  const saved = samples.map(sample => sample.stats);
  try {
    samples.forEach((sample, i) => { sample.stats = oldShapes[i]; });
    return Array.from({ length: experiments }, (_, i) => {
      const seed = 400000 + i;
      return { seed, field: makeField({ me: { ...sprinter, stats: previousSprinter }, courseKind: "평지", seed }) };
    });
  } finally {
    samples.forEach((sample, i) => { sample.stats = saved[i]; });
  }
}

function homogeneousField(field, stats, cond = null) {
  return field.map(entrant => ({ ...entrant, stats, cond: cond ?? entrant.cond }));
}

function rotatedStrategies(seed) {
  const rng = makeRng(seed ^ 0xF31B4782);
  const strats = Array.from({ length: 8 }, (_, i) => strategies[(seed + i) % strategies.length]);
  for (let i = strats.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [strats[i], strats[j]] = [strats[j], strats[i]];
  }
  return strats;
}

// 방 A B-1은 참가 작전별 우승 횟수를 그 작전의 출전 횟수로 나눈다.
const roomAWins = perStrategy();
const mixed = mixedOpponents();
const roomAFields = mixed.map(({ seed, field }) => {
  const picks = rotatedStrategies(seed);
  const opponents = homogeneousField(field, roomA, 50).map((entrant, i) => ({ ...entrant, strat: picks[i + 1] }));
  const entrants = [{ ...sprinter, stats: roomA, strat: picks[0] }, ...opponents];
  const { order } = simulate({ entrants, seed });
  order.forEach((runner, i) => add(roomAWins[picks[runner]], i + 1));
  return { seed, field: opponents };
});

function forcedOpponentMix(field, seed, chaseShare) {
  const rng = makeRng(seed ^ 0xA013C99A);
  return field.map(entrant => {
    const draw = rng();
    const strat = draw < chaseShare ? "추입" : draw < (1 + chaseShare) / 2 ? "선행" : "균형";
    return { ...entrant, strat };
  });
}

function diagnosis(label, stats, matches, fieldFor = field => field) {
  const group = perStrategy();
  const chase = { opponents: 0, tank: 0, lateGap: 0, finishGap: 0, blocked: 0, draft: 0 };
  for (const { seed, field } of matches) {
    const opponents = fieldFor(field, seed);
    chase.opponents += opponents.filter(e => e.strat === "추입").length;
    for (const strat of strategies) {
      const result = simulate({ entrants: [{ ...sprinter, stats, strat }, ...opponents], seed });
      add(group[strat], result.order.indexOf(0) + 1);
      if (strat === "추입") {
        const { tankPct, perStep, order, times, events } = result;
        chase.tank += tankPct[0][79];
        chase.lateGap += perStep[0][80] - Math.min(...perStep.map(times => times[80]));
        chase.finishGap += times[0] - times[order[0]];
        chase.blocked += Number(events.some(event => event.who === 0 && event.type === "막힘"));
        for (let j = 1; j < 80; j++) {
          chase.draft += Number(perStep.slice(1).some(times => perStep[0][j] >= times[j] &&
            perStep[0][j] - times[j] <= CONFIG.RP.draft_gap));
        }
      }
    }
  }
  const n = matches.length;
  return { group, row: [label, percent(chase.opponents / n / 7), ...score(group),
    percent(chase.tank / n / 100), (chase.lateGap / n).toFixed(1), (chase.finishGap / n).toFixed(1),
    percent(chase.draft / n / 79), percent(chase.blocked / n)] };
}

const roomAPaired = diagnosis("방 A 스퍼트형 8명 · 내 작전만 변경", roomA, roomAFields);
const oldMixed = diagnosis("이전 스퍼트형 · 이전 혼합 조", previousSprinter, mixed);
const oldSame = diagnosis("상대 능력치만 내 스퍼트형과 같게", previousSprinter, mixed,
  field => homogeneousField(field, previousSprinter));
const noChasers = diagnosis("상대 작전만 변경 · 추입 0%", previousSprinter, mixed,
  (field, seed) => forcedOpponentMix(field, seed, 0));
const manyChasers = diagnosis("상대 작전만 변경 · 추입 약 40%", previousSprinter, mixed,
  (field, seed) => forcedOpponentMix(field, seed, 0.4));
const moreEndurance = diagnosis("내 스퍼트 10점을 지구력으로 이동", [44, 44, 40, 54, 33], mixed);
const current = diagnosis("새 스퍼트형 · 새 혼합 조", sprinter.stats, mixed.map(({ seed }) =>
  ({ seed, field: makeField({ me: sprinter, courseKind: "평지", seed }) })));

lines.push("## 스퍼트형 원인 실험 · 5km 평지", "",
  "방 A B-1과 같은 능력치 [50, 50, 30, 70, 50]로 8명이 달리고, 작전을 거의 같은 인원으로 섞은 뒤 출전당 승률을 계산했습니다. 2,000판의 상대 우승률(공평 기준 12.5%의 배수)은 " +
  strategies.map(strat => strat + " " + (winRate(roomAWins[strat]) * 8).toFixed(2) + "배").join(", ") + "였습니다. 방 A의 200판에서 추입은 2.30배였습니다.", "",
  "아래는 조건마다 2,000판씩 내 작전 하나만 바꾼 시험입니다. 방 A 능력치 8명 조에서 추입으로 바꾼 선수의 승률은 " +
  percent(winRate(roomAPaired.group.추입)) + "로 공평 기준의 " + (winRate(roomAPaired.group.추입) * 8).toFixed(2) +
  "배, 같은 선수의 균형 대비 " + (winRate(roomAPaired.group.추입) / winRate(roomAPaired.group.균형)).toFixed(2) + "배였습니다.", "",
  "이전 혼합 조를 기준으로 ① 상대 능력치만 통일, ② 상대 작전 비중만 변경, ③ 내 지구력과 스퍼트 배분만 변경했습니다. 작전별 칸은 승률 / 평균 순위입니다. 체력, 선두와의 시간 차(초), 바람막이 거리 안 구간 비율과 막힘 비율은 내 작전이 추입일 때의 값입니다.", "");
table(["조건", "상대 추입 비중", ...strategies, "80% 지점 남은 체력", "80% 지점 차이(초)", "결승 차이(초)", "막판 전 바람막이 범위", "막힘"],
  [roomAPaired, oldMixed, oldSame, noChasers, manyChasers, moreEndurance, current].map(result => result.row));

function trial({ spread, preference, similarity = 0, sprintStats = sprinter.stats }) {
  const { oppSpread, oppPreferredStrategyChance } = CONFIG;
  CONFIG.oppSpread = spread;
  CONFIG.oppPreferredStrategyChance = preference;
  try {
    return [{ ...sprinter, stats: sprintStats }, endurance].map(me => {
      const group = perStrategy();
      const bestByCourse = [];
      for (const [j, { kind: courseKind, dist }] of courses.entries()) {
        const courseGroup = perStrategy();
        for (let game = 0; game < games; game++) {
          const seed = 210000 + j * games + game;
          let field = makeField({ me, courseKind, seed });
          if (similarity) {
            field = field.map(entrant => ({ ...entrant,
              stats: entrant.stats.map((value, k) => (1 - similarity) * value + similarity * me.stats[k]),
            }));
          }
          for (const strat of strategies) {
            const rank = simulate({ entrants: [{ ...me, strat }, ...field], courseKind, dist, seed }).order.indexOf(0) + 1;
            add(group[strat], rank);
            add(courseGroup[strat], rank);
          }
        }
        bestByCourse.push(candidateLabel(best(courseGroup)));
      }
      return { group, me, bestByCourse };
    });
  } finally {
    CONFIG.oppSpread = oppSpread;
    CONFIG.oppPreferredStrategyChance = oppPreferredStrategyChance;
  }
}

const trials = [
  ["기본", { spread: CONFIG.oppSpread, preference: CONFIG.oppPreferredStrategyChance }],
  ["상대 퍼짐 축소", { spread: 2, preference: CONFIG.oppPreferredStrategyChance }],
  ["퍼짐 축소·무작위 작전", { spread: 2, preference: 0 }],
  ["능력치가 거의 같은 조", { spread: 2, preference: 0, similarity: 0.9, sprintStats: [39, 50, 30, 49, 42] }],
];
const trialRows = trials.map(([label, options]) => [label, options, trial(options)]);
const clear = (group, strat) => strategies.every(other => other === strat ||
  average(group[other]) - average(group[strat]) >= 0.1 && winRate(group[strat]) - winRate(group[other]) >= 0.01);
const clearMixed = trialRows.slice(0, 3).some(([, , [sprint, long]]) =>
  clear(sprint.group, "추입") && clear(long.group, "선행"));
lines.push("## 시제품 설정 후보 · 거리·코스 5조건", "",
  "각 설정은 유형 둘 × 5조건 × 3작전 × 500판입니다. 설정과 작전 사이에 씨앗을 공유했습니다. 작전별 칸은 승률 / 평균 순위입니다. 다른 두 작전 각각보다 승률이 1%p 이상 높고 평균 순위가 0.1칸 이상 앞설 때를 뚜렷하다고 봤습니다.", "",
  "마지막 설정은 상대를 뽑은 뒤 능력치 차이를 10%만 남겼습니다. 이 설정에서는 내 스퍼트형을 [39, 50, 30, 49, 42]로 두었습니다. 서로 다른 모양을 섞는 시제품의 조건을 벗어나는지 확인하기 위한 비교입니다.", "");
table(["설정", "상대 퍼짐·추천 작전 선택률", "유형", ...strategies, "5조건 최선(표 순서)"],
  trialRows.flatMap(([label, options, rows]) => rows.map(({ group, me, bestByCourse }) =>
    [label, "±" + options.spread + " / " + percent(options.preference), shapeName(me), ...score(group), bestByCourse.join(" / ")])));

const equalEntrants = Array.from({ length: 8 }, (_, i) =>
  ({ name: String(i + 1), stats: [50, 50, 50, 50, 50], strat: "균형", cond: 50 }));
const equalWins = new Array(equalEntrants.length).fill(0);
let winnerTime = 0;
for (let game = 0; game < experiments; game++) {
  const { order, times } = simulate({ entrants: equalEntrants, seed: 500000 + game });
  equalWins[order[0]]++;
  winnerTime += times[order[0]];
}
const rates = equalWins.map(wins => wins / experiments);
const record = winnerTime / experiments;
assert(rates.every(rate => Math.abs(rate - 1 / equalEntrants.length) <= 0.03), "동일 능력치 승률 범위 벗어남");
assert(record >= 18 * 60 && record <= 25 * 60, "동일 능력치 5km 기록 범위 벗어남");
const timeText = Math.floor(record / 60) + ":" + (record % 60).toFixed(1).padStart(4, "0");

const me = { ...samples[0], strat: "추입" };
const reproducible = { me, courseKind: "언덕", seed: 123 };
const field = makeField(reproducible);
assert.deepEqual(field, makeField(reproducible));
const opts = { ...reproducible, entrants: [me, ...field] };
assert.deepEqual(simulate(opts), simulate(opts));
const noDelay = simulate(opts);
const delayed = delay => simulate({ ...opts, entrants: [{ ...me, delay }, ...field] });
assert.equal(delayed("10").perStep[0][0], 10);
assert.deepEqual(delayed("10"), delayed(10));
for (const value of [undefined, null, "", "없음", "Infinity", -10, "-10", NaN, Infinity, true, [], Symbol()]) {
  assert.deepEqual(delayed(value), noDelay);
}

const runners = [
  { name: "가", stats: [50, 50, 50, 50, 50], strat: "균형" },
  { name: "나", stats: [70, 70, 70, 70, 70], strat: "균형", delay: 500 },
];
const late = simulate({ entrants: runners, seed: 10 });
assert.equal(analyze(late, runners, 1).reason, "500초 늦게 출발해 달린 시간은 1위였지만 결승에는 2위로 들어왔어요.");
const blockRunners = [runners[0], { ...runners[0], name: "나" }];
for (const [tankUse, expected] of [[0.5, "속도가 덜 올랐어요"], [1.2, "앞에 선수가 있었어요"]]) {
  const blocked = race(blockRunners, course(), () => 0, { ...CONFIG.RP, tank_use: tankUse });
  assert(blocked.events.some(event => event.who === 1 && event.type === "막힘"));
  assert.match(analyze(blocked, blockRunners, 1).reason, new RegExp(expected));
}
const flat = simulate({ ...opts, courseKind: "평지" });
assert.doesNotMatch(analyze(flat, opts.entrants, 0, "언덕").reason, /오르막/);
assert(changedRanks > 0, "작전이 순위를 바꾸지 않았습니다.");
lines.push("## 기본 점검", "",
  "- 재현성 통과. 같은 씨앗의 상대, 구간 기록, 시간, 체력, 이벤트와 순위가 모두 같습니다.",
  "- 출발 지연 숫자 변환과 잘못된 값 처리, 늦은 출발 설명, 막힘에 따른 실제 속도 변화 안내를 확인했습니다.",
  "- 동일 능력치 8명(5km 평지, 전원 균형) 2,000판 승률 " + rates.map(percent).join(", ") + ". 모두 12.5% ±3%p 안에 들었습니다.",
  "- 동일 능력치 5km 우승 평균은 " + timeText + "으로 기준 범위 18~25분 안에 들었습니다.", "");

const python = String.raw`
import json
import sys

sys.path.insert(0, sys.argv[1])
from contests import run_option, ref_time
from race import RP, course, race

class Draws:
    def __init__(self, values):
        self.values = iter(values)

    def random(self):
        return next(self.values)

    def uniform(self, a, b):
        return a + (b - a) * self.random()

def evaluate(case):
    entrants = case["entrants"]
    crs = course(case["dist"], case["courseKind"])
    rng = Draws(case["draws"])
    if case["H"] is None:
        expected = race(entrants, crs, rng)
        delays = [e.get("delay", 0) for e in entrants]
    else:
        heat = [dict(e, ag=e["realTime"]) for e in entrants]
        best = min(e["ag"] for e in heat)
        T = ref_time(heat)
        delays = [case["H"] * T * (e["ag"] / best - 1) for e in heat]
        expected = run_option("ㄷ", heat, rng, crs, H=case["H"], strat_fn=lambda e: e["strat"])
    assert next(rng.values, None) is None, "unused draws"
    return {"times": expected, "delays": delays, "order": sorted(range(len(expected)), key=expected.__getitem__)}

print(json.dumps({"RP": RP, "results": [evaluate(case) for case in json.load(sys.stdin)]}))
`;

const { dist, H, initial, min, max, realSpread } = CONFIG.combined;
const combinedCases = Array.from({ length: combinedGames }, (_, i) => {
  const seed = 900000 + i;
  const me = samples[i % samples.length];
  const strat = strategies[Math.floor(i / samples.length) % strategies.length];
  const courseKind = CONFIG.courseKinds[Math.floor(i / (samples.length * strategies.length)) % CONFIG.courseKinds.length];
  const myRecord = i === 0 ? initial : min + (i * 37) % (max - min + 1);
  const entrants = assignRealRecords([{ ...me, strat }, ...makeField({ me, courseKind, seed })], myRecord, seed);
  if (i === 0) {
    assert.equal(entrants[0].realTime, myRecord);
    assert(entrants.slice(1).every(e => Math.abs(e.realTime / myRecord - 1) <= realSpread));
    assert.deepEqual(entrants, assignRealRecords(entrants, myRecord, seed));
  }
  return { entrants, courseKind, dist, seed, H };
});
const ordinaryCases = [...courses, ...CONFIG.courseKinds.map(kind => ({ kind, dist: 21097 }))]
  .flatMap(({ kind: courseKind, dist }, i) => Array.from({ length: 12 }, (_, j) => {
    const seed = 800000 + i * 12 + j;
    const me = samples[j % samples.length];
    const entrants = [{ ...me, strat: strategies[j % 3] }, ...makeField({ me, courseKind, seed })];
    return { entrants, courseKind, dist, seed, H: null };
  }));
const cases = [...combinedCases, ...ordinaryCases];
const inputs = cases.map(c => {
  const rng = makeRng(c.seed);
  return { ...c, draws: Array.from({ length: c.entrants.length * 2 }, rng) };
});
const reference = spawnSync("python", ["-B", "-X", "utf8", "-c", python, path.resolve(__dirname, "../../sim/v03")], {
  input: JSON.stringify(inputs), encoding: "utf8", maxBuffer: 8 * 1024 * 1024, windowsHide: true, timeout: 60000,
});
if (reference.error) throw reference.error;
assert.equal(reference.status, 0, reference.stderr);
const { RP, results } = JSON.parse(reference.stdout);
assert.deepEqual(CONFIG.RP, RP);
assert.equal(results.length, cases.length);

let matchingRanks = 0;
let matchingHeats = 0;
let matchingWinners = 0;
let maxTimeError = 0;
let maxDelayError = 0;
let ordinaryMatches = 0;
let multiplicationHeats = 0;
let multiplicationRanks = 0;
for (const [i, c] of cases.entries()) {
  const entrants = c.H === null ? c.entrants : withStartDelays(c.entrants);
  const actual = simulate({ ...c, entrants });
  const expected = results[i];
  const hits = actual.order.filter((runner, slot) => runner === expected.order[slot]).length;
  const full = hits === entrants.length;
  const delayError = Math.max(...expected.delays.map((delay, j) => Math.abs(delay - actual.perStep[j][0])));
  const timeError = Math.max(...expected.times.map((time, j) => Math.abs(time - actual.times[j])));
  assert(timeError < 1e-8 && delayError < 1e-8, "Python 시각 차이 · 씨앗 " + c.seed);
  if (c.H === null) {
    ordinaryMatches += Number(full);
  } else {
    assert.equal(Math.min(...actual.perStep.map(times => times[0])), 0);
    assert.deepEqual(actual.perStep.map(times => times.at(-1)), actual.times);
    matchingRanks += hits;
    matchingHeats += Number(full);
    matchingWinners += Number(actual.order[0] === expected.order[0]);
    maxTimeError = Math.max(maxTimeError, timeError);
    maxDelayError = Math.max(maxDelayError, delayError);
    const simultaneous = simulate(c);
    const bestRecord = Math.min(...c.entrants.map(e => e.realTime));
    const multiplied = simultaneous.times.map((time, j) => time * (c.entrants[j].realTime / bestRecord));
    const multipliedOrder = simultaneous.order.slice().sort((a, b) => multiplied[a] - multiplied[b] || a - b);
    const sameSlots = actual.order.filter((runner, slot) => runner === multipliedOrder[slot]).length;
    multiplicationHeats += Number(sameSlots === entrants.length);
    multiplicationRanks += sameSlots;
  }
}

const agreement = "전체 순서 " + number(matchingHeats) + "/" + number(combinedGames) + "조(" + percent(matchingHeats / combinedGames) +
  "), 순위 칸 " + number(matchingRanks) + "/" + number(8 * combinedGames) + "칸(" + percent(matchingRanks / (8 * combinedGames)) +
  "), 우승자 " + percent(matchingWinners / combinedGames) + " 일치.";
lines.push("## 합산 대회 · Python ㄷ 출발 핸디캡 대조", "",
  "기준 시간은 5,000 ÷ (3.3 + 0.004 × 조 평균 지속력)초입니다. H=1에서 이 시간에 (내 보정 기록 ÷ 조 최고 보정 기록 − 1)을 곱해 출발 시각으로 넣었습니다. 시제품의 가상 기록을 Python 보정 기록 자리에 그대로 넣고, 두 엔진에 같은 순서의 난수를 전달했습니다. 시제품은 연령·성별 보정과 실력 체급의 즉시 승급을 생략합니다.", "",
  "- 동일 참가자와 동일 난수로 Python `contests.py`의 `run_option(\"ㄷ\")`과 대조했습니다. " + agreement,
  "- 최대 차이 · 출발 " + maxDelayError.toExponential(2) + "초, 결승 " + maxTimeError.toExponential(2) + "초.",
  "- 일반 경주도 5km·10km·하프 " + ordinaryMatches + "/" + ordinaryCases.length +
    "조의 전체 순서가 일치했고 결승 시각 차이는 0.00000001초 미만이었습니다. Python RP 값도 모두 일치했습니다.", "");
assert.equal(matchingHeats, combinedGames, agreement);
assert.equal(ordinaryMatches, ordinaryCases.length);

lines.push("## 별도 실험 · 동시 출발 후 곱셈", "",
  "같은 조를 동시 출발시킨 뒤 완주 시간에 개인 기록과 조 최고 기록의 비율을 곱해 순서를 매겼습니다. 출발 지연 방식과 비교한 전체 순서 일치율은 " +
  percent(multiplicationHeats / combinedGames) + ", 순위 칸 일치율은 " + percent(multiplicationRanks / (8 * combinedGames)) + "였습니다.", "");

lines.push("## 방 A에 알릴 것", "",
  "- 이전 혼합 조의 상대 추입 비중은 " + oldMixed.row[1] + "였습니다. 상대 능력치만 같게 하니 내 추입 승률·평균 순위는 " +
    oldMixed.row[4] + "에서 " + oldSame.row[4] + "로 바뀌었습니다. 상대 추입을 0%에서 약 40%로 올렸을 때는 " +
    noChasers.row[4] + "에서 " + manyChasers.row[4] + "였습니다.",
  "- 혼합 조에서 내 추입은 80% 지점에 선두와 평균 " + oldMixed.row[6] + "초 차이였습니다. 상대 능력치를 같게 하면 " +
    oldSame.row[6] + "초였습니다. 지구력에 10점을 옮긴 혼합 조에서는 80% 지점 체력이 " + oldMixed.row[5] +
    "에서 " + moreEndurance.row[5] + "로 바뀌었습니다. 지구력은 후반 속도에도 영향을 주므로 이 실험에는 두 효과가 함께 들어 있습니다.",
  "- 새 견본의 평균 순위 후보는 스퍼트형 " + candidateLabel(best(bySample[samples.indexOf(sprinter)])) +
    ", 지구력형 " + candidateLabel(best(bySample[samples.indexOf(endurance)])) + "이었습니다. " + dominance,
  "- " + (clearMixed ? "위 혼합 조 후보에서 두 유형이 동시에 기준을 넘었습니다." :
    "서로 다른 모양을 섞는 후보에서는 두 유형이 동시에 뚜렷해지는 설정을 찾지 못했습니다. 상대 능력치를 거의 같게 만드는 안은 각 상대가 서로 다른 모양을 유지해야 한다는 3차 브리프 조건 때문에 실험에만 썼습니다."),
  "- 52주 성장 모형에서 나온 실제 가상 러너 분포와 작전 선택을 함께 쓰고, 각 유형 자신의 작전만 바꾼 짝 비교를 추가하면 시제품과 같은 기준으로 비교할 수 있습니다.", "",
  "실행 시간 " + ((Date.now() - started) / 1000).toFixed(1) + "초.", "");

fs.writeFileSync(path.join(__dirname, "balance-result.md"), lines.join("\n"), "utf8");
console.log("합산 대회 · " + agreement);
console.log("전체 작전 성적(승률 / 평균 순위) · " + strategies.map((strat, i) => strat + " " + score(overall)[i]).join(", "));
console.log(dominance);
console.log(pairing);
console.log("재현성·동일 능력치 승률 통과 · " + ((Date.now() - started) / 1000).toFixed(1) + "초");

