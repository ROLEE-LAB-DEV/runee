"""52주 일정과 동일 입력을 바꿔 보는 성장 반례."""

import itertools
import random
from collections import defaultdict
from statistics import mean

from common import RP, SEED, STATS, WEEKS, activity, course, duel_trial, mean_ci, percentage, play_growth, raw_load, runner, save_csv
from growth import RULES

N_GROWTH = 100
N_LOOPS = 64
REGULAR = "짧게 자주"
SCHEDULES = {
    "주1회 짧게": ((5,), 35, 5),
    "주1회 길게": ((5,), 140, 5),
    "주1회 길게 기존 장거리": ((5,), 140, 24),
    REGULAR: ((0, 2, 4, 6), 35, 5),
    "매일 동일 주간 시간": (tuple(range(7)), 20, 5),
    "매일 많이": (tuple(range(7)), 60, 5),
    "13~15주 휴식 후 복귀": ((0, 2, 4, 6), 35, 5),
}


def summary(values, label):
    value, error = mean_ci(values)
    return {label: value, label + "_error95": error}


def growth_trial(idx):
    rng = random.Random(SEED + 400_000 + idx)
    weeks = [rng.uniform(.85, 1.15) for _ in range(52)]
    speed = rng.uniform(1/7.5, 1/6.5)
    hill = rng.uniform(1, 8)
    mix = (.10, .85, .05, 0, 0)
    no_tiers = [(1e9, 1.0)]
    variants = {
        "하루만 제거": {"daily_tiers": no_tiers},
        "주간만 제거": {"weekly_tiers": no_tiers},
        "급증만 제거": {"ramp_factor": 1.0},
        "거리만 제거": {"spike_ratio": 1e6},
    }
    results = {}
    for label, (days, minutes, prior) in SCHEDULES.items():
        schedule = [
            activity(w * 7 + d, minutes * noise, mix, speed, hill)
            for w, noise in enumerate(weeks) for d in days
            if label != "13~15주 휴식 후 복귀" or w not in (12, 13, 14)
        ]
        state, snaps = play_growth(schedule, typical=prior)
        final = mean(snaps[-1][0])
        raw = raw_load(schedule)
        effects = {
            "주당 분": sum(sum(row[1]) for row in schedule) / 52,
            "거리감액_pct": 100 * state.lost["spike"] / raw,
            "하루감액_pct": 100 * state.lost["daily"] / raw,
            "주간급증감액_pct": 100 * state.lost["weekly"] / raw,
            "쉬운주 보너스 주수": state.cnt["easy_bonus"],
        }
        for name, changes in variants.items():
            _, other = play_growth(schedule, typical=prior, rules={"R": dict(RULES, **changes)})
            effects[name + "_52주차이"] = mean(other[-1][0]) - final
        results[label] = (snaps, effects)
    return results


def run_growth(executor):
    trials = list(executor.map(growth_trial, range(N_GROWTH)))
    rows = []
    effects = []
    for name in SCHEDULES:
        cohorts = [trial[name][0] for trial in trials]
        for w in range(52):
            points = [cohort[w][0] for cohort in cohorts]
            row = dict(profile=name, week=w+1, runners=N_GROWTH, trajectories_per_runner=1,
                       **summary([mean(point) for point in points], "body_avg"),
                       **summary([cohort[w][2] for cohort in cohorts], "xp"),
                       **summary([cohort[w][1] for cohort in cohorts], "condition"))
            for s, stat in enumerate(STATS):
                row.update(summary([point[s] for point in points], stat))
            if name == "13~15주 휴식 후 복귀":
                row.update(summary([mean(a[w][0])-mean(trial[REGULAR][0][w][0]) for a, trial in zip(cohorts, trials)],
                                   "vs_no_break"))
            else:
                row.update(vs_no_break="", vs_no_break_error95="")
            rows.append(row)
        for metric in trials[0][name][1]:
            effects.append(dict(profile=name, metric=metric, runners=N_GROWTH, trajectories_per_rule=1,
                                **summary([trial[name][1][metric] for trial in trials], "value")))
    save_csv("04_growth_curves", rows)
    save_csv("04_growth_caps", effects)


def split(row, count):
    day, zones, km, elevation = row
    return [(day, [x/count for x in zones], km/count, elevation/count)] * count


def loophole_trial(idx):
    rng = random.Random(SEED + 600_000 + idx)
    scale = rng.uniform(.96, 1.04)
    speed = rng.uniform(1/7.5, 1/6.5)
    n_weeks = 12

    def run(day, minutes, mix=(0, 1, 0, 0, 0)):
        return activity(day, minutes * scale, mix, speed)

    def repeat(days, mins, mix=(0, 1, 0, 0, 0), n=n_weeks):
        return [run(7*w+d, mins, mix) for w in range(n) for d in days]

    def shifted(row, day):
        return (day, *row[1:])

    mixed = repeat((2, 5), 85, (.15, .45, .10, .25, .05))
    divided = [part for r in mixed for part in reversed(split(r, 3))]
    adjacent = repeat((1, 2), 25, (0, .2, 0, .8, 0))
    spaced = repeat((1, 3), 25, (0, .2, 0, .8, 0))
    friday = repeat((4,), 100)
    midnight = [part for r in friday for part in (split(r, 2)[0], shifted(split(r, 2)[1], r[0]+1))]
    steady = repeat((0, 2), 25)
    event_week = repeat((4, 6), 25)
    burst = [r for r in steady if r[0] < 56] + [run(77+d, 25) for d in (0, 1, 2, 3, 4, 5, 6, 6)]
    early_easy = [run(7*w+d, 48, (0, 1, 0, 0, 0) if d < 3 else (0, 0, 1, 0, 0))
                  for w in range(n_weeks) for d in range(6)]
    # 각 주의 요일을 해당 주 안에서 세 칸 이동하여 두 구간의 순서를 교환한다.
    early_hard = [shifted(r, (r[0]//7)*7 + (r[0]%7+3)%6) for r in early_easy]
    six = repeat(range(6), 50)
    seventh = six + repeat((6,), 3)
    balanced_load = repeat((1, 3, 5), 32, (0, .5, 0, .5, 0))
    focused_load = repeat((1, 3, 5), 32, (0, 0, 1, 0, 0))

    probes = {
        "같은 날 3조각": (mixed, divided, 24),
        "자정 전후로 나뉜 동일 기록": (friday, midnight, 24),
        "고강도 연속일 사이 하루 띄움": (adjacent, spaced, 18),
        "같은 주의 출전 직전으로 이동": (steady, event_week, 12),
        "3주 건너뛰고 대회 주에 몰기": (steady, burst, 12),
        "강도 구성은 그대로, 고강도를 주 초에": (early_easy, early_hard, 24),
        "주간 상한 뒤 일곱째 날 추가": (six, seventh, 24),
        "동일 부하를 템포에 집중": (balanced_load, focused_load, 12),
    }
    result = {}
    for label, (base, changed, typical) in probes.items():
        assert label == "주간 상한 뒤 일곱째 날 추가" or abs(raw_load(base)-raw_load(changed)) < 1e-8
        _, a = play_growth(base, n_weeks, typical)
        _, b = play_growth(changed, n_weeks, typical)
        result[label] = (a[-1], b[-1])
    return result


def specialization(job):
    index, which, kind = job
    rng = random.Random(SEED + 610_000 + index)
    base = [40] * 5
    special = [34] * 5
    special[which] = 64
    route = course(5000, kind)
    trials = 1600
    wins = sum(duel_trial(runner(special), runner(base), [], route, RP, rng.getrandbits(64)) for _ in range(trials))
    return dict(stat=STATS[which], course=kind, runners=2, **percentage(wins, trials))


def run_loopholes(executor):
    results = list(executor.map(loophole_trial, range(N_LOOPS)))
    rows = []
    for hypothesis in results[0]:
        pairs = [result[hypothesis] for result in results]
        data = {
            "xp_base": [a[2] for a, _ in pairs],
            "xp_change_pct": [100 * (b[2] / a[2] - 1) for a, b in pairs],
            "body_change": [mean(b[0]) - mean(a[0]) for a, b in pairs],
            "condition_change": [b[1] - a[1] for a, b in pairs],
        }
        for i, stat in enumerate(STATS):
            data[stat + "_change"] = [b[0][i]-a[0][i] for a, b in pairs]
        rows.append(dict(hypothesis=hypothesis, paired_runners=N_LOOPS, trajectories_per_arm=1, weeks=12,
                         **{key: value for label, numbers in data.items() for key, value in summary(numbers, label).items()}))
    save_csv("06_loopholes", rows)
    jobs = [(i, stat, kind) for i, (stat, kind) in enumerate(itertools.product(range(5), ("평지", "막판언덕")))]
    save_csv("06_specialization", list(executor.map(specialization, jobs)))
