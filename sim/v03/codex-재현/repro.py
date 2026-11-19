"""설계 문서 부록 A에 따른 성장과 캐릭터 경주 독립 재현."""

import json
import math
import random
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path


STAT_COUNT = 5
ENDURANCE = 2
LEG_STRENGTH = 4
ZONE_SHARES = (
    (0.10, 0.20, 0.60, 0.00, 0.10),
    (0.20, 0.25, 0.45, 0.00, 0.10),
    (0.25, 0.45, 0.20, 0.00, 0.10),
    (0.45, 0.25, 0.05, 0.15, 0.10),
    (0.20, 0.05, 0.00, 0.45, 0.30),
)
XP_MULTIPLIERS = (0.95, 0.85, 0.65, 2.2, 1.3)
DAY_TIERS = ((150, 1.0), (300, 0.5), (math.inf, 0.0))
WEEK_TIERS = ((300, 1.0), (540, 0.35), (math.inf, 0.0))
FITNESS_ALPHA = 1 / 42


def clamp(value, lower, upper):
    return min(upper, max(lower, value))


def tiered(start, amount, tiers, ramp_break=math.inf):
    """누적 부하의 경계마다 잘라 그 구간의 비율로 인정한다."""
    end = start + amount
    load = 0.0
    for upper, rate in tiers:
        if start < upper:
            stop = min(upper, end)
            regular = max(0.0, min(ramp_break, stop) - start)
            reduced = max(0.0, stop - max(start, ramp_break))
            load += regular * rate + reduced * (rate * 0.3)
            start = stop
        if start >= end:
            break
    return load


class Growth:
    def __init__(self, typical_long_km):
        self.x = [0.0] * STAT_COUNT
        self.wd = [0.0] * STAT_COUNT
        self.w_pre = self.wd.copy()
        self.condition = 50.0
        self.acute = 0.0
        self.chronic = 0.0
        self.distances = {-1: typical_long_km}
        self.hard_days = set()
        self.run_days = set()
        self.active_week_loads = []
        self.last_run = None
        self.return_until = -1

        self.day_raw = self.day_load = 0.0
        self.day_xp = [0.0] * STAT_COUNT
        self.session_day = None
        self.day_hard = self.day_dist = self.day_rewarded = self.day_base = 0.0
        self.week_load = self.week_min = self.week_easy = 0.0
        self.week_xp = [0.0] * STAT_COUNT
        self.week_run_days = set()

    def run(self, day, minutes, dist_km, elev_m):
        zone_loads = [minutes_in_zone * weight
                      for weight, minutes_in_zone in enumerate(minutes, 1)]
        total_min = sum(minutes)
        hard = sum(minutes[3:])
        self.day_raw += sum(zone_loads)

        if self.session_day != day:
            self.session_day = day
            self.day_hard = self.day_dist = self.day_rewarded = 0.0
            self.day_base = max(
                (distance for date, distance in self.distances.items()
                 if day - 30 <= date < day),
                default=5.0,
            )

        previous_hard = self.day_hard
        self.day_hard += hard
        if hard > 0 and day - 1 in self.hard_days and self.day_hard > 10:
            over = self.day_hard - max(previous_hard, 10)
            factor = 1 - over / hard * 0.5
            zone_loads[3] *= factor
            zone_loads[4] *= factor
        if self.day_hard > 10:
            self.hard_days.add(day)

        previous_rewarded = self.day_rewarded
        self.day_dist += dist_km
        self.day_rewarded = min(self.day_dist, self.day_base * 1.10)
        fraction = (self.day_rewarded - previous_rewarded) / dist_km if dist_km else 1.0
        self.distances[day] = self.day_rewarded
        self.distances = {date: distance for date, distance in self.distances.items()
                          if date >= day - 31}

        zone_total = sum(zone_loads)
        load_after_distance = zone_total * fraction
        load_after_day = tiered(self.day_load, load_after_distance, DAY_TIERS)
        self.day_load += load_after_distance
        recent = self.active_week_loads[-4:]
        ramp_base = max(200, sum(recent) / len(recent)) if recent else 400
        rewarded_load = tiered(self.week_load, load_after_day, WEEK_TIERS, ramp_base * 1.3)
        self.week_load += load_after_day

        xp = [0.0] * STAT_COUNT
        for zone_load, shares in zip(zone_loads, ZONE_SHARES):
            if zone_load > 0:
                share = zone_load / zone_total * rewarded_load
                for stat, stat_share in enumerate(shares):
                    xp[stat] += share * (0.25 / STAT_COUNT + 0.75 * stat_share)
        if total_min > 60:
            over = (total_min - 60) / total_min * 0.5
            for stat in range(STAT_COUNT):
                if stat != ENDURANCE:
                    transfer = xp[stat] * over
                    xp[stat] -= transfer
                    xp[ENDURANCE] += transfer
        if load_after_distance:
            xp[LEG_STRENGTH] += (
                min(elev_m / 10, 20) * fraction * (rewarded_load / load_after_distance)
            )

        mean_x = sum(self.x) / STAT_COUNT
        for stat, multiplier in enumerate(XP_MULTIPLIERS):
            if mean_x > 50 and self.x[stat] < 0.5 * mean_x:
                xp[stat] *= 1.5
            self.day_xp[stat] += xp[stat] * multiplier

        self.week_min += total_min
        self.week_easy += sum(minutes[:2])
        self.week_run_days.add(day)
        self.run_days.add(day)
        if self.last_run is not None and day - self.last_run >= 14:
            self.return_until = day + 28
        self.last_run = day

    def end_day(self, day, rest_mode):
        for stat, xp in enumerate(self.day_xp):
            self.x[stat] += xp
            self.week_xp[stat] += xp
        if not rest_mode:
            self._update_fitness(day)
        self._update_condition(day, rest_mode)
        self.day_xp = [0.0] * STAT_COUNT
        self.day_load = 0.0
        if day % 7 == 6:
            self._close_week()

    def _update_fitness(self, day):
        if any(self.day_xp):
            for stat, xp in enumerate(self.day_xp):
                previous = self.wd[stat]
                normal = previous + FITNESS_ALPHA * (xp - previous)
                if day <= self.return_until and previous < self.w_pre[stat] and xp > previous:
                    fast = previous + 3 * FITNESS_ALPHA * (xp - previous)
                    normal = max(normal, min(fast, self.w_pre[stat]))
                self.wd[stat] = normal
        else:
            if self.last_run == day - 1 and day > self.return_until:
                self.w_pre = self.wd.copy()
            self.wd = [value - FITNESS_ALPHA * value for value in self.wd]

    def _update_condition(self, day, rest_mode):
        self.acute += (self.day_raw - self.acute) / 7
        self.chronic += (self.day_raw - self.chronic) / 42
        self.day_raw = 0.0

        target = 50
        if not rest_mode and self.last_run is not None and day - self.last_run < 7:
            ratio = self.acute / max(self.chronic, 5)
            if 0.8 <= ratio <= 1.3:
                target += 8
            days_run_7 = sum(date in self.run_days for date in range(day - 6, day + 1))
            days_run_15 = sum(date in self.run_days for date in range(day - 14, day + 1))
            if days_run_7 < 7 and days_run_15 >= 2:
                target += 10
            if ratio > 1.5:
                target -= min(20, (ratio - 1.5) * 40)
        self.condition = clamp(self.condition + 0.2 * (target - self.condition), 30, 75)

    def _close_week(self):
        if self.week_run_days:
            if self.week_min > 0 and len(self.week_run_days) <= 6:
                easy_share = self.week_easy / self.week_min
                bonus = 0.10 * clamp((easy_share - 0.6) / 0.1, 0, 1)
                for stat, xp in enumerate(self.week_xp):
                    self.x[stat] += xp * bonus
            self.active_week_loads = (self.active_week_loads + [self.week_load])[-8:]
        self.week_load = self.week_min = self.week_easy = 0.0
        self.week_xp = [0.0] * STAT_COUNT
        self.week_run_days.clear()

    def snapshot(self):
        mastery = [13 * ((1 + xp / 100) ** 0.4 - 1) for xp in self.x]
        weekly_fitness = [daily * 7 for daily in self.wd]
        display = [min(100, 10 + m + 8 * w / (w + 40))
                   for m, w in zip(mastery, weekly_fitness)]
        mean_mastery = sum(mastery) / STAT_COUNT
        return {
            "X": self.x.copy(),
            "wd": self.wd.copy(),
            "C": self.condition,
            "display": display,
            "stage": 1 + sum(mean_mastery >= limit for limit in (4, 10, 20, 30)),
        }


def reproduce_growth(case):
    growth = Growth(case["typical_long_km"])
    sessions = defaultdict(list)
    for session in case["sessions"]:
        sessions[session["day"]].append(session)

    rest_days = set(case["rest_mode_days"])
    report_days = set(case["report_days"])
    results = {}
    for day in range(case["days"]):
        for session in sessions[day]:
            growth.run(**session)
        growth.end_day(day, day in rest_days)
        if day in report_days:
            results[str(day)] = growth.snapshot()
    return results


SEGMENTS = 100
BASE_TANK = 60 + 0.5 * 50
EXHAUSTED_PACE = 0.86
# 초반 페이스, 막판 첫 구간, 막판 가속 배수
PACE_PLANS = {"선행": (1.02, 90, 0.9), "균형": (1.0, 88, 1.0), "추입": (0.98, 80, 1.3)}


@dataclass
class Racer:
    tactic: str
    cruise: float
    tank: float
    efficiency: float
    relative_leg: float
    kick: float
    early: float
    late: float
    final: float
    blocked_until: float = 0.0


def prepare_racer(entry, rng):
    cardio, sustain, endurance, sprint, leg = entry["stats"]
    average = sum(entry["stats"]) / STAT_COUNT
    condition = entry.get("cond", 50)
    amplitude = 0.02 * clamp(1 - (condition - 50) * 0.01, 0.8, 1.2)
    wobble = rng.uniform(-amplitude, amplitude)
    return Racer(
        tactic=entry["strat"],
        cruise=(3.3 + 0.004 * sustain) * (1 + wobble),
        tank=60 + 0.5 * (50 + endurance - average),
        efficiency=clamp(1 - 0.004 * (cardio - average), 0.7, 1.3),
        relative_leg=leg - average,
        kick=0.04 + 0.07 * sprint / 100,
        early=0.7 * cardio + 0.3 * leg,
        late=endurance,
        final=0.7 * sprint + 0.3 * leg,
    )


def course_grade(course, fraction):
    if course == "언덕":
        if 0.3 <= fraction < 0.4:
            return 0.03
        if 0.4 <= fraction < 0.5:
            return -0.03
    if course == "막판언덕" and 0.8 <= fraction < 0.92:
        return 0.03
    return 0.0


def slope_factors(grade, relative_leg):
    if grade > 0:
        burden = max(0.5, 1 - 0.6 * relative_leg / 100)
        return 1 + 4.0 * grade * burden, 1 - 3.0 * grade * burden
    if grade < 0:
        burden = max(0, 0.5 - relative_leg / 100)
        return 1 + 3.0 * abs(grade) * burden, 1 + 1.5 * abs(grade)
    return 1.0, 1.0


def segment_pace(racer, segment, fraction, need, nearby_ahead, rng):
    early_pace, kick_start, kick_multiplier = PACE_PLANS[racer.tactic]
    if segment == kick_start and rng.random() < min(0.4, 0.08 * nearby_ahead):
        racer.blocked_until = fraction + (1 - kick_start / SEGMENTS) * 0.5
    if racer.tank <= 0:
        return EXHAUSTED_PACE

    if segment >= kick_start:
        if fraction < racer.blocked_until:
            kick_multiplier *= 0.5
        desired = 1 + racer.kick * kick_multiplier
        feasible = (racer.tank / need) ** (1 / 3)
        return min(desired, max(feasible, EXHAUSTED_PACE))

    pace = early_pace if fraction < 0.3 else 1.0
    if racer.tactic == "균형" and fraction >= 0.7 and racer.tank > need:
        pace = max(pace, min(1.02, (racer.tank / need) ** (1 / 3)))
    if racer.tank < need:
        pace = min(pace, max(EXHAUSTED_PACE, (racer.tank / need) ** (1 / 3)))
    return pace


def reproduce_race(case):
    rng = random.Random(case["seed"])
    entries = case["entrants"]
    racers = [prepare_racer(entry, rng) for entry in entries]
    times = [entry.get("delay", 0.0) for entry in entries]
    indices = range(len(racers))
    distance = case["dist_m"]
    step = distance / SEGMENTS
    cost = 0.92 * BASE_TANK / distance

    for segment in range(SEGMENTS):
        fraction = segment / SEGMENTS
        remaining = distance - segment * step
        grade = course_grade(case["course"], fraction)
        start_times = times.copy()
        order = sorted(indices, key=start_times.__getitem__)
        lead_time = start_times[order[0]]
        lead_runners = sum(racers[i].tactic == "선행" and start_times[i] - lead_time <= 1.0
                           for i in order)

        for rank, i in enumerate(order):
            racer = racers[i]
            time = start_times[i]
            drafting = segment > 0 and rank > 0 and time - start_times[order[rank - 1]] <= 1.0
            dueling = (segment > 0 and racer.tactic == "선행" and fraction < 0.5
                       and time - lead_time <= 1.0 and lead_runners >= 2)
            slope_cost, slope_speed = slope_factors(grade, racer.relative_leg)
            demand = racer.efficiency * (0.94 if drafting else 1) * (1.06 if dueling else 1)
            demand *= slope_cost
            nearby_ahead = 0
            if segment == PACE_PLANS[racer.tactic][1]:
                nearby_ahead = sum(time - start_times[other] <= 3.0 for other in order[:rank])
            pace = segment_pace(racer, segment, fraction, cost * demand * remaining,
                                nearby_ahead, rng)

            phase_speed = 1.0
            if fraction < 0.3:
                phase_speed += 0.375 * (racer.early - 50) / 100
            if fraction >= 0.5:
                phase_speed += 0.25 * (racer.late - 50) / 100
            if fraction >= 0.8:
                phase_speed += 0.625 * (racer.final - 50) / 100

            speed = racer.cruise * pace * slope_speed * phase_speed
            if racer.tank > 0:
                racer.tank -= cost * demand * pace ** 3 * step
            times[i] += step / speed

        if segment > 0:
            start_ranks = {i: rank for rank, i in enumerate(order)}
            for rank, i in enumerate(sorted(indices, key=times.__getitem__)):
                places_gained = start_ranks[i] - rank
                if places_gained > 0:
                    racers[i].tank -= 0.25 * places_gained

    return {entry["name"]: time for entry, time in zip(entries, times)}


def main():
    folder = Path(__file__).resolve().parent
    cases = json.loads((folder / "cases.json").read_text(encoding="utf-8"))
    results = {
        "growth": {case["id"]: reproduce_growth(case) for case in cases["growth"]},
        "races": {case["id"]: reproduce_race(case) for case in cases["races"]},
    }
    (folder / "out.json").write_text(
        json.dumps(results, ensure_ascii=False, allow_nan=False, indent=2) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
