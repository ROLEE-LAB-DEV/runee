"""runee v0.3 성장 엔진 (가상 모델, 게임 규칙).

능력치 = 10 + 숙련(M, 줄지 않음) + 단련(F, 최근 훈련 몫)
- 경험치(XP)는 "달린 시간 x 상대 강도(구간 가중치)"로만 만든다. 거리·절대 속도는 쓰지 않는다.
- 하루·주간 한도, 30일 최장 거리 110% 초과분 무보상, 급증 감액, 연속 고강도 감액.
- 숙련 M = a * ((1 + X/c)^p - 1)  (X: 그 능력치의 누적 XP)
- 단련 F = Fmax * w / (w + h)    (w: 그 능력치의 최근 주간 XP, 42일 지수평균)
"""
import math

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
    daily_tiers=[(150, 1.0), (300, 0.5), (1e9, 0.0)],   # 하루 부하 구간별 인정 비율
    weekly_tiers=[(300, 1.0), (540, 0.35), (1e9, 0.0)],  # 주간(하루 한도 적용 뒤) 인정 비율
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
    lo = 0.0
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


class GrowthState:
    def __init__(self, typical_long_km=5.0):
        self.X = [0.0] * NS            # 누적 XP (숙련)
        self.wd = [0.0] * NS           # 일 평균 XP 지수평균 (단련)
        self.w_pre = [0.0] * NS        # 쉬기 직전 단련
        self.peakM = 0.0
        self.last_run = -999
        self.return_until = -1
        self.dist_hist = {-1: typical_long_km}  # 날 -> 그날 인정 거리
        self.cur_day = None
        self.hard_days = set()
        self.pending = []
        self.active_weeks = []          # 활동한 주의 주간 부하(하루 한도 뒤)
        # 주간 누적
        self.week_L = 0.0
        self.week_min = 0.0
        self.week_easy = 0.0
        self.week_days = set()
        self.week_xp = [0.0] * NS
        # 그날 누적
        self.day = -1
        self.day_L = 0.0
        self.day_xp = [0.0] * NS
        # 컨디션
        self.C = 50.0
        self.acute = 0.0
        self.chronic = 0.0
        self.day_raw = 0.0
        self.run_days = []
        # 기록(점검용)
        self.cnt = dict(sessions=0, daily_cut=0, weekly_cut=0, ramp_cut=0, spike_cut=0, hard_cut=0, easy_bonus=0)
        self.lost = dict(daily=0.0, weekly=0.0, spike=0.0, hard=0.0)

    # ---------- 기록 받기 ----------
    def run(self, day, minutes, dist_km, elev_m, R=RULES):
        """기록 한 건을 받는다. 계산은 하루 끝에 그날 기록을 모두 합친 '하루 한 번'으로 한다.
        그래서 나눠 저장하거나 순서가 바뀌어도 결과가 같다. 0분 기록은 무시한다."""
        if sum(minutes) <= 0:
            return
        self.pending.append((day, list(minutes), dist_km, elev_m))

    def _settle(self, day, R=RULES):
        if not self.pending:
            return
        mins = [sum(p[1][z] for p in self.pending) for z in range(5)]
        dist = sum(p[2] for p in self.pending)
        elev = sum(p[3] for p in self.pending)
        self.pending = []
        self._run(day, mins, dist, elev, R)

    # ---------- 하루치 달리기 계산 ----------
    def _run(self, day, minutes, dist_km, elev_m, R=RULES):
        """minutes: 그날 합친 Z1~Z5 분."""
        self.cnt["sessions"] += 1
        Lz = [m * w for m, w in zip(minutes, ZW)]
        Lraw = sum(Lz)
        tot_min = sum(minutes)
        self.day_raw += Lraw
        hard = minutes[3] + minutes[4]
        # 같은 날 기록은 하루 단위로 합쳐 판정한다(한 번을 둘로 나눠 저장해도 결과가 같게)
        if day != self.cur_day:
            self.cur_day = day
            self.day_hard = 0.0
            self.day_dist = 0.0
            self.day_rewarded = 0.0
            self.day_min = 0.0
            self.day_hill = 0.0
            prev = [d for dd, d in self.dist_hist.items() if day - 30 <= dd < day]
            self.day_base = max(prev) if prev else R["new_base_km"]
        # 연속 고강도: 어제 고강도가 10분을 넘었으면, 오늘 고강도 중 10분을 넘는 몫만 50%
        h0 = self.day_hard
        self.day_hard += hard
        if hard > 0 and (day - 1) in self.hard_days and self.day_hard > R["hard_min"]:
            over = self.day_hard - max(h0, R["hard_min"])
            k = 1 - over / hard * (1 - R["hard_repeat_factor"])
            cut = (Lz[3] + Lz[4]) * (1 - k)
            Lz[3] *= k
            Lz[4] *= k
            self.cnt["hard_cut"] += 1
            self.lost["hard"] += cut
        if self.day_hard > R["hard_min"]:
            self.hard_days.add(day)
        # 거리 급증: 그날 누적 거리가 (어제까지 30일 최장 x110%)를 넘는 몫은 0
        limit = self.day_base * R["spike_ratio"]
        before = self.day_rewarded
        self.day_dist += dist_km
        self.day_rewarded = min(self.day_dist, limit)
        got = self.day_rewarded - before
        frac = got / dist_km if dist_km > 0 else 1.0
        if frac < 1 - 1e-9:
            self.cnt["spike_cut"] += 1
        self.dist_hist[day] = self.day_rewarded  # 기준은 '인정 거리'로 갱신
        for dd in [dd for dd in self.dist_hist if dd < day - 31]:
            del self.dist_hist[dd]
        L1 = sum(Lz) * frac
        self.lost["spike"] += sum(Lz) * (1 - frac)
        # 하루 한도
        L2 = tiered(self.day_L, L1, R["daily_tiers"])
        if L2 < L1 - 1e-9:
            self.cnt["daily_cut"] += 1
        self.lost["daily"] += L1 - L2
        self.day_L += L1
        # 주간 한도 + 급증
        recent = self.active_weeks[-4:]
        ramp_base = max(R["ramp_floor"], sum(recent) / len(recent)) if recent else R["ramp_floor"] * 2
        ramp_break = ramp_base * R["ramp_ratio"]
        L3 = tiered(self.week_L, L2, R["weekly_tiers"], ramp_break, R["ramp_factor"])
        if L3 < L2 - 1e-9:
            if self.week_L + L2 > ramp_break:
                self.cnt["ramp_cut"] += 1
            else:
                self.cnt["weekly_cut"] += 1
        self.lost["weekly"] += L2 - L3
        self.week_L += L2
        ratio = L3 / Lraw if Lraw > 0 else 0.0
        # 능력치로 나누기
        xp = [0.0] * NS
        common = R["common_share"]
        for z in range(5):
            if Lz[z] <= 0:
                continue
            share = Lz[z] / sum(Lz) * L3 if sum(Lz) > 0 else 0
            for s in range(NS):
                xp[s] += share * (common / NS + (1 - common) * ZONE_SPLIT[z][s])
        # 그날 누적 60분을 넘는 몫의 절반은 지구력으로(하루 단위라 나눠 저장해도 같다)
        m0 = self.day_min
        self.day_min += tot_min
        if self.day_min > R["long_min"] and tot_min > 0:
            over = (self.day_min - max(m0, R["long_min"])) / tot_min * 0.5
            moved = 0.0
            for s in range(NS):
                if s == 2:
                    continue
                m = xp[s] * over
                xp[s] -= m
                moved += m
            xp[2] += moved
        # 오르막 → 각력 (하루 한도 비율 적용)
        h_before = self.day_hill
        self.day_hill = min(R["hill_cap"], self.day_hill + elev_m / 10 * R["hill_per_10m"])   # 하루 최대 20
        xp[4] += (self.day_hill - h_before) * frac * (L3 / L1 if L1 > 0 else 0.0)
        # 뒤처진 능력치 보정
        meanX = sum(self.X) / NS
        if meanX > 50:
            for s in range(NS):
                if self.X[s] < R["catchup_ratio"] * meanX:
                    xp[s] *= R["catchup_mult"]
        for s in range(NS):
            self.day_xp[s] += xp[s] * STAT_NORM[s]
        # 주간 기록: 쉬운 주 보너스 비율은 '인정된 시간'으로 센다(한도를 다 쓴 뒤 달린 시간은 0)
        rec = L3 / Lraw if Lraw > 0 else 0.0
        self.week_min += tot_min * rec
        self.week_easy += (minutes[0] + minutes[1]) * rec
        self.week_days.add(day)
        # 복귀 판정
        if day - self.last_run >= R["return_gap"] and self.last_run > -999:
            self.return_until = day + R["return_days"]
        self.last_run = day
        self.run_days.append(day)

    # ---------- 하루 끝 ----------
    def end_day(self, day, rest_mode=False, R=RULES):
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
        self.day_L = 0.0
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
