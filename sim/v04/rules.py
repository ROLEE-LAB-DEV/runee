"""A2 growth and race calculations, with no dependency on the game engine."""

from bisect import bisect_left
from collections import defaultdict, deque
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from math import floor, isfinite
from statistics import median
from typing import NamedTuple

STATS = ("cardio", "tempo", "endurance", "sprint", "legs")
STRATEGIES = ("front", "even", "closer")
SLOTS = ("shoes", "top", "accessory", "medal", "tattoo", "charm", "pet")
KST = timezone(timedelta(hours=9))
DAY = timedelta(days=1)


@dataclass(frozen=True)
class GrowthRules:
    merge_seconds: int = 900
    history_days: int = 30
    pace_history_count: int = 10
    pace_min_count: int = 3
    pace_hard_min_count: int = 5
    pace_long_days: int = 90
    pace_long_factor: float = .9
    starting_pace: float = 2.5
    pace_thresholds: tuple = (0.92, 1.04, 1.10, 1.18)
    estimated_hard_max: float = 20
    zone_weights: tuple = (1, 2, 3, 4, 5)
    splits: tuple = (
        (.10, .20, .60, 0, .10), (.20, .25, .45, 0, .10),
        (.25, .45, .20, 0, .10), (.45, .25, .05, .15, .10),
        (.20, .05, 0, .45, .30),
    )
    common_share: float = .25
    daily_tiers: tuple = ((150, 1), (300, .5))
    weekly_tiers: tuple = ((300, 1), (540, .35))
    ramp_ratio: float = 1.3
    ramp_factor: float = .3
    ramp_floor: float = 200
    first_week_base: float = 400
    active_week_count: int = 4
    starting_distance_m: float = 5000
    distance_ratio: float = 1.10
    hard_minutes: float = 10
    hard_factor: float = .5
    long_minutes: float = 60
    long_transfer: float = .5
    climb_metres_per_point: float = 10
    climb_max: float = 20
    catchup_threshold: float = 50
    catchup_ratio: float = .5
    catchup_bonus: float = 1.5
    stat_factors: tuple = (.95, .85, .65, 2.2, 1.3)
    easy_bounds: tuple = (.6, .7)
    easy_bonus: float = .10
    mastery_scale: float = 13
    mastery_xp: float = 100
    mastery_power: float = .4
    training_days: int = 42
    training_max: float = 8
    training_half: float = 40
    return_gap: int = 14
    return_days: int = 28
    return_speed: float = 3
    stage_steps: tuple = (4, 10, 20, 30)
    base_stat: float = 10
    max_stat: float = 100
    condition_start: float = 50
    condition_bounds: tuple = (30, 75)
    condition_days: tuple = (7, 42, 15)
    condition_floor: float = 5
    condition_balance: tuple = (.8, 1.3)
    condition_balance_bonus: float = 8
    condition_rest_bonus: float = 10
    condition_min_runs: int = 2
    condition_overload: tuple = (1.5, 40, 20)
    condition_step: float = .2
    drops_per_load: float = .3


GROWTH = GrowthRules()


def clamp(value, low, high):
    return min(high, max(low, value))


def stat_dict(values):
    return dict(zip(STATS, values))


def stat_tuple(stats):
    return tuple(stats[key] for key in STATS)


def kst(value):
    dt = datetime.fromisoformat(value) if isinstance(value, str) else value
    if dt.utcoffset() is None:
        raise ValueError("startedAt and now require a timezone")
    return dt.astimezone(KST)


@dataclass(frozen=True)
class Record:
    ids: tuple
    start: datetime
    end: datetime
    seconds: float
    distance: float
    zones: tuple | None
    climb: float
    segments: tuple

    @property
    def day(self):
        return self.start.date()


def nonnegative(value):
    n = float(value)
    if not isfinite(n) or n < 0:
        raise ValueError("run measurements must be finite and non-negative")
    return n


def record_from_app(raw):
    start = kst(raw["startedAt"])
    seconds = float(raw["durationSec"])
    if not isfinite(seconds):
        raise ValueError("run duration must be finite")
    seconds = max(0.0, seconds)
    distance = nonnegative(raw["distanceM"])
    zones = raw.get("zones")
    if zones is not None:
        if len(zones) != 5:
            raise ValueError("zones must contain five durations in seconds")
        zones = tuple(nonnegative(z) / 60 for z in zones)
        total = sum(zones)
        if total == 0:
            zones = None
        elif total > seconds / 60:
            scale = (seconds / 60) / total
            zones = tuple(minutes * scale for minutes in zones)
    # Optional timed splits, including a final partial kilometre.
    segments = tuple((nonnegative(s["distanceM"]), nonnegative(s["durationSec"]))
                     for s in raw.get("splits", ()))
    return Record((str(raw["id"]),), start, start + timedelta(seconds=seconds),
                  seconds, distance, zones, nonnegative(raw.get("climbM", raw.get("elevGainM", 0))), segments)


def runs_by_day(runs, now, rules):
    candidates = [record_from_app(raw) for raw in runs if raw.get("source") != "manual"]
    candidates = [r for r in candidates if r.seconds and r.end <= now]
    # Pick the same version of a conflicting ID regardless of delivery order.
    candidates.sort(key=lambda r: (r.start, -r.seconds, -r.distance, -r.climb,
                                   r.zones is None, r.zones or (), r.segments, r.ids))
    unique = {}
    for record in candidates:
        unique.setdefault(record.ids[0], record)

    # Consider longest records first, so every overlapping pair has a fixed priority.
    accepted = []
    starts = []
    for record in sorted(unique.values(), key=lambda r: (-r.seconds, r.start, r.ids)):
        i = bisect_left(starts, record.start)
        previous_clear = i == 0 or accepted[i - 1].end <= record.start
        next_clear = i == len(accepted) or record.end <= accepted[i].start
        if previous_clear and next_clear:
            starts.insert(i, record.start)
            accepted.insert(i, record)
    joined = []
    for record in accepted:
        if joined and (record.start - joined[-1][-1].end).total_seconds() <= rules.merge_seconds:
            joined[-1].append(record)
        else:
            joined.append([record])
    by_day = defaultdict(list)
    for parts in joined:
        by_day[parts[0].day].append(parts)
    return by_day


def zone_minutes(parts, previous, rules, long_history=()):
    recent = median(previous) if len(previous) >= rules.pace_min_count else rules.starting_pace
    long = median(long_history) * rules.pace_long_factor if long_history else 0
    baseline = max(recent, long)
    baseline_count = len(long_history) if long > recent else len(previous)
    measured = [0.0] * 5
    estimated = [0.0] * 5
    hard_left = rules.estimated_hard_max
    segments = []
    unmapped_distance = unmapped_seconds = 0.0
    for part in parts:
        if part.zones is not None:
            for index, minutes in enumerate(part.zones):
                measured[index] += minutes
        elif part.segments:
            segments.extend(part.segments)
        else:
            unmapped_distance += part.distance
            unmapped_seconds += part.seconds
    if unmapped_seconds:
        segments.append((unmapped_distance, unmapped_seconds))
    for metres, seconds in segments:
        if not seconds:
            continue
        ratio = metres / seconds / baseline
        index = sum(ratio >= boundary for boundary in rules.pace_thresholds)
        if baseline_count < rules.pace_hard_min_count:
            index = min(index, 2)
        minutes = seconds / 60
        if index >= 3:
            hard = min(minutes, hard_left)
            hard_left -= hard
            estimated[index] += hard
            estimated[2] += minutes - hard
        else:
            estimated[index] += minutes
    return [actual + guess for actual, guess in zip(measured, estimated)]


def credited(start, amount, tiers, ramp=None, ramp_factor=1):
    """Integrate the credit rate up to the tier and ramp boundaries."""
    end = start + amount
    total = 0.0
    bottom = 0.0
    for top, rate in tiers:
        left, right = max(start, bottom), min(end, top)
        if right > left:
            width = right - left
            above = max(0.0, right - max(left, ramp)) if ramp is not None else 0.0
            total += (width - above + above * ramp_factor) * rate
        bottom = top
    return total


def settle_daily(by_day, first, last, rules):
    distance_history = deque()
    speed_history = deque()
    days = []
    shares = [[rules.common_share / 5 + (1 - rules.common_share) * x for x in row]
              for row in rules.splits]
    previous_hard = 0.0
    day_limit = rules.daily_tiers[-1][0]
    for offset in range((last - first).days + 1):
        day = first + offset * DAY
        history_start = day - rules.history_days * DAY
        while distance_history and distance_history[0][0] < history_start:
            distance_history.popleft()
        distance_cap = max((dist for _, dist in distance_history),
                           default=rules.starting_distance_m) * rules.distance_ratio
        hard = distance = elapsed = climb_used = load = raw_load = 0.0
        runs = []
        for parts in by_day.get(day, ()):
            start = parts[0].start
            cutoff = start - rules.history_days * DAY
            long_cutoff = start - rules.pace_long_days * DAY
            while speed_history and speed_history[0][0] < long_cutoff:
                speed_history.popleft()
            speeds = [speed for when, speed in speed_history if when >= cutoff][-rules.pace_history_count:]
            long_speeds = [speed for _, speed in speed_history]
            # 이어 달리기로 합친 기록: 날짜는 함께, 정산은 조각별 시작 순서대로(엔진과 같음, 성장 한도 패치 유지).
            unknown = [part for part in parts if part.zones is None]
            guess = zone_minutes(unknown, speeds, rules, long_speeds) if unknown else [0.0] * 5
            unknown_seconds = sum(part.seconds for part in unknown)
            speed_m = speed_s = 0.0
            for part in parts:
                mins = list(part.zones) if part.zones is not None else [g * part.seconds / unknown_seconds for g in guess]
                whole = parts
                parts_one = [part]
                minutes = sum(mins)
                metres = sum(r.distance for r in parts_one)
                seconds = sum(r.seconds for r in parts_one)
                climb = sum(r.climb for r in parts_one) / rules.climb_metres_per_point
                distance_fraction = clamp((distance_cap - distance) / metres, 0, 1) if metres else 1
                full = distance_fraction
                hard_minutes = sum(mins[3:])
                if previous_hard > rules.hard_minutes and hard_minutes:
                    full = min(full, max(0.0, rules.hard_minutes - hard) / hard_minutes)
                raw_zones = [m * w for m, w in zip(mins, rules.zone_weights)]
                raw = sum(raw_zones)
                daily_load = easy_time = credited_time = accepted = hill_xp = 0.0
                xp = [0.0] * 5
                for fraction, hard_rate in ((full, 1), (distance_fraction - full, rules.hard_factor)):
                    zone_load = raw_zones[:3] + [z * hard_rate for z in raw_zones[3:]]
                    rate = sum(zone_load)
                    if rate <= 0 or fraction <= 0 or load >= day_limit:
                        continue
                    take = min(fraction, (day_limit - load) / rate)
                    amount = credited(load, take * rate, rules.daily_tiers)
                    before_long = clamp((rules.long_minutes - elapsed) / minutes, 0, take)
                    after_long = amount - credited(load, before_long * rate, rules.daily_tiers)
                    piece = [sum(z * row[i] for z, row in zip(zone_load, shares)) / rate
                             for i in range(5)]
                    moved = 0.0
                    for i, share in enumerate(piece):
                        shift = share * after_long * rules.long_transfer if i != 2 else 0.0
                        xp[i] += share * amount - shift
                        moved += shift
                    xp[2] += moved
                    if climb:
                        hill_take = min(take, max(0.0, rules.climb_max - climb_used) / climb)
                        hill_xp += climb * credited(load, hill_take * rate, rules.daily_tiers) / raw
                        climb_used += climb * hill_take
                    load = min(day_limit, load + take * rate)
                    elapsed += minutes * take
                    hard += hard_minutes * take
                    raw_load += raw * take
                    accepted += take
                    daily_load += amount
                    credited_time += minutes * amount / raw
                    easy_time += sum(mins[:2]) * amount / raw
                distance += metres * accepted
                speed_m += metres * accepted
                speed_s += seconds * accepted
                xp[4] += hill_xp
                runs.append(dict(ids=[rid for one in parts_one for rid in one.ids],
                                 startedAt=start.isoformat(), zones=mins, dailyLoad=daily_load,
                                 acceptedDistanceM=metres * accepted, xp=xp,
                                 easyMinutes=easy_time, creditedMinutes=credited_time))
            if speed_s and speed_m:
                speed_history.append((start, speed_m / speed_s))
        if distance:
            distance_history.append((day, distance))
        previous_hard = hard
        days.append(dict(date=day, runs=runs, dailyLoad=sum(r["dailyLoad"] for r in runs),
                         rawLoad=raw_load, distanceM=distance, hardMinutes=hard))
    return days


def body_values(xp, daily_ema, condition, rules):
    mastery = [rules.mastery_scale * ((1 + x / rules.mastery_xp) ** rules.mastery_power - 1)
               for x in xp]
    training = [rules.training_max * (w * 7) / (w * 7 + rules.training_half) for w in daily_ema]
    return dict(mastery=stat_dict(mastery), training=stat_dict(training), condition=condition,
                stage=1 + sum(sum(mastery) / 5 >= step for step in rules.stage_steps))


def display_stats(body, rules=GROWTH):
    return {k: min(rules.max_stat, rules.base_stat + body["mastery"][k] + body["training"][k])
            for k in STATS}


def growth(runs, now, *, rules=GROWTH, rest_mode_days=()):
    """Return body and ISO-date daily records. Input zones are seconds."""
    clock = kst(now)
    last = (clock - timedelta(microseconds=1)).date()
    by_day = runs_by_day(runs, clock, rules)
    condition = rules.condition_start
    xp = [0.0] * 5
    ema = [0.0] * 5
    if not by_day:
        return dict(body=body_values(xp, ema, condition, rules), days=[])
    days = settle_daily(by_day, min(by_day), last, rules)
    rest_mode = {day.isoformat() if hasattr(day, "isoformat") else day for day in rest_mode_days}
    active_weeks = deque(maxlen=rules.active_week_count)
    run_days = deque()
    acute = chronic = 0.0
    prior_run = return_end = None
    pre_rest = list(ema)
    a = 1 / rules.training_days
    acute_days, chronic_days, rest_days = rules.condition_days
    prior_week_load = 0.0
    paid_target = 0
    pos = 0
    while pos < len(days):
        week = days[pos:pos + 7 - days[pos]["date"].weekday()]
        weekly_d = sum(day["dailyLoad"] for day in week)
        base = max(rules.ramp_floor, sum(active_weeks) / len(active_weeks)) if active_weeks else rules.first_week_base
        ramp = base * rules.ramp_ratio
        weekly_r = credited(0, weekly_d, rules.weekly_tiers, ramp, rules.ramp_factor)
        f = weekly_r / weekly_d if weekly_d else 0.0
        weekly_xp = [0.0] * 5
        weekly_easy = weekly_minutes = running_d = 0.0
        for day in week:
            date = day["date"]
            paused = date.isoformat() in rest_mode
            old_gap = (date - prior_run).days if prior_run else None
            if day["dailyLoad"]:
                if old_gap is not None and old_gap >= rules.return_gap:
                    return_end = date + (rules.return_days - 1) * DAY
                prior_run = date
                run_days.append(date)
            elif old_gap == 1 and (return_end is None or date > return_end):
                pre_rest = list(ema)
            raw_xp = [0.0] * 5
            drops = 0
            for record in day["runs"]:
                load = record["dailyLoad"]
                running_d += load
                total_load = prior_week_load + credited(0, running_d, rules.weekly_tiers, ramp, rules.ramp_factor)
                target_drops = floor(rules.drops_per_load * total_load + .5)
                record["sweatDrops"] = max(0, target_drops - paid_target)
                drops += record["sweatDrops"]
                paid_target = target_drops
                record["recognizedLoad"] = load * f
                record["easyMinutes"] *= f
                record["creditedMinutes"] *= f
                weekly_easy += record["easyMinutes"]
                weekly_minutes += record["creditedMinutes"]
                record["xp"] = stat_dict(v * f for v in record["xp"])
                for i, key in enumerate(STATS):
                    raw_xp[i] += record["xp"][key]
            day["sweatDrops"] = drops
            day["weeklyFraction"] = f
            day["recognizedLoad"] = day["dailyLoad"] * f
            avg_xp = sum(xp) / 5
            day_xp = []
            for i, amount in enumerate(raw_xp):
                catchup = avg_xp > rules.catchup_threshold and xp[i] < avg_xp * rules.catchup_ratio
                gain = amount * (rules.catchup_bonus if catchup else 1) * rules.stat_factors[i]
                day_xp.append(gain)
                xp[i] += gain
                weekly_xp[i] += gain
                if not paused:
                    normal = ema[i] + a * (gain - ema[i])
                    if return_end is not None and date <= return_end and ema[i] < pre_rest[i] and gain > ema[i]:
                        fast = ema[i] + a * rules.return_speed * (gain - ema[i])
                        normal = max(normal, min(fast, pre_rest[i]))
                    ema[i] = normal
            day["xp"] = stat_dict(day_xp)
            acute += (day["rawLoad"] - acute) / acute_days
            chronic += (day["rawLoad"] - chronic) / chronic_days
            while run_days and (date - run_days[0]).days >= rest_days:
                run_days.popleft()
            target = rules.condition_start
            if prior_run and (date - prior_run).days <= acute_days and not paused:
                ratio = acute / max(chronic, rules.condition_floor)
                lo, hi = rules.condition_balance
                if lo <= ratio <= hi:
                    target += rules.condition_balance_bonus
                if len(run_days) >= rules.condition_min_runs and sum((date - d).days < acute_days for d in run_days) < acute_days:
                    target += rules.condition_rest_bonus
                limit, slope, max_loss = rules.condition_overload
                target -= clamp((ratio - limit) * slope, 0, max_loss)
            condition = clamp(condition + rules.condition_step * (target - condition), *rules.condition_bounds)

            if date.weekday() == 6 and date < clock.date() and weekly_minutes:
                lo, hi = rules.easy_bounds
                weight = clamp((weekly_easy / weekly_minutes - lo) / (hi - lo), 0, 1)
                bonus = [gain * weight * rules.easy_bonus for gain in weekly_xp]
                day["easyBonusXp"] = stat_dict(bonus)
                for i, gain in enumerate(bonus):
                    xp[i] += gain
            day["date"] = date.isoformat()
            day["totalXp"] = stat_dict(xp)
            day["body"] = body_values(xp, ema, condition, rules)
        if weekly_d:
            active_weeks.append(weekly_d)
        prior_week_load += weekly_r
        pos += len(week)
    return dict(body=days[-1]["body"], days=days)


@dataclass(frozen=True)
class RaceRules:
    steps: int = 100
    reference: float = 50
    scale: float = 100
    cruise_base: float = 3.3
    cruise_tempo: float = .004
    phases: tuple = (.30, .70)
    late_from: float = .50
    final_from: float = .80
    early_effect: float = .375
    late_effect: float = .25
    final_effect: float = .625
    main_weight: float = .7
    legs_weight: float = .3
    tank_base: float = 60
    tank_endurance: float = .5
    usage: float = .92
    efficiency: float = .004
    efficiency_bounds: tuple = (.7, 1.3)
    kick_base: float = .04
    kick_sprint: float = .07
    up_cost: float = 4
    up_slow: float = 3
    down_cost: float = 3
    down_fast: float = 1.5
    up_legs: float = .6
    up_legs_floor: float = .5
    down_legs_base: float = .5
    exhaustion_floor: float = .86
    effort_power: float = 3
    sigma: float = .02
    condition_middle: float = 50
    condition_slope: float = .0002
    draft_gap: float = 1
    draft_save: float = .0075
    war_gap: float = 1
    war_cost: float = .06
    war_until: float = .50
    pass_cost: float = .1875
    block_gap: float = 3
    block_per_runner: float = .08
    block_probability_max: float = .40
    block_kick_factor: float = .5
    block_duration: float = .5
    # Three cruise phases, kick start, kick multiplier, adaptive cap (0 disables).
    plans: tuple = (
        ((1.02, 1, 1), .90, .9, 0),
        ((1, 1, 1), .88, 1, 1.02),
        ((.98, 1, 1), .80, 1.3, 0),
    )
    gear_total: float = 2
    gear_per_stat: float = 1
    strategy_fit_strength: float = .0014
    strategy_fit_penalty: float = .0010
    strategy_fit_caps: tuple = (.0022, .00235, .0035)
    practice_boost: tuple = (8, 12)
    practice_strategy_limit: int = 3
    practice_time_range: tuple = (.995, 1.005)
    group_size: int = 8
    minimum_group_size: int = 4


RACE = RaceRules()
COURSES = {
    "river-5k": (5000, ()),
    "hill-5k": (5000, ((.30, .40, .03), (.40, .50, -.03))),
    "final-hill-10k": (10000, ((.80, .92, .03),)),
}
UINT32 = 0xffffffff


def gear_bonus(gear, rules=RACE):
    """Return effective bonuses, including how much was clipped in each slot."""
    available = rules.gear_total
    bonus = dict.fromkeys(STATS, 0.0)
    details = []
    for slot in SLOTS:
        for item in gear:
            if item["slot"] != slot:
                continue
            applied = dict.fromkeys(STATS, 0.0)
            clipped = dict.fromkeys(STATS, 0.0)
            for key in STATS:
                asked = nonnegative(item["bonus"].get(key, 0))
                kept = min(asked, max(0.0, rules.gear_per_stat - bonus[key]), available)
                applied[key] = kept
                clipped[key] = asked - kept
                bonus[key] += kept
                available -= kept
            details.append(dict(slot=slot, applied=applied, clipped=clipped))
    return dict(bonus=bonus, items=details)


def effective_stats(entrant, rules=RACE):
    stats = stat_tuple(entrant["stats"])
    gear = entrant.get("gear")
    if not gear:
        return stats
    bonus = gear_bonus(gear, rules)["bonus"]
    return tuple(x + bonus[key] for key, x in zip(STATS, stats))


def fnv1a32(string):
    value = 0x811c9dc5
    for byte in string.encode("utf-8"):
        value = ((value ^ byte) * 0x01000193) & UINT32
    return value


def mulberry32(state):
    while True:
        state = (state + 0x6D2B79F5) & UINT32
        t = ((state ^ (state >> 15)) * (1 | state)) & UINT32
        t ^= (t + ((t ^ (t >> 7)) * (61 | t))) & UINT32
        yield ((t ^ (t >> 14)) & UINT32) / 2**32


def race_luck(seed, entrant_id, condition=50, rules=RACE):
    rng = mulberry32(fnv1a32(f"{seed}|{entrant_id}"))
    u1, u2 = next(rng), next(rng)
    return (2 * u1 - 1) * rules.sigma, u2


class RaceProfile(NamedTuple):
    tank: float
    cruise: float
    phase: tuple
    kick_at: float
    kick: float
    adaptive_cap: float
    speed_factors: tuple
    costs: tuple


@lru_cache(maxsize=8192)
def course_steps(course, rules):
    distance, hills = COURSES[course]
    step = distance / rules.steps
    rows = []
    for j in range(rules.steps):
        fraction = j / rules.steps
        grade = next((g for start, end, g in hills if start <= fraction < end), 0)
        phase = sum(fraction >= boundary for boundary in rules.phases)
        rows.append((fraction, grade, phase, distance - j * step))
    return distance, step, tuple(rows)


@lru_cache(maxsize=16384)
def profile(stats, strategy, course, rules, condition=50, *, bare=None, neutral=False):
    cardio, tempo, endurance, sprint, legs = stats
    avg = sum(stats) / 5
    reference, scale = rules.reference, rules.scale
    plan_index = STRATEGIES.index(strategy)
    phase, kick_at, kick_mult, adaptive_cap = rules.plans[plan_index]
    phase_bonus = 0.0
    if not neutral:
        fit = strategy_fit(stats if bare is None else bare)[strategy]
        start, end = ((0, rules.phases[0]), (rules.late_from, 1), (rules.final_from, 1))[plan_index]
        share = end - start
        phase_bonus = clamp(rules.strategy_fit_strength * fit, -rules.strategy_fit_penalty,
                            rules.strategy_fit_caps[plan_index]) / share
    else:
        start = end = 0.0
    tank = rules.tank_base + rules.tank_endurance * (reference + endurance - avg)
    cruise = (rules.cruise_base + rules.cruise_tempo * tempo) * (
        1 + rules.condition_slope * (condition - rules.condition_middle))
    kick = (rules.kick_base + rules.kick_sprint * sprint / scale) * kick_mult
    efficiency = clamp(1 - rules.efficiency * (cardio - avg), *rules.efficiency_bounds)
    early = (rules.main_weight * cardio + rules.legs_weight * legs - reference) / scale
    late = (endurance - reference) / scale
    final = (rules.main_weight * sprint + rules.legs_weight * legs - reference) / scale
    leg_relative = (legs - avg) / scale
    speeds, costs = [], []
    for fraction, grade, _, _ in course_steps(course, rules)[2]:
        cost, hill = efficiency, 1.0
        if grade > 0:
            leg_factor = max(rules.up_legs_floor, 1 - rules.up_legs * leg_relative)
            cost *= 1 + rules.up_cost * grade * leg_factor
            hill -= rules.up_slow * grade * leg_factor
        elif grade < 0:
            cost *= 1 + rules.down_cost * -grade * max(0.0, rules.down_legs_base - leg_relative)
            hill += rules.down_fast * -grade
        speed = 1.0
        if fraction < rules.phases[0]:
            speed += rules.early_effect * early
        if fraction >= rules.late_from:
            speed += rules.late_effect * late
        if fraction >= rules.final_from:
            speed += rules.final_effect * final
        if start <= fraction < end:
            speed += phase_bonus
        speeds.append(hill * speed)
        costs.append(cost)
    return RaceProfile(tank, cruise, phase, kick_at, kick, adaptive_cap, tuple(speeds), tuple(costs))


def race_times(profiles, strategies, luck, course, rules=RACE):
    """Return unrounded times in input order from precomputed runner profiles."""
    n = len(profiles)
    if not n:
        return []
    distance, step, steps = course_steps(course, rules)
    k = rules.usage * (rules.tank_base + rules.tank_endurance * rules.reference) / distance
    root = 1 / rules.effort_power
    times = [0.0] * n
    tanks = [p.tank for p in profiles]
    cruises = [p.cruise * (1 + wind) for p, (wind, _) in zip(profiles, luck)]
    blocking = [u2 for _, u2 in luck]
    blocked_until = [-1.0] * n
    kicking = [False] * n
    is_front = [s == "front" for s in strategies]
    has_front_war = sum(is_front) >= 2
    ids = range(n)
    order = list(ids)
    ranks = [0] * n
    draft_rate = 1 - rules.draft_save
    war_rate = 1 + rules.war_cost
    floor_speed = rules.exhaustion_floor
    pass_cost = rules.pass_cost
    power = rules.effort_power
    for j, (fraction, _, phase, remaining) in enumerate(steps):
        at = times.copy()
        leader_time = at[order[0]]
        war = False
        if j and has_front_war and fraction < rules.war_until:
            near_front = 0
            for i in order:
                if at[i] - leader_time > rules.war_gap:
                    break
                near_front += is_front[i]
            war = near_front >= 2
        prev_time = None
        for rank, i in enumerate(order):
            p = profiles[i]
            crossing = at[i]
            ranks[i] = rank
            cost = p.costs[j]
            if j and prev_time is not None and crossing - prev_time <= rules.draft_gap:
                cost *= draft_rate
            if war and is_front[i] and crossing - leader_time <= rules.war_gap:
                cost *= war_rate
            prev_time = crossing
            need = k * cost * remaining
            tank = tanks[i]
            if fraction >= p.kick_at:
                if not kicking[i]:
                    kicking[i] = True
                    near = 0
                    for ahead_rank in range(rank - 1, -1, -1):
                        if crossing - at[order[ahead_rank]] > rules.block_gap:
                            break
                        near += 1
                    if blocking[i] < min(rules.block_probability_max, rules.block_per_runner * near):
                        blocked_until[i] = fraction + (1 - p.kick_at) * rules.block_duration
                desired = 1 + p.kick * (rules.block_kick_factor if fraction < blocked_until[i] else 1)
                pace = min(desired, max((max(tank, 0.0) / need) ** root, floor_speed))
            else:
                pace = p.phase[phase]
                if p.adaptive_cap and phase == 2 and tank > need:
                    pace = max(pace, min(p.adaptive_cap, (tank / need) ** root))
                if tank < need:
                    pace = min(pace, max(floor_speed, (max(tank, 0.0) / need) ** root))
            if tank > 0:
                tanks[i] -= k * cost * pace ** power * step
            else:
                pace = floor_speed
            times[i] += step / (cruises[i] * pace * p.speed_factors[j])
        if n > 1:
            order = sorted(ids, key=times.__getitem__)
            if j and pass_cost:
                for rank, i in enumerate(order):
                    passed = ranks[i] - rank
                    if passed > 0:
                        tanks[i] -= pass_cost * passed
    return times


def battle(entrants, course, seed, *, rules=RACE, draft_save=None, pass_cost=None, include_luck=False):
    updates = {k: v for k, v in (("draft_save", draft_save), ("pass_cost", pass_cost)) if v is not None}
    if updates:
        rules = replace(rules, **updates)
    strategies = [e["strategy"] for e in entrants]
    profiles = [profile(effective_stats(e, rules), s, course, rules, e.get("condition", rules.condition_middle),
                        bare=stat_tuple(e["stats"]))
                for e, s in zip(entrants, strategies)]
    luck = [race_luck(seed, e["id"], rules=rules) for e in entrants]
    times = race_times(profiles, strategies, luck, course, rules)
    result = dict(places=[dict(id=entrants[i]["id"], timeSec=times[i])
                          for i in sorted(range(len(times)), key=times.__getitem__)])
    if include_luck:
        result["luck"] = {e["id"]: dict(jitter=wind, blockDraw=draw)
                          for e, (wind, draw) in zip(entrants, luck)}
    return result


def expected_time(entrant, course, rules=RACE):
    runner = profile(effective_stats(entrant, rules), "even", course, rules, rules.condition_middle, neutral=True)
    return race_times([runner], ["even"], [(0.0, 1.0)], course, rules)[0]


def strategy_fit(stats):
    cardio, _, endurance, sprint, legs = stats
    average = sum(stats) / len(stats)
    cardio, endurance, sprint, legs = (value - average for value in (cardio, endurance, sprint, legs))
    return dict(front=cardio + .25 * legs, even=.8 * endurance, closer=.9 * sprint + .65 * legs)


def ranked_strategies(stats):
    fit = strategy_fit(stats)
    if max(fit.values()) < 1e-9:
        return ["even", "closer", "front"]
    fit["even"] = max(0, fit["even"])
    return sorted(("even", "closer", "front"), key=fit.__getitem__, reverse=True)


def describe_strategy(stats, rules=RACE):
    return ranked_strategies(stat_tuple(stats) if isinstance(stats, dict) else stats)[0]


def expected_groups(entrants, course, rules=RACE):
    ordered = sorted(entrants, key=lambda e: (expected_time(e, course, rules), str(e["id"])))
    size = rules.group_size
    groups = [ordered[i:i + size] for i in range(0, len(ordered), size)]
    if len(groups) > 1 and len(groups[-1]) < rules.minimum_group_size:
        left = groups.pop()
        # Put the leftovers in the closest preceding groups first.
        for i, entrant in enumerate(left):
            groups[-1 - i % len(groups)].append(entrant)
    return groups


PRACTICE_NAMES = (
    "새벽바람", "달빛토끼", "골목제비", "푸른솔", "은빛발걸음", "가을구름",
    "여울물결", "산들바람", "햇살나무", "별빛언덕", "노을참새", "아침이슬",
    "풀잎걸음", "구름발", "냇물달이", "솔방울발", "잔디새", "모래발자국",
    "보리구름", "한낮바람", "개울돌이", "조약돌발", "들꽃길", "오솔달",
    "달맞이새", "산모퉁이", "바람씨앗", "빗방울발",
)


def practice_shapes(rng):
    deck = [-1, 2, 3, 0, 4]
    for i in range(len(deck) - 1, 0, -1):
        j = int(next(rng) * (i + 1))
        deck[i], deck[j] = deck[j], deck[i]
    return deck


def fit_practice_stats(stats, course, target, minimum, rules):
    low, high = -112, 112
    closest, error = None, float("inf")
    for _ in range(20):
        shift = (low + high) / 2
        candidate = stat_dict(clamp(x + shift, minimum, GROWTH.max_stat) for x in stats)
        difference = expected_time(dict(stats=candidate), course, rules) - target
        if abs(difference) < error:
            error, closest = abs(difference), candidate
        if difference > 0:
            low = shift
        else:
            high = shift
    return closest


def make_opponents(player, course, seed, *, count=7, rules=RACE):
    base = stat_tuple(player["stats"])
    average = sum(base) / len(base)
    minimum = min(GROWTH.base_stat, *base)
    reference = expected_time(dict(stats=player["stats"]), course, rules)
    name = player.get("name", str(player["id"]))
    names = [item for item in PRACTICE_NAMES if name not in (item, "연습 " + item)]
    shape_rng = mulberry32(fnv1a32(f"{seed}|opponent-shapes"))
    shapes = practice_shapes(shape_rng) + practice_shapes(shape_rng)
    assigned = dict.fromkeys(STRATEGIES, 0)
    number = 1
    opponents = []
    for focus in shapes[:count]:
        if f"bot-{number}" == player["id"]:
            number += 1
        entrant_id = f"bot-{number}"
        number += 1
        rng = mulberry32(fnv1a32(f"{seed}|opponent|{entrant_id}"))
        opponent_name = "연습 " + names.pop(int(next(rng) * len(names)))
        boost_min, boost_max = rules.practice_boost
        boost = boost_min + (boost_max - boost_min) * next(rng)
        shaped = [average + (0 if focus == -1 else boost if i == focus else -boost / 4) for i in range(5)]
        power = next(rng)
        gear = [dict(slot="shoes", bonus=dict(tempo=power, endurance=power))]
        lower, upper = rules.practice_time_range
        target = reference * (lower + (upper - lower) * next(rng))
        stats = fit_practice_stats(shaped, course, target, minimum, rules)
        strategy = next(plan for plan in ranked_strategies(stat_tuple(stats))
                        if assigned[plan] < rules.practice_strategy_limit)
        assigned[strategy] += 1
        opponents.append(dict(id=entrant_id, name=opponent_name, stats=stats, gear=gear,
                              strategy=strategy, condition=50, isMe=False))
    return opponents


def practice_opponents(player, course, rng, *, count=7, rules=RACE):
    return make_opponents(player, course, rng.getrandbits(53), count=count, rules=rules)
