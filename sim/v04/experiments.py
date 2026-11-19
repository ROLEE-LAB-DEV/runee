"""Run all v04 experiments from the repository root with Python 3.14.

python -B sim/v04/experiments.py
Optional: --only E1 E2 E3 E4 E5 or --workers N.
"""

import argparse
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta
from itertools import combinations, product
from math import ceil, sqrt
from pathlib import Path
import importlib.util
import json
import os
import random
import statistics as stats
import sys
from time import perf_counter

from rules import (
    COURSES, DAY, GROWTH, KST, RACE, STATS, STRATEGIES, battle, describe_strategy,
    display_stats, effective_stats, expected_groups, expected_time, gear_bonus,
    growth, practice_opponents, profile, race_luck, race_times, stat_dict,
)

HERE = Path(__file__).resolve().parent
RESULTS = HERE / "results"
FIXTURES = HERE / "fixtures"
SEED = 20261118
START = datetime(2026, 1, 5, tzinfo=KST)
COURSE_IDS = tuple(COURSES)
TYPES = ("균형", "지구력", "스퍼트", "심폐", "각력", "지속력")
FOCUS = (None, 2, 3, 0, 4, 1)
WEEKS = (4, 12, 26, 52)
STAGE_WEEK_MISSING = 53
Z95 = 1.959963984540054


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def run_record(rid, day, zones=None, *, distance=0, hours=8, climb=0, source="health", minutes=None):
    return dict(id=rid, startedAt=(START + timedelta(days=day, hours=hours)).isoformat(),
                durationSec=(sum(zones) if minutes is None else minutes) * 60,
                distanceM=distance, zones=None if zones is None else [z * 60 for z in zones],
                climbM=climb, source=source)


def at_day(day):
    return (START + day * DAY).isoformat()


def entrant(rid, values, strategy="even", condition=50, gear=()):
    return dict(id=rid, name=str(rid), stats=stat_dict(values), strategy=strategy,
                condition=condition, gear=list(gear))


def type_stats(index, amount):
    focus = FOCUS[index]
    return tuple(amount if focus is None else amount + (14 if i == focus else -3.5) for i in range(5))


def wilson(wins, n):
    p = wins / n
    z2 = Z95**2
    denom = 1 + z2 / n
    center = (p + z2 / (2 * n)) / denom
    half = Z95 * sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / denom
    return [max(0, center - half), min(1, center + half)]


def rate(wins, n):
    return dict(wins=wins, n=n, rate=wins / n, ci95=wilson(wins, n))


def mean_ci(values):
    n = len(values)
    mean = stats.mean(values)
    half = Z95 * stats.stdev(values) / sqrt(n) if n > 1 else 0
    return dict(n=n, mean=mean, ci95=[mean - half, mean + half])


def quantile(xs, p):
    values = sorted(xs)
    i = (len(values) - 1) * p
    left = int(i)
    return values[left] + (values[ceil(i)] - values[left]) * (i - left)


def bootstrap(xs, measure, seed=SEED):
    rng = random.Random(seed)
    values = [measure(rng.choices(xs, k=len(xs))) for _ in range(1000)]
    return dict(n=len(xs), value=measure(xs), ci95=[quantile(values, .025), quantile(values, .975)])


def last_xp(result):
    return result["days"][-1]["totalXp"]


def body_mean(body, rules=GROWTH):
    return stats.mean(display_stats(body, rules).values())


def e1_cases():
    single = [run_record("whole", 6, [0, 75, 75, 0, 0], hours=23)]
    split = [run_record("part-1", 6, [0, 30, 30, 0, 0], hours=23),
             run_record("part-2", 7, [0, 45, 45, 0, 0], hours=0)]
    full_week = [run_record(f"easy-{d}", d, [0, 48, 0, 0, 0], distance=4800) for d in range(6)]
    seventh = full_week + [run_record("extra", 6, [0, 3, 0, 0, 0], distance=300)]
    easy = [[0, 48, 0, 0, 0] for _ in range(6)]
    early_zones = [[0, 0, 32, 0, 0], *easy]
    late_zones = [*easy, [0, 0, 32, 0, 0]]
    early = [run_record(str(d), d, z, distance=4400) for d, z in enumerate(early_zones)]
    late = [run_record(str(d), d, z, distance=4400) for d, z in enumerate(late_zones)]
    full_day = [run_record("long", 0, [0, 0, 110, 0, 0], distance=4300)]
    sprint = full_day + [run_record("flat-out", 0, [0, 0, 0, 0, 18], distance=900, climb=170, hours=15)]
    permutation = list(reversed(early)) + [early[0]]
    return {
        "midnight": (single, split, at_day(8)),
        "seventh": (full_week, seventh, at_day(7)),
        "tempo_early_vs_late": (late, early, at_day(7)),
        "daily_sprint": (full_day, sprint, at_day(1)),
        "arrival_order": (early, permutation, at_day(7)),
    }


def e1():
    out = {}
    for name, (base, changed, now) in e1_cases().items():
        # Compare tempo on Sunday vs Monday after a sustained schedule.
        if name == "tempo_early_vs_late":
            def repeated(template):
                return [dict(r, id=f"{w}/{r['id']}", startedAt=(
                    datetime.fromisoformat(r["startedAt"]) + timedelta(weeks=w)).isoformat())
                        for w in range(12) for r in template]
            base, changed, now = repeated(base), repeated(changed), at_day(84)
        a, b = growth(base, now), growth(changed, now)
        x, y = last_xp(a), last_xp(b)
        sa, sb = display_stats(a["body"]), display_stats(b["body"])
        out[name] = dict(n=1, ci95=None, beforeXp=x, afterXp=y,
                         xpChangePercent=(sum(y.values()) / sum(x.values()) - 1) * 100,
                         statsDelta={k: sb[k] - sa[k] for k in STATS},
                         meanDelta=body_mean(b["body"]) - body_mean(a["body"]),
                         conditionDelta=b["body"]["condition"] - a["body"]["condition"],
                         beforeSweat=sum(d["sweatDrops"] for d in a["days"]),
                         afterSweat=sum(d["sweatDrops"] for d in b["days"]))
    # A high-intensity extra run can change the reconstructed weekly mix.
    base, _, now = e1_cases()["seventh"]
    a = growth(base, now)
    for index in (2, 3, 4):
        extra = [0] * 5
        extra[index] = 3
        b = growth(base + [run_record("hard-extra", 6, extra, distance=500)], now)
        out[f"seventh_z{index + 1}"] = dict(
            n=1, ci95=None, meanDelta=body_mean(b["body"]) - body_mean(a["body"]),
            xpChangePercent=(sum(last_xp(b).values()) / sum(last_xp(a).values()) - 1) * 100,
            extraSweat=b["days"][-1]["sweatDrops"])
    mixed = [run_record(f"mix-{d}", d, [0, 30, 15, 0, 0], distance=4400) for d in range(6)]
    a = growth(mixed, now)
    b = growth(mixed + [run_record("tempo-extra", 6, [0, 0, 3, 0, 0], distance=500)], now)
    out["seventh_near_bonus_boundary"] = dict(
        n=1, ci95=None, meanDelta=body_mean(b["body"]) - body_mean(a["body"]),
        xpChangePercent=(sum(last_xp(b).values()) / sum(last_xp(a).values()) - 1) * 100,
        extraSweat=b["days"][-1]["sweatDrops"])
    for key in ("midnight", "daily_sprint", "arrival_order"):
        assert abs(out[key]["xpChangePercent"]) < 1e-10, key
    return out


def legacy_modules():
    # Import only the two explicitly permitted v03-patch modules.
    patch = HERE.parent / "v03-패치"

    def read(name):
        spec = importlib.util.spec_from_file_location(name, patch / f"{name}.py")
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        spec.loader.exec_module(module)
        return module

    previous = {name: sys.modules.get(name) for name in ("growth", "population")}
    try:
        return read("growth"), read("population")
    finally:
        for name, module in previous.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module


SCENARIOS = (
    ("주 1회 × 35분", (5,), 35, None, 5000, (13.7, 18.2, 23.1, 29.4)),
    ("주 1회 × 140분 · 5km", (5,), 140, None, 5000, (14.2, 22.1, 32.3, 43.2)),
    ("주 1회 × 140분 · 24km", (5,), 140, None, 24000, (18.5, 26.6, 34.8, 44.8)),
    ("주 4회 × 35분", (0, 2, 4, 6), 35, None, 5000, (21.0, 30.7, 40.5, 52.3)),
    ("매일 × 20분", tuple(range(7)), 20, None, 5000, (20.4, 29.8, 39.1, 50.5)),
    ("매일 × 60분", tuple(range(7)), 60, None, 5000, (23.0, 33.9, 44.8, 57.9)),
    ("주 4회 × 35분 · 13~15주 휴식", (0, 2, 4, 6), 35, (12, 15), 5000, (21.0, 30.7, 38.7, 51.2)),
)


def schedule(week_data, weekdays, minutes, pause):
    runs = []
    for w, (f, speed, hill) in enumerate(week_data):
        if pause and pause[0] <= w < pause[1]:
            continue
        for d in weekdays:
            m = minutes * f
            date = w * 7 + d
            runs.append(run_record(str(date), date, [.10 * m, .80 * m, .10 * m, 0, 0],
                                   distance=m * 60 * speed, climb=m * 60 * speed / 1000 * hill))
    return runs


def stage_weeks(stages):
    return [next((i + 1 for i, s in enumerate(stages) if s >= target), STAGE_WEEK_MISSING)
            for target in range(2, 6)]


def growth_summary(bodies, old, summary, seeds):
    data = {str(w): mean_ci([summary(s[w - 1]) for s in bodies]) for w in WEEKS}
    stages = [stage_weeks([s["stage"] for s in runner]) for runner in bodies]
    result = dict(n=len(bodies), body=data, stage={})
    for i in range(4):
        samples = [r[i] for r in stages]
        result["stage"][str(i + 2)] = dict(
            median=bootstrap(samples, stats.median, seeds + i),
            reached=rate(sum(s != STAGE_WEEK_MISSING for s in samples), len(samples)))
    if old is not None:
        result["old"] = old
    return result


def week_bodies(result, end=52):
    daily = {d["date"]: d["body"] for d in result["days"]}
    return [daily[(START.date() + (7 * w - 1) * DAY).isoformat()] for w in range(1, end + 1)]


def e2():
    old, pop = legacy_modules()
    rng = random.Random(SEED + 2)
    runner_weeks = []
    for _ in range(100):
        speed = rng.uniform(2.15, 2.75)
        climb = rng.uniform(2, 8)
        runner_weeks.append([(rng.uniform(.90, 1.10), speed, climb) for _ in range(52)])
    out = dict(schedules={}, population={})
    snapshots = {}
    for name, weekdays, minutes, pause, distance, published in SCENARIOS:
        rules = replace(GROWTH, starting_distance_m=distance)
        bodies, old_bodies = [], []
        for runner in runner_weeks:
            runs = schedule(runner, weekdays, minutes, pause)
            bodies.append(week_bodies(growth(runs, at_day(364), rules=rules)))
            by_day = {(datetime.fromisoformat(r["startedAt"]).date() - START.date()).days: r for r in runs}
            state = old.GrowthState(typical_long_km=distance / 1000)
            previous = []
            for date in range(364):
                if r := by_day.get(date):
                    state.run(date, [z / 60 for z in r["zones"]], r["distanceM"] / 1000, r["climbM"])
                state.end_day(date)
                if date % 7 == 6:
                    previous.append(dict(mean=stats.mean(old.display(state.X, state.wd)),
                                         stage=1 + sum(old.mastery_avg(state.X) >= k for k in GROWTH.stage_steps)))
            old_bodies.append(previous)
        out["schedules"][name] = growth_summary(
            bodies, growth_summary(old_bodies, None, lambda b: b["mean"], SEED + 3),
            body_mean, SEED + 3)
        out["schedules"][name]["research28"] = dict(zip(map(str, WEEKS), published))
        snapshots[name] = [body_mean(s[51]) for s in bodies]
    x, y = (snapshots[SCENARIOS[i][0]] for i in (1, 3))
    out["paired140Gap52"] = mean_ci([b - a for a, b in zip(x, y)])

    rng = random.Random(SEED)
    people = []
    by_level = defaultdict(list)
    for index in range(300):
        sample = rng.random()
        level = "초보" if sample < pop.LEVEL_SHARE[0] else "중급" if sample < sum(pop.LEVEL_SHARE[:2]) else "상급"
        runner = pop.make_runner(rng, level)
        old_state = old.GrowthState(typical_long_km=pop.typical_long(runner))
        old_bodies = []
        records = []
        frequency = []
        for w in range(52):
            sessions = pop.week_sessions(rng, runner, w)
            frequency.append(len(sessions))
            lookup = {dow: (zones, km, climb) for dow, zones, km, climb in sessions}
            for d in range(7):
                date = w * 7 + d
                if d in lookup:
                    zones, km, climb = lookup[d]
                    records.append(run_record(str(date), date, zones, distance=km * 1000, climb=climb))
                    old_state.run(date, zones, km, climb)
                old_state.end_day(date)
            old_bodies.append(dict(mean=stats.mean(old.display(old_state.X, old_state.wd)),
                                   stage=1 + sum(old.mastery_avg(old_state.X) >= k for k in GROWTH.stage_steps)))
        bodies = week_bodies(growth(records, at_day(364)))
        by_level[level].append((bodies, old_bodies))
        body = bodies[25]
        player = entrant(f"runner-{index}", display_stats(body).values(), condition=body["condition"])
        player["strategy"] = describe_strategy(effective_stats(player))
        player.update(week26Runs=frequency[25], averageRuns26=stats.mean(frequency[:26]), level=level)
        people.append(player)
    for level, sample in by_level.items():
        bodies, old_bodies = zip(*sample)
        out["population"][level] = growth_summary(
            bodies, growth_summary(old_bodies, None, lambda b: b["mean"], SEED + 4), body_mean, SEED + 4)
    out["people26"] = people
    return out


def make_candidate(name, draft, passing, front=1.02, closer=.98, kick=1.3,
                   front_kick=.9, even_adapt=1.02, closer_start=.80,
                   front_start=.90, even_kick=1.0, closer_middle=1.0):
    return dict(name=name, draft=draft, passing=passing, front=front, closer=closer, kick=kick,
                front_kick=front_kick, even_adapt=even_adapt, closer_start=closer_start,
                front_start=front_start, even_kick=even_kick, closer_middle=closer_middle)


def candidate_rules(candidate):
    c = candidate
    plans = (
        ((c["front"], 1, 1), c["front_start"], c["front_kick"], 0),
        ((1, 1, 1), .88, c["even_kick"], c["even_adapt"]),
        ((c["closer"], c["closer_middle"], 1), c["closer_start"], c["kick"], 0),
    )
    return replace(RACE, draft_save=c["draft"], pass_cost=c["passing"], plans=plans)


def distance_from_old(candidate):
    base = make_candidate("old", .06, .25)
    scales = dict(draft=.03, passing=.125, front=.02, closer=.02, kick=.3,
                  front_kick=.3, even_adapt=.02, closer_start=.08, front_start=.08,
                  even_kick=.3, closer_middle=.02)
    return sqrt(sum(((candidate[k] - base[k]) / step) ** 2 for k, step in scales.items()))


def strategy_case(args):
    c, kind, ci, ns, nd, salt = args
    course = COURSE_IDS[ci]
    rules = candidate_rules(c)
    values = type_stats(kind, 40)
    codes = tuple(profile(values, s, course, rules) for s in STRATEGIES)
    rng = random.Random(SEED + 10007 * salt + kind * 811 + ci * 137)
    wins = [0] * 3
    field = (0, 1, 2) * 3
    ids = [f"lane-{i}" for i in range(9)]
    strategies = [STRATEGIES[i] for i in field]
    profiles = [codes[i] for i in field]
    for _ in range(ns):
        seed = rng.getrandbits(53)
        luck = [race_luck(seed, rid, rules=rules) for rid in ids]
        times = race_times(profiles, strategies, luck, course, rules)
        winner = min(range(9), key=times.__getitem__)
        wins[field[winner]] += 1
    duel = {}
    for i, j in combinations(range(3), 2):
        found = 0
        for _ in range(nd):
            seed = rng.getrandbits(53)
            luck = [race_luck(seed, rid, rules=rules) for rid in ids[:2]]
            times = race_times((codes[i], codes[j]), (STRATEGIES[i], STRATEGIES[j]), luck, course, rules)
            found += times[0] <= times[1]
        if nd:
            duel[f"{STRATEGIES[i]}:{STRATEGIES[j]}"] = rate(found, nd)
    return dict(type=TYPES[kind], course=course, field=dict(zip(STRATEGIES, (rate(w, ns) for w in wins))),
                duels=duel, races=ns + 3 * nd)


def summarize_candidate(candidate, cells):
    field = max(e["rate"] for x in cells for e in x["field"].values())
    gap = [max(r["rate"] for r in x["field"].values()) - min(r["rate"] for r in x["field"].values())
           for x in cells]
    duel = max((max(r["rate"], 1 - r["rate"]) for x in cells for r in x["duels"].values()), default=0)
    field_upper = max(e["ci95"][1] for x in cells for e in x["field"].values())
    duel_upper = max((max(r["ci95"][1], 1 - r["ci95"][0]) for x in cells for r in x["duels"].values()), default=0)
    differentiated = sum(d >= .1 - 1e-12 for d in gap)
    return dict(candidate=candidate, distance=distance_from_old(candidate), fieldMax=field,
                duelMax=duel, fieldMaxUpper95=field_upper, duelMaxUpper95=duel_upper,
                differentiated=differentiated, gaps=gap, passes=field <= .50 and duel <= .62 and differentiated >= 6,
                races=sum(x["races"] for x in cells), cells=cells)


def evaluate_candidates(pool, candidates, ns, nd, salt):
    jobs = [(c, k, i, ns, nd, salt) for c, k, i in product(candidates, range(6), range(3))]
    data = list(pool.map(strategy_case, jobs, chunksize=1))
    return [summarize_candidate(c, data[i * 18:(i + 1) * 18]) for i, c in enumerate(candidates)]


def candidate_grid():
    candidates = [make_candidate("기존", .06, .25), make_candidate("A2", .03, .125)]
    for draft, passing in product((0, .015, .03, .045, .06), (0, .0625, .125, .1875, .25)):
        if (draft, passing) not in ((.06, .25), (.03, .125)):
            candidates.append(make_candidate(f"비용-{len(candidates) - 1}", draft, passing))
    rng = random.Random(SEED + 301)
    for i in range(48):
        options = dict(
            draft=rng.choice((0, .015, .03, .045, .06)),
            passing=rng.choice((0, .0625, .125, .1875, .25)),
            front=rng.choice((1.01, 1.015, 1.02, 1.025)),
            closer=rng.choice((.975, .98, .985, .99, .995, 1.0)),
            kick=rng.choice((.95, 1.05, 1.15, 1.25, 1.3)),
            front_kick=rng.choice((.9, .9, 1.0, 1.1, 1.2)),
            even_adapt=rng.choice((1.012, 1.016, 1.02, 1.024)),
            closer_start=rng.choice((.80, .81, .82, .84)),
            front_start=rng.choice((.88, .89, .90, .90)),
            even_kick=rng.choice((.92, 1.0, 1.0, 1.08)),
            closer_middle=rng.choice((.994, 1.0, 1.0, 1.006)),
        )
        candidates.append(make_candidate(f"속도-{i + 1}", **options))
    return candidates


def shortlist_score(row, noise):
    excessive = [max(0, row["fieldMax"] - .50 - noise), max(0, row["duelMax"] - .62 - noise)]
    insufficient = max(0, 6 - row["differentiated"]) * .012
    return max(excessive) + insufficient, sum(excessive), row["distance"]


def cluster_ratio(clusters):
    n = len(clusters)
    denominator = sum(size for size, _ in clusters)
    ratio = sum(value for _, value in clusters) / denominator
    residual_ss = sum((value - ratio * size) ** 2 for size, value in clusters)
    half = Z95 * sqrt(n / (n - 1) * residual_ss) / denominator if n > 1 else 0
    return dict(n=denominator, clusters=n, value=ratio, ci95=[ratio - half, ratio + half])


def mixed_field(candidate, n):
    rules = candidate_rules(candidate)
    rng = random.Random(SEED + 33)
    out = {}
    for course in COURSE_IDS:
        wins, places, trials = Counter(), defaultdict(list), Counter()
        for _ in range(n):
            players = [entrant(f"lane-{i}", type_stats(rng.randrange(6), 40 + rng.uniform(-3, 3)),
                               rng.choice(STRATEGIES)) for i in range(8)]
            assigned = {p["id"]: p["strategy"] for p in players}
            result = battle(players, course, rng.getrandbits(53), rules=rules)
            winning_strategy = assigned[result["places"][0]["id"]]
            wins[winning_strategy] += 1
            rank_by_strategy = defaultdict(list)
            for rank, item in enumerate(result["places"], 1):
                rank_by_strategy[assigned[item["id"]]].append(rank)
            for strat, ranks in rank_by_strategy.items():
                trials[strat] += len(ranks)
                places[strat].append((len(ranks), sum(ranks), winning_strategy == strat))
        out[course] = {s: dict(share=rate(wins[s], n), entries=trials[s],
                               entryWin=cluster_ratio([(c, int(w)) for c, _, w in places[s]]),
                               rank=cluster_ratio([(c, total) for c, total, _ in places[s]]))
                       for s in STRATEGIES}
    return out


def e3(pool):
    candidates = candidate_grid()
    first = evaluate_candidates(pool, candidates, 56, 32, 1)
    print(f"E3 후보 탐색 {len(first)}개 완료", flush=True)
    others = first[2:]
    best = sorted(others, key=lambda x: shortlist_score(x, .035))[:12]
    # Keep the closest cost-only candidates and several distinct speed plans.
    best.extend(sorted((x for x in others if x["candidate"]["name"].startswith("비용")),
                       key=lambda x: shortlist_score(x, .065))[:4])
    names = dict.fromkeys(x["candidate"]["name"] for x in best)
    second = evaluate_candidates(pool, [c for c in candidates if c["name"] in names] + candidates[:2], 200, 120, 2)
    print("E3 좁힌 후보 확인 완료", flush=True)
    scout = min(second, key=lambda x: shortlist_score(x, .01))["candidate"]
    extra = []
    for key, delta in (("draft", .0075), ("passing", .03125), ("front", .003), ("closer", .003),
                       ("kick", .06), ("front_kick", .08), ("even_adapt", .003),
                       ("closer_middle", .004)):
        for sign in (-1, 1):
            value = scout[key] + delta * sign
            if value >= 0:
                extra.append(dict(scout, name=f"미세-{key}-{sign:+d}", **{key: value}))
    second += evaluate_candidates(pool, extra, 200, 120, 2)
    finalists = sorted((x for x in second if x["candidate"]["name"] not in ("기존", "A2")),
                       key=lambda x: shortlist_score(x, .015))[:4]
    final = evaluate_candidates(pool, candidates[:2] + [x["candidate"] for x in finalists], 800, 800, 3)
    qualified = [row for row in final if row["passes"]]
    selected = min(qualified, key=lambda x: x["distance"]) if qualified else min(final, key=lambda x: shortlist_score(x, 0))
    print(f"E3 독립 확인 완료, 선택 {selected['candidate']['name']}", flush=True)
    players = [entrant(f"lane-{i}", type_stats(i % 6, 40), STRATEGIES[i % 3], 30 if i % 2 else 75)
               for i in range(9)]
    luck_races = 0
    for course in COURSE_IDS:
        for seed in range(12):
            before = battle(players, course, seed, rules=candidate_rules(selected["candidate"]), include_luck=True)
            for i, player in enumerate(players):
                changed = list(players)
                changed[i] = dict(player, strategy=STRATEGIES[(i + 1) % 3])
                after = battle(changed, course, seed, rules=candidate_rules(selected["candidate"]), include_luck=True)
                assert before["luck"] == after["luck"]
                luck_races += 1
    strip = lambda row: {k: v for k, v in row.items() if k not in ("cells", "gaps")}
    return dict(
        search=[strip(row) for row in first], refinement=[strip(row) for row in second],
        validated=final, selected=selected["candidate"], passed=bool(qualified),
        mixed={row["candidate"]["name"]: mixed_field(row["candidate"], 900)
               for row in final if row["candidate"]["name"] in ("기존", "A2", selected["candidate"]["name"])},
        mixedPerCourse=900, luckChecks=luck_races, luckAllEqual=True)


GEAR_CELL_RACES = 560
GEAR_CHECK_RACES = 2800
GEAR_DISTRIBUTIONS = tuple(combinations(range(5), 2)) + ((),)


def gear_job(params):
    candidate, amount, kind, course, strat, size, budget, n, salt = params
    rules = replace(candidate_rules(candidate), gear_total=budget, gear_per_stat=budget / 2)
    values = type_stats(kind, amount)
    rng = random.Random(SEED + 4000 + salt + amount * 577 + kind * 61 +
                        COURSE_IDS.index(course) * 11 + STRATEGIES.index(strat))
    conditions = 75
    ids = [f"twin-lane-{i}" for i in range(size)]
    samples = []
    for _ in range(n // 2):
        seed = rng.getrandbits(53)
        luck = [race_luck(seed, rid, conditions, rules) for rid in ids]
        others = [rng.choice(STRATEGIES) for _ in range(size - 2)]
        samples.append((luck, [strat, strat] + others,
                        [profile(values, s, course, rules) for s in others]))
    rows = []
    for chosen in GEAR_DISTRIBUTIONS:
        bonus = [budget / 5] * 5 if not chosen else [budget / 2 if i in chosen else 0 for i in range(5)]
        player = entrant("equipped", values, strat, conditions, [dict(slot="shoes", bonus=stat_dict(bonus))])
        geared = profile(effective_stats(player, rules), strat, course, rules)
        bare = profile(values, strat, course, rules)
        pairs = []
        for luck, strategies, others in samples:
            profiles = [geared, bare] + others
            times = race_times(profiles, strategies, luck, course, rules)
            swapped = [luck[1], luck[0], *luck[2:]]
            reverse = race_times(profiles, strategies, swapped, course, rules)
            pairs.append(int(times[0] < times[1]) + int(reverse[0] < reverse[1]))
        summary = mean_ci([w / 2 for w in pairs])
        probabilities = [max(0, summary["ci95"][0]), min(1, summary["ci95"][1])]
        rows.append(dict(amount=amount, type=TYPES[kind], course=course, strategy=strat, fieldSize=size,
                         budget=budget, condition=conditions, bonus=stat_dict(bonus), n=n,
                         wins=sum(pairs), rate=summary["mean"], ci95=probabilities,
                         pairedN=n // 2, pairCounts=[pairs.count(i) for i in range(3)]))
    return rows


def gear_select_job(params):
    candidate, amount, kind, course, strat, size, budget, n, salt, bonus = params
    rules = replace(candidate_rules(candidate), gear_total=budget, gear_per_stat=budget / 2)
    values = type_stats(kind, amount)
    rng = random.Random(SEED + 4000 + salt + amount * 577 + kind * 61 +
                        COURSE_IDS.index(course) * 11 + STRATEGIES.index(strat))
    ids = [f"twin-lane-{i}" for i in range(size)]
    geared = profile(effective_stats(entrant("equipped", values, strat, 75,
                     [dict(slot="shoes", bonus=bonus)]), rules), strat, course, rules)
    bare = profile(values, strat, course, rules)
    pairs = []
    for _ in range(n // 2):
        seed = rng.getrandbits(53)
        luck = [race_luck(seed, rid, 75, rules) for rid in ids]
        strategies = [strat, strat] + [rng.choice(STRATEGIES) for _ in range(size - 2)]
        profiles = [geared, bare] + [profile(values, s, course, rules) for s in strategies[2:]]
        t = race_times(profiles, strategies, luck, course, rules)
        u = race_times(profiles, strategies, [luck[1], luck[0], *luck[2:]], course, rules)
        pairs.append(int(t[0] < t[1]) + int(u[0] < u[1]))
    summary = mean_ci([w / 2 for w in pairs])
    return dict(amount=amount, type=TYPES[kind], course=course, strategy=strat, fieldSize=size,
                budget=budget, condition=75, bonus=bonus, n=n, wins=sum(pairs),
                rate=summary["mean"], ci95=[max(0, summary["ci95"][0]), min(1, summary["ci95"][1])],
                pairedN=n // 2, pairCounts=[pairs.count(i) for i in range(3)])


def e4(pool, candidate):
    # +3 is a separate comparison. Same full grid, fewer rounds per cell.
    grid = [(amount, kind, course, strat, size, budget)
            for amount, kind, course, strat, size, budget in
            product((20, 40, 60), range(3), COURSE_IDS, STRATEGIES, (8, 2), (2, 3))]
    jobs = [(candidate, *params, GEAR_CELL_RACES if params[-1] == 2 else 224, 0)
            for params in grid]
    raw = list(pool.map(gear_job, jobs, chunksize=1))
    rows = [row for batch in raw for row in batch]
    print(f"E4 전 조건 {len(rows)}칸 확인 완료", flush=True)
    highlights, jobs = {}, []
    for size, cap in product((8, 2), (2, 3)):
        sample = [r for r in rows if r["fieldSize"] == size and r["budget"] == cap]
        high = sorted(sample, key=lambda r: r["ci95"][1], reverse=True)
        chosen = high[:6] + [r for r in high[6:] if cap == 2 and r["ci95"][1] > .65]
        best_rate = max(high, key=lambda r: r["rate"])
        if best_rate not in chosen:
            chosen.append(best_rate)
        highlights[f"{size}/{cap}"] = dict(worstRate=best_rate, worstUpper=high[0],
            exceeding65=sum(r["ci95"][1] > .65 for r in high), cells=len(high),
            nRaces=sum(r["n"] for r in high), retested=len(chosen))
        for r in chosen:
            jobs.append((candidate, r["amount"], TYPES.index(r["type"]), r["course"], r["strategy"],
                         size, cap, GEAR_CHECK_RACES, 88247, r["bonus"]))
    check = list(pool.map(gear_select_job, jobs, chunksize=1))
    for key, h in highlights.items():
        size, cap = map(int, key.split("/"))
        tested = [r for r in check if r["fieldSize"] == size and r["budget"] == cap]
        h["retestWorstUpper"] = max(tested, key=lambda x: x["ci95"][1])
        h["retestWorstRate"] = max(tested, key=lambda x: x["rate"])
        h["retestFail"] = sum(r["ci95"][1] > .65 for r in tested)
        h["allUpperAtMost65"] = h["retestFail"] == 0 and (cap == 2 or h["exceeding65"] == 0)
    return dict(candidate=candidate, cells=rows, repeats=check, highlights=highlights,
                nRaces=sum(r["n"] for r in rows + check))


def rank_trials(args):
    players, course, candidate, n, salt = args
    rng = random.Random(SEED + 5500 + salt)
    rules = candidate_rules(candidate)
    times = [expected_time(p, course, rules) for p in players]
    favorite = min(range(len(players)), key=times.__getitem__)
    strategies = [p["strategy"] for p in players]
    profiles = [profile(effective_stats(p, rules), p["strategy"], course, rules) for p in players]
    wins = [0] * len(players)
    for _ in range(n):
        seed = rng.getrandbits(53)
        luck = [race_luck(seed, p["id"], p["condition"], rules) for p in players]
        race = race_times(profiles, strategies, luck, course, rules)
        wins[min(range(len(players)), key=race.__getitem__)] += 1
    return dict(ids=[p["id"] for p in players], wins=wins, n=n, favorite=favorite,
                maxWin=max(wins) / n, favoriteWin=wins[favorite] / n, firstWin=wins[0] / n,
                favoriteTime=times[favorite], expectedSpread=max(times) / min(times) - 1)


def make_band_groups(people, rng):
    bands = defaultdict(list)
    for player in people:
        bands[band(player)].append(player)
    groups = []
    dropped = []
    for same in bands.values():
        rng.shuffle(same)
        stop = len(same) // 8 * 8
        groups.extend(same[i:i + 8] for i in range(0, stop, 8))
        dropped.extend(p["id"] for p in same[stop:])
    return groups, dropped


def band(player):
    return int(stats.mean(player["stats"].values()) // 10)


def paired_runners(groups, expected, *, closest, frequency):
    """Greedy 1:1 pairing, without replacement, within original 10-point bands."""
    pairs = []
    for group in groups:
        possibilities = [(abs(expected[a["id"]] - expected[b["id"]]), a, b)
                         for a, b in product(group, repeat=2) if band(a) == band(b)
                         and int(a[frequency] + .5) == 3 and int(b[frequency] + .5) == 2]
        if closest:
            possibilities.sort(key=lambda entry: entry[0])
        used = set()
        for _, a, b in possibilities:
            if a["id"] not in used and b["id"] not in used:
                pairs.append([a, b])
                used.update((a["id"], b["id"]))
    return pairs


def matchup_summary(rows):
    # Each group has a fixed roster. Resample groups for distribution uncertainty.
    majority = rate(sum(r["maxWin"] >= .5 for r in rows), len(rows))
    return dict(groups=len(rows), races=sum(r["n"] for r in rows),
                maxWinMedian=bootstrap([r["maxWin"] for r in rows], stats.median),
                maxWinP90=bootstrap([r["maxWin"] for r in rows], lambda xs: quantile(xs, .90)),
                favoritesWin=bootstrap([r["favoriteWin"] for r in rows], stats.mean),
                majorityGroups=dict(value=majority["rate"], ci95=majority["ci95"], n=majority["n"]),
                spreadMedian=stats.median(r["expectedSpread"] for r in rows))


def pair_results(pool, bands, sorted_groups, predicted, course, candidate, frequency):
    out = {}
    for name, groups in (("bands", bands), ("expected", sorted_groups)):
        pairs = paired_runners(groups, predicted, closest=name == "expected", frequency=frequency)
        if not pairs:
            out[name] = dict(pairs=0, races=0, cells=[])
            continue
        rows = list(pool.map(rank_trials, [(pair, course, candidate, 400, 9000 + i)
                                           for i, pair in enumerate(pairs)], chunksize=1))
        out[name] = dict(pairs=len(pairs), races=400 * len(pairs), cells=rows,
                         threeWins=bootstrap([r["firstWin"] for r in rows], stats.mean),
                         expectedGapMedian=stats.median(r["expectedSpread"] for r in rows))
    return out


def practice_sensitivity(pool, people, course, candidate, rules):
    tests = []
    for width in (.005, .0025):
        range_rules = replace(rules, practice_time_range=(1 - width, 1 + width))
        rng = random.Random(SEED + 52)
        groups = [[p, *practice_opponents(p, course, rng, rules=range_rules)] for p in people]
        rows = list(pool.map(rank_trials, [(group, course, candidate, 60, 4000 + i)
                                         for i, group in enumerate(groups)], chunksize=1))
        tests.append(dict(width=width, races=sum(row["n"] for row in rows),
                          playerWin=bootstrap([row["firstWin"] for row in rows], stats.mean),
                          summary=matchup_summary(rows), cells=rows))
    return tests


def e5(pool, people, candidate):
    rules = candidate_rules(candidate)
    course = "river-5k"
    rng = random.Random(SEED + 51)
    predicted = {p["id"]: expected_time(p, course, rules) for p in people}
    bands, dropped = make_band_groups(people, rng)
    sorted_groups = expected_groups(people, course, rules)
    practice = [[p, *practice_opponents(p, course, rng, rules=rules)] for p in people]
    out = dict(course=course, candidate=candidate, bandOmitted=dropped, summaries={}, cells={})
    for name, groups, n, salt in (("bands", bands, 280, 0), ("expected", sorted_groups, 280, 1000),
                                  ("practice", practice, 100, 2000)):
        rows = list(pool.map(rank_trials, [(g, course, candidate, n, salt + i)
                                           for i, g in enumerate(groups)], chunksize=1))
        out["summaries"][name] = matchup_summary(rows)
        out["cells"][name] = rows
        if name == "practice":
            out["playerWin"] = bootstrap([r["firstWin"] for r in rows], stats.mean)
            out["playerWinMedian"] = bootstrap([r["firstWin"] for r in rows], stats.median)
    practice_ratios = [expected_time(o, course, rules) / predicted[g[0]["id"]]
                       for g in practice for o in g[1:]]
    out["practiceExpectedRatio"] = [min(practice_ratios), max(practice_ratios)]
    for key in ("averageRuns26", "week26Runs"):
        out[key] = pair_results(pool, bands, sorted_groups, predicted, course, candidate, key)
    out["practiceSensitivity"] = practice_sensitivity(pool, people, course, candidate, rules)
    return out


def fixtures():
    cases = e1_cases()
    whole, split, midnight = cases["midnight"]
    long, sprint, cap_day = cases["daily_sprint"]
    week, seventh, cap_week = cases["seventh"]
    late, early, sunday = cases["tempo_early_vs_late"]
    warmup = [run_record(f"pace-{d}", d, [0, 20, 0, 0, 0], distance=2880) for d in (0, 2, 4)]
    hard = [run_record(f"hard-{d}", d, [0, 5, 0, 30, 10], distance=3100) for d in range(2)]
    single = run_record("same", 0, [0, 34, 0, 0, 0], distance=4100, climb=25)
    return_run = [run_record(str(d), d, [0, 30, 0, 0, 0], distance=3900)
                  for d in [0, 2, 4, 6, 8, 10, 32, 34, 36]]
    rows = [
        ("직접 입력만", [dict(single, source="manual")], at_day(1)),
        ("직접 입력과 같은 ID 건강 기록", [dict(single, source="manual"), single], at_day(1)),
        ("중복 ID와 순서", [dict(single, distanceM=2000), single, single], at_day(1)),
        ("겹침은 긴 기록 우선", [single, run_record("longer", 0, [0, 0, 45, 0, 0], hours=8.25,
                                                    distance=4500)], at_day(1)),
        ("자정 운동 한 건", whole, midnight),
        ("자정 운동 둘로 분할", split, midnight),
        ("구간 없는 자정 운동 한 건", [
            run_record("whole-speed", 6, distance=6000, hours=23.5, minutes=50),
        ], midnight),
        ("구간 없는 자정 운동 둘로 분할", [
            run_record("slow-part", 6, distance=2800, hours=23.5, minutes=30),
            run_record("fast-part", 7, distance=3200, hours=0, minutes=20),
        ], midnight),
        ("하루 한도 전에 긴 달리기", long, cap_day),
        ("하루 한도 뒤 전력 달리기", sprint, cap_day),
        ("주 한도 뒤 일곱째 날 3분", seventh, cap_week),
        ("주 한도 뒤 일곱째 날 쉬기", week, cap_week),
        ("템포 주 초", early, sunday),
        ("템포 주 말", late, sunday),
        ("구간 추정, 이전 속도 중앙값", warmup + [run_record("guess", 6, distance=5100, minutes=30)], at_day(7)),
        ("구간 추정, 20분 한도와 1km 시간", [dict(
            run_record("splits", 0, distance=5000, minutes=29),
            splits=[dict(distanceM=1000, durationSec=s) for s in (280, 280, 280, 360, 540)])], at_day(1)),
        ("연속 고강도 10분 경계", hard, at_day(2)),
        ("긴 휴식 뒤 복귀", return_run, at_day(37)),
        ("오르막 하루 상한과 구간별 부하", [run_record("hill-a", 0, [0, 50, 0, 0, 0], distance=2400, climb=130),
          run_record("hill-b", 0, [0, 0, 60, 0, 0], distance=2900, hours=18, climb=220)], at_day(1)),
        ("진행 중 일요일, 보너스 미정산", seventh, (START + timedelta(days=6, hours=21)).isoformat()),
        ("32주 주 4회와 3주 휴식", schedule([(1, 2.6, 4)] * 32, (0, 2, 4, 6), 35, (12, 15)), at_day(224)),
        ("52주 매일 60분", schedule([(1, 2.6, 6)] * 52, tuple(range(7)), 60, None), at_day(364)),
    ]
    data = [dict(name=name, runs=runs, now=now, expect=growth(runs, now)["body"])
            for name, runs, now in rows]
    for row in data:
        assert growth(list(reversed(row["runs"])), row["now"])["body"] == row["expect"]
    dump(FIXTURES / "growth.json", data)

    race_data = []
    for ci, size, scenario in product(range(3), (2, 8, 9), range(2)):
        course = COURSE_IDS[ci]
        players = []
        for i in range(size):
            gear = ()
            values = type_stats((i + ci) % 6, 40 + i % 3)
            if scenario and i == 0:
                values = (100, 100, 100, 100, 100)
                gear = [dict(slot="pet", bonus={"sprint": 1}),
                        dict(slot="top", bonus={"tempo": 2, "legs": 1}),
                        dict(slot="shoes", bonus={"cardio": 1.6, "tempo": .3})]
                applied = gear_bonus(gear)
                assert abs(sum(applied["bonus"].values()) - 2) < 1e-12
                assert applied["bonus"]["cardio"] == 1
                assert applied["items"][-1]["clipped"]["sprint"] == 1
            players.append(entrant(f"러너-{i}" if scenario else f"lane-{i}", values,
                                   STRATEGIES[(i + ci) % 3], (30, 75, 50)[i % 3], gear))
        seed = SEED + size * 31 + scenario * 101 + ci
        case = dict(name=f"{course} / {size}명 / {'장비 상한' if scenario else '맨몸'}",
                    entrants=players, course=course, seed=seed)
        answer = battle(players, course, seed)
        assert all(a["timeSec"] <= b["timeSec"] for a, b in zip(answer["places"], answer["places"][1:]))
        race_data.append(dict(case, expect=answer))
    dump(FIXTURES / "battle.json", race_data)


def read_result(name):
    return json.loads((RESULTS / f"{name}.json").read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="+", choices=("fixtures", "E1", "E2", "E3", "E4", "E5"))
    parser.add_argument("--workers", type=int, default=min(8, os.process_cpu_count() or 1))
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("--workers must be at least 1")
    sys.dont_write_bytecode = True
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    todo = args.only or ("fixtures", "E1", "E2", "E3", "E4", "E5")
    t0 = perf_counter()
    laps = {}
    found = {}
    if "fixtures" in todo:
        fixtures()
        print("대조용 사례 저장 완료", flush=True)
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for name in ("E1", "E2", "E3", "E4", "E5"):
            if name not in todo:
                continue
            started = perf_counter()
            if name == "E1":
                answer = e1()
            elif name == "E2":
                answer = e2()
            elif name == "E3":
                answer = e3(pool)
            elif name == "E4":
                answer = e4(pool, (found.get("E3") or read_result("E3"))["selected"])
            else:
                answer = e5(pool, (found.get("E2") or read_result("E2"))["people26"],
                            (found.get("E3") or read_result("E3"))["selected"])
            found[name] = answer
            laps[name] = perf_counter() - started
            dump(RESULTS / f"{name}.json", answer)
            print(f"{name} 저장 완료 ({laps[name]:.1f}초)", flush=True)
    if not args.only:
        dump(RESULTS / "run.json", dict(python=sys.version.split()[0], seed=SEED, workers=args.workers,
                                        perExperimentSeconds=laps, seconds=perf_counter() - t0,
                                        measuredInOneInvocation=True))
    elif laps and (RESULTS / "run.json").exists():
        runtime = read_result("run")
        if runtime["workers"] == args.workers:
            old = runtime["perExperimentSeconds"]
            runtime["seconds"] += sum(seconds - old.get(name, 0) for name, seconds in laps.items())
            old.update(laps)
            runtime["measuredInOneInvocation"] = False
            dump(RESULTS / "run.json", runtime)
    if all((RESULTS / f"E{i}.json").exists() for i in range(1, 6)):
        write_report()
    print(f"실행 끝 ({perf_counter() - t0:.1f}초)", flush=True)




def pct(value):
    return f"{value * 100:.1f}%"


def interval(values, probability=True):
    fmt = pct if probability else lambda x: f"{x:.2f}"
    return f"[{fmt(values[0])}, {fmt(values[1])}]"


def report_table(headers, rows):
    return "\n".join(["| " + " | ".join(headers) + " |",
                       "| " + " | ".join(["---"] * len(headers)) + " |",
                       *("| " + " | ".join(map(str, row)) + " |" for row in rows), ""])


def growth_report(a, b):
    old = {
        "midnight": "경험치 +20.93% ±0.34%p",
        "seventh": "경험치 −9.09%, 몸 −1.11점",
        "tempo_early_vs_late": "지속력 +3.42, 지구력 −7.10",
        "daily_sprint": "방 A 패치로 추가 경험치 0",
        "arrival_order": "—",
    }
    cases = {
        "midnight": "자정에 같은 기록 분할",
        "seventh": "주 한도 뒤 일곱째 날 Z2 3분",
        "tempo_early_vs_late": "템포 주 말 → 주 초",
        "daily_sprint": "하루 한도 뒤 전력",
        "arrival_order": "수신 순서 반전과 중복",
        "seventh_z3": "쉬운 주에 Z3 3분",
        "seventh_z4": "쉬운 주에 Z4 3분",
        "seventh_z5": "쉬운 주에 Z5 3분",
        "seventh_near_bonus_boundary": "쉬운 시간 66.7%인 주에 Z3 3분",
    }
    rows = []
    for key, label in cases.items():
        r = a[key]
        detail = ""
        if key == "tempo_early_vs_late":
            nums = " / ".join(f"{r['statsDelta'][s]:+.3f}" for s in STATS)
            detail = f" · {nums}"
        if "afterSweat" in r:
            detail += f" · 땀방울 {r['beforeSweat']} → {r['afterSweat']}"
        elif "extraSweat" in r:
            detail += f" · 추가 땀방울 {r['extraSweat']}"
        rows.append((label, old.get(key, "—"), f"{r['xpChangePercent']:+.3f}%",
                     f"{r['meanDelta']:+.4f}점{detail}"))
    yield "## E1. 성장 빈틈\n"
    yield report_table(("비교", "옛 결과", "A2 경험치 변화", "A2 몸 평균 및 추가 정보"), rows)
    yield ("각 비교는 결정적인 일정 한 쌍이다. 표본 오차가 없다. 템포 비교는 같은 주를 12번 반복했고 "
           "숫자 순서는 심폐력·지속력·지구력·스퍼트·각력이다. 옛 수치는 별도 64명 실험의 결과다. "
           "땀방울은 해당 달리기로 늘어난 주간 인정 부하에서 구한다. [옛 실험 6절](<../../research/"+ next((HERE.parent.parent / "research").glob("28-*.md")).name + ">)")
    seventh = a["seventh_near_bonus_boundary"]
    if seventh["meanDelta"] < 0:
        yield ("쉬운 날에 쉬운 달리기를 더한 기본 사례는 통과했다. 쉬운 시간 66.7%인 주에 템포를 "
               f"3분 추가한 사례에서는 땀방울 0개인데도 몸 평균이 {abs(seventh['meanDelta']):.4f}점 "
               "내려갔다. 같은 주간 인정 부하를 새 구성에 다시 나누면서 쉬운 주 보너스가 작아졌다. "
               "템포 요일에서 남은 차이는 하루 순서에 따라 달라지는 단련과 따라잡기 보정을 포함한다.")

    yield "## E2. 1년 성장 곡선\n"
    yield ("일정 7종마다 같은 가상 러너 100명, 생성 명세의 초보·중급·상급 가상 러너 300명에게 "
           "각각 52주를 적용했다. 일정 비교는 같은 사람에게 주간 시간 편차 ±10%, 고정 속도 2.15~2.75m/s, "
           "오르막 2~8m/km, Z1/Z2/Z3 시간 비율 10/80/10을 주었다. 24km 행은 초기 거리 기준만 24km로 "
           "바꾼 비교다. 표의 A2와 옛 패치는 같은 입력이다. 발표값은 연구 28의 별도 표본이다. "
           "95% 범위는 러너별 평균의 정규 근사다.")
    for title, cases_ in (("일정", b["schedules"]), ("집단", b["population"])):
        rows = []
        stage_rows = []
        for name, a2 in cases_.items():
            base = a2["old"]
            published = a2.get("research28")
            row = [name, a2["n"]]
            for week in map(str, WEEKS):
                model = a2["body"][week]
                point = f"{model['mean']:.2f} {interval(model['ci95'], False)} / {base['body'][week]['mean']:.2f}"
                if published:
                    point += f" / {published[week]:.1f}"
                row.append(point)
            rows.append(row)
            stage_row = [name]
            for stage in map(str, range(2, 6)):
                def fmt(item):
                    med = item["median"]
                    val = lambda n: f"{n:g}" if n <= 52 else ">52"
                    bounds = ", ".join(val(n) for n in med["ci95"])
                    return f"{val(med['value'])}주 [{bounds}] · {pct(item['reached']['rate'])}"
                stage_row.append(f"{fmt(a2['stage'][stage])} / {fmt(base['stage'][stage])}")
            stage_rows.append(stage_row)
        key = "A2 [95%] / 옛 패치 / 발표값" if title == "일정" else "A2 [95%] / 옛 패치"
        yield f"### {title}별 몸 평균 ({key})\n"
        yield report_table((title, "명", "4주", "12주", "26주", "52주"), rows)
        yield f"### {title}별 외형 도달 주 (중앙값 [95%] · 도달률, A2 / 옛 패치)\n"
        yield report_table((title, "2단계", "3단계", "4단계", "5단계"), stage_rows)
    gap = b["paired140Gap52"]
    yield (f"같은 주 140분을 네 번에 나눴을 때 52주 몸 평균은 5km 기준으로 한 번 달린 때보다 "
           f"**{gap['mean']:.2f}점** 높았다(러너별 짝 차이의 95% {interval(gap['ci95'], False)}). "
           "옛 발표값의 차이는 9.1점이다. 외형 도달 주 범위는 러너를 1,000번 다시 뽑았고, "
           "52주 안에 도달하지 않은 사람은 52주를 넘긴 것으로 처리했다.")


def strategy_report(result):
    yield "## E3. 작전 균형\n"
    yield (f"1차 {len(result['search'])}개 후보는 유형×코스마다 9명 56판, 작전 쌍마다 1대1 32판. "
           f"2차 {len(result['refinement'])}개는 각각 200판·120판. 최종 {len(result['validated'])}개는 "
           "새 씨앗으로 각각 800판·800판을 사용했다. 9명 조는 작전마다 세 명씩이다. "
           "최종 승률의 칸별 윌슨 95% 범위는 최악 약 ±3.5%p다. 상한 통과는 요청대로 관측값으로 판단했다. "
           "기존과의 거리는 각 숫자의 시험 간격으로 나눈 차이의 제곱합 제곱근으로 비교했다.")
    rows = []
    for row in result["validated"]:
        c = row["candidate"]
        status = "통과" if row["passes"] else "미통과"
        rows.append((c["name"], f"{c['draft']:.4g} / {c['passing']:.5g}",
                     f"{c['front']:g} / {c['front_start']:g} / {c['front_kick']:g}",
                     f"{c['even_adapt']:g} / {c['even_kick']:g}",
                     f"{c['closer']:g} / {c['closer_middle']:g} / {c['closer_start']:g} / {c['kick']:g}",
                     f"{pct(row['fieldMax'])} / {pct(row['fieldMaxUpper95'])}",
                     f"{pct(row['duelMax'])} / {pct(row['duelMaxUpper95'])}",
                     f"{row['differentiated']}/18", f"{row['distance']:.3f}", status))
    yield report_table(("후보", "바람막이 / 추월", "선행 초반 / 가속 시작 / 가속 배율",
                        "균형 여유 상한 / 가속 배율", "추입 초반 / 중반 / 가속 시작 / 가속 배율",
                        "9명 최고 / 95% 위쪽", "1대1 최고 / 95% 위쪽", "격차 ≥10%p", "거리", "판정"), rows)
    chosen = result["selected"]["name"]
    status = "통과 후보 중 기존과 가장 가까운 검증값" if result["passed"] else "통과 후보가 없어 이후 실험에 쓴 임시값"
    yield f"**{chosen}**은 {status}이다."
    by_type = defaultdict(dict)
    for row in next(r for r in result["validated"] if r["candidate"]["name"] == chosen)["cells"]:
        by_type[row["type"]][row["course"]] = " / ".join(pct(row["field"][s]["rate"]) for s in STRATEGIES)
    yield "선택값의 9명 조 우승 몫 (선행 / 균형 / 추입)\n"
    yield report_table(("유형", *COURSE_IDS),
                       [(name, *(by_type[name][c] for c in COURSE_IDS)) for name in TYPES])
    rows = []
    for candidate, courses in result["mixed"].items():
        for course, values in courses.items():
            row = [candidate, course]
            for strat in STRATEGIES:
                r = values[strat]
                win = r["entryWin"]
                rank = r["rank"]
                row.append(f"{pct(win['value'])} {interval(win['ci95'])} / "
                           f"{rank['value']:.2f} {interval(rank['ci95'], False)}")
            rows.append(row)
    yield f"8명 섞인 조는 후보·코스마다 {result['mixedPerCourse']:,}판이다. 아래는 출전 한 자리당 우승률 [95%]과 평균 순위 [95%]다. 오차는 판 안에서 서로 영향을 주는 출전자를 함께 묶어 계산했다. 작전별 전체 우승 몫도 JSON에 있다.\n"
    yield report_table(("후보", "코스", "선행", "균형", "추입"), rows)
    yield (f"운 독립 확인 {result['luckChecks']}건에서 같은 씨앗으로 한 명의 작전만 바꿔도 모든 선수의 "
           "흔들림 숫자와 막힘용 난수가 같았다. 실제 막힘 여부는 앞사람 수가 바뀌면 달라질 수 있다.")




def gear_report(result):
    yield "## E4. 장비 상한 65%\n"
    yield (f"총 {result['nRaces']:,}판. 각 평균 20·40·60, 유형 3종, 코스 3종, 쌍둥이 작전 3종마다 "
           "장비 11배분을 시험했다. 조건당 +2는 560판, +3은 224판이다. 8명 조의 다른 여섯 명은 "
           "같은 몸으로 작전만 무작위다. 모두 컨디션 75다. 한 씨앗으로 쌍둥이 운을 서로 바꾼 "
           "두 판을 달렸고, 95% 범위는 두 판씩 묶어 계산했다. 1차 위쪽이 가장 높은 여섯 칸과 "
           "+2에서 상한을 넘긴 칸을 각각 독립 2,800판으로 재검증했다. 아래 범위는 칸별 95%다.")
    rows = []
    for name, h in result["highlights"].items():
        size, cap = name.split("/")
        first = h["worstUpper"]
        r = h["retestWorstUpper"]
        distribution = "·".join(f"{key} +{r['bonus'][k]:g}" for key, k in zip(
            ("심폐", "지속", "지구", "스퍼트", "각력"), STATS) if r["bonus"][k])
        rows.append((size, f"+{cap} / +{int(cap) / 2:g}", f"{h['cells']} / {h['nRaces']:,}",
                     f"{pct(first['ci95'][1])} · {h['exceeding65']}칸",
                     f"{pct(r['rate'])} {interval(r['ci95'])}",
                     f"{r['amount']}점 {r['type']} · {r['course']} · {r['strategy']} · {distribution}",
                     f"{h['retestFail']}/{h['retested']}",
                     "통과" if h["allUpperAtMost65"] else "미통과"))
    yield report_table(("인원", "총 / 능력치 하나", "칸 / 1차 판 수", "1차 95% 최고 · 65% 초과",
                        "재검증 최고 95% 위쪽 칸의 승률", "그 칸의 조건", "재검증 초과", "판정"), rows)
    for key, r in result["highlights"].items():
        best = r["retestWorstRate"]
        data = r["retestWorstUpper"]
        if best != data:
            distribution = "·".join(f"{k} +{v:g}" for k, v in best["bonus"].items() if v)
            yield (f"{key}의 관측 승률이 가장 높았던 재검증 칸은 "
                   f"{best['amount']}점 {best['type']} · {best['course']} · {best['strategy']} · "
                   f"{distribution}, {pct(best['rate'])} {interval(best['ci95'])}였다.")
    yield "8명 조의 판정이 공식 대결 장비 기준이다. 1대1은 별도 비교다."


def matchmaking_report(result):
    yield "## E5. 상대 맺기\n"
    yield ("26주 차 가상 러너 300명, 강변 5km, 장비 없는 실사용자와 추천 작전을 사용했다. "
           "10점 체급은 체급 안에서 무작위로 8명씩 묶고 남은 사람을 뺐다. 예상 기록 조는 "
           "예상 기록순으로 묶고 4명 미만 조의 남은 사람을 앞에 나눠 붙인다. 연습 조는 "
           "러너마다 일곱 상대를 한 번 생성하고 조를 고정했다. 각 지표의 95% 범위는 조 또는 "
           "맞대결 짝을 1,000번 다시 뽑은 범위다. 절반 이상 이긴 조의 비율은 윌슨 범위를 썼다. "
           "조마다 가장 많이 이긴 사람을 고르는 값에는 "
           "유한한 판 수에서 생기는 위쪽 편향이 있다.")
    rows = []
    modes = (("bands", "10점 체급"), ("expected", "예상 기록"), ("practice", "나 + 연습 상대"))
    for key, label in modes:
        r = result["summaries"][key]
        values = [r[k] for k in ("maxWinMedian", "maxWinP90", "favoritesWin", "majorityGroups")]
        rows.append((label, f"{r['groups']} / {r['races']:,}", *(
            f"{pct(v['value'])} {interval(v['ci95'])}" for v in values), pct(r["spreadMedian"])))
    yield report_table(("편성", "조 / 판", "최고 우승률 중앙값", "최고 우승률 90% 지점",
                        "예상 기록 1위 우승률", "한 명이 절반 이상 이긴 조", "조 내 기록 차 중앙값"), rows)
    win = result["playerWin"]
    med = result["playerWinMedian"]
    low_ratio, high_ratio = result["practiceExpectedRatio"]
    yield (f"연습 조에서 내 평균 우승률은 **{pct(win['value'])}** {interval(win['ci95'])}, "
           f"중앙값은 {pct(med['value'])} {interval(med['ci95'])}다. 공평한 8명 조 기준은 12.5%다. "
           f"상대 2,100명의 예상 기록은 실제로 내 예상의 {pct(low_ratio)}~{pct(high_ratio)}였다. "
           f"10점 체급 조에서 빠진 사람은 {len(result['bandOmitted'])}명이다.")
    rows = [("연구 28의 별도 가상 짝", "104", "1,664", "100% [96.4%, 100%]", "—")]
    for frequency, title in (("averageRuns26", "26주 평균"), ("week26Runs", "26주 차 한 주")):
        for key, mode in modes[:2]:
            r = result[frequency][key]
            win = r.get("threeWins")
            rows.append((f"{mode} · {title}", r["pairs"], r["races"],
                         f"{pct(win['value'])} {interval(win['ci95'])}" if win else "—",
                         pct(r["expectedGapMedian"]) if win else "—"))
    yield ("26주 평균 주당 횟수를 반올림해 3회와 2회인 사람을 같은 10점 체급에서 짝지었다. "
           "26주 차 한 주만 센 비교도 함께 적었다. "
           "예상 기록 방식은 같은 예상 기록 조 안에서 기록이 가까운 쌍부터 뽑았다. "
           "모든 짝은 중복 없이 400판씩 재대결했다. 두 편성에서 뽑힌 사람도 달라지는 비교다.")
    yield report_table(("편성", "짝", "판", "주 3회 쪽 승률", "짝의 예상 기록 차 중앙값"), rows)
    yield "연습 상대 예상 기록 허용 폭만 바꾼 확인에서는 300명에게 각각 60판을 돌렸다."
    rows = []
    for test in result["practiceSensitivity"]:
        win = test["playerWin"]
        peak = test["summary"]["maxWinMedian"]
        rows.append((f"±{test['width'] * 100:g}%", f"{test['races']:,}",
                     f"{pct(win['value'])} {interval(win['ci95'])}",
                     f"{pct(peak['value'])} {interval(peak['ci95'])}"))
    yield report_table(("허용 폭", "판", "내 평균 우승률 [95%]", "조별 최고 우승률 중앙값 [95%]"), rows)


def decisions_report(e1_result, e2_result, e3_result, e4_result, e5_result):
    chosen = e3_result["selected"]
    eight = e4_result["highlights"]["8/2"]
    summary = e5_result["summaries"]
    practice_choice = min(e5_result["practiceSensitivity"],
                          key=lambda x: abs(x["playerWin"]["value"] - .125))
    yield "## 해석이 갈린 곳\n"
    yield """- 강도 구간은 앱 입력에서 초로 읽었다. 합친 운동의 빈 구간은 받은 구간과 따로 추정한다. 경로 시간은 선택 필드 `splits: [{distanceM, durationSec}]`로 받는다. 경로 없는 미측정 조각은 합친 평균 속도로 추정한다. 같은 달리기에서 추정 Z4·Z5는 시간순 경로 구간부터 합쳐 20분을 쓴다.
- 직접 입력은 중복·겹침 판정보다 먼저 뺀다. 내용이 충돌하는 ID는 빠른 시작을 우선하고 시작이 같으면 긴 것, 거리·고도·세부 입력 순으로 고정한다. 서로 다른 ID가 겹치면 긴 기록을 먼저 골라 겹치지 않는 것만 남긴다. 동률은 시작 시각, 이어서 ID 순이다. 15분 정확히 차면 합친다. 간격은 달린 시간에서 뺀다. `now`까지 끝난 기록만 계산한다.
- KST 기준 이전 30일의 하루 인정 거리 최댓값을 그날 합계 한도로 썼다. 기준 속도는 직전 30×24시간 안에서 하루 한도상 인정 부하가 있었던 최근 운동 10개의 원래 평균 속도 중앙값이다. 당일의 앞선 운동도 속도 기준에 들어간다. 최근 활동 주의 급증 기준은 방 A처럼 주간 감액 전 D의 평균이다.
- 연속 고강도 판단은 거리·하루 한도 안의 실제 고강도 분을 쓴다. 인정 시간은 방 A 패치처럼 원부하 대비 인정 부하 비율로 줄인다. 60분을 넘겨 인정된 조각의 몫을 절반만 지구력으로 옮긴다. 오르막 하루 상한은 물리적으로 인정된 200m에 먼저 걸고, 섞인 강도와 부하 보정을 다시 곱한다.
- 따라잡기는 그날 시작 직전의 누적 경험치로 판정한다. 주 보너스는 KST 월요일 00시부터 지난 일요일에 넣고 숙련에만 더한다. 컨디션에는 방 A의 지수평균과 거리·하루 경계 안의 원부하를 썼다. 마지막 운동일과 7일 차까지는 부하를 보고, 8일 차부터 목표가 50이다. 복귀는 달린 두 날짜의 차이가 14일 이상일 때, 복귀일 포함 28일을 센다. 휴식 모드는 별도 날짜 인자로 받는다.
- 땀방울은 운동 시작 순서에 따라 그 시점에 더한 주간 인정 부하를 0.3배 해 사사오입한다. 주간 비례 배분으로 받은 운동별 경험치와 달라질 수 있다. 하루 기록의 운동별 경험치는 주간 비례 배분 직후 값이며, 하루 및 누적 값에 능력치별 보정을 적용한다.
- 같은 장비 칸 내부에서 합계도 잘려야 하면 심폐→지속→지구→스퍼트→각력 순으로 적용한다. 대결 동점은 입력 순서, 같은 지점을 넘은 시각 기준으로 앞뒤를 매긴다. 바람막이·선두 다툼·추월은 첫 구간 다음부터 센다. 막힘은 부록 B가 인용하는 방 A 경주 방식대로 남은 거리 절반 동안 가속을 절반으로 줄인다.
- 추천 작전은 스퍼트+각력과 심폐+지속의 두 합을 비교한다. 연습 상대는 두 능력치 사이 최대 6점을 옮긴 뒤 장비를 먼저 뽑고, 장비 포함 균형 예상 기록을 맞춘다. 7명의 추천·무작위 비중은 3:4 또는 4:3이다. 조건은 플레이어 값을 쓴다. 몸 10~100 경계 때문에 목표 기록이 불가능하면 가장 가까운 쪽으로 맞춘다.
- 엔진 비교용 수치는 A2 원래 상수를 사용했다. 부동소수점 숫자를 반올림 없이 저장했다. 이 방은 자바스크립트 엔진 대조 전까지 Python의 같은 입력 재계산·순서 독립·기본 경주 성질을 검증했다.
"""
    yield "## A2에서 고칠 문장\n"
    yield """| 위치 | 제안 문장 |
| --- | --- |
| 먼저 읽을 10줄 4번, 2-4·2-5 | “주간 한도 뒤의 추가 운동은 땀방울을 늘리지 않아도 이전 운동의 인정 비율과 쉬운 시간 비율을 바꿀 수 있다. 경험치와 몸 평균도 조금 달라질 수 있다.” |
| 2-6 | “같은 주 140분을 한 번에 뛴 일정과 네 번 나눈 일정의 수치는 방 A의 1년 모의 결과다. A2의 결과는 4-2 표를 본다.” 안내 문구는 “오늘의 성장 한도에 닿았어요. 달리기 기록은 그대로 남아요.” |
| 2-1·2-2 | “직접 입력은 중복·겹침 판정 전에 뺀다. 시작 시각이 같을 때와 ID 내용이 충돌할 때의 우선순위 및 구간 시간 단위를 적는다.” |
| 2-5 6번과 부록 A | “복귀는 달린 두 날짜가 14일 이상 떨어졌을 때 적용한다. 쉬운 주 보너스는 월요일 00시부터 지난주 숙련에 넣는다.” |
| 먼저 읽을 10줄 10번, 5장 | “두 구현을 같은 사례로 대조한 뒤 일치 여부와 수치 오차를 기록한다.” |
"""
    if e3_result["passed"]:
        race_note = f"“이번 시험의 권장 후보는 바람막이 {chosen['draft']:g}, 추월 비용 {chosen['passing']:g}이며 작전별 속도표는 4-3을 따른다.”"
    else:
        race_note = f"“시험한 후보가 세 통과 기준을 함께 만족하지 못했다. {chosen['name']}은 후속 실험용 임시값이다.”"
    gear_note = ("“총 +2와 하나당 +1은 8명 조 시험의 모든 칸에서 개별 95% 위쪽이 65% 이하였다.”"
                 if eight["allUpperAtMost65"] else
                 "“총 +2와 하나당 +1은 시험 상한이다. 8명 조 전 조건에서 65% 이하라는 검증 기준은 미통과했다.”")
    yield report_table(("위치", "제안 문장"), [
        ("먼저 읽을 10줄 8번, 3-3·3-4와 부록 B", race_note),
        ("먼저 읽을 10줄 6번, 4-4", gear_note),
        ("3-5, 4-5", f"“강변 5km 가상 표본에서 조별 최고 우승률 중앙값은 10점 체급 "
         f"{pct(summary['bands']['maxWinMedian']['value'])}, 예상 기록 "
         f"{pct(summary['expected']['maxWinMedian']['value'])}였다. 연습 조 내 러너 평균은 "
         f"{pct(e5_result['playerWin']['value'])}였다.”"),
        ("3-5 연습 상대", f"“예상 기록 허용 폭 ±2%는 8명 조에서 내 평균 우승률 "
         f"{pct(e5_result['playerWin']['value'])}였다. 다음 후보는 ±{practice_choice['width'] * 100:g}%이며 "
         f"이 표본에서 {pct(practice_choice['playerWin']['value'])}였다.”"),
    ])
    yield "## 본기지에 올릴 결정 사항\n"
    yield ("- 주간 한도 이후 몸 평균이 내려갈 수 있다는 반례를 받아들일지, 쉬운 주 보너스 판정을 "
           "추가로 바꿀지 결정한다. 일정·구간마다 효과가 달라질 수 있다.\n"
           "- 작전과 장비는 표의 실제 통과 여부와 오차 범위를 확인하고, 엔진 대조가 끝난 뒤 적용할 값을 정한다.\n"
           "- 연습 상대 허용 폭 후보는 강변 5km에서 비교했다. 출시 범위를 결정할 때 다른 두 코스의 결과도 확인한다.\n")


def write_report():
    a, b, c, d, e = (read_result(f"E{i}") for i in range(1, 6))
    runtime_path = RESULTS / "run.json"
    runtime = json.loads(runtime_path.read_text(encoding="utf-8")) if runtime_path.exists() else None
    start = [
        "# runee A2 규칙 독립 구현과 균형 실험\n",
        "실행 명령은 저장소 루트에서 `python -B sim/v04/experiments.py`다. 수치 원본은 "
        "`results/E1.json`~`E5.json`, 대조 입력·기대값은 `fixtures/`에 있다. "
        "가상 러너와 경주 모델의 결과다.",
    ]
    if runtime:
        timing_label = "전체" if runtime.get("measuredInOneInvocation", True) else "실험별 실측 합계"
        start.append(f"Python {runtime['python']}, 작업 프로세스 {runtime['workers']}개, "
                     f"씨앗 {runtime['seed']}, {timing_label} {runtime['seconds']:.1f}초.")
    start += [*growth_report(a, b), *strategy_report(c), *gear_report(d),
              *matchmaking_report(e), *decisions_report(a, b, c, d, e)]
    (HERE / "결과.md").write_text("\n\n".join(start) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
