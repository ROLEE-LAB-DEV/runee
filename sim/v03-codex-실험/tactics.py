"""작전 선택을 1대1 및 작전마다 3명이 들어간 조에서 비교한다."""

import itertools
import random

from common import RP, SEED, STRATS, course, duel_trial, percentage, race, runner, save_csv

TYPES = {
    "균형형": [50, 50, 50, 50, 50],
    "지구력형": [50, 50, 70, 30, 50],
    "스퍼트형": [50, 50, 30, 70, 50],
    "심폐형": [70, 50, 50, 50, 30],
    "각력형": [30, 50, 50, 50, 70],
    "지속력형": [45, 70, 45, 45, 45],
}
N = 1800


def routes():
    hills = course(5000, "오르막 많음")
    hills["grades"][:] = [
        0.03 if j % 25 < 8 else -0.03 if j % 25 < 16 else 0.0
        for j in range(hills["steps"])
    ]
    return [("평지 5km", course(5000)), ("오르막 많음 5km", hills), ("긴 거리 하프 평지", course(21097.5))]


def group_wins(stats, crs, rng, params):
    entrants = [runner(stats, s, 65) for s in STRATS for _ in range(3)]
    wins = dict.fromkeys(STRATS, 0)
    for _ in range(N):
        random.Random(rng.getrandbits(64)).shuffle(entrants)
        times = race(entrants, crs, random.Random(rng.getrandbits(64)), params)
        winner = min(range(len(times)), key=times.__getitem__)
        wins[entrants[winner]["strat"]] += 1
    return wins


def measure(job):
    idx, name, stats, route_name, crs, first, second = job
    rng = random.Random(SEED + 500_000 + idx)
    if second:
        a, b = (runner(stats, s, 65) for s in (first, second))
        wins = sum(duel_trial(a, b, [], crs, RP, rng.getrandbits(64)) for _ in range(N))
        outcomes = [(first, second, wins), (second, first, N-wins)]
        size = 2
    else:
        wins = group_wins(stats, crs, rng, RP)
        outcomes = [(s, "세 작전 각 3명", wins[s]) for s in STRATS]
        size = 9
    rows = []
    for a, b, wins in outcomes:
        p = percentage(wins, N)
        rows.append(dict(profile=name, course=route_name, tactics_a=a, tactics_b=b, runners=size,
                         **p, above_55=p["pct"] > 55, lo_above_55=p["lo95"] > 55))
    return rows


def inspect_interactions(job):
    i, name, route_name, crs = job
    checks = {"기본": {}, "바람막이 제외": dict(draft_save=0), "앞자리 다툼 제외": dict(war=0),
              "추월 비용 제외": dict(pass_cost=0), "막힘 제외": dict(block_p=0),
              "네 가지 제외": dict(draft_save=0, war=0, pass_cost=0, block_p=0)}
    rows = []
    for label, delta in checks.items():
        rng = random.Random(SEED + 550_000 + i)
        for strat, count in group_wins(TYPES[name], crs, rng, dict(RP, **delta)).items():
            rows.append(dict(profile=name, course=route_name, variant=label, tactic=strat, runners=9,
                             **percentage(count, N)))
    return rows


def run(executor):
    methods = [("", ""), *itertools.combinations(STRATS, 2)]
    conditions = itertools.product(TYPES.items(), routes(), methods)
    jobs = [(i, name, stats, route, crs, first, second)
            for i, ((name, stats), (route, crs), (first, second)) in enumerate(conditions)]
    rows = [row for result in executor.map(measure, jobs) for row in result]
    save_csv("05_tactics", rows)
    by_name = dict(routes())
    selected = [(row["profile"], row["course"]) for row in rows if row["runners"] == 9 and row["pct"] > 55]
    probes = [(i, name, route_name, by_name[route_name]) for i, (name, route_name) in enumerate(selected)]
    save_csv("05_tactics_interactions", [row for result in executor.map(inspect_interactions, probes) for row in result])
