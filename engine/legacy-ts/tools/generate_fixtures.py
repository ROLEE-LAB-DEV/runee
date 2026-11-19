"""Build expected results from the read-only v0.3 reference. Standard library only."""
import json
import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ENGINE = Path(__file__).resolve().parents[1]
SIM = ENGINE.parent / "sim" / "v03"
sys.path.insert(0, str(SIM))

import contests
import growth
import population
import race
import repro_compare

STAGES = (4, 10, 20, 30)
DISTANCES = (3000, 5000, 10000, 21097.5)
COURSES = ("평지", "언덕", "막판언덕")


def growth_run(day, minutes, distance, climb=0):
    return dict(day=day, minutes=minutes, distanceKm=distance, climbMeters=climb)


def growth_fixture(name, days, runs, report=None, longest=5, rest=()):
    state = growth.GrowthState(longest)
    grouped = {}
    for item in runs:
        grouped.setdefault(item["day"], []).append(item)
    expected = []
    report = set(range(days) if report is None else report)
    for day in range(days):
        for item in grouped.get(day, []):
            state.run(day, item["minutes"], item["distanceKm"], item["climbMeters"])
        state.end_day(day, rest_mode=day in rest)
        if day in report:
            mastery = growth.mastery_avg(state.X)
            expected.append(dict(
                day=day, xp=list(state.X), dailyFormXp=list(state.wd),
                stats=growth.display(state.X, state.wd), masteryAverage=mastery,
                condition=state.C, appearanceStage=1 + sum(mastery >= mark for mark in STAGES),
                recognizedDistanceKm=state.dist_hist.get(day, 0),
            ))
    return dict(name=name, input=dict(days=days, runs=runs, initialLongestKm=longest, restModeDays=list(rest)), expected=expected)


def growth_cases(original):
    fixtures = [
        growth_fixture(
            case["id"], case["days"],
            [growth_run(run["day"], run["minutes"], run["dist_km"], run["elev_m"]) for run in case["sessions"]],
            case["report_days"], case["typical_long_km"], case["rest_mode_days"],
        )
        for case in original["growth"]
    ]
    ref = repro_compare.reference(original)
    for fixture in fixtures:
        for day in fixture["expected"]:
            snapshot = ref["growth"][fixture["name"]][str(day["day"])]
            assert day["xp"] == snapshot["X"] and day["appearanceStage"] == snapshot["stage"]
    easy = [0, 40, 0, 0, 0]
    hard = [0, 15, 0, 17, 5]
    repeated = [growth_run(day, easy, 5, 20) for day in range(0, 43, 2)]
    fixtures += [
        growth_fixture("inactive", 15, []),
        growth_fixture("zero-minutes", 2, [growth_run(0, [0] * 5, 20, 999)]),
        growth_fixture("distance-accepted-history", 8, [growth_run(d, easy, 20) for d in (0, 1, 5, 6)]),
        growth_fixture("distance-expires", 34, [growth_run(d, easy, 30) for d in (0, 30, 31)], longest=20),
        growth_fixture("exact-hard-boundary", 5, [
            growth_run(0, hard, 5), growth_run(1, [0, 0, 0, 7, 3], 5), growth_run(2, hard, 5),
        ]),
        growth_fixture("daily-cap-climb", 7, [
            growth_run(0, [0, 0, 0, 0, 30], 5, 100), growth_run(2, [0, 0, 0, 0, 60], 5, 200),
            growth_run(4, [0, 0, 0, 0, 61], 5, 800),
        ]),
        growth_fixture("weekly-cap-and-ramp", 22, [growth_run(d, [0, 80, 0, 0, 0], 5) for d in range(22)]),
        growth_fixture("easy-bonus-midpoint", 14, [growth_run(d, [0, 26, 14, 0, 0], 5) for d in (0, 3, 7, 11)]),
        growth_fixture("rest-mode", 44, repeated[:5] + repeated[-5:], rest=range(9, 34)),
        growth_fixture("return-boundary-and-second-return", 88, repeated[:5] + [
            growth_run(d, hard, 5) for d in (22, 23, 40, 51, 52, 60, 61, 87)
        ]),
    ]
    for index in range(12):
        rng = random.Random(2400 + index)
        level = list(population.PROFILE)[index % len(population.PROFILE)]
        person = population.make_runner(rng, level, watch=index % 2 == 0, breaks=False)
        weeks = 14 if index < 11 else 53
        runs = [
            growth_run(week * 7 + day, minutes, distance, climb)
            for week in range(weeks) if week not in (4, 5, 6)
            for day, minutes, distance, climb in population.week_sessions(rng, person, week)
        ]
        report = [0, 1, 5, 6, 27, 28, 48, 49, 55, 56, weeks * 7 - 1]
        fixtures.append(growth_fixture(f"profile-{index:02}", weeks * 7, runs, report, population.typical_long(person)))
    return fixtures


def py_racer(entry, stats=None):
    return dict(name=entry["name"], stats=entry["stats"] if stats is None else stats,
                strat=entry["strategy"], cond=entry.get("condition", 50), delay=entry.get("delaySeconds", 0))


def race_fixture(name, entrants, distance, course, seed, equipment=None):
    equipment = equipment or {}
    args = [py_racer(e, equipment.get(e["name"])) for e in entrants]
    times, replay = race.race(args, race.course(distance, course), random.Random(int(seed)), record=True)
    order = sorted(range(len(times)), key=times.__getitem__)
    return dict(name=name, entrants=entrants, options=dict(distanceMeters=distance, course=course, seed=seed,
                                                          division="open" if equipment else "bare"),
                expected=dict(times=times, order=[entrants[i]["name"] for i in order], **replay))


def race_cases(original):
    fixtures = [
        race_fixture(
            case["id"], [
                dict(name=e["name"], stats=e["stats"], strategy=e["strat"],
                     condition=e.get("cond", 50), delaySeconds=e.get("delay", 0))
                for e in case["entrants"]
            ], case["dist_m"], case["course"], case["seed"],
        )
        for case in original["races"]
    ]
    rng = random.Random(9301)
    for index in range(20):
        level = (10, 20, 45, 60, 85)[index % 5]
        entrants = []
        for i in range((1, 4, 8, 9)[index % 4]):
            stats = [max(0, min(100, level + rng.randrange(-7, 8))) for _ in range(5)]
            if index == 6 and i == 1:
                stats = [100, 100, 0, 100, 100]
            if index in (1, 5, 9):
                stats = [level] * 5
            entrants.append(dict(
                name=f"러너{i}", stats=stats, strategy=race.STRATS[(index + i) % 3],
                condition=(30, 50, 65, 70, 75)[(i + index) % 5],
                delaySeconds=1.5 * i if index % 3 == 1 else 0,
            ))
        equipment = {}
        if index % 5 == 2:
            entrants[0]["gear"] = dict(shoes=[1.2, 0, 0, 0, 0], apparel=[1, 0.7, 0, 0, 0],
                                       accessory=[0, 0, 1.1, 0, 0], pet=[0, 0, 0, 2, 0])
            equipment[entrants[0]["name"]] = [
                s + b for s, b in zip(entrants[0]["stats"], [1.5, 0.7, 0.8, 0, 0])
            ]
        seed = (-2 ** 43 + 17 if index % 3 == 0 else index + 11)
        if index == 19:
            seed = str(2 ** 121 + 6520927)
        fixtures.append(race_fixture(f"race-{index:02}", entrants, DISTANCES[index % 4],
                                     COURSES[(index // 4 + index) % 3], seed, equipment))
    return fixtures


def combined_cases():
    people = population.population(53, seed=89177, weeks=26)
    data = contests.entrant_data(people, 26, random.Random(122), growth.display)
    names = ("promote", "registered", "mixed")
    methods = ("handicap", "weighted", "effort")
    fixtures = []
    for index in range(12):
        size = (4, 7, 8, 9, 12, 15, 16, 17, 19, 23, 25, 29)[index]
        options = dict(seed=38018 + index, method=methods[index // 4], grouping=names[index % 3],
                       handicap=0.5 if index % 2 else 1, realWeight=0.5 if index % 2 else 0.7)
        rng = random.Random(options["seed"])
        given = []
        for i, row in enumerate(data[index:index + size]):
            given.append(dict(**row, name=f"C{i}", strategy=race.STRATS[(i + index) % 3]))
        heat_mode = {"promote": "promote", "registered": "reg", "mixed": False}[options["grouping"]]
        heats = contests.heats(given, rng, heat_mode)
        opt = {"handicap": "ㄷ", "weighted": "ㄱ", "effort": "ㄴ"}[options["method"]]
        expected = []
        for heat in heats:
            scores = contests.run_option(opt, heat, rng, race.course(5000), H=options["handicap"],
                                         w_real=options["realWeight"], strat_fn=lambda row: row["strategy"])
            delays = [options["handicap"] * contests.ref_time(heat) * (e["ag"] / min(x["ag"] for x in heat) - 1)
                      if opt == "ㄷ" else 0 for e in heat]
            expected.append(dict(
                entrants=[dict(name=e["name"], score=score, delaySeconds=delay)
                          for e, score, delay in zip(heat, scores, delays)],
                order=[heat[i]["name"] for i in sorted(range(len(scores)), key=scores.__getitem__)],
                realOrder=[e["name"] for e in sorted(heat, key=lambda e: e["ag"])],
            ))
        entrants = [
            dict(name=e["name"], stats=e["stats"], condition=e["cond"], strategy=e["strategy"],
                 adjustedSeconds=e["ag"], registered5kSeconds=e["reg"], effortXp=e["effort"],
                 gear=dict(shoes=[0, 1.5, 1.5, 0, 0]))
            for e in given
        ]
        fixtures.append(dict(name=f"combined-{index:02}", entrants=entrants, options=options, expected=expected))
    return fixtures


def record_cases():
    rng = random.Random(17751)
    fixtures = []
    for index in range(12):
        entrants = []
        scores = []
        for i in range(4 + index % 5):
            person = population.make_runner(rng, population.LEVELS[i % 3])
            base = contests.five_k_time(contests.real_vdot(person, 26)) * (1 + rng.uniform(-0.015, 0.015))
            times = [base, base * rng.uniform(0.91, 1.09)]
            workouts = [
                dict(id=f"run-{j}", startSeconds=1200 + 100 * j, receivedSeconds=6000 + 100 * j,
                     source="health", elapsedSeconds=time, distanceMeters=5000, route=dict(verified=True))
                for j, time in enumerate(times)
            ]
            winner = min(range(len(times)), key=times.__getitem__)
            entrants.append(dict(name=f"R{i}", age=person["age"], sex="female" if person["female"] else "male", workouts=workouts))
            scores.append(dict(name=f"R{i}", seconds=times[winner],
                               adjustedSeconds=contests.ag_time(person, times[winner]), workoutId=f"run-{winner}"))
        expected = dict(absolute=sorted(scores, key=lambda row: row["seconds"]),
                        adjusted=sorted(scores, key=lambda row: row["adjustedSeconds"]))
        fixtures.append(dict(name=f"record-{index:02}", entrants=entrants, expected=expected))
    return fixtures


def rng_cases():
    fixtures = []
    for seed in (0, 20261129, -4398046511104, 2 ** 125 + 721):
        rng = random.Random(seed)
        first = [rng.random() for _ in range(8)]
        skip = 298
        for _ in range(skip):
            rng.random()
        next_values = [rng.random() for _ in range(32)]
        shuffled = list(range(25))
        rng.shuffle(shuffled)
        fixtures.append(dict(seed=str(seed), first=first, skip=skip, next=next_values, shuffled=shuffled))
    return fixtures


def main():
    original = json.loads((SIM / "codex-재현" / "cases.json").read_text(encoding="utf-8"))
    target = ENGINE / "test" / "fixtures"
    target.mkdir(parents=True, exist_ok=True)
    for name, build in (
        ("growth", lambda: growth_cases(original)),
        ("race", lambda: race_cases(original)),
        ("combined", combined_cases),
        ("record", record_cases),
        ("rng", rng_cases),
    ):
        cases = build()
        path = target / f"{name}.json"
        lines = [json.dumps(case, ensure_ascii=False, separators=(",", ":"), allow_nan=False) for case in cases]
        path.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
        print(f"{path.name}: {len(cases)} cases")


if __name__ == "__main__":
    main()
