"""runee 6-3 growth rules. Python standard library only; units: minutes/km/XP.

The 42-day EWMA is latent load, not cumulative experience. The displayed B
retains gains during short rests; training days use the saturation target,
while explicit detraining and the lifetime floor
override the EWMA target. See the generated report for this necessary choice.
"""
from dataclasses import dataclass, field
import math
import random

STATS = ('심폐력', '지속속도', '지구력', '스퍼트', '각력', '효율', '회복력')
WEIGHTS = (1, 2, 3, 4, 5)
SHARES = ((0, 0, .3, 0, 0, .2, .5), (.15, .15, .5, 0, 0, .2, 0),
          (.2, .5, .2, 0, 0, .1, 0), (.5, .2, 0, .15, 0, .15, 0),
          (.1, 0, 0, .5, .3, .1, 0))
RATES = (.02, .02, .02, .01, .01, .005, 0)
ALPHA = 1 - math.exp(-1 / 42)


def zone(ratio, cadence=170):
    if cadence < 140 and ratio < .6:
        return 0
    return 1 + sum(ratio >= edge for edge in (.75, .88, .97)) + (ratio > 1.05)


def daily_cap(load):
    return min(load, 150) + .5 * min(max(load - 150, 0), 150) + .1 * max(load - 300, 0)


@dataclass
class Session:
    # Ordered (zone, minutes) segments; Z1..Z5, 0 means walking.
    segments: tuple
    distance: float
    ascent: float = 0
    descent: float = 0
    cadence_minutes: float = 0

    @property
    def minutes(self):
        return sum(t for z, t in self.segments)

    @property
    def load(self):
        return sum(WEIGHTS[z - 1] * t for z, t in self.segments if z)

    @property
    def hard(self):
        return sum(t for z, t in self.segments if z >= 4) > 10


def session_xp(session, distance_factor=1, weekly_factor=1, consecutive=False,
               rest_buff=False):
    xp = [0.] * 7
    elapsed = 0.
    for z, minutes in session.segments:
        if not z:
            elapsed += minutes
            continue
        late = max(0, elapsed + minutes - max(60, elapsed))
        load = minutes * WEIGHTS[z - 1]
        redirect = late * WEIGHTS[z - 1] * .5
        factor = .5 if consecutive and z >= 4 else 1
        for j, share in enumerate(SHARES[z - 1]):
            xp[j] += (load - redirect) * share * factor
        xp[2] += redirect * factor
        elapsed += minutes
    z5 = sum(t for z, t in session.segments if z == 5)
    z4 = sum(t for z, t in session.segments if z == 4)
    # Thigh + calf proxies from section 5, kept as one leg stat.
    hill = .8 * session.ascent + .3 * session.descent
    xp[4] += hill + (2.5 * z5 + z4) * (.5 if consecutive else 1) + .2 * session.cadence_minutes
    factor = (daily_cap(session.load) / session.load if session.load else 0)
    factor *= distance_factor * weekly_factor * (1.1 if rest_buff else 1)
    return [v * factor for v in xp]


def reward_schedule(days):
    """One session per day. Weekly caps use preceding completed calendar weeks.

    Future easy-day eligibility is settled on Sunday and back-allocated to
    that week's XP. Initial four weeks use available history, first uncapped.
    Distance spike clips only reward, and still records the actual distance.
    """
    out = []
    history = []
    weekly = []
    last_run = -100
    previous_hard = False
    diagnostics = dict(spike=0, weekly=0, consecutive=0, capped=0, sessions=0)
    for start in range(0, len(days), 7):
        week = days[start:start + 7]
        total_minutes = sum(s.minutes for s in week if s)
        easy = sum(t for s in week if s for z, t in s.segments if z in (1, 2))
        bonus = 1.1 if total_minutes and easy / total_minutes >= .7 else 1
        threshold = 1.3 * sum(weekly[-4:]) / len(weekly[-4:]) if weekly else math.inf
        used = 0.
        for offset, s in enumerate(week):
            day = start + offset
            if s is None:
                out.append([0.] * 7)
                previous_hard = False
                continue
            diagnostics['sessions'] += 1
            maxima = [d for date, d in history if day - date <= 30]
            allowed = 1.1 * max(maxima) if maxima else s.distance
            df = min(1, allowed / s.distance) if s.distance else 1
            eligible = min(s.load, max(0, threshold - used))
            wf = (eligible + .3 * (s.load - eligible)) / s.load if s.load else 1
            consecutive = previous_hard and s.hard
            xp = session_xp(s, df, wf, consecutive, day - last_run >= 2)
            out.append([v * bonus for v in xp])
            diagnostics['spike'] += df < 1
            diagnostics['weekly'] += wf < 1
            diagnostics['consecutive'] += consecutive
            diagnostics['capped'] += s.load > 150
            used += s.load
            history.append((day, s.distance))
            last_run, previous_hard = day, s.hard
        weekly.append(used)
    return out, diagnostics


@dataclass
class Growth:
    k: float
    f: list = field(default_factory=list)
    b: list = field(default_factory=lambda: [10.] * 7)
    peak: list = field(default_factory=lambda: [10.] * 7)
    rest: int = 0

    def __post_init__(self):
        if not self.f:
            self.f = [self.k / 9] * 7

    def step(self, xp):
        active = any(xp)
        self.rest = 0 if active else self.rest + 1
        for j in range(7):
            self.f[j] += ALPHA * (xp[j] - self.f[j])
            target = 100 * self.f[j] / (self.f[j] + self.k)
            if j == 6:
                self.b[j] += (50 - self.b[j]) * .01
            if active:
                self.b[j] = max(self.b[j], target) if j == 6 else target
            elif self.rest > 7 and j != 6:
                self.b[j] *= (1 - RATES[j]) ** (1 / 7)
            self.b[j] = min(100, max(.7 * self.peak[j], self.b[j]))
            self.peak[j] = max(self.peak[j], self.b[j])
        return self.b[:]


def skill_a(vdot, age, female):
    coefficient = 1 + .003 * max(0, age - 30) + (.08 if female else 0)
    return min(100, max(0, (vdot * 1.15 + 10) * coefficient))


def make_days(level, rng, weeks=52, absences=True, break_span=None, steady=False):
    days = []
    for week in range(weeks):
        n = (3, 4, 6)[level] if steady else rng.choice(((2, 3), (3, 4), (5, 6))[level])
        run_days = sorted(rng.sample(range(7), n)) if not steady else ((0, 2, 5), (0, 2, 4, 6), (0, 1, 2, 3, 4, 6))[level]
        missing = absences and rng.random() < (.20, .15, .10)[level]
        skip = rng.choice(run_days) if missing else -1
        week_days = [None] * 7
        for index, weekday in enumerate(run_days):
            if weekday == skip or (break_span and break_span[0] <= week < break_span[1]):
                continue
            duration = (35, 50, 60)[level] if steady else rng.uniform(*((30, 40), (40, 60), (45, 75))[level])
            if level and index == n - 1:
                duration *= 1.3
            if level and index == 1:
                segments = ((2, duration - 23), (4, 18), (1, 5))
            elif level == 2 and index == 3:
                segments = ((2, duration - 16), (4, 12), (5, 4))
            else:
                segments = ((1, duration * .15), (2, duration * .85))
            cs = (150, 205, 250)[level]
            ratios = (0, .68, .82, .93, 1.02, 1.12)
            distance = sum(t * cs * ratios[z] for z, t in segments) / 1000
            # Low rolling terrain; meaningful hills only in advanced training.
            ascent = distance * (2, 4, 8)[level]
            week_days[weekday] = Session(segments, distance, ascent, ascent)
        days.extend(week_days)
    return days


def trajectory(xps, k):
    model = Growth(k)
    snapshots = [[10.] * 7]
    for day, xp in enumerate(xps):
        model.step(xp)
        if day % 7 == 6:
            snapshots.append(model.b[:])
    return snapshots
