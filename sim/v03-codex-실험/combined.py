"""5km 합산 H=1, 90일 최고와 즉시 승급. 독립 반복 단위는 참가자 풀."""

import itertools
import math
import random
import statistics
from collections import defaultdict

from common import SEED, STRATS, Z95, course, display, save_csv
from contests import ag_time, entrant_data, five_k_time, heats, real_vdot, run_option
from population import population

POOLS = 96
PEOPLE = 160
WEEK = 26
ROUTE = course(5000)
MODES = ("그대로", "일반: 등록만 +8%", "일반: 이번만 +5%", "경계: 90일만",
         "경계: 이번만", "경계: 둘 다", "경계: 과거 최고 유지")


def run_heats(data, seed):
    rng = random.Random(seed)
    output = []
    for group in heats(data, rng, "promote"):
        ordered = sorted(group, key=lambda e: e["id"])
        times = run_option("ㄷ", ordered, rng, ROUTE, H=1, strat_fn=lambda e: e["strat"])
        rank = {e["id"]: i for i, (_, e) in enumerate(sorted(zip(times, ordered), key=lambda p: p[0]))}
        output.append((group, rank))
    return output


def rate_row(key, pools):
    wins = sum(w for w, _ in pools)
    trials = sum(n for _, n in pools)
    p = wins / trials
    residuals = [w - n * p for w, n in pools]
    se = statistics.stdev(residuals) * math.sqrt(len(pools)) / trials
    return dict(metric=key, pct=100*p, lo95=100*max(0, p-Z95*se), hi95=100*min(1, p+Z95*se),
                pools=len(pools), count=trials, hits=wins)


def measure_pool(idx):
    seed = SEED + 300_000 + idx * 10
    rng = random.Random(seed + 1)
    data = entrant_data(population(PEOPLE, seed, weeks=WEEK), WEEK, rng, display, sandbag_share=0, slow_share=0)
    for j, e in enumerate(data):
        person = e["r"]
        # 이전 90일 안의 가상 5km 시도 13회. 성장 스냅샷의 실제 제출 건수와는 별개.
        history = [five_k_time(real_vdot(person, WEEK - lag)) * (1 + rng.uniform(-.015, .015))
                   for lag in range(1, 14)]
        e.update(id=j, reg=ag_time(person, min(history)), strat=rng.choice(STRATS))
    delta = defaultdict(lambda: [0, 0])
    gaps = {"보정": [], "절대": []}

    def count(key, hit):
        delta[key][0] += hit
        delta[key][1] += 1

    base = run_heats(data, seed + 2)
    base_finish = {key: rank for _, ranks in base for key, rank in ranks.items()}
    base_group = {e["id"]: index for index, (heat, _) in enumerate(base) for e in heat}
    for heat, ranks in base:
        count("조 9명 이상", len(heat) >= 9)
        for j, e in enumerate(heat):
            rank = ranks[e["id"]]
            count("수준 우승 " + e["level"], rank == 0)
            count("수준 입상 " + e["level"], rank < 3)
            count("체급 내 위치 " + ("첫 2명" if j < 2 else "끝 2명" if j >= len(heat)-2 else "중간"),
                  rank == 0)
        for basis, col in (("보정", "ag"), ("절대", "real")):
            champion = next(e for e in heat if ranks[e["id"]] == 0)
            count(basis + " 조 우승자가 최속 아님", champion[col] > min(e[col] for e in heat))
            for a, b in itertools.combinations(heat, 2):
                fast, slow = sorted((a, b), key=lambda e: e[col])
                if slow[col] == fast[col]:
                    continue
                relative = slow[col] / fast[col] - 1
                reverse = ranks[slow["id"]] < ranks[fast["id"]]
                band = "0~2%" if relative < .02 else "2~5%" if relative < .05 else "5%+"
                count(basis + " 역전 " + band, reverse)
                count(basis + " 역전 전체", reverse)
                if relative >= .02:
                    count(basis + " 역전 2%+", reverse)
                if reverse:
                    gaps[basis].append((slow[col] - fast[col], relative * 100))

    def score_variant(label, targets, slow_reg, slow_now, original=False):
        changed = []
        for e in data:
            tag = e["id"]
            if tag in targets:
                reg, now = targets[tag]
                revised = dict(e, reg=reg if slow_reg and not original else e["reg"],
                               ag=now if slow_now else e["ag"])
                changed.append(revised)
            else:
                changed.append(e)
        variant = base if label == "그대로" else run_heats(changed, seed + 2)
        for group, (heat, ranks) in enumerate(variant):
            for e in heat:
                key = e["id"]
                if key in targets:
                    count(label + " | 우승", ranks[key] == 0)
                    count(label + " | 입상", ranks[key] < 3)
                    count(label + " | 느린 조 이동", group > base_group[key])
                    count(label + " | 기준 우승", base_finish[key] == 0)
                    count(label + " | 기준 입상", base_finish[key] < 3)

    # 전체 참가자의 약 10%를 무작위로 뽑은 통제. 실험군마다 같은 사람을 비교.
    random_targets = {e["id"]: (e["reg"] * 1.08, e["ag"] * 1.05)
                      for e in rng.sample(data, len(data)//10)}
    score_variant(MODES[1], random_targets, True, False)
    score_variant(MODES[2], random_targets, False, True)

    # 서로 떨어진 조 경계에서, 2% 안에 경계를 넘을 수 있는 2명까지 고른다.
    candidates = []
    for j, ((left, _), (right, _)) in enumerate(itertools.pairwise(base)):
        edge = min(right[1]["ag"], right[1]["reg"])
        first = min(right[0]["ag"], right[0]["reg"])
        target_time = first + (edge - first) * .05
        for e in left[-2:]:
            increased = max(e["reg"], target_time)
            later = max(e["ag"], target_time)
            relative = max(increased / e["reg"], later / e["ag"]) - 1
            if 0 < later / e["ag"] - 1 <= .02 and 0 < relative <= .02:
                candidates.append((j, e["id"], increased, later))
    rng.shuffle(candidates)
    selected = []
    for option in candidates:
        if all(abs(option[0] - pick[0]) > 1 for pick in selected):
            selected.append(option)
        if len(selected) == 2:
            break
    edge_targets = {tag: (reg, now) for _, tag, reg, now in selected}
    by_id = {e["id"]: e for e in data}
    penalty = [(now/by_id[tag]["ag"] - 1) * 100 for tag, (_, now) in edge_targets.items()]
    for i, (change_reg, change_now, guard) in zip((0, 3, 4, 5, 6),
                                                 ((0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (1, 1, 1))):
        score_variant(MODES[i], edge_targets, change_reg, change_now, guard)
    return dict(delta=dict(delta), gaps=gaps, penalty=penalty, entrants=len(data), heats=len(base))


def distribution(label, groups, column, unit, seed):
    """같은 풀 안의 역전 짝을 함께 다시 뽑아 분위수의 표본 오차를 계산."""
    values = sorted((value[column], i) for i, group in enumerate(groups) for value in group)
    marks = (.1, .5, .9, .99)

    def quantiles(weights):
        count = sum(weight * len(group) for weight, group in zip(weights, groups))
        targets = [max(1, math.ceil(count * mark)) for mark in marks]
        found, cumulative = [], 0
        for value, i in values:
            cumulative += weights[i]
            while targets and cumulative >= targets[0]:
                found.append(value)
                targets.pop(0)
            if not targets:
                return found
        raise ValueError("empty sample")

    rng = random.Random(seed)
    repeats = []
    for _ in range(300):
        weights = [0] * len(groups)
        for _ in groups:
            weights[rng.randrange(len(weights))] += 1
        repeats.append(quantiles(weights))
    results = []
    for mark, value, draws in zip(marks, quantiles([1] * len(groups)), zip(*repeats)):
        lo, *_, hi = sorted(draws)[7:293]
        results.append(dict(metric=label, unit=unit, quantile=mark, value=value, boot_lo95=lo,
                            boot_hi95=hi, n=len(values), bootstrap_repeats=len(repeats)))
    return results


def run(executor):
    pools = list(executor.map(measure_pool, range(POOLS)))
    keys = sorted(set().union(*(p["delta"] for p in pools)))
    rows = [rate_row(key, [p["delta"].get(key, (0, 0)) for p in pools]) for key in keys]
    # 공격자 같은 사람의 전후 차이. 음수도 가능한 비율.
    for mode in MODES[1:]:
        for metric in ("우승", "입상"):
            by_pool = []
            for p in pools:
                wins, n = p["delta"].get(mode + " | " + metric, (0, 0))
                before, _ = p["delta"].get(mode + " | 기준 " + metric, (0, 0))
                by_pool.append((wins - before, n))
            total = sum(n for _, n in by_pool)
            effect = sum(w for w, _ in by_pool)/total
            half = Z95 * statistics.stdev([w - effect*n for w, n in by_pool]) * math.sqrt(POOLS) / total
            rows.append(dict(metric=mode + " | " + metric + " 변화(%p)", pct=effect*100,
                             lo95=(effect-half)*100, hi95=(effect+half)*100, pools=POOLS,
                             count=total, hits=sum(w for w, _ in by_pool)))
    save_csv("03_combined", rows)
    dist = []
    for i, label in enumerate(("보정", "절대")):
        groups = [p["gaps"][label] for p in pools]
        for col, unit in enumerate(("초", "%")):
            dist.extend(distribution(label + " 역전", groups, col, unit, SEED + i*2 + col))
    dist.extend(distribution("경계 공격 이번 기록 손해", [[(x,) for x in p["penalty"]] for p in pools],
                             0, "%", SEED + 3))
    save_csv("03_combined_gaps", dist)
    save_csv("03_combined_pools", [dict(pool=i+1, generated=PEOPLE, entrants=p["entrants"], heats=p["heats"],
                                       targeted=len(p["penalty"])) for i, p in enumerate(pools)])
