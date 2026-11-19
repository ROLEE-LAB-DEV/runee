"""Compare combined race rules with paired simulated races. Python 3.14, stdlib."""

import argparse
import json
import math
import random
import statistics
import sys
from bisect import bisect_left
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

from reproduce import ROUTE, SEED as FIXTURE_SEED, TARGET, fixture, reproduce
from contests import ag_time, entrant_data, five_k_time, heats, real_vdot, run_option
from growth import display
from population import LEVELS, population
from race import STRATS, race

SEED = 2026111834
WEEK = 26
SIZES = (12, 23, 40, 200)
Z95 = 1.959963984540054
CHANGES = ("faster_1s", "registration_slow_8pct", "race_slow_5pct")


@dataclass(frozen=True)
class Rule:
    name: str
    mode: str
    weight: float = 0.8


RULES = (
    Rule("baseline", "promote"),
    Rule("nearest", "nearest"),
    Rule("registration", "reg"),
    Rule("character", "character"),
    Rule("character_balanced", "balanced"),
    Rule("all", "all", 0.2),
)


def effective_record(entry):
    return min(entry["reg"], entry["ag"])


def nearest_group(data, entry):
    others = (other for other in data if other["id"] != entry["id"])
    closest = sorted(others, key=lambda other: (
        abs(effective_record(other) - effective_record(entry)), other["id"],
    ))
    return tuple(sorted([entry["id"], *(other["id"] for other in closest[:7])]))


def layouts(rule, data):
    """Ranking scope per entrant, plus the number of podium slots per scope."""
    n = len(data)
    if rule.mode == "all":
        group = tuple(range(n))
        return [group] * n, 3 * max(1, n // 8)
    if rule.mode == "nearest":
        return [nearest_group(data, entry) for entry in data], 3
    if rule.mode == "balanced":
        # Choose the group count nearest to n / 8, rounding half up.
        count = max(1, (n + 4) // 8)
        small, extra = divmod(n, count)
        ordered = sorted(range(n), key=lambda i: (statistics.mean(data[i]["stats"]), i))
        scopes = [()] * n
        start = 0
        for index in range(count):
            end = start + small + (index < extra)
            group = tuple(sorted(ordered[start:end]))
            for entrant_id in group:
                scopes[entrant_id] = group
            start = end
        return scopes, 2 if small <= 6 else 3
    if rule.mode == "character":
        # The v03 splitter sorts on 'reg'. Supply frozen mean stats as its sort key.
        data = [dict(entry, reg=statistics.mean(entry["stats"])) for entry in data]
    scopes = [()] * n
    for heat in heats(data, None, "reg" if rule.mode == "character" else rule.mode):
        group = tuple(sorted(entry["id"] for entry in heat))
        for entrant_id in group:
            scopes[entrant_id] = group
    return scopes, 3


def change_entry(entry, scenario):
    if scenario == "registration_slow_8pct":
        return dict(entry, reg=entry["reg"] * 1.08)
    actual = entry["real"] - 1 if scenario == "faster_1s" else entry["real"] * 1.05
    adjusted = ag_time(entry["r"], actual) if "r" in entry else actual
    return dict(entry, real=actual, ag=adjusted)


def changed_scope(rule, data, original, changed):
    entrant_id = changed["id"]
    if rule.mode in ("character", "balanced", "all"):
        return original
    if rule.mode == "reg" and changed["reg"] == data[entrant_id]["reg"]:
        return original
    if rule.mode in ("nearest", "promote") and effective_record(changed) == effective_record(data[entrant_id]):
        return original
    revised = data[:entrant_id] + [changed] + data[entrant_id + 1:]
    if rule.mode == "nearest":
        return nearest_group(revised, changed)
    return layouts(rule, revised)[0][entrant_id]


class RaceDraws:
    """Same runner's speed draw and same sequence of pack blocking draws."""

    def __init__(self, speed, block):
        self.speed = iter(speed)
        self.block = iter(block)

    def uniform(self, low, high):
        return low + (high - low) * next(self.speed)

    def random(self):
        return next(self.block)


class RaceRound:
    def __init__(self, data, rng):
        self.data = data
        self.speed = [rng.random() for _ in data]
        self.block = [rng.random() for _ in data]
        self.solo = {}
        self.rankings = {}

    def solo_time(self, i):
        if i not in self.solo:
            draws = RaceDraws([self.speed[i]], [self.block[i]])
            self.solo[i] = race([self.data[i]], ROUTE, draws)[0]
        return self.solo[i]

    def pack_ranks(self, group, changed=None):
        entries = [self.data[i] if changed is None or changed["id"] != i else changed for i in group]
        draws = RaceDraws((self.speed[i] for i in group), self.block)
        times = run_option("ㄷ", entries, draws, ROUTE, H=1, strat_fn=lambda e: e["strat"])
        order = sorted(zip(times, group))
        return {entry_id: rank for rank, (_, entry_id) in enumerate(order)}

    def ranking(self, rule, group):
        key = rule, group
        if key not in self.rankings:
            if rule.mode == "promote":
                self.rankings[key] = self.pack_ranks(group)
            else:
                self.rankings[key] = sorted(
                    (self.solo_time(i) + rule.weight * self.data[i]["ag"], i) for i in group
                )
        return self.rankings[key]

    def position(self, rule, group, i):
        ranking = self.ranking(rule, group)
        if rule.mode == "promote":
            return ranking[i]
        return bisect_left(ranking, (self.solo_time(i) + rule.weight * self.data[i]["ag"], i))

    def changed_position(self, rule, original, group, changed, before):
        i = changed["id"]
        if group == original and changed["ag"] == self.data[i]["ag"]:
            return before
        if rule.mode == "promote":
            return self.pack_ranks(group, changed)[i]
        old_key = self.solo_time(i) + rule.weight * self.data[i]["ag"], i
        new_key = self.solo_time(i) + rule.weight * changed["ag"], i
        ranking = self.ranking(rule, group)
        return bisect_left(ranking, new_key) - (old_key < new_key)


def participants(size, pool):
    seed = SEED + size * 10_000 + pool * 4
    rng = random.Random(seed + 1)
    generated = size + max(8, size // 8)
    people = population(generated, seed, weeks=WEEK)
    data = entrant_data(people, WEEK, rng, display, sandbag_share=0, slow_share=0)
    if len(data) < size:
        raise ValueError(f"pool {pool} at size {size} has only {len(data)} eligible runners")
    data = data[:size]
    for i, entry in enumerate(data):
        person = entry["r"]
        history = [five_k_time(real_vdot(person, WEEK - lag)) * (1 + rng.uniform(-0.015, 0.015))
                   for lag in range(1, 14)]
        xp, training, cond = person["snaps"][WEEK - 2]
        entry.update(id=i, reg=ag_time(person, min(history)), stats=display(xp, training),
                     cond=cond, strat=rng.choice(STRATS))
    return data, generated, seed + 2


def gaps(data, scopes):
    pairs = {tuple(sorted((i, j))) for i, group in enumerate(scopes) for j in group if i != j}
    gap_pairs = {}
    for column in ("real", "ag"):
        result = []
        for i, j in sorted(pairs):
            first, second = data[i][column], data[j][column]
            fast, slow = (i, j) if first < second else (j, i)
            if max(first, second) > 1.02 * min(first, second):
                # For overlapping neighborhoods, evaluate from a scope containing both.
                scope = scopes[fast] if slow in scopes[fast] else scopes[slow]
                result.append((fast, slow, scope))
        gap_pairs[column] = result
    return gap_pairs


def measure_pool(task):
    size, pool, repeats = task
    data, generated, seed = participants(size, pool)
    rng = random.Random(seed)
    changes = [[change_entry(entry, scenario) for entry in data] for scenario in CHANGES]
    levels = Counter(entry["level"] for entry in data)
    rounds = [RaceRound(data, rng) for _ in range(repeats)]
    measure = {}
    for rule in RULES:
        scopes, slots = layouts(rule, data)
        new_scopes = [[changed_scope(rule, data, group, changed)
                       for group, changed in zip(scopes, scenario)] for scenario in changes]
        comparisons = gaps(data, scopes)
        podium_hits = [0] * size
        deltas = [[0] * size for _ in CHANGES]
        inverse = Counter()
        for rd in rounds:
            for i, group in enumerate(scopes):
                before = rd.position(rule, group, i)
                before_podium = before < slots
                podium_hits[i] += before_podium
                for delta, revised, scenario_scopes in zip(deltas, changes, new_scopes):
                    position = rd.changed_position(rule, group, scenario_scopes[i], revised[i], before)
                    delta[i] += int(position < slots) - int(before_podium)
            for column, pairs in comparisons.items():
                inverse[column] += sum(rd.position(rule, group, slow) < rd.position(rule, group, fast)
                                       for fast, slow, group in pairs)
        hits = Counter()
        for entry, count in zip(data, podium_hits):
            hits[entry["level"]] += count
        rates = {f"podium_{level}": (hits[level], levels[level] * repeats) for level in LEVELS}
        for column, pairs in comparisons.items():
            rates[f"inversion_{column}"] = inverse[column], len(pairs) * repeats
        rates["faster_drop_fraction"] = sum(delta < 0 for delta in deltas[0]), size
        rates["honorees"] = sum(podium_hits), size * repeats
        worst = {}
        for scenario, changes_in_hits in zip(CHANGES, deltas):
            beneficial_direction = -1 if scenario == "faster_1s" else 1
            rates[scenario] = sum(changes_in_hits), size * repeats
            if scenario != "faster_1s":
                rates[f"{scenario}_gain_fraction"] = sum(x > 0 for x in changes_in_hits), size
            entrant = max(range(size), key=lambda i: beneficial_direction * changes_in_hits[i])
            effect = beneficial_direction * changes_in_hits[entrant]
            if effect > 0:
                worst[scenario] = dict(hits=effect, size=size, pool=pool, entrant=entrant)
        sizes = dict(sorted(Counter(map(len, set(scopes))).items()))
        measure[rule.name] = dict(rates=rates, worst=worst, sizes=sizes, slots=slots)
    return dict(size=size, pool=pool, generated=generated, results=measure)


def pooled_rate(rows, signed=False):
    hits = sum(h for h, _ in rows)
    count = sum(n for _, n in rows)
    if count == 0:
        return None
    value = hits / count
    residuals = [h - n * value for h, n in rows]
    margin = Z95 * statistics.stdev(residuals) * math.sqrt(len(rows)) / count if len(rows) > 1 else 0
    return dict(pct=100 * value, lo95=100 * max(-1 if signed else 0, value - margin),
                hi95=100 * min(1, value + margin), numerator=hits, denominator=count)


def recheck(rule, scenario, candidate, repeats):
    """Independent race draws for a case chosen by the exploratory sample."""
    data, _, seed = participants(candidate["size"], candidate["pool"])
    i = candidate["entrant"]
    scopes, slots = layouts(rule, data)
    old = scopes[i]
    changed = change_entry(data[i], scenario)
    new = changed_scope(rule, data, old, changed)
    rng = random.Random(seed + 1)
    gained, lost = 0, 0
    for _ in range(repeats):
        rd = RaceRound(data, rng)
        before = rd.position(rule, old, i)
        after = rd.changed_position(rule, old, new, changed, before)
        gained += after < slots <= before
        lost += before < slots <= after
    delta = (gained - lost) / repeats
    margin = Z95 * math.sqrt(max(0, (gained + lost) / repeats - delta ** 2) / (repeats - 1))
    return dict(candidate, discovery_pct=100 * candidate["hits"] / candidate["repeats"],
                delta_pct=100 * delta, lo95=100 * max(-1, delta - margin),
                hi95=100 * min(1, delta + margin), repeats=repeats, gained=gained, lost=lost,
                same_opponents=old == new, before_s=data[i]["real"], after_s=changed["real"])


def fixture_results(repeats):
    observed = {}
    for rule in RULES:
        by_time = []
        for seconds in (1769, 1770, 1771):
            data = fixture(seconds)
            scopes, slots = layouts(rule, data)
            rng = random.Random(FIXTURE_SEED)
            hits = sum(RaceRound(data, rng).position(rule, scopes[TARGET], TARGET) < slots
                       for _ in range(repeats))
            by_time.append(dict(seconds=seconds, hits=hits, repeats=repeats))
        observed[rule.name] = by_time
    return observed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pools", type=int, default=16, help="independent pools per event size")
    parser.add_argument("--rounds", type=int, default=16, help="race draws per pool and comparison")
    parser.add_argument("--recheck", type=int, default=800, help="new draws for selected worst cases")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("boundary_results.json"))
    args = parser.parse_args()
    if min(args.pools, args.rounds, args.recheck) < 2 or args.workers < 1:
        parser.error("use at least two pools, rounds and recheck draws, and at least one worker")

    exact_fixture = [reproduce(seconds) for seconds in (1769, 1770, 1771)]
    assert [row["hits"] for row in exact_fixture] == [0, 0, 288], exact_fixture
    print(f"Published boundary pattern reproduced: {exact_fixture}", flush=True)
    jobs = [(size, i, args.rounds) for size in SIZES for i in range(args.pools)]
    pools = []
    with ProcessPoolExecutor(max_workers=args.workers) as executor:
        for index, result in enumerate(executor.map(measure_pool, jobs), 1):
            pools.append(result)
            if index % args.pools == 0:
                print(f"Finished {index}/{len(jobs)} pools", flush=True)
    results = dict(
        python=sys.version.split()[0], seed=SEED, pools_per_size=args.pools,
        repeats=args.rounds, virtual_runners_generated=sum(p["generated"] for p in pools),
        entrants=sum(p["size"] for p in pools), original_fixture=exact_fixture,
        common_draw_fixture=fixture_results(300), rules={},
    )
    for rule in RULES:
        outcomes = [p["results"][rule.name] for p in pools]
        rate_names = outcomes[0]["rates"]
        rates = {key: pooled_rate([p["rates"][key] for p in outcomes], signed=key in CHANGES)
                 for key in rate_names}
        if rule.mode in ("reg", "character", "balanced", "all"):
            assert rates["faster_drop_fraction"]["numerator"] == 0
            assert rates["race_slow_5pct_gain_fraction"]["numerator"] == 0
        if rule.mode in ("character", "balanced", "all"):
            assert rates["registration_slow_8pct_gain_fraction"]["numerator"] == 0
        per_size = {}
        for size in SIZES:
            selected = [p["results"][rule.name] for p in pools if p["size"] == size]
            per_size[size] = dict(sizes=selected[0]["sizes"], slots=selected[0]["slots"],
                                  rates={key: pooled_rate([p["rates"][key] for p in selected],
                                                          signed=key in CHANGES) for key in rate_names})
        worst = {}
        for scenario in CHANGES:
            candidates = [p["worst"][scenario] for p in outcomes if scenario in p["worst"]]
            if candidates:
                case = max(candidates, key=lambda c: c["hits"])
                print(f"Rechecking {rule.name} {scenario}: {case}", flush=True)
                worst[scenario] = recheck(rule, scenario, dict(case, repeats=args.rounds), args.recheck)
        results["rules"][rule.name] = dict(weight=None if rule.mode == "promote" else rule.weight,
                                           overall=rates, per_size=per_size, worst=worst)
    args.output.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(args.output, flush=True)


if __name__ == "__main__":
    main()
