"""Reproduce the A3 experiments: python -B sim/v05/experiments.py."""

import argparse
from collections import Counter, defaultdict
from dataclasses import asdict, replace
from datetime import datetime, timedelta
import importlib.util
import json
from math import ceil, inf, nextafter
from pathlib import Path
from random import Random
from statistics import mean, median
import sys
from time import perf_counter

from rules import DAY, GROWTH, KST, STATS, body_values, cap_minute, display_stats
from rules import daily_factor, growth, overflow, prepare, settle, settle_daily, stat_dict, warmup

HERE = Path(__file__).resolve().parent
RESULTS = HERE / "results"
SEED = 20261118
START = datetime(2026, 1, 5, tzinfo=KST)
END = START + 364 * DAY
WEEKS = (4, 12, 26, 52)
UNREACHED = 53
LEVELS = ("초보", "중급", "상급")
E2_MIX = (.10, .80, .10, 0, 0)
Z2 = (0, 1, 0, 0, 0)
SLOW = (.3, .7, 0, 0, 0)
FAST = (0, .15, .10, .60, .15)
MIXED = (.10, .70, 0, .15, .05)
WEEKDAYS = {
    1: (5,), 2: (2, 5), 3: (1, 3, 5), 4: (0, 2, 4, 6), 7: tuple(range(7)),
}
E2_SCHEDULE = {
    "주 1회 × 35분": (1, 35, None),
    "주 1회 × 140분 · 5km": (1, 140, None),
    "주 4회 × 35분": (4, 35, None),
    "매일 × 20분": (7, 20, None),
    "매일 × 60분": (7, 60, None),
    "주 4회 × 35분 · 13~15주 휴식": (4, 35, (12, 15)),
}


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def load_population():
    patch = HERE.parent / "v03-패치"
    previous = sys.modules.get("growth")
    try:
        load_module("growth", patch / "growth.py")
        return load_module("population_v03", patch / "population.py")
    finally:
        if previous is None:
            sys.modules.pop("growth", None)
        else:
            sys.modules["growth"] = previous


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def at(day, hour=0, offset=0):
    return START + day * DAY + timedelta(hours=hour, minutes=offset)


def record(day, minutes, mix=Z2, *, speed=2.5, hill=0, hour=8, offset=0,
           rid=None, route=None, source="health"):
    seconds = minutes * 60
    return dict(id=str(rid if rid is not None else f"{day}-{hour}-{offset}"),
                startedAt=at(day, hour, offset).isoformat(), durationSec=seconds, distanceM=seconds * speed,
                zones=[p * minutes for p in mix] if mix is not None else None,
                climbM=seconds * speed / 1000 * hill, route=route, source=source)


def population_records():
    pop = load_population()
    rng = Random(SEED)
    output = []
    for _ in range(300):
        sample = rng.random()
        level = LEVELS[0] if sample < pop.LEVEL_SHARE[0] else LEVELS[1] if sample < sum(pop.LEVEL_SHARE[:2]) else LEVELS[2]
        runner = pop.make_runner(rng, level)
        records = []
        for week in range(52):
            for day, zones, km, climb in pop.week_sessions(rng, runner, week):
                minutes = sum(zones)
                if not minutes:
                    continue
                item = record(7 * week + day, minutes, None, speed=1000 * km / (60 * minutes))
                item.update(zones=zones, distanceM=1000 * km, climbM=climb)
                records.append(item)
        output.append((level, records))
    return output


def schedule(frequency, minutes, *, runner=None, pause=None, mix=E2_MIX, hill=0):
    return [
        record(week * 7 + day, minutes * scale, mix, speed=speed, hill=climb)
        for week, (scale, speed, climb) in enumerate(runner if runner is not None else [(1, 2.5, hill)] * 52)
        if pause is None or not pause[0] <= week < pause[1]
        for day in WEEKDAYS[frequency]
    ]


def schedule_runners():
    rng = Random(SEED + 2)
    for _ in range(100):
        speed, hill = rng.uniform(2.15, 2.75), rng.uniform(2, 8)
        yield [(rng.uniform(.90, 1.10), speed, hill) for _ in range(52)]


def weekly_bodies(result):
    days = {day["date"]: day["body"] for day in result["days"]}
    initial = body_values([0] * 5, [0] * 5, GROWTH.condition_start, GROWTH)
    return [days.get(at(week * 7 - 1).date().isoformat(), initial) for week in range(1, 53)]


def stage_weeks(bodies):
    return [next((week for week, body in enumerate(bodies, 1) if body["stage"] >= target), UNREACHED)
            for target in range(2, 6)]


def body_mean(body):
    return mean(display_stats(body).values())


def summary(bodies):
    reached = list(zip(*(stage_weeks(runner) for runner in bodies)))
    return dict(n=len(bodies), body=[mean(body_mean(r[i]) for r in bodies) for i in range(52)],
                stage=[median(weeks) for weeks in reached],
                reached=[sum(w != UNREACHED for w in weeks) / len(weeks) for weeks in reached])


def history(typical, mix=Z2, speed=2.5, hill=0):
    return [record(day, typical, mix, speed=speed, hill=hill) for day in (0, 2, 4, 7, 9)]


def final_day(records, day=14, **kwargs):
    result = growth(records, at(day + 1), **kwargs)
    return result["days"][-1]


def cap_probes():
    for typical in (20, 30, 45, 60):
        for name, mix, speed, hill in (("느림", SLOW, 2.1, 1), ("Z2", Z2, 2.5, 2),
                                       ("섞음", MIXED, 2.6, 4), ("빠름", FAST, 2.9, 2),
                                       ("오르막", Z2, 2.5, 18)):
            for ratio in (1, 2.05, 2.25, 3, 4):
                records = history(typical, mix, speed, hill)
                records.append(record(14, typical * ratio, mix, speed=speed, hill=hill))
                yield (typical, name, ratio, prepare(records, at(15))[-1])


def hits(xp, rules):
    return max(xp) >= rules.cap_stat or sum(xp) >= rules.cap_total


def unscaled_row(day, rules):
    return [sum(r["xp"][i] for r in day["runs"]) for i in range(5)] + [sum(r["hill"] for r in day["runs"])]


def clip_hills(row, rules):
    xp = [x * rules.k for x in row[:5]]
    xp[-1] += min(rules.climb_max, row[5] * rules.k)
    return xp


def cap_search(people, probes, e2_prepared, rules):
    group_rows = {}
    for level, suites in people.items():
        group_rows[level] = [unscaled_row(day, rules) for p in suites for day in p
                             if day["runs"] and day["minutes"] <= day["runs"][-1]["typicalMinutes"]]
    for name, suites in e2_prepared.items():
        group_rows[name] = [unscaled_row(day, rules) for p in suites for day in p
                            if day["runs"] and day["minutes"] <= day["runs"][-1]["typicalMinutes"]]
    probe_rows = [(t, name, ratio, clip_hills(unscaled_row(day, rules), rules)) for t, name, ratio, day in probes]
    group_rows = {name: [clip_hills(row, rules) for row in values] for name, values in group_rows.items()}
    out = []
    def minimum_for(column):
        return max(nextafter(sorted((column(x) for x in rows), reverse=True)[ceil(len(rows) * .01) - 1], inf)
                   for rows in group_rows.values() if rows)

    lower_total, lower_stat = minimum_for(sum), minimum_for(max)
    candidates = sorted(set([(100, 35), (110, 40), (120, 45), (130, 48), (140, 55),
                  (150, 60), (160, 70), (170, 75), (175, 78), (178, 79), (180, 80),
                  (189, 56), (190, 57), (190, 57.9), (190, 90),
                  (rules.cap_total, rules.cap_stat), (lower_total, lower_stat)]))
    for total, stat in candidates:
        candidate = replace(rules, cap_total=total, cap_stat=stat)
        normal = {name: rate(sum(hits(x, candidate) for x in rows), len(rows)) for name, rows in group_rows.items()}
        long = {str(ratio): rate(sum(hits(x, candidate) for _, _, r, x in probe_rows if r == ratio), 20)
                for ratio in (1, 2.05, 2.25, 3, 4)}
        very_long = rate(sum(hits(x, candidate) for _, _, r, x in probe_rows if r > 2), 80)
        by_typical = {t: rate(sum(hits(x, candidate) for tt, _, r, x in probe_rows if r > 2 and tt == t), 20)
                      for t in (20, 30, 45, 60)}
        out.append(dict(total=total, stat=stat, normal=normal, long=long, allLong=very_long,
                        longByTypical=by_typical, upperBound=(total, stat) == (lower_total, lower_stat)))
    return out


def ratio_curve(rules):
    return {str(r): daily_factor(r * 30, 30, rules) for r in (1, 1.5, 2, 3, 4, 6)}


def g1(rules):
    output = {}
    for typical in (30, 60):
        prefix = history(typical)
        lengths = (20, 30, 45, 60, 90, 120, 180)
        durations = []
        before = growth(prefix, at(15), rules=rules)["sweatTotal"]
        for minutes in lengths:
            result = growth(prefix + [record(14, minutes)], at(15), rules=rules)
            day = result["days"][-1]
            durations.append(dict(minutes=minutes, xp=day["dailyXp"], total=sum(day["dailyXp"].values()),
                                  uncapped=sum(day["uncappedXp"].values()), capHit=day["capHit"],
                                  sweatDrops=max(0, result["sweatTotal"] - before)))
        # The curve shows the intrinsic multiplier before the daily XP caps.
        multipliers = [warmup(i, rules) * daily_factor(i, typical, rules) for i in range(180)]
        prepared = prepare(prefix + [record(14, 180)], at(15), rules)[-1]
        run = prepared["runs"][0]
        assert abs(sum(multipliers) * rules.k * 2 - sum(run["xp"]) * rules.k) < 1e-8
        cumulative = []
        xp = [0.0] * 5
        total = 0.0
        from rules import allocation
        shares = allocation(rules)[1]
        for i, value in enumerate(multipliers):
            phase = 0 if i / typical < rules.phase_edges[0] else 1 if i / typical < rules.phase_edges[1] else 2
            kept, credited_xp = cap_minute(xp, [rules.k * 2 * value * b for b in shares[phase]], rules, total)
            xp = [a + b for a, b in zip(xp, kept)]
            total += credited_xp
            cumulative.append(total)
        assert all(abs(row["total"] - cumulative[row["minutes"] - 1]) < 1e-9 for row in durations)
        output[str(typical)] = dict(durations=durations, multipliers=multipliers, cumulative=cumulative)
    return output


def g2(rules, old):
    result = {}
    runners = [[(1, speed, hill) for _, speed, hill in runner] for runner in schedule_runners()]
    for frequency in (1, 2, 4, 7):
        current, before = [], []
        for runner in runners:
            entries = schedule(frequency, 140 / frequency, runner=runner)
            current.append(weekly_bodies(growth(entries, END, rules=rules)))
            converted = [dict(e, zones=[z * 60 for z in e["zones"]]) for e in entries]
            before.append(weekly_bodies(old.growth(converted, END)))
        result[str(frequency)] = dict(new=summary(current), old=summary(before))
    return result


def g3(rules):
    output = {}
    for label, mix, speed, hill in (("느리게", SLOW, 2.1, 1), ("빠르게", FAST, 2.9, 1),
                                    ("80/20", MIXED, 2.5, 1), ("오르막", MIXED, 2.5, 20)):
        entries = [record(7 * w + day, 35, mix, speed=speed, hill=hill)
                   for w in range(52) for day in WEEKDAYS[4]]
        result = growth(entries, END, rules=rules)
        output[label] = dict(stats=display_stats(result["body"]), mean=body_mean(result["body"]),
                             stage=result["body"]["stage"], **notice_counts(result["days"]))
    return output


def notice_counts(days):
    running = [day for day in days if day["runs"]]
    levels = Counter()
    codes = Counter()
    for day in running:
        notices = [n for r in day["runs"] for n in r["notices"]]
        levels.update({n["level"] for n in notices})
        codes.update({n["code"] for n in notices})
    return dict(runningDays=len(running), calendarDays=(END - START).days, counts=[levels[i] for i in (1, 2, 3)],
                codes=dict(codes))


def wrapped_rates(samples):
    counts = [sum(s["counts"][i] for s in samples) for i in range(3)]
    active = sum(s["runningDays"] for s in samples)
    calendar = sum(s["calendarDays"] for s in samples)
    codes = Counter()
    for sample in samples:
        codes.update(sample["codes"])
    return dict(runningDays=active, calendarDays=calendar, counts=counts, codes=dict(codes),
                running=[v / active for v in counts], calendar=[v / calendar for v in counts])


def rate(n, d):
    return dict(hits=n, days=d, rate=n / d if d else None)


def g5(rules):
    def many(day, minutes, n, gap, mix=Z2):
        return [record(day, minutes / n, mix, offset=i * (minutes / n + gap)) for i in range(n)]

    base_60 = lambda day: [record(day, 60)]
    hard = (0, 0, 0, 0, 1)
    cases = (
        ("짧게 여러 번 · 6분씩", base_60, lambda d: many(d, 60, 10, 16)),
        ("짧게 여러 번 · 10분씩", base_60, lambda d: many(d, 60, 6, 16)),
        ("15분 넘겨 둘로 쪼개기", base_60, lambda d: many(d, 60, 2, 16)),
        ("빠른 달리기를 쪼개 넘침 초기화", lambda d: [record(d, 60, hard)], lambda d: many(d, 60, 3, 16, hard)),
        ("자정에서 쪼개기", lambda d: [record(d, 60, hour=23, offset=30)],
         lambda d: [record(d, 30, hour=23, offset=30), record(d + 1, 30, hour=0)]),
        ("자정과 16분 간격", lambda d: [record(d, 60, hour=23, offset=30)],
         lambda d: [record(d, 30, hour=23, offset=30), record(d + 1, 30, hour=0, offset=16)]),
        ("1.4m/s 기록으로 시간 늘리기", lambda d: [record(d, 30, None)],
         lambda d: [record(d, 20, None, hour=5, speed=1.4), record(d, 30, None)]),
        ("이어 붙인 1.4m/s 기록으로 평균 속도 낮추기", lambda d: [record(d, 30, None)],
         lambda d: [record(d, 30, None), record(d, 20, None, offset=30, speed=1.4)]),
        ("GPS 거리 튐", lambda d: [record(d, 45, None)], lambda d: [record(d, 45, None, speed=7)]),
        ("하루 평소의 4배", lambda d: [record(d, 30)], lambda d: [record(d, 120)]),
    )
    rows = []
    for label, baseline, variant in cases:
        outcomes = []
        # Hold two ordinary workouts steady each week, replace only the third.
        prefix = history(30)
        for make in (baseline, variant):
            records = prefix + [entry for week in range(2, 52) for entry in
                                [record(7 * week, 30), record(7 * week + 2, 30), *make(7 * week + 4)]]
            result = growth(records, END, rules=rules)
            affected = [d for d in result["days"] if d["date"] in (at(18).date().isoformat(), at(19).date().isoformat())]
            outcomes.append(dict(eventXp=sum(sum(d["xp"].values()) for d in affected),
                                 eventDailyXp=sum(sum(d["dailyXp"].values()) for d in affected),
                                 yearXp=sum(result["days"][-1]["totalXp"].values()), mean=body_mean(result["body"])))
        before, after = outcomes
        rows.append(dict(case=label, baseline=before, variant=after,
                         deltaEvent=100 * (after["eventXp"] / before["eventXp"] - 1),
                         deltaYear=100 * (after["yearXp"] / before["yearXp"] - 1),
                         deltaBody=after["mean"] - before["mean"]))
    return rows


def prepared_samples(rules, *, tune=False):
    people = defaultdict(list)
    for level, entries in population_records():
        people[level].append(prepare(entries, END, rules))
    schedules = defaultdict(list)
    scenarios = E2_SCHEDULE | {"주 2회 × 70분": (2, 70, None)}
    for name, (frequency, minutes, pause) in scenarios.items():
        for index, runner in enumerate(schedule_runners()):
            if tune and index == 25:
                break
            schedules[name].append(prepare(schedule(frequency, minutes, runner=runner, pause=pause), END, rules))
    return people, schedules


def fit_k(people, rules):
    out = []
    for factor in sorted({.90, 1., 1.05, 1.10, 1.15, 1.20, 1.25, 1.30, rules.k}):
        option = replace(rules, k=factor)
        cases = [weekly_bodies(settle(p, END, option)) for p in people]
        row = summary(cases)
        body, stages = row["body"][-1], row["stage"]
        ok = abs(body - 41.8) <= 3 and all(abs(w - expected) <= 2 for w, expected in zip(stages, (3, 10, 28)))
        out.append(dict(k=factor, body=body, stages=stages, passTarget=ok))
    return out


def compare_old_e2(e2):
    return {name: dict(n=entry["n"], body={w: v["mean"] for w, v in entry["body"].items()},
                       stage=[item["median"]["value"] for item in entry["stage"].values()],
                       reached=[item["reached"]["rate"] for item in entry["stage"].values()])
            for name, entry in e2["population"].items()}


def population_report(groups, rules, e2, old):
    comparison = compare_old_e2(e2)
    out = {}
    for name, people in groups.items():
        cases = [weekly_bodies(settle(p, END, rules)) for p in people]
        out[name] = dict(new=summary(cases), old=comparison[name])
    baseline = []
    for level, entries in population_records():
        if level == "초보":
            converted = [dict(e, zones=[z * 60 for z in e["zones"]]) for e in entries]
            baseline.append(weekly_bodies(old.growth(converted, END)))
    old_curve = summary(baseline)["body"]
    assert all(abs(old_curve[w - 1] - comparison["초보"]["body"][str(w)]) < 1e-9 for w in WEEKS)
    out["초보"]["old"]["weeklyBody"] = old_curve
    return out


def alert_report(people, schedules, rules):
    default = replace(rules, notice_week_ratio=1.5, notice_week_min=300,
                      notice_time_ratio=2, notice_distance_ratio=1.3)

    def count(group, selected):
        return wrapped_rates([notice_counts(settle_daily(p, selected)) for p in group])

    return dict(groups={name: count(group, rules) for name, group in people.items()},
                schedules={name: count(group, rules) for name, group in schedules.items()},
                noviceTrials=[dict(weeklyRatio=r, weeklyMin=m, **count(
                    people["초보"], replace(default, notice_week_ratio=r, notice_week_min=m)))
                    for r, m in sorted({(1.5, 300), (1.65, 300), (1.75, 300), (2, 300),
                                        (1.75, 350), (rules.notice_week_ratio, rules.notice_week_min)})],
                noviceDefault=count(people["초보"], default))


def route_demo():
    # About 1.2 km per leg at the equator. First leg is walking, second is running.
    return [dict(lat=0, lon=0, t=0), dict(lat=0, lon=.0108, t=900),
            dict(lat=0, lon=.0216, t=1260)]


def fixtures(rules):
    prefix = history(30)
    recent = history(30, speed=2.5)
    late = [record(7 * w + d, 30) for w in range(4) for d in (0, 2, 4)]
    edge = [record(4, 30, hour=23, offset=30), record(5, 30, hour=0)]
    slow = record(14, 40, speed=1.39, hill=25)
    path = record(14, 21, None, speed=2.4, route=route_demo())
    z4 = (0, 0, 0, 1, 0)
    z5 = (0, 0, 0, 0, 1)
    fast_path = [dict(lat=0, lon=0, t=0), dict(lat=0, lon=.009, t=120),
                 dict(lat=0, lon=.018, t=600)]
    short = [record(day, 2, None, speed=1.6) for day in range(5)]
    easy_low = history(30, speed=1.6)
    split_days = [record(day, 6, None, hour=8 + hour) for day in (5, 8, 10)
                  for hour in (0, 1, 2, 3)]
    walk = record(14, 6, None, speed=1)
    jog = record(14, 20, None, offset=6)
    half_minute_walk = record(14, .5, None, speed=1)
    half_minute_jog = record(14, .5, None, offset=.5)
    short_jump = [dict(lat=0, lon=m / 111194.92664455874, t=t)
                  for t, m in ((0, 0), (899, 2247.5), (900, 2427.5), (1800, 4677.5))]
    cases = [
        ("first_long_record", [record(14, 120, None)], 15),
        ("slow_159", [record(14, 30, None, speed=1.59)], 15),
        ("pace_one_hr_minute", [dict(record(14, 30, None), zones=[0, 0, 0, 1, 0])], 15),
        ("pace_tiny_hr", [dict(record(14, 1, None), zones={"z4": .4})], 15),
        ("pace_fractional_hr", [dict(record(14, 30.5, None), zones={"z4": .5})], 15),
        ("no_hr", [record(14, 30, None)], 15),
        ("usual_one_vote_per_day", split_days + [record(14, 50, None)], 15),
        ("usual_fewer_than_three_days", split_days[:8] + [record(14, 110, None)], 15),
        ("usual_last_ten_eligible_days", [record(day, 50 if day < 8 else 24, None)
                                           for day in range(18)] + [record(18, 50, None)], 19),
        ("usual_excludes_missing_month", history(60) + [record(45, 100, None)], 46),
        ("usual_excludes_short_days_and_walks", [record(i, 9, None) for i in range(4)]
         + [record(i, 50, None, speed=1) for i in (7, 9, 11)] + [record(14, 70, None)], 15),
        ("short_records_do_not_set_pace", short + [record(14, 20, None)], 15),
        ("four_long_records_skip_relative_spike", easy_low[:4] + [record(14, 20, None)], 15),
        ("five_long_records_check_relative_spike", easy_low + [record(14, 20, None)], 15),
        ("short_gps_jump", prefix + [record(14, 30, None, speed=4677.5 / 1800, route=short_jump)], 15),
        ("walking_under_one_minute", [half_minute_walk, half_minute_jog], 15),
        ("walking_then_running_review_12", [walk, jog], 15),
        ("walking_and_running_one_average", [record(14, 26, None, speed=3360 / 1560)], 15),
        ("cap_preserves_early_stat", history(60) + [record(14, 90), record(14, 120, hour=12)], 15),
        ("cap_stops_new_credit", history(60) + [record(14, 240, Z2, hill=30),
                                                 record(14, 30, Z2, hour=13)], 15),
        ("fast_notice_with_hr", recent + [record(14, 38, z5, speed=3.1)], 15),
        ("sweat_30", prefix + [record(14, 30, None)], 15),
        ("sweat_60", prefix + [record(14, 60, None)], 15),
        ("sweat_120", prefix + [record(14, 120, None)], 15),
        ("sunday_15_minutes", [record(6, 30, hour=23, offset=30), record(7, 30, hour=0, offset=15)], 8),
        ("sunday_15_minutes_1_second", [record(6, 30, hour=23, offset=30),
                                       record(7, 30, hour=0, offset=15 + 1 / 60)], 8),
        ("warmup_1m", [record(0, 1)], 1),
        ("warmup_7m_plus_30s", [record(0, 7.5)], 1),
        ("daily_curve_55m", prefix + [record(14, 55)], 15),
        ("overflow_z4", prefix + [record(14, 45, (0, 0, 0, 1, 0), speed=2.85)], 15),
        ("overflow_z5", prefix + [record(14, 45, (0, 0, 0, 0, 1), speed=3.1)], 15),
        ("overflow_z4_across_runs", prefix + [record(14, 20, z4, speed=2.85), record(14, 10, z4, speed=2.85, offset=36)], 15),
        ("overflow_z5_across_runs", prefix + [record(14, 8, z5, speed=3.1), record(14, 10, z5, speed=3.1, offset=24)], 15),
        ("phase_past_80pct", prefix + [record(14, 31)], 15),
        ("phase_fast_finish", prefix + [record(14, 31, FAST)], 15),
        ("stat_and_total_cap", history(60) + [record(14, 240, Z2, hill=30)], 15),
        ("total_cap_alone", history(60) + [record(14, 120, (.05, .05, .15, .50, .25), hill=6)], 15),
        ("stat_cap_alone", history(60) + [record(14, 520, (1, 0, 0, 0, 0))], 15),
        ("walking_alone", [slow], 15),
        ("walking_before_run", prefix + [dict(slow, id="walk", startedAt=at(14, 5).isoformat()), record(14, 30)], 15),
        ("continuous_one", prefix + [record(14, 60, MIXED)], 15),
        ("continuous_split_15m", prefix + [record(14, 30, MIXED), record(14, 30, MIXED, offset=45)], 15),
        ("separate_16m", prefix + [record(14, 30, MIXED), record(14, 30, MIXED, offset=46)], 15),
        ("midnight_one", [record(4, 60, hour=23, offset=30)], 6),
        ("midnight_split", edge, 6),
        ("timed_route", prefix + [path], 15),
        ("timed_route_with_hr", prefix + [dict(path, zones=[0, 13, 8, 0, 0])], 15),
        ("speed_spike_split_with_hr", [record(0, 10, Z2, speed=3.33, hill=10, route=fast_path)], 1),
        ("speed_spike_at_end_of_joined_run", [record(0, 10), record(0, 5, None, speed=6.01, offset=10)], 1),
        ("speed_spike_whole_record", [record(0, 31, Z2, speed=6.01, hill=10)], 1),
        ("speed_spike_keeps_daily_minutes", [record(0, 31, None, speed=6.01), record(0, 10, offset=47)], 1),
        ("speed_spike_exact_pace_limit", [record(0, 10, Z2, speed=3.75)], 1),
        ("hr_mix_tie", [record(0, 11.5, (.5, .5, 0, 0, 0))], 1),
        ("notice_1", prefix + [record(14, 48)], 15),
        ("notice_2_estimated_z5", recent + [record(14, 38, None, speed=3.1)], 15),
        ("notice_3_daily", prefix + [record(14, 94)], 15),
        ("notice_3_rolling_week", late + [record(day, 60, FAST) for day in (28, 30, 32)], 33),
        ("consecutive_fast_days", prefix + [record(13, 32, FAST), record(14, 32, FAST)], 15),
        ("duplicates_overlap_manual_future", [record(0, 15), record(0, 15), record(0, 8, offset=5),
                                               record(0, 100, source="manual", offset=-5), record(2, 15)], 1),
        ("hill_daily_limit", prefix + [record(14, 50, Z2, hill=100)], 15),
        ("weekly_replay_and_easy_bonus", [record(i, 65, E2_MIX) for i in range(12)], 14),
    ]
    output = []
    answers = {}
    for name, runs, end in cases:
        now = at(end)
        result = growth(runs, now, rules=rules)
        last = next(r for day in reversed(result["days"]) for r in reversed(day["runs"]))
        target_id = last["ids"][-1]
        before = growth([r for r in runs if r["id"] != target_id], now, rules=rules)
        sweat = max(0, result["sweatTotal"] - before["sweatTotal"])
        expected = dict(**result["body"], notices=last["notices"], usual=last["typicalMinutes"], sweat=sweat)
        if len(last["ids"]) == 1 or name in ("walking_then_running_review_12", "walking_under_one_minute"):
            expected["load"] = last["recognizedLoad"]
        answers[name] = result
        output.append(dict(id=name, runs=runs, now=now.isoformat(),
                           expected=expected))
        assert result == growth(list(reversed(runs)), now, rules=rules), name
    assert answers["continuous_one"]["body"] == answers["continuous_split_15m"]["body"]
    assert answers["midnight_one"]["body"] == answers["midnight_split"]["body"]
    assert answers["walking_alone"]["body"]["mastery"] == stat_dict([0] * 5)
    assert [3, 2, 2, 1] == [n["level"] for n in answers["notice_3_daily"]["days"][-1]["runs"][-1]["notices"]]
    assert any(n["code"] == "weekly_load_spike" for n in answers["notice_3_rolling_week"]["days"][-1]["runs"][-1]["notices"])
    assert answers["stat_and_total_cap"]["days"][-1]["capHit"]
    assert max(answers["stat_cap_alone"]["days"][-1]["dailyXp"].values()) == rules.cap_stat
    assert abs(sum(answers["total_cap_alone"]["days"][-1]["dailyXp"].values()) - rules.cap_total) < 1e-9
    assert sum(answers["timed_route"]["days"][-1]["runs"][-1]["zones"]) < 21
    for name, first_minutes, zone, limit in (("overflow_z4_across_runs", 20, 3, 15),
                                             ("overflow_z5_across_runs", 8, 4, 6)):
        second = answers[name]["days"][-1]["runs"][-1]
        expected = (zone + 1) * sum(warmup(i, rules) * limit / (first_minutes + i) for i in range(10))
        assert abs(second["dailyLoad"] - expected) < 1e-9, name
    partial = answers["speed_spike_split_with_hr"]["days"][-1]["runs"][0]
    assert partial["elapsed"] == 10 and partial["zones"][1] == 8 and partial["notices"][0]["code"] == "first-record"
    assert abs(partial["hill"] - 3.33 * .6 * .8) < 1e-9
    whole = answers["speed_spike_whole_record"]["days"][-1]["runs"][0]
    assert whole["elapsed"] == 31 and sum(whole["xp"].values()) == 0
    assert [(n["level"], n["code"]) for n in whole["notices"]] == [(1, "check-record")]
    following = answers["speed_spike_keeps_daily_minutes"]["days"][-1]["runs"][-1]
    expected = 2 * sum(warmup(i, rules) * daily_factor(31 + i, 30, rules) for i in range(10))
    assert following["elapsed"] == 41 and abs(following["dailyLoad"] - expected) < 1e-9
    threshold = answers["speed_spike_exact_pace_limit"]["days"][-1]["runs"][0]
    assert threshold["dailyLoad"] > 0 and threshold["notices"][0]["code"] == "first-record"
    absolute_limit = growth([record(0, 10, speed=6), record(1, 10, speed=6.01)], at(2),
                            rules=replace(rules, starting_pace=4.5))["days"]
    assert absolute_limit[0]["dailyLoad"] > 0 and absolute_limit[1]["dailyLoad"] == 0
    assert absolute_limit[1]["runs"][0]["notices"][0]["values"]["limitMps"] == 6
    def last_run(name):
        return next(r for day in reversed(answers[name]["days"]) for r in reversed(day["runs"]))
    assert abs(last_run("walking_under_one_minute")["recognizedLoad"] - .6) < 1e-9
    assert abs(last_run("walking_then_running_review_12")["recognizedLoad"] - 37.2) < 1e-9
    assert last_run("pace_one_hr_minute")["zones"] == [0, 29, 0, 1, 0]
    assert last_run("pace_tiny_hr")["zones"] == [0, .6, 0, .4, 0]
    assert last_run("pace_fractional_hr")["zones"] == [0, 30, 0, .5, 0]
    assert last_run("four_long_records_skip_relative_spike")["dailyLoad"] > 0
    assert last_run("five_long_records_check_relative_spike")["dailyLoad"] == 0
    assert last_run("usual_one_vote_per_day")["typicalMinutes"] == 24
    assert last_run("usual_fewer_than_three_days")["typicalMinutes"] == 30
    assert [n["key"] for n in last_run("first_long_record")["notices"]] == ["first-record", "growth-enough"]
    assert abs(last_run("short_gps_jump")["acceptedDistanceM"] - 4497.5) < 1e-6
    assert abs(last_run("short_gps_jump")["recognizedLoad"] - 57.2) < 1e-9
    assert last_run("cap_stops_new_credit")["dailyLoad"] == 0
    for n, sweat in ((30, 17), (60, 25), (120, 25)):
        assert last_run(f"sweat_{n}")["sweatDrops"] == sweat
    dump(HERE / "fixtures" / "growth.json", dict(zoneUnit="minutes", timezone="Asia/Seoul", cases=output))


def table(headers, rows):
    return "\n".join("| " + " | ".join(map(str, row)) + " |"
                     for row in (headers, ["---"] * len(headers), *rows))


def pct(value):
    return "—" if value is None else f"{100 * value:.2f}%"


def stages(weeks):
    return " / ".join(">52" if week == UNREACHED else f"{week:g}" for week in weeks)


def report():
    def load(name):
        return json.loads((RESULTS / f"{name}.json").read_text(encoding="utf-8"))

    tuning = load("calibration")
    g1_data, g2_data, g3_data, g4_data, g5_data, g6_data = (load(f"G{i}") for i in range(1, 7))
    run_info = load("run")
    candidates = tuning["candidates"]
    selected = next(x for x in candidates if (x["total"], x["stat"]) == (GROWTH.cap_total, GROWTH.cap_stat))
    bound = next(x for x in candidates if x["upperBound"])
    selected_k = next(x for x in tuning["k"] if x["k"] == GROWTH.k)

    def max_normal(row):
        return max(v["rate"] or 0 for v in row["normal"].values())

    novice = g6_data["groups"]["초보"]["running"]
    labels = ("심폐력", "지속력", "지구력", "스퍼트", "각력")
    out = [
        "# A3 성장 곡선 시뮬레이션 결과",
        "모든 숫자는 가상 모델의 결과이며 실제 러너에 대한 예측이 아니다. 몸 평균은 기본 10점에 숙련과 단련을 더한 다섯 화면 능력치의 평균이다.",
        "## 먼저 읽을 10줄",
        f"1. 전체 배율은 **k={GROWTH.k:g}**. 초보 151명의 외형 2·3·4단계 중앙값은 **{stages(selected_k['stages'][:3])}주**, 52주 몸 평균은 **{selected_k['body']:.2f}점**이다.\n"
        f"2. 고정 하루 상한은 **합계 {GROWTH.cap_total:g}, 능력치당 {GROWTH.cap_stat:g}**를 골랐다. 평소 시간 이내 상한 빈도의 집단·일정별 최댓값은 **{pct(max_normal(selected))}**였다.\n"
        f"3. 평소 시간의 두 배를 넘긴 80개 사례 중 **{pct(selected['allLong']['rate'])}**가 상한에 닿았다.\n"
        "4. 준비 6분·시작 0.6배, 하루 0.75T·지수 1.5·바닥 0.1, Z5/Z4 넘침 6/15분, 구간 표 몫 20%를 유지했다.\n"
        "5. 첫 6분 동안 분당 성장률이 오르고, 평소 시간까지 고르게 가고, 그 뒤 추가분이 줄었다.\n"
        "6. 주간 총량이 같을 때 횟수에 따른 차이는 G2를 본다.\n"
        "7. 느림은 지구력, 빠름은 스퍼트, 오르막은 각력 쪽에 경험치가 더 모였다.\n"
        "8. 같은 날 빠른 달리기를 쪼개거나 GPS 거리가 튀면 경험치가 줄었다. 자정에 16분 간격을 둔 사례의 이득은 남았다.\n"
        f"9. 초보의 달린 날 중 2단계는 **{pct(novice[1])}**, 3단계는 **{pct(novice[2])}**였다. 알림 문턱은 A3 값을 유지했다.\n"
        f"10. 실험은 {run_info['seconds']:.1f}초 걸렸다. 프로젝트에서 python -B sim/v05/experiments.py와 python -B sim/v05/figures.py로 다시 만들 수 있다.",
        "## 숫자 맞추기",
        "k는 같은 초보 가상 러너 151명으로 비교했다. 목표는 41.8점에서 ±3, 외형 3·10·28주에서 각 ±2주다.",
        table(("k", "외형 2 / 3 / 4단계 (주)", "52주 몸 평균 (점)", "목표"),
              [(x["k"], stages(x["stages"][:3]), f"{x['body']:.2f}", "충족" if x["passTarget"] else "미달")
               for x in tuning["k"]]),
        "상한은 가상 인구 300명과 일정별 100명에서 그날 누적 시간이 마지막 달리기의 T 이내인 날로 시험했다. 긴 날은 평소 20·30·45·60분과 느림·Z2·섞음·빠름·오르막을 조합해 각 2.05·2.25·3·4배씩 넣었다. 비율별 20일, 합계 80일이다.",
        table(("C합", "C개", "평소 이내 최댓값", "2.05배", "2.25배", "3배", "4배", "긴 날 전체"),
              [(f"{x['total']:.2f}†" if x["upperBound"] else f"{x['total']:g}",
                f"{x['stat']:.2f}†" if x["upperBound"] else f"{x['stat']:g}",
                pct(max_normal(x)), *(pct(x["long"][r]["rate"]) for r in ("2.05", "2.25", "3", "4")),
                pct(x["allLong"]["rate"])) for x in candidates]),
        f"† 합계와 단일 능력치 각각이 평소 날 조건을 만족하는 데 필요한 하한이다. 이보다 낮으면 어느 한 집단·일정의 상한 빈도가 이미 1% 이상이다. 따라서 표본에서 고정 상한으로 두 목표를 함께 맞출 때 긴 날의 비율은 **{pct(bound['allLong']['rate'])}**를 넘을 수 없다. 두 하한을 같이 적용하면 평소 날 기준은 따로 확인해야 한다.",
        table(("일정·집단", "평소 이내 일수", "상한 일수", "비율"),
              [(name, x["days"], x["hits"], pct(x["rate"])) for name, x in selected["normal"].items()]),
        table(("평소 시간 T", "2배 넘는 날의 상한 비율"),
              [(f"{t}분", pct(x["rate"])) for t, x in selected["longByTypical"].items()]),
        "평소 시간이 짧고 느리게 달리는 사람의 긴 날은 평소 시간이 길고 빠르게 달리는 사람의 보통 날보다 경험치가 적을 수 있다. 상한은 합계 190점, 능력치별 57.9점을 유지했다.",
        "## G1. 같은 강도 Z2로 한 번에 달렸을 때",
        "같은 가상 러너에게 각각 30분과 60분의 평소 이력을 줬다. 하루 경험치는 상한 적용 뒤, 주간 정산과 능력치 보정 전 값이다.",
        table(("평소 (분)", "달린 시간 (분)", "합계", *labels, "상한"),
              [(t, x["minutes"], f"{x['total']:.2f}", *(f"{x['xp'][key]:.2f}" for key in STATS),
                "닿음" if x["capHit"] else "—") for t, case in g1_data.items() for x in case["durations"]]),
        table(("평소 (분)", "0분", "3분", "6분", "30분", "60분", "90분", "120분", "179분"),
              [(t, *(f"{x['multipliers'][i]:.3f}" for i in (0, 3, 6, 30, 60, 90, 120, 179)))
               for t, x in g1_data.items()]),
        table(("하루 누적 / 평소 시간", *[f"{r}배" for r in tuning["curve"]]),
              [("하루 곡선 배율", *(f"{x:.3f}" for x in tuning["curve"].values()))]),
        "표의 분당 값은 준비 × 하루 누적 배율이다. 0분은 첫 1분의 시작이다. 준비가 끝날 때까지 총량 곡선의 기울기가 올라가고, 평소 시간 뒤에는 작아진다. 바닥에 닿으면 상한 전 추가분이 0.1배에 머문다.",
        table(("시작 분", "준비", "Z4가 계속될 때 넘침", "Z5가 계속될 때 넘침"),
              [(i, f"{warmup(i):.3f}", f"{overflow(3, i):.3f}", f"{overflow(4, i):.3f}")
               for i in (0, 3, 6, 7, 15, 16, 30, 60)]),
        "구간 표의 20%를 적용하면 Z2에서 심폐력은 앞 28%에서 뒤 16%로, 지구력은 앞 31%에서 뒤 45%로 바뀐다. Z5의 스퍼트 배분은 앞 31%에서 뒤 41%로 오른다. 보정과 상한 전의 몫이다.",
        "## G2. 같은 주 140분을 나눠 달렸을 때",
        "가상 러너 100명에게 매주 정확히 140분을 줬다. 속도와 오르막 성향, Z1/Z2/Z3 10/80/10을 일정끼리 맞췄다. 현재 값은 같은 기록을 A2에 넣은 결과다. E2는 주마다 ±10% 시간 차이를 뒀다.",
        table(("주 횟수", "회당 분", "현재 몸 평균", "새 몸 평균", "현재 외형 2/3/4/5 (주)", "새 외형 2/3/4/5 (주)"),
              [(n, 140 // int(n), f"{x['old']['body'][-1]:.2f}", f"{x['new']['body'][-1]:.2f}",
                stages(x["old"]["stage"]), stages(x["new"]["stage"])) for n, x in g2_data.items()]),
        "## G3. 어떤 능력치가 자랐나",
        "모두 주 4회 × 35분이다. 느리게는 Z1/Z2 30/70, 빠르게는 Z2/Z3/Z4/Z5 15/10/60/15, 80/20은 쉬운 구간과 빠른 구간을 80/20으로 섞었다. 오르막은 같은 80/20에서 1km당 상승 20m로 설정했다(다른 경우 1m).",
        table(("일정", *labels, "몸 평균 (점)"),
              [(name, *(f"{x['stats'][key]:.2f}" for key in STATS), f"{x['mean']:.2f}") for name, x in g3_data.items()]),
        "## G4. 가상 러너 300명의 1년",
        "v04 E2와 같은 씨앗과 v03-패치 일정으로 다시 만들었다. 현재 값은 E2에 저장된 A2 값이다. 초보의 주별 A2 곡선도 같은 기록으로 다시 계산해 네 기준 주가 E2와 일치함을 확인했다.",
        table(("집단", "명", *(f"{w}주 지금 → 새" for w in WEEKS), "외형 2/3/4/5주 지금 → 새", "5단계 도달률 지금 → 새"),
              [(name, x["new"]["n"], *(f"{x['old']['body'][str(w)]:.2f} → {x['new']['body'][w - 1]:.2f}" for w in WEEKS),
                f"{stages(x['old']['stage'])} → {stages(x['new']['stage'])}",
                f"{pct(x['old']['reached'][-1])} → {pct(x['new']['reached'][-1])}") for name, x in g4_data.items()]),
        "## G5. 기록을 바꾸면 이득이 생기나",
        "30분 Z2 두 건을 그대로 두고 매주 세 번째 운동의 기록 형태만 바꿨다. 걷기 추가와 4배 달리기는 실제 시간이 늘어났다. 해당 운동의 경험치는 첫 비교 주의 정산 후 값이다. 1년 경험치는 쉬운 주 보너스를 포함했다.",
        table(("사례", "그 운동 경험치", "1년 경험치", "52주 몸 평균 기준 → 변형 (차이)"),
              [(x["case"], f"{x['deltaEvent']:+.2f}%", f"{x['deltaYear']:+.2f}%",
                f"{x['baseline']['mean']:.2f} → {x['variant']['mean']:.2f} ({x['deltaBody']:+.2f})") for x in g5_data]),
        "## G6. 알림이 뜬 날",
        "한 날에 같은 단계가 여러 번 떠도 그 단계는 한 번만 셌다. 여러 단계가 뜬 날은 각 단계에 포함한다. 왼쪽은 달린 날 중 비율, 오른쪽은 364일 전체 중 비율이다.",
        table(("집단·일정", "달린 날 수", "1단계", "2단계", "3단계", "전체 날 1 / 2 / 3단계"),
              [(name, x["runningDays"], *(pct(v) for v in x["running"]), " / ".join(pct(v) for v in x["calendar"]))
               for name, x in (g6_data["groups"] | g6_data["schedules"]).items()]),
        "초보 기준은 2단계 5%와 3단계 1% 미만이다. 중급의 3단계 빈도는 표에 따로 적었다. 긴 휴식이 지난 4주 평균을 낮출 수 있어 복귀 알림은 따로 볼 후보로 남긴다.",
        "## 해석이 갈린 곳",
        "- 하루 곡선 D와 Z4·Z5 넘침은 그 분 직전까지의 하루 누적을 쓴다. 부분 분에는 실제 남은 초 비율을 곱한다.\n"
        "- 심박 구간은 실제로 들어온 시간만 고르게 섞고, 빈 시간은 속도로 추정한다. 구간별 합계만 있을 때는 앞이나 뒤에서 빨랐다는 설명을 쓰지 않는다.\n"
        "- 경로는 이웃한 두 점 사이가 10m/s를 넘으면 그 구간의 거리를 빼고 1km 구간을 만든다. 분의 가운데 시각이 속한 구간을 쓴다. 경로가 없으면 조각 평균으로 걷기를 고른다. 걷기 시간은 D에 넣고 걷기 및 오르막 경험치는 0이다. 걸음과 달리기가 한 평균에 섞이면 걷기를 따로 찾기 어렵다.\n"
        "- 하루 상한은 분마다 남은 능력치별 몫과 합계 몫에 적용한다. 그 분에 남은 경험치 비율로 인정 부하와 인정 시간을 줄인다. 오르막 하루 20점 상한은 k 적용 뒤에 적용한다.\n"
        "- 주간 3단계는 최근 7일 원부하와 지난 네 달력 주의 평균을 비교한다. 네 주가 채워지고 평균이 양수일 때 시작한다. 하루 3배 판정은 별개다. 거리 문턱은 관계표의 1.1 언급보다 6장 판정표의 1.3배를 우선했다.\n"
        "- G4에는 v03 일정에 들어 있는 폰과 워치의 구간 오차를 그대로 넣었다. 같은 경로에서 두 기기의 결과가 얼마나 비슷한지는 이 실험으로 판단하기 어렵다.",
        "## A3에서 고칠 문장",
        table(("위치", "넣을 문장"),
              [("3-7·3-8", f"하루 상한은 합계 {GROWTH.cap_total:g}점, 능력치당 {GROWTH.cap_stat:g}점이고 전체 배율은 {GROWTH.k:g}다. 평소 시간 이내의 상한 빈도는 집단·일정별 최대 {pct(max_normal(selected))}였고, 2배 초과 사례 중 {pct(selected['allLong']['rate'])}가 닿았다."),
               ("4장", f"초보 151명의 외형 2·3·4단계 중앙값은 {stages(selected_k['stages'][:3])}주, 52주 몸 평균은 {selected_k['body']:.2f}점이었다. 주 140분 분할과 집단별 결과는 sim/v05 결과의 G2·G4 표를 본다. 가상 모델 실험이다."),
               ("3-3·부록 3", f"D는 현재 분을 더하기 전의 하루 누적 시간이다. 예시 표의 1.5배 칸은 식에 따라 {tuning['curve']['1.5']:.3f}배로 고친다."),
               ("5·6장", "거리 알림 2단계는 최근 30일 최장 거리의 1.3배부터다. 초보의 2·3단계 비율은 G6 표에 적었다.")]),
        "## 본기지에 올릴 결정 사항",
        "1. 긴 날의 상한이 평소 시간이 짧은 사람에게도 비슷하게 적용돼야 한다면, T에 따라 달라지는 상한을 시험할지 정한다.\n"
        "2. 자정에 16분 간격을 둔 기록을 추가로 묶을지 정한다.\n"
        "3. 중급의 휴식 뒤 주간 주의가 잦은지 살펴 지난 네 주의 평균에 쉰 주를 넣을지 정한다.",
        "## 9b에서 바뀐 것",
        "- Z4와 Z5는 각각 그날의 앞선 달리기까지 누적한다. 같은 날 달리기를 나눠도 넘침 배율이 이어진다.\n"
        "- 분 가운데 시각이 속한 1km 구간의 속도가 6.0m/s 또는 기준 속도의 1.5배를 넘으면 그 분의 성장과 오르막 보너스는 0이다. 경로가 없으면 기록 평균을 쓴다. 기록 평균이 어느 한 문턱을 넘으면 기록 전체의 성장과 오르막 보너스가 0이고, 1단계 `check-record`가 붙는다. 제외된 분도 D에 더한다.\n"
        "- 검증 사례는 Z4·Z5 나눠 달리기 2건과 속도 튐 4건을 추가했다. 이어 붙인 기록은 원래 기록별로 전체 평균을 검사한다.",
        table(("G5 사례", "그 운동 경험치 전 → 후", "1년 경험치 전 → 후"),
              [(x["case"], f"{event} → {x['deltaEvent']:+.2f}%",
                f"{year} → {x['deltaYear']:+.2f}%")
               for x, event, year in ((g5_data[3], "+67.97%", "+16.64%"),
                                      (g5_data[8], "+98.42%", "+29.76%"))]),
    ]
    g1_sweat = {row["minutes"]: row["sweatDrops"] for row in g1_data["30"]["durations"]}
    novice_new = g4_data["초보"]["new"]
    # Saved A3 results from before the room 13 changes.
    old_g5 = (
        (-34.29, -19.28), (-13.73, -16.40), (-2.00, -.83), (-5.33, -9.61), (0, 0),
        (17.38, 7.82), (-14.74, -4.74), (-51.32, -16.61), (-100, -40.61), (113.68, 36.59),
    )
    old_g6 = {
        "초보": (0, .03, .06), "중급": (3.64, 1.10, 3.45), "상급": (13.02, .92, .68),
        "주 1회 × 35분": (0, 0, 0), "주 1회 × 140분 · 5km": (100, 5.77, 5.77),
        "주 4회 × 35분": (0, 0, 0), "매일 × 20분": (0, 0, 0), "매일 × 60분": (.82, .55, 0),
        "주 4회 × 35분 · 13~15주 휴식": (0, 0, .29), "주 2회 × 70분": (2.88, 2.88, 0),
    }
    out.extend([
        "## 13에서 바뀐 것",
        "T는 달린 날을 한 표로 센다. 기준 속도에는 10분 이상 기록만 쓰며, 별도 걸음 기록은 D에만 더한다. 짧은 GPS 튐에서 거리를 빼고 심박이 빈 시간은 속도로 채운다. 하루 상한은 시간순으로 새 몫에 적용한다.",
        table(("G1 · 평소 30분", "30분", "60분", "120분"),
              [("땀방울 전 → 후", *(f"{before} → {g1_sweat[n]}" for n, before in ((30, 17), (60, 29), (120, 37))))]),
        table(("G4 · 초보 151명", "전", "후"),
              [("외형 2 / 3 / 4단계 도달 중앙값 (주)", "3 / 10 / 28", stages(novice_new["stage"][:3])),
               ("52주 몸 평균 (점)", "41.86", f"{novice_new['body'][-1]:.2f}"),
               ("전체 배율 k", "1.05", f"{GROWTH.k:g}")]),
        table(("G5 사례", "그 운동 경험치 전 → 후", "1년 경험치 전 → 후"),
              [(row["case"], f"{event:+.2f}% → {row['deltaEvent']:+.2f}%",
                f"{year:+.2f}% → {row['deltaYear']:+.2f}%")
               for row, (event, year) in zip(g5_data, old_g5)]),
        "G5의 1.4m/s 두 사례는 전후에 같은 입력을 썼다. 1.4m/s에서 새 규칙은 성장에 넣는다. 별도 1.0m/s 걷기 6분과 달리기 20분은 공통 검증 사례에 넣었다. 자정에 15분과 15분 1초가 지난 두 경우도 공통 검증 사례에서 비교했다.",
        table(("G6 · 달린 날 중", "1단계 전 → 후", "2단계 전 → 후", "3단계 전 → 후"),
              [(name, *(f"{before:.2f}% → {pct(after)}" for before, after in zip(old_g6[name], group["running"])))
               for name, group in (g6_data["groups"] | g6_data["schedules"]).items()]),
        "1단계에는 첫 기록 저장과 능력치·합계 상한 알림을 센다. 시간 2배·3배 알림은 평소 시간이 정해진 뒤, 거리 알림은 최근 30일 기록이 있을 때만 낸다. 빠른 속도 알림은 심박 유무에 관계없이 속도로 판단한다. 여러 알림은 높은 단계부터 돌려준다.",
    ])
    (HERE / "결과.md").write_text("\n\n".join(out) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--calibrate", action="store_true", help="Run only cap, k and notice calibration")
    parser.add_argument("--report", action="store_true", help="Rebuild the Markdown from saved results")
    args = parser.parse_args()
    if args.report:
        report()
        return
    started = perf_counter()
    people, schedules = prepared_samples(GROWTH, tune=args.calibrate)
    print("입력 준비", round(perf_counter() - started, 1), "초", flush=True)
    probes = list(cap_probes())
    candidates = cap_search(people, probes, schedules, GROWTH)
    scales = fit_k(people["초보"], GROWTH)
    alerts = alert_report(people, schedules, GROWTH)
    tuning = dict(rules=asdict(GROWTH), candidates=candidates, k=scales, curve=ratio_curve(GROWTH),
                  probes=[dict(typical=t, style=name, ratio=r, xp=clip_hills(unscaled_row(day, GROWTH), GROWTH))
                          for t, name, r, day in probes])
    if args.calibrate:
        dump(RESULTS / "calibration.json", tuning)
        dump(RESULTS / "G6.json", alerts)
        print("수치 조정", round(perf_counter() - started, 1), "초", flush=True)
        return
    e2_path = HERE.parent / "v04" / "results" / "E2.json"
    e2 = json.loads(e2_path.read_text(encoding="utf-8"))
    old = load_module("a2_rules", HERE.parent / "v04" / "rules.py")
    dump(RESULTS / "calibration.json", tuning)
    dump(RESULTS / "G1.json", g1(GROWTH))
    dump(RESULTS / "G2.json", g2(GROWTH, old))
    dump(RESULTS / "G3.json", g3(GROWTH))
    dump(RESULTS / "G4.json", population_report(people, GROWTH, e2, old))
    dump(RESULTS / "G5.json", g5(GROWTH))
    dump(RESULTS / "G6.json", alerts)
    fixtures(GROWTH)
    dump(RESULTS / "run.json", dict(python=sys.version.split()[0], seed=SEED,
                                   seconds=perf_counter() - started, virtual=True))
    report()
    print("실험 완료", round(perf_counter() - started, 1), "초", flush=True)


if __name__ == "__main__":
    main()
