"""runee v0.3 성장 엔진 (가상 모델, 게임 규칙).

능력치 = 10 + 숙련(M, 줄지 않음) + 단련(F, 최근 훈련 몫)
- 경험치(XP)는 "달린 시간 x 상대 강도(구간 가중치)"로만 만든다. 거리·절대 속도는 쓰지 않는다.
- 하루·주간 한도, 30일 최장 거리 110% 초과분 무보상, 급증 감액, 연속 고강도 감액.
- 숙련 M = a * ((1 + X/c)^p - 1)  (X: 그 능력치의 누적 XP)
- 단련 F = Fmax * w / (w + h)    (w: 그 능력치의 최근 주간 XP, 42일 지수평균)
"""
import math
from copy import deepcopy
from dataclasses import dataclass

STATS = ["심폐력", "지속력", "지구력", "스퍼트", "각력"]
NS = 5

# 구간 Z1~Z5 가중치(분당 부하)
ZW = [1, 2, 3, 4, 5]
# 구간 몫(75%)을 능력치에 나누는 표: 심폐, 지속, 지구, 스퍼트, 각력
ZONE_SPLIT = [
    [0.10, 0.20, 0.60, 0.00, 0.10],  # Z1 회복
    [0.20, 0.25, 0.45, 0.00, 0.10],  # Z2 쉬움
    [0.25, 0.45, 0.20, 0.00, 0.10],  # Z3 템포
    [0.45, 0.25, 0.05, 0.15, 0.10],  # Z4 인터벌
    [0.20, 0.05, 0.00, 0.45, 0.30],  # Z5 전력
]

RULES = dict(
    common_share=0.25,            # 모든 달리기에서 다섯 능력치에 고르게 가는 공통 몫
    daily_tiers=[(150, 1.0), (300, 0.5), (math.inf, 0.0)],   # 하루 부하 구간별 인정 비율
    weekly_tiers=[(300, 1.0), (540, 0.35), (math.inf, 0.0)],  # 주간(하루 한도 적용 뒤) 인정 비율
    ramp_ratio=1.3, ramp_factor=0.3, ramp_floor=200,     # 주간 급증: 최근 활동 4주 평균의 130% 초과분 30%
    spike_ratio=1.10, new_base_km=5.0,                   # 한 번 거리 > 30일 최장 x110% 초과분 0
    hard_min=10, hard_repeat_factor=0.5,                 # Z4+Z5 10분 넘는 날 이틀 연속 → 둘째 날 고강도 50%
    easy_bonus=0.10, easy_share=0.70,                    # 주간 쉬운 시간 70%+ 그리고 쉬는 날 1일+ → +10%
    long_min=60,                                          # 60분 넘는 시간의 XP 절반은 지구력으로
    hill_per_10m=1.0, hill_cap=20,                        # 오르막 10m당 각력 1, 한 번에 최대 20
    catchup_ratio=0.5, catchup_mult=1.5,                  # 누적 XP가 평균의 50% 미만인 능력치 XP x1.5
    alpha=1 / 42,                                         # 단련: 42일 지수평균(쉬는 날은 0을 넣음)
    return_gap=14, return_days=28, return_speed=3.0,      # 14일+ 쉬고 복귀 → 28일 동안 단련 회복 3배
)

# 능력치별 경험치 배율: 평균적인 러너의 다섯 능력치가 비슷한 높이로 자라게 맞춘 값
# (가상 러너 300명의 능력치별 누적 경험치 비율의 역수, 2026-11-18). 스퍼트·각력은 오를 기회가 적어 배율이 크다.
STAT_NORM = [0.95, 0.85, 0.65, 2.2, 1.3]

# 숙련·단련 곡선 상수 (run.py 의 맞춤 결과로 덮어쓴다)
CURVE = dict(a=13.0, c=100.0, p=0.40, Fmax=8.0, h=40.0)


def tiered(start, amount, tiers, extra_break=None, extra_factor=1.0):
    """누적 start 에서 amount 만큼 더할 때, 구간별 비율을 적용한 인정량."""
    if amount <= 0:
        return 0.0
    pts = [start, start + amount]
    for hi, _ in tiers:
        if start < hi < start + amount:
            pts.append(hi)
    if extra_break is not None and start < extra_break < start + amount:
        pts.append(extra_break)
    pts = sorted(set(pts))
    eff = 0.0
    for x0, x1 in zip(pts, pts[1:]):
        mid = (x0 + x1) / 2
        f = 1.0
        for hi, fac in tiers:
            if mid < hi:
                f = fac
                break
        if extra_break is not None and mid > extra_break:
            f *= extra_factor
        eff += (x1 - x0) * f
    return eff


@dataclass(frozen=True)
class RunSegment:
    """운동의 시간 조각. 구간별 분·거리·고도는 조각 안에 고르게 퍼졌다고 본다."""

    start_time: float | None
    minutes: tuple[float, ...]
    dist_km: float
    elev_m: float


@dataclass
class DayTotals:
    load: float = 0.0              # 하루 구간을 정하는 부하
    rewarded: float = 0.0          # 주간 규칙까지 거친 부하 (재료 계산의 기준)
    dist: float = 0.0
    minutes: float = 0.0
    hard: float = 0.0
    hill: float = 0.0
    hill_xp: float = 0.0


class GrowthState:
    def __init__(self, typical_long_km=5.0):
        self._initial_long_km = typical_long_km
        self._records = {}
        self._workout_ids = set()
        self._day_settings = []
        self._reset_growth()

    def _reset_growth(self):
        self.X = [0.0] * NS            # 누적 XP (숙련)
        self.wd = [0.0] * NS           # 일 평균 XP 지수평균 (단련)
        self.w_pre = [0.0] * NS        # 쉬기 직전 단련
        self.last_run = -999
        self.return_until = -1
        self.dist_hist = {-1: self._initial_long_km}
        self.hard_days = set()
        self.active_weeks = []
        self.rewarded_load_by_day = {}
        self.week_L = 0.0
        self.week_min = 0.0
        self.week_easy = 0.0
        self.week_days = set()
        self.week_xp = [0.0] * NS
        self.day_xp = [0.0] * NS
        self.C = 50.0
        self.acute = 0.0
        self.chronic = 0.0
        self.day_raw = 0.0
        self.run_days = []
        self.cnt = dict(sessions=0, daily_cut=0, weekly_cut=0, ramp_cut=0, spike_cut=0, hard_cut=0, easy_bonus=0)
        self.lost = dict(daily=0.0, weekly=0.0, spike=0.0, hard=0.0)

    def run(self, day, minutes, dist_km, elev_m, R=RULES, *, start_time=None, workout_id=None):
        """실제 운동 날짜와 시작 시각(숫자)을 받는다. 운동 ID는 계정 안에서 유일해야 한다.

        방 A의 옛 하루 한 건 입력은 시각과 ID를 생략할 수 있다.
        적용할 규칙 R은 end_day에 넘긴다.
        """
        segment = RunSegment(start_time, tuple(minutes), dist_km, elev_m)
        self.run_segments(day, [segment], workout_id=workout_id)

    def run_segments(self, day, segments, *, workout_id):
        """한 운동에 속한 시간순 조각을 같은 ID로 한꺼번에 받는다."""
        if workout_id is not None and workout_id in self._workout_ids:
            return
        if not isinstance(day, int) or day < 0:
            raise ValueError("day must be a non-negative integer")
        records = []
        for segment in segments:
            minutes = tuple(segment.minutes)
            if len(minutes) != len(ZW) or any(
                not math.isfinite(value) or value < 0
                for value in (*minutes, segment.dist_km, segment.elev_m)
            ):
                raise ValueError("expected five zone durations and non-negative finite distance and elevation")
            if segment.start_time is not None and not math.isfinite(segment.start_time):
                raise ValueError("start_time must be finite")
            if sum(minutes) > 0:
                records.append(RunSegment(segment.start_time, minutes, segment.dist_km, segment.elev_m))
        if not records:
            return
        self._records.setdefault(day, []).extend(records)
        if workout_id is not None:
            self._workout_ids.add(workout_id)
        if day < len(self._day_settings):
            # 뒤 날짜의 거리 기준, 주간 보너스, 단련도 달라질 수 있다.
            self._reset_growth()
            for settled_day, (rest_mode, rules) in enumerate(self._day_settings):
                self._finish_day(settled_day, rest_mode, rules)

    def _settle(self, day, R):
        records = self._records.get(day)
        if not records:
            return

        # 시작 시각이 같거나 없으면 내용으로 정렬해 수신 순서에 의존하지 않는다.
        records = sorted(records, key=lambda r: (r.start_time is None, r.start_time or 0, r.minutes, r.dist_km, r.elev_m))
        totals = DayTotals()
        cuts = set()
        previous = [dist for date, dist in self.dist_hist.items() if day - 30 <= date < day]
        distance_cap = max(previous, default=R["new_base_km"]) * R["spike_ratio"]
        daily_cap = max((limit for limit, factor in R["daily_tiers"] if factor > 0), default=0.0)
        recent = self.active_weeks[-4:]
        ramp_base = max(R["ramp_floor"], sum(recent) / len(recent)) if recent else R["ramp_floor"] * 2
        ramp_break = ramp_base * R["ramp_ratio"]
        hard_yesterday = day - 1 in self.hard_days

        for record in records:
            raw_by_zone = [m * weight for m, weight in zip(record.minutes, ZW)]
            raw_load = sum(raw_by_zone)
            if totals.load >= daily_cap:
                cuts.add("daily_cut")
                self.lost["daily"] += raw_load
                continue
            distance_fraction = 1.0
            if record.dist_km > 0:
                distance_fraction = min(1.0, max(0.0, distance_cap - totals.dist) / record.dist_km)
            if distance_fraction < 1 - 1e-9:
                cuts.add("spike_cut")
                self.lost["spike"] += raw_load * (1 - distance_fraction)

            hard_minutes = sum(record.minutes[3:])
            full = distance_fraction
            if hard_yesterday and hard_minutes > 0:
                full = min(full, max(0.0, R["hard_min"] - totals.hard) / hard_minutes)
            for fraction, hard_factor in ((full, 1.0), (distance_fraction - full, R["hard_repeat_factor"])):
                if fraction <= 0:
                    continue
                load_by_zone = raw_by_zone[:3] + [load * hard_factor for load in raw_by_zone[3:]]
                self._credit_piece(record, fraction, raw_load, load_by_zone, totals, cuts, daily_cap, ramp_break, R)

        self.cnt["sessions"] += 1
        for cut in cuts:
            self.cnt[cut] += 1
        if totals.minutes <= 0:
            return
        self.rewarded_load_by_day[day] = totals.rewarded
        self.dist_hist[day] = totals.dist
        self.dist_hist = {date: dist for date, dist in self.dist_hist.items() if date >= day - 31}
        if totals.hard > R["hard_min"] + 1e-9:
            self.hard_days.add(day)

        # 하루 60분 규칙에는 하루 한도까지의 시간만 넣는다.
        over = max(0.0, totals.minutes - R["long_min"]) / totals.minutes * 0.5
        for s in range(NS):
            if s != 2:
                moved = self.day_xp[s] * over
                self.day_xp[s] -= moved
                self.day_xp[2] += moved
        self.day_xp[4] += totals.hill_xp
        meanX = sum(self.X) / NS
        for s in range(NS):
            if meanX > 50 and self.X[s] < R["catchup_ratio"] * meanX:
                self.day_xp[s] *= R["catchup_mult"]
            self.day_xp[s] *= STAT_NORM[s]

        self.week_days.add(day)
        if day - self.last_run >= R["return_gap"] and self.last_run > -999:
            self.return_until = day + R["return_days"]
        self.last_run = day
        self.run_days.append(day)

    def _credit_piece(self, record, fraction, raw_load, load_by_zone, totals, cuts, daily_cap, ramp_break, R):
        """같은 분당 부하를 가진 조각에서 하루 한도까지의 앞부분만 쓴다."""
        load_rate = sum(load_by_zone)
        if load_rate <= 0:
            return
        accepted = min(fraction, max(0.0, daily_cap - totals.load) / load_rate)
        L1 = accepted * load_rate
        L2 = tiered(totals.load, L1, R["daily_tiers"])
        if L2 < fraction * load_rate - 1e-9:
            cuts.add("daily_cut")
            self.lost["daily"] += fraction * load_rate - L2
        if L1 <= 0:
            return

        L3 = tiered(self.week_L, L2, R["weekly_tiers"], ramp_break, R["ramp_factor"])
        if L3 < L2 - 1e-9:
            cuts.add("ramp_cut" if self.week_L + L2 > ramp_break else "weekly_cut")
        self.lost["weekly"] += L2 - L3
        hard_loss = accepted * (raw_load - load_rate)
        if hard_loss > 1e-9:
            cuts.add("hard_cut")
            self.lost["hard"] += hard_loss

        common = R["common_share"]
        for zone, load in enumerate(load_by_zone):
            share = load / load_rate * L3
            for s in range(NS):
                self.day_xp[s] += share * (common / NS + (1 - common) * ZONE_SPLIT[zone][s])

        hill_rate = record.elev_m / 10 * R["hill_per_10m"]
        if hill_rate > 0:
            # 오르막 한도에 닿는 시점까지의 인정 부하만 각력에 넣는다.
            hill_fraction = min(accepted, max(0.0, R["hill_cap"] - totals.hill) / hill_rate)
            hill_L2 = tiered(totals.load, hill_fraction * load_rate, R["daily_tiers"])
            hill_L3 = tiered(self.week_L, hill_L2, R["weekly_tiers"], ramp_break, R["ramp_factor"])
            totals.hill_xp += hill_rate * hill_L3 / load_rate
            totals.hill += hill_rate * hill_fraction

        self.week_L += L2
        totals.load = min(daily_cap, totals.load + L1)
        totals.rewarded += L3
        totals.dist += record.dist_km * accepted
        totals.hard += sum(record.minutes[3:]) * accepted
        minutes = sum(record.minutes)
        totals.minutes += minutes * accepted
        self.day_raw += raw_load * accepted
        self.week_min += minutes * L3 / raw_load
        self.week_easy += sum(record.minutes[:2]) * L3 / raw_load

    # ---------- 하루 끝 ----------
    def end_day(self, day, rest_mode=False, R=RULES):
        """지정일을 정산한다. 건너뛴 날에는 기본 규칙을 적용한다."""
        if not isinstance(day, int) or day < 0:
            raise ValueError("day must be a non-negative integer")
        for date in range(len(self._day_settings), day + 1):
            settings = (rest_mode, deepcopy(R)) if date == day else (False, deepcopy(RULES))
            self._day_settings.append(settings)
            self._finish_day(date, *settings)

    def _finish_day(self, day, rest_mode, R):
        self._settle(day, R)
        a = R["alpha"]
        ran = any(v > 0 for v in self.day_xp)
        for s in range(NS):
            self.X[s] += self.day_xp[s]
            self.week_xp[s] += self.day_xp[s]
        since = day - self.last_run
        if rest_mode:
            pass  # 휴식 모드: 단련 그대로 멈춤
        elif ran:
            for s in range(NS):
                target = self.day_xp[s]
                normal = self.wd[s] + a * (target - self.wd[s])
                if day <= self.return_until and self.wd[s] < self.w_pre[s] and target > self.wd[s]:
                    # 복귀 완충: 쉬기 전 수준까지는 3배 빠르게 회복
                    fast = self.wd[s] + a * R["return_speed"] * (target - self.wd[s])
                    self.wd[s] = max(normal, min(fast, self.w_pre[s]))
                else:
                    self.wd[s] = normal
        else:
            if since == 1 and day > self.return_until:
                self.w_pre = list(self.wd)
            # 쉬는 날은 0을 넣은 지수평균(42일). 1~2주 쉬어도 조금만 준다.
            for s in range(NS):
                self.wd[s] += a * (0 - self.wd[s])
        # 컨디션 [게임 규칙]
        self.acute += (self.day_raw - self.acute) / 7
        self.chronic += (self.day_raw - self.chronic) / 42
        self.day_raw = 0.0
        self.run_days = [d for d in self.run_days if d >= day - 14]
        if since >= 7 or rest_mode:
            target = 50.0
        else:
            target = 50.0
            ratio = self.acute / max(self.chronic, 5.0)
            if 0.8 <= ratio <= 1.3:
                target += 8
            rest_in_week = len({d for d in self.run_days if d > day - 7}) < 7
            if rest_in_week and len(set(self.run_days)) >= 2:
                target += 10
            if ratio > 1.5:
                target -= min(20.0, (ratio - 1.5) * 40)
        self.C += 0.2 * (target - self.C)
        self.C = max(30.0, min(75.0, self.C))
        self.day_xp = [0.0] * NS
        # 주 끝(7일마다)
        if day % 7 == 6:
            if self.week_days:
                # 쉬운 주 보너스: 쉬운 시간 60%→70% 사이에서 0→10%로 부드럽게(문턱 넘기려 더 달릴 이유를 줄임)
                share = self.week_easy / self.week_min if self.week_min > 0 else 0.0
                f = max(0.0, min(1.0, (share - (R["easy_share"] - 0.1)) / 0.1))
                if f > 0 and len(self.week_days) <= 6:
                    for s in range(NS):
                        self.X[s] += self.week_xp[s] * R["easy_bonus"] * f
                    self.cnt["easy_bonus"] += 1
                self.active_weeks.append(self.week_L)
                self.active_weeks = self.active_weeks[-8:]
            self.week_L = 0.0
            self.week_min = 0.0
            self.week_easy = 0.0
            self.week_days = set()
            self.week_xp = [0.0] * NS


def mastery(X, cv=None):
    cv = cv or CURVE
    return cv["a"] * ((1 + X / cv["c"]) ** cv["p"] - 1)


def form(wd, cv=None):
    cv = cv or CURVE
    w = wd * 7
    return cv["Fmax"] * w / (w + cv["h"]) if w > 0 else 0.0


def display(X, wd, cv=None):
    return [min(100.0, 10 + mastery(x, cv) + form(w, cv)) for x, w in zip(X, wd)]


def mastery_avg(X, cv=None):
    return sum(mastery(x, cv) for x in X) / len(X)
