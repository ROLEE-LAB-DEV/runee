"""장비 상한의 전 범위와 실제 선택 가능한지에 앞선 자유 배분 점검."""

import itertools
import random

from common import COURSES, DISTANCES, RP, SEED, STATS, course, duel_trial, equipped, percentage, runner, save_csv


def allocations(total, per_stat):
    # 상한 다면체의 꼭짓점 전부, 균등, 그리고 두 지점 사이의 중간값.
    full = int(total // per_stat)
    tail = total - full * per_stat
    positive = [per_stat] * full + ([tail] if tail else [])
    corners = sorted(set(itertools.permutations(positive + [0] * (5 - len(positive)))))
    even = (total / 5,) * 5
    middles = [tuple((part + equal) / 2 for part, equal in zip(corner, even)) for corner in corners]
    return [even, *corners, *middles]


def measure_cell(job):
    idx, distance, kind, sigma, total, per_stat, level, cond, group_size, n, probe = job
    rng = random.Random(SEED + 100_000 + idx)
    screening = [rng.getrandbits(64) for _ in range(80)]
    audit = [rng.getrandbits(64) for _ in range(n)]
    crs = course(distance, kind)
    params = dict(RP, sigma=sigma)
    stats = [level] * 5
    bare = runner(stats, cond=cond)
    rest = [bare] * (group_size - 2)

    def wins(gear, seeds):
        a = runner(equipped(stats, gear), cond=cond)
        return sum(duel_trial(a, bare, rest, crs, params, seed) for seed in seeds)

    candidates = allocations(total, per_stat)
    screening_scores = [wins(gear, screening) for gear in candidates]
    best = candidates[max(range(len(candidates)), key=screening_scores.__getitem__)]
    rows = []
    for method, gear in (("탐색 1위", best), ("균등", candidates[0])):
        result = percentage(wins(gear, audit), n)
        rows.append(dict(probe=probe, distance_km=distance / 1000, course=kind, sigma_pct=sigma * 100,
                         total_cap=total, stat_cap=per_stat, body_level=level, condition=cond,
                         runners=group_size, allocation_type=method,
                         allocation=" / ".join(f"{stat}+{value:g}" for stat, value in zip(STATS, gear) if value),
                         candidates=len(candidates), screening_races_each=len(screening),
                         **result, above_65=result["pct"] > 65, lo_above_65=result["lo95"] > 65))
    return rows


def jobs():
    # 본표는 고컨디션 4인 조. 한 능력치 상한을 절반으로 움직인 A의 +4 비교 방식을 따른다.
    grid = [(distance, kind, sigma, total, total / 2, 20, 70, 4,
             2400 if (sigma, total) == (0.02, 3) else 1000, "main")
            for distance, kind, sigma, total in itertools.product(
                DISTANCES, COURSES, (0.01, 0.02, 0.03), (2, 3, 4, 5))]
    extra = [(distance, kind, 0.02, total, per_stat, level, 70, group, 2000, label)
             for distance, kind, total, per_stat, level, group, label in (
                 (3000, "평지", 3, 1.5, 10, 4, "신규"),
                 (5000, "평지", 3, 1.5, 10, 4, "신규"),
                 (21097.5, "막판언덕", 3, 1.5, 10, 4, "신규"),
                 (5000, "평지", 3, 1.5, 20, 8, "8인"),
                 (5000, "평지", 4, 1.5, 20, 4, "하나당 1.5 고정"),
                 (5000, "평지", 5, 1.5, 20, 4, "하나당 1.5 고정"),
                 (5000, "평지", 4, 2, 40, 4, "체급 상향"),
                 (21097.5, "막판언덕", 4, 2, 40, 4, "체급 상향"),
                 (5000, "평지", 3, 1.5, 60, 4, "숙련"),
             )]
    confirmation = [
        (distance, kind, sigma, total, total / 2, level, cond, 4, 4000, label)
        for distance, kind, sigma, total, level, cond, label in (
            (3000, "평지", .02, 3, 10, 50, "가입 즉시"),
            (5000, "평지", .02, 3, 10, 50, "가입 즉시"),
            (21097.5, "막판언덕", .02, 3, 10, 50, "가입 즉시"),
            (3000, "막판언덕", .02, 3, 17, 65, "초기 성장"),
            (10000, "평지", .02, 3, 17, 65, "초기 성장"),
            (21097.5, "막판언덕", .02, 3, 17, 65, "초기 성장"),
            (3000, "평지", .02, 2, 10, 50, "보수적 장비 상한"),
            (3000, "막판언덕", .02, 2, 20, 68, "보수적 장비 상한"),
            (3000, "평지", .01, 1.5, 20, 68, "흔들림을 낮춘 대안"),
            (3000, "막판언덕", .01, 1.5, 20, 68, "흔들림을 낮춘 대안"),
        )
    ]
    return [(idx, *item) for idx, item in enumerate(grid + extra + confirmation)]


def run(executor):
    rows = [row for pair in executor.map(measure_cell, jobs(), chunksize=1) for row in pair]
    save_csv("01_gear", rows)
