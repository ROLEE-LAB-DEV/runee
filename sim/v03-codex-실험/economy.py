"""장비 보유 가정과 달린 몸의 효과를 각각 같은 상대에게 붙인다."""

import itertools
import random
import statistics

from common import RP, SEED, STRATS, WEEKS, activity, course, duel_trial, equipped, mean_ci, percentage, play_growth, runner, save_csv

TYPES = ("돈만", "무료 꾸준", "유료 꾸준", "무료 주2회")
N = 104
REPEATS = 16

# B의 75/15/10 표를 사용한다. 4·12주와 주2회는 지급표가 비어 있어 실험 가정.
SHARES = {
    "돈만": (0.60, 0.60, 0.60, 0.60),
    "무료 꾸준": (0.48, 0.70, 0.85, 1.00),
    "유료 꾸준": (0.64, 0.78, 0.90, 1.00),
    "무료 주2회": (0.34, 0.56, 0.75, 0.90),
}
ROUTES = [course(km, kind) for km, kind in itertools.product(
    (5000, 10000), ("평지", "언덕"))]


def body_pool():
    rng = random.Random(SEED + 200_000)
    pool = []
    for _ in range(N):
        pace = rng.uniform(1/7.5, 1/6.5)
        hill = rng.uniform(1, 8)
        schedule = [activity(w * 7 + d, rng.uniform(30, 40),
                             rng.choice(((.1, .85, .05, 0, 0), (0, .6, .4, 0, 0))),
                             pace, hill)
                    for w in range(52) for d in (1, 3, 5)]
        two = [row for row in schedule if row[0] % 7 != 3]
        _, regular = play_growth(schedule, typical=40 * pace)
        _, twice = play_growth(two, typical=40 * pace)
        pool.append(dict(zip(TYPES, [[([10] * 5, 50, 0)] * 52, regular, regular, twice])))
    return pool


def measure(job):
    idx, a, b, wi, mode, pool, full = job
    rng = random.Random(SEED + 210_000 + idx)
    w = WEEKS[wi]

    def share(label):
        return 1.0 if full and label == "무료 꾸준" else SHARES[label][wi]

    gear_a = [3 * share(a) / 5] * 5
    gear_b = [3 * share(b) / 5] * 5
    per_person, levels_a, levels_b = [], [], []
    same_class = 0
    for bodies in pool:
        body_a, c_a, _ = bodies[a if mode == "성장+장비" else "무료 꾸준"][w - 1]
        body_b, c_b, _ = bodies[b if mode == "성장+장비" else "무료 꾸준"][w - 1]
        lv_a, lv_b = statistics.mean(body_a), statistics.mean(body_b)
        levels_a.append(lv_a)
        levels_b.append(lv_b)
        same_class += max(1, int(lv_a // 10)) == max(1, int(lv_b // 10))
        filler = [(x + y) / 2 for x, y in zip(body_a, body_b)]
        cond = (c_a + c_b) / 2
        value = 0.0
        for rep in range(REPEATS):
            strat = rng.choice(STRATS)
            first = runner(equipped(body_a, gear_a), strat, c_a)
            second = runner(equipped(body_b, gear_b), strat, c_b)
            rest = [runner(filler, rng.choice(STRATS), cond) for _ in range(2)]
            value += duel_trial(first, second, rest, ROUTES[rep % len(ROUTES)], RP, rng.getrandbits(64))
        per_person.append(value * 100 / REPEATS)
    p, error = mean_ci(per_person)
    lo, hi = max(0, p-error), min(100, p+error)
    if p in (0, 100):
        # 독립 단위를 러너 쌍으로 잡아, 표본의 전승·전패에도 오차를 0으로 보고하지 않는다.
        bounds = percentage(N if p == 100 else 0, N)
        lo, hi = min(p, bounds["lo95"]), max(p, bounds["hi95"])
    return dict(week=w, mode=mode, a=a, b=b, share_a=share(a), share_b=share(b),
                body_a=statistics.mean(levels_a), body_b=statistics.mean(levels_b),
                same_class_pct=100 * same_class / N, pct=p, error95_pp=max(p-lo, hi-p),
                lo95=lo, hi95=hi, paired_profiles=N,
                heats_per_profile=REPEATS, runners_per_heat=4)


def run(executor):
    pool = body_pool()
    conditions = itertools.product(itertools.combinations(TYPES, 2), range(4), ("성장+장비", "장비만"))
    jobs = [(idx, a, b, wi, mode, pool, False) for idx, ((a, b), wi, mode) in enumerate(conditions)]
    save_csv("02_economy", list(executor.map(measure, jobs)))
    # 100%가 최종 목표 대신 첫 관측부터 주어지는 조건도 동일 씨앗으로 비교한다.
    full_jobs = [(*job[:-1], True) for job in jobs if "무료 꾸준" in job[1:3]]
    save_csv("02_economy_full", list(executor.map(measure, full_jobs)))
