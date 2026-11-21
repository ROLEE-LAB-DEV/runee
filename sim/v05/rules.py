"""A3 growth simulation. Record intake and weekly/body settlement are adapted from v04."""

from array import array
from bisect import bisect_left
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from math import asin, ceil, cos, floor, isfinite, radians, sin, sqrt
from statistics import median

STATS = ("cardio", "tempo", "endurance", "sprint", "legs")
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
    common_share: float = .20
    speed_share: float = .60
    phase_share: float = .20
    phase_edges: tuple = (.3, .8)
    phases: tuple = (
        (.60, .20, 0, 0, .20), (.20, .60, .20, 0, 0),
        (0, .10, .70, 0, .20), (0, 0, .20, .50, .30),
    )
    typical_start: float = 30
    typical_bounds: tuple = (20, 60)
    warmup_minutes: float = 6
    warmup_floor: float = .60
    daily_width: float = .75
    daily_power: float = 1.5
    daily_floor: float = .10
    overflow_minutes: tuple = (15, 6)
    walking_speed: float = 1.4
    spike_speed: float = 6.0
    spike_pace_ratio: float = 1.5
    k: float = 1.05
    cap_total: float = 190
    cap_stat: float = 57.9
    notice_soft_ratio: float = 1.5
    notice_time_ratio: float = 2
    notice_time_min: float = 60
    notice_distance_ratio: float = 1.3
    notice_z5_minutes: float = 15
    notice_week_count: int = 4
    notice_week_ratio: float = 1.5
    notice_week_min: float = 300
    notice_day_ratio: float = 3
    weekly_tiers: tuple = ((300, 1), (540, .35))
    ramp_ratio: float = 1.3
    ramp_factor: float = .3
    ramp_floor: float = 200
    first_week_base: float = 400
    active_week_count: int = 4
    starting_distance_m: float = 5000  # Retained for comparison with older calibration results.
    hard_minutes: float = 10
    hard_factor: float = .5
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


def route_edges(route, duration):
    """Keep the time of a GPS jump, and discard its distance."""
    if not route or len(route) < 2:
        return ()
    points = [(p.get("lat"), p.get("lon"), p.get("t")) for p in route]
    if any(not all(isinstance(v, (int, float)) and isfinite(v) for v in p)
           or abs(p[0]) > 90 or abs(p[1]) > 180 or not 0 <= p[2] <= duration for p in points):
        return ()
    if points[-1][2] <= points[0][2] or any(b[2] < a[2] for a, b in zip(points, points[1:])):
        return ()
    edges = [(0.0, points[0][2])]
    for (lat1, lon1, t1), (lat2, lon2, t2) in zip(points, points[1:]):
        arc = sin(radians(lat2 - lat1) / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lon2 - lon1) / 2) ** 2
        metres = 12_742_000 * asin(sqrt(clamp(arc, 0, 1)))
        interval = t2 - t1
        edges.append((0.0 if metres > 10 * interval else metres, interval))
    edges.append((0.0, duration - points[-1][2]))
    return tuple(edges)


def route_segments(edges):
    distance = seconds = 0.0
    segments = []
    for metres, interval in edges:
        while distance + metres >= 1000:
            used_m = 1000 - distance
            used_s = interval * (used_m / metres)
            segments.append((1000.0, seconds + used_s))
            distance = seconds = 0.0
            metres -= used_m
            interval -= used_s
        distance += metres
        seconds += interval
    if seconds > 0:
        segments.append((distance, seconds))
    return segments


def record_from_app(raw):
    start = kst(raw["startedAt"])
    seconds = float(raw["durationSec"])
    if not isfinite(seconds):
        raise ValueError("run duration must be finite")
    seconds = max(0.0, seconds)
    distance = nonnegative(raw["distanceM"])
    zones = raw.get("zones")
    if zones is not None:
        if isinstance(zones, dict):
            zones = [zones.get(f"z{i}", 0) for i in range(1, 6)]
        if len(zones) != 5:
            raise ValueError("zones must contain five durations in minutes")
        zones = tuple(nonnegative(z) for z in zones)
        total = sum(zones)
        if total == 0:
            zones = None
        elif total > seconds / 60:
            scale = (seconds / 60) / total
            zones = tuple(minutes * scale for minutes in zones)
    segments = route_edges(raw.get("route"), seconds)
    if segments:
        distance = sum(metres for metres, _ in segments)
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


def warmup(minute, rules=GROWTH):
    return rules.warmup_floor + (1 - rules.warmup_floor) * min(1, minute / rules.warmup_minutes)


def daily_factor(elapsed, typical, rules=GROWTH):
    if elapsed <= typical:
        return 1.0
    excess = (elapsed - typical) / (rules.daily_width * typical)
    return max(rules.daily_floor, 1 / (1 + excess ** rules.daily_power))


def overflow(zone, prior_minutes, rules=GROWTH):
    if zone < 3:
        return 1.0
    limit = rules.overflow_minutes[zone - 3]
    return 1 / (1 + max(0, prior_minutes - limit) / limit)


def classify_parts(parts, speed_limit, rules):
    """Pick whole records that can advance the running phase."""
    details = []
    for part in parts:
        speed = part.distance / part.seconds
        splits = route_segments(part.segments) if part.segments and speed <= speed_limit else []
        run_s = (sum(sec for m, sec in splits if rules.walking_speed <= m / sec <= speed_limit)
                 if splits else part.seconds if rules.walking_speed <= speed <= speed_limit else 0)
        usable = rules.walking_speed <= speed <= speed_limit or run_s > 0
        details.append((part, speed, splits if usable else [], run_s, usable))
    return details


def measured_slots(zones, block_minutes, fractions):
    targets = (*zones, max(0, block_minutes - sum(zones)))
    seen = [0.0] * 6
    for i, left in enumerate(fractions):
        while left > 1e-9:
            bucket = -1
            largest = -float("inf")
            for z, target in enumerate(targets):
                if target - seen[z] > 1e-9:
                    shortfall = target * (i + 1) / len(fractions) - seen[z]
                    if shortfall > largest:
                        bucket, largest = z, shortfall
            if bucket < 0:
                break
            take = min(left, targets[bucket] - seen[bucket])
            seen[bucket] += take
            left -= take
            yield i, None if bucket == 5 else bucket, take
        if left:
            yield i, None, left


def minute_profile(details, baseline, allow_hard, speed_limit, rules, pace_known=True):
    """Mix heart-rate minutes and fill the missing time from pace."""
    untimed = [p for p, _, splits, _, usable in details if usable and not splits]
    average = sum(p.distance for p in untimed) / sum(p.seconds for p in untimed) if untimed else 0
    boundaries = {0.0}
    speed_ends, speeds, eligible, advances = [], [], [], []
    measured_ends, measurements = [], []
    elapsed = 0.0
    for part, _, _, _, usable in details:
        if not usable:
            boundaries.add(elapsed)
        elapsed += part.seconds
        if not usable:
            boundaries.add(elapsed)
        zones = part.zones if usable else None
        if measurements and (measurements[-1] is None) == (zones is None):
            if zones is not None:
                measurements[-1] = tuple(a + b for a, b in zip(measurements[-1], zones))
            measured_ends[-1] = elapsed
        else:
            measured_ends.append(elapsed)
            measurements.append(zones)
    elapsed = 0.0
    index = 0
    while index < len(details):
        part, speed, splits, _, usable = details[index]
        index += 1
        if not splits:
            elapsed += part.seconds
            speed_ends.append(elapsed)
            speeds.append(average if usable else speed)
            eligible.append(usable)
            advances.append(usable)
            continue
        end = elapsed + part.seconds
        if index < len(details) and details[index][2]:
            edges = list(part.segments)
            while index < len(details) and details[index][2]:
                other = details[index][0]
                edges.extend(other.segments)
                end += other.seconds
                index += 1
            splits = route_segments(edges)
        for j, (metres, sec) in enumerate(splits):
            elapsed += sec
            pace = metres / sec
            speed_ends.append(end if j == len(splits) - 1 else elapsed)
            speeds.append(pace)
            eligible.append(rules.walking_speed <= pace <= speed_limit)
            advances.append(True)
        elapsed = end
    running_seconds = sum(end - start for start, end, runs in zip(
        [0.0, *speed_ends], speed_ends, eligible) if runs)
    times = sorted(boundaries.union(measured_ends))

    def minutes():
        if not running_seconds:
            return
        boundary = 0
        block_start = 0.0
        hard_left = notice_left = rules.estimated_hard_max
        for end, zones in zip(measured_ends, measurements):
            midpoints, fractions = [], []
            while times[boundary] < end:
                left, right = times[boundary:boundary + 2]
                boundary += 1
                while left < right:
                    stop = min(left + 60, right)
                    midpoints.append((left + stop) / 2)
                    fractions.append((stop - left) / 60)
                    left += 60
            measured = (measured_slots(zones, (end - block_start) / 60, fractions) if zones
                        else ((i, None, fraction) for i, fraction in enumerate(fractions)))
            last_slot = -1
            for i, zone, fraction in measured:
                if i != last_slot:
                    split = min(len(speeds) - 1, bisect_left(speed_ends, midpoints[i]))
                    last_slot = i
                    running = eligible[split]
                    pace_zone = sum(speeds[split] / baseline >= edge for edge in rules.pace_thresholds) if running else 0
                    if running and not pace_known:
                        pace_zone = max(pace_zone, 1)  # own pace unknown yet: slower than the starting pace still counts as normal
                    if not allow_hard:
                        pace_zone = min(pace_zone, 2)
                    pace_fast = min(notice_left, fractions[i]) / fractions[i] if pace_zone == 4 else 0
                    if pace_zone >= 3:
                        notice_left = max(0, notice_left - fractions[i])
                # load zone: what everyone shares (time and distance) decides the total.
                # zone: heart rate, when present, only decides how the total is split (A4 decision 7).
                if pace_zone >= 3:
                    take = min(hard_left, fraction)
                    hard_left -= take
                    paced = [(pace_zone, take)] if take else []
                    if fraction > take:
                        paced.append((2, fraction - take))
                else:
                    paced = [(pace_zone, fraction)]
                for load_zone, part in paced:
                    yield (load_zone if zone is None else zone), load_zone, part, running, advances[split], part * pace_fast
            block_start = end

    return running_seconds / 60, minutes()


def allocation(rules):
    return [[tuple(rules.common_share / len(STATS) + rules.speed_share * s + rules.phase_share * p
                   for s, p in zip(speed, phase)) for phase in rules.phases] for speed in rules.splits]


def prepare_daily(by_day, first, last, rules):
    """Integrate uncapped experience once, in units before k and the weekly rules."""
    speed_history, distance_history = deque(), deque()
    running_days = deque(maxlen=10)
    shares = allocation(rules)
    days = []
    previous_hard = 0.0
    ran_before = False  # 이전 날짜에 달린 기록이 있었는지(첫 기록 알림 판정)
    for offset in range((last - first).days + 1):
        date = first + offset * DAY
        cutoff = date - rules.history_days * DAY
        while distance_history and distance_history[0][0] < cutoff:
            distance_history.popleft()
        while running_days and running_days[0][0] < cutoff:
            running_days.popleft()
        longest = max((distance for _, distance in distance_history), default=0)
        usual_known = len(running_days) >= 3
        median_minutes = median(m for _, m in running_days) if usual_known else rules.typical_start
        typical = clamp(median_minutes, *rules.typical_bounds)
        notice_typical = max(rules.typical_bounds[0], median_minutes)
        elapsed = hard = distance = raw = running_today = 0.0
        daily_zones = [0.0] * len(STATS)
        records = []
        for parts in by_day.get(date, ()):
            start = parts[0].start
            cutoff = start - rules.history_days * DAY
            long_cutoff = start - rules.pace_long_days * DAY
            while speed_history and speed_history[0][0] < long_cutoff:
                speed_history.popleft()
            recent = [speed for when, speed in speed_history if when >= cutoff][-rules.pace_history_count:]
            baseline = median(recent) if len(recent) >= rules.pace_min_count else rules.starting_pace
            count = len(recent)
            pace_known = count >= rules.pace_min_count
            if speed_history:
                long_pace = median(s for _, s in speed_history) * rules.pace_long_factor
                if long_pace > baseline:
                    baseline, count = long_pace, len(speed_history)
                    pace_known = True
            allow_hard = count >= rules.pace_hard_min_count
            speed_limit = min(rules.spike_speed, baseline * rules.spike_pace_ratio) if allow_hard else rules.spike_speed
            details = classify_parts(parts, speed_limit, rules)
            valid = [(p, speed, run_s) for p, speed, _, run_s, usable in details if usable]
            for part, speed, run_s in valid:
                if part.seconds >= 600 and run_s > 0:
                    speed_history.append((part.start, speed))

            minutes = sum(p.seconds for p in parts) / 60
            last_speed = details[-1][1]
            metres = sum(p.distance for p, _, _ in valid)
            climb = sum(p.climb for p, _, _ in valid) / ceil(minutes) / rules.climb_metres_per_point
            zone_totals = [0.0] * len(STATS)
            xp = [0.0] * len(STATS)
            chunks = array("d")
            load = sweat = hill = easy = credit_time = run_raw = running = predicted_z5 = 0.0
            position = run_position = 0.0
            front, back = rules.phase_edges
            run_minutes, minute_rows = minute_profile(details, baseline, allow_hard, speed_limit, rules, pace_known)
            for zone, load_zone, fraction, is_running, advances, pace_fast in minute_rows:
                minute = floor(run_position + 1e-9)
                day_position = elapsed + position
                position += fraction
                if advances:
                    run_position += fraction
                if not is_running:
                    continue
                decay = daily_factor(day_position, typical, rules)
                running += fraction
                rate = rules.zone_weights[load_zone]
                weight = fraction * warmup(minute, rules) * decay * overflow(load_zone, daily_zones[load_zone], rules)
                if load_zone >= 3:
                    if previous_hard > rules.hard_minutes:
                        full = clamp(rules.hard_minutes - hard, 0, fraction)
                        weight *= (full + (fraction - full) * rules.hard_factor) / fraction
                    hard += fraction
                predicted_z5 += pace_fast
                zone_totals[zone] += fraction
                daily_zones[load_zone] += fraction
                run_raw += rate * fraction
                minute_load = weight * rate
                minute_sweat = minute_load * clamp(1.5 * typical - day_position, 0, fraction) / fraction
                minute_hill = climb * decay * fraction
                load += minute_load
                sweat += minute_sweat
                credit_time += weight
                is_easy = load_zone < 2
                if is_easy:
                    easy += weight
                phase_pos = minute / typical
                phase = 0 if phase_pos < front else 1 if phase_pos < back else 3 if zone >= 3 else 2
                for index, share in enumerate(shares[zone][phase]):
                    xp[index] += minute_load * share
                hill += minute_hill
                chunks.extend((zone * 4 + phase, minute_load, weight, minute_sweat, minute_hill, is_easy))
            elapsed += minutes
            first_record = not ran_before and not running_today and bool(running)
            welcome_back = ran_before and not longest and not running_today and bool(running)
            running_today += run_minutes
            if running:
                distance += metres
            raw += run_raw
            records.append(dict(ids=[p.ids[0] for p in parts], startedAt=start.isoformat(),
                                zones=zone_totals, acceptedDistanceM=metres if running else 0,
                                xp=xp, hill=hill, chunks=chunks, dailyLoad=load, sweatLoad=sweat,
                                easyMinutes=easy, creditedMinutes=credit_time, minutes=minutes,
                                elapsed=elapsed, typicalMinutes=typical, usualKnown=usual_known,
                                noticeTypicalMinutes=notice_typical, firstRecord=first_record, welcomeBack=welcome_back,
                                distanceSoFar=distance, estimatedZ5Minutes=predicted_z5, rawSoFar=raw,
                                recordCheck=(last_speed, speed_limit, baseline) if last_speed > speed_limit else None))
        if running_today >= 10 - 1e-9:
            running_days.append((date, running_today))
        if distance:
            distance_history.append((date, distance))
        if raw > 0 or distance > 0:
            ran_before = True
        days.append(dict(date=date, runs=records, rawLoad=raw, distanceM=distance,
                         hardMinutes=hard, minutes=elapsed, longestDistanceM=longest))
        previous_hard = hard
    return days


def cap_minute(totals, offered, rules, total_so_far):
    kept = [min(amount, max(0, rules.cap_stat - previous)) for previous, amount in zip(totals, offered)]
    amount = sum(kept)
    available = max(0, rules.cap_total - total_so_far)
    if amount > available:
        kept = [v * available / amount for v in kept]
    return kept, min(amount, available)


def cap_mark(totals, total, rules):
    if total >= rules.cap_total - 1e-9:
        return rules.cap_total, None
    return next(((rules.cap_stat, key) for key, v in zip(STATS, totals) if v >= rules.cap_stat - 1e-9), None)


STAT_LABELS = dict(zip(STATS, ("심폐력", "지속력", "지구력", "스퍼트", "각력")))


def one_decimal(value):
    # Match Number.toFixed(1), including exact halfway values such as 8.25.
    return format(Decimal.from_float(value).quantize(Decimal(".1"), rounding=ROUND_HALF_UP), "f")


def notice_list(record, longest, recent_raw, weekly_baseline, mark, rules):
    notices = []
    usual = record["typicalMinutes"]
    notice_usual = record["noticeTypicalMinutes"]
    known = record["usualKnown"]
    today = record["elapsed"]
    distance = record["distanceSoFar"]
    z5 = record["estimatedZ5Minutes"]
    level2 = "오늘은 무리하지 마세요."
    level3 = "몸 상태를 살피며 쉬어 가도 괜찮아요."

    def add(level, code, key, text, **values):
        notices.append(dict(level=level, code=code, key=key, text=text, values=values))

    if record["recordCheck"] is not None:
        speed, threshold, baseline = record["recordCheck"]
        add(1, "check-record", "check-record", "기록을 확인해 주세요. 속도가 너무 빠르게 잡혀 성장에 넣지 않았어요.",
            speedMps=speed, limitMps=threshold, usualSpeedMps=baseline)
        return notices
    ratio = today / notice_usual
    times = dict(usualMinutes=notice_usual, todayMinutes=today, ratio=ratio)
    if record["firstRecord"]:
        add(1, "first-record", "first-record", "첫 기록을 저장했어요. 오늘 캐릭터 성장에 반영했어요.")
    if record.get("welcomeBack"):
        add(1, "welcome-back", "welcome-back", "오랜만의 달리기를 기록했어요. 오늘 캐릭터 성장에 반영했어요.")
    if today > usual * rules.notice_soft_ratio:
        add(1, "daily_time_soft", "growth-enough", "오늘 성장은 충분히 쌓였어요. 이 뒤로는 조금씩만 더해져요.", **times)
    if mark:
        limit, stat = mark
        if stat:
            add(1, "stat-cap", "stat-cap", f"오늘 {STAT_LABELS[stat]}에 더할 몫이 찼어요", xp=limit, cap=limit, stat=stat)
        else:
            add(1, "day-cap", "day-cap", "오늘 자랄 만큼 자랐어요", xp=limit, cap=limit)
    if known and today >= max(notice_usual * rules.notice_time_ratio, rules.notice_time_min):
        add(2, "time_spike", "over-usual",
            f"평소보다 많이 달렸어요(평소 {floor(notice_usual + .5)}분 → 오늘 {floor(today + .5)}분). {level2}", **times)
    if longest > 0 and distance >= longest * rules.notice_distance_ratio:
        add(2, "distance_spike", "distance-over",
            f"평소보다 길게 달렸어요(최근 가장 길게 달린 날 {one_decimal(longest / 1000)} km → 오늘 {one_decimal(distance / 1000)} km). {level2}",
            longestDistanceM=longest, todayDistanceM=distance, ratio=distance / longest)
    if z5 >= rules.notice_z5_minutes:
        add(2, "estimated_z5", "fast-for-long", f"평소보다 빠르게 오래 달렸어요. {level2}", fastMinutes=z5)
    if weekly_baseline and recent_raw >= max(rules.notice_week_min, weekly_baseline * rules.notice_week_ratio):
        week_ratio = recent_raw / weekly_baseline
        add(3, "weekly_load_spike", "week-over",
            f"최근 일주일 동안 평소 주간 부하의 {one_decimal(week_ratio)}배를 달렸어요. 이번 주 성장에는 주간 한도가 적용돼요. {level3}",
            usualWeeklyLoad=weekly_baseline, recentLoad=recent_raw, ratio=week_ratio)
    if known and today >= notice_usual * rules.notice_day_ratio:
        add(3, "daily_time_spike", "day-over",
            f"오늘은 평소 시간의 {one_decimal(ratio)}배를 달렸어요. 이 뒤로는 성장이 조금씩만 더해져요. {level3}", **times)
    return sorted(notices, key=lambda notice: -notice["level"])


def settle_daily(prepared, rules):
    """Apply the remaining daily XP room in chronological order."""
    days = []
    prior_weeks = deque(maxlen=rules.notice_week_count)
    prior_raw = deque(maxlen=6)
    week_raw = 0.0
    shares = [s for zone in allocation(rules) for s in zone]
    for info in prepared:
        date = info["date"]
        typical_week = sum(prior_weeks) / len(prior_weeks) if len(prior_weeks) == rules.notice_week_count else None
        totals = [0.0] * len(STATS)
        uncapped = [0.0] * len(STATS)
        total = hill_so_far = 0.0
        records = []
        for run in info["runs"]:
            record = dict(run)
            chunks = record.pop("chunks")
            hill_before = hill_so_far
            xp = [x * rules.k for x in run["xp"]]
            hill = min(run["hill"] * rules.k, max(0, rules.climb_max - hill_so_far))
            xp[-1] += hill
            uncapped = [a + b for a, b in zip(uncapped, xp)]
            combined = [a + b for a, b in zip(totals, xp)]
            if sum(combined) <= rules.cap_total and max(combined) <= rules.cap_stat:
                totals = combined
                total = sum(totals)
                hill_so_far += hill
            elif total >= rules.cap_total:
                hill_so_far += hill
                xp = [0.0] * len(STATS)
                for key in ("dailyLoad", "sweatLoad", "easyMinutes", "creditedMinutes"):
                    record[key] = 0.0
            else:
                xp = [0.0] * len(STATS)
                load = sweat = minutes = easy = 0.0
                chunk = iter(chunks)
                for row, minute_load, time, minute_sweat, minute_hill, is_easy in zip(chunk, chunk, chunk, chunk, chunk, chunk):
                    hill = min(minute_hill * rules.k, max(0, rules.climb_max - hill_so_far))
                    hill_so_far += hill
                    offered = [rules.k * minute_load * s for s in shares[int(row)]]
                    offered[-1] += hill
                    kept, credited_xp = cap_minute(totals, offered, rules, total)
                    total += credited_xp
                    for stat, amount in enumerate(kept):
                        totals[stat] += amount
                        xp[stat] += amount
                    retained = min(1, credited_xp / (rules.k * minute_load + hill))
                    load += minute_load * retained
                    sweat += minute_sweat * retained
                    minutes += time * retained
                    if is_easy:
                        easy += time * retained
                    if total >= rules.cap_total:
                        hill_so_far = min(rules.climb_max, hill_before + run["hill"] * rules.k)
                        break
                record.update(dailyLoad=load, sweatLoad=sweat, easyMinutes=easy, creditedMinutes=minutes)
            record["notices"] = notice_list(record, info["longestDistanceM"],
                                            sum(prior_raw) + record["rawSoFar"], typical_week,
                                            cap_mark(totals, total, rules), rules)
            del record["recordCheck"]
            record["xp"] = xp
            records.append(record)
        days.append(dict(info, runs=records, dailyLoad=sum(r["dailyLoad"] for r in records),
                         sweatLoad=sum(r["sweatLoad"] for r in records), uncappedXp=stat_dict(uncapped),
                         dailyXp=stat_dict(totals), capHit=bool(cap_mark(totals, total, rules))))
        prior_raw.append(info["rawLoad"])
        week_raw += info["rawLoad"]
        if date.weekday() == 6:
            prior_weeks.append(week_raw)
            week_raw = 0.0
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
    """Return body and ISO-date daily records. Input zones are minutes."""
    clock = kst(now)
    prepared = prepare(runs, clock, rules)
    return settle(prepared, clock, rules, rest_mode_days)


def prepare(runs, clock, rules=GROWTH):
    last = (clock - timedelta(microseconds=1)).date()
    by_day = runs_by_day(runs, clock, rules)
    return prepare_daily(by_day, min(by_day), last, rules) if by_day else []


def settle(prepared, clock, rules=GROWTH, rest_mode_days=()):
    condition = rules.condition_start
    xp = [0.0] * 5
    ema = [0.0] * 5
    if not prepared:
        return dict(body=body_values(xp, ema, condition, rules), days=[], sweatTotal=0)
    days = settle_daily(prepared, rules)
    rest_mode = {day.isoformat() if hasattr(day, "isoformat") else day for day in rest_mode_days}
    active_weeks = deque(maxlen=rules.active_week_count)
    run_days = deque()
    acute = chronic = 0.0
    prior_run = return_end = None
    pre_rest = list(ema)
    a = 1 / rules.training_days
    acute_days, chronic_days, rest_days = rules.condition_days
    prior_sweat_load = 0.0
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
        weekly_easy = weekly_minutes = running_d = running_sweat = 0.0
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
                running_sweat += record["sweatLoad"]
                prefix_fraction = credited(0, running_d, rules.weekly_tiers, ramp, rules.ramp_factor) / running_d if running_d else 0
                total_load = prior_sweat_load + prefix_fraction * running_sweat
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
        prior_sweat_load += f * running_sweat
        pos += len(week)
    return dict(body=days[-1]["body"], days=days, sweatTotal=floor(rules.drops_per_load * prior_sweat_load + .5))

