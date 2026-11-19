"""v03을 읽기 전용으로 불러 오는 실험 공통 코드."""

import csv
import math
import random
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS = HERE / "results"
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent / "v03"))

from growth import STATS, ZW, GrowthState, display
from race import RP, STRATS, course, race

SEED = 2026111803
WEEKS = (4, 12, 26, 52)
COURSES = ("평지", "언덕", "막판언덕")
DISTANCES = (3000, 5000, 10000, 21097.5)
Z95 = 1.959963984540054


def save_csv(name, rows):
    RESULTS.mkdir(exist_ok=True)
    with (RESULTS / (name + ".csv")).open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def percentage(wins, n):
    """개별 독립 시도에 대한 Wilson 구간. 입력 wins는 반승을 포함할 수 있다."""
    p = wins / n
    denominator = 1 + Z95**2 / n
    center = (p + Z95**2 / (2 * n)) / denominator
    margin = Z95 * math.sqrt((p * (1 - p) + Z95**2 / (4 * n)) / n) / denominator
    return dict(pct=p * 100, lo95=max(0, center - margin) * 100,
                hi95=min(1, center + margin) * 100, n=n)


def mean_ci(samples):
    """독립 반복 단위의 평균과 정규 근사 95% 오차(단위 유지)."""
    n = len(samples)
    half = Z95 * statistics.stdev(samples) / math.sqrt(n) if n > 1 else 0.0
    return statistics.mean(samples), half


def runner(stats, strat="균형", cond=50):
    return dict(stats=stats, strat=strat, cond=cond)


def equipped(stats, bonuses):
    return [min(100, stat + bonus) for stat, bonus in zip(stats, bonuses)]


def duel_trial(a, b, others, crs, params, seed):
    rng = random.Random(seed)
    entrants = [a, b, *others]
    indices = list(range(len(entrants)))
    rng.shuffle(indices)
    times = race([entrants[i] for i in indices], crs, rng, params)
    t_a, t_b = (times[indices.index(i)] for i in (0, 1))
    return float(t_a < t_b) + 0.5 * (t_a == t_b)


def activity(day, minutes, mix=(0, 1, 0, 0, 0), speed=1/7, hill=2):
    zones = [minutes * share for share in mix]
    distance = minutes * speed
    return day, zones, distance, hill * distance


def play_growth(schedule, weeks=52, typical=5.0, rules=None):
    state = GrowthState(typical_long_km=typical)
    snapshots = []
    records = {}
    for day, zones, km, elevation in schedule:
        records.setdefault(day, []).append((zones, km, elevation))
    rules = rules or {}
    for day in range(weeks * 7):
        for zones, km, elevation in records.get(day, ()):
            state.run(day, zones, km, elevation)
        state.end_day(day, **rules)
        if day % 7 == 6:
            snapshots.append((display(state.X, state.wd), state.C, sum(state.X)))
    return state, snapshots


def raw_load(schedule):
    return sum(sum(weight * minute for weight, minute in zip(ZW, row[1])) for row in schedule)
