"""가상 러너 만들기와 52주 달리기 일정. 모두 가정값이다(실제 러너 예측 아님)."""
import random
from growth import GrowthState, NS

LEVELS = ["초보", "중급", "상급"]
LEVEL_SHARE = [0.5, 0.35, 0.15]

PROFILE = {
    #        주당 횟수, 결석 확률(주), 쉬운 달리기 분, 쉬운 속도(km/분)
    "초보": dict(runs=(2, 3), skip=0.20, mins=(30, 40), speed=1 / 7.0, long_mult=1.0),
    "중급": dict(runs=(3, 4), skip=0.15, mins=(40, 60), speed=1 / 5.75, long_mult=1.3),
    "상급": dict(runs=(5, 6), skip=0.10, mins=(45, 75), speed=1 / 4.8, long_mult=1.4),
    # 점검용 극단 유형
    "무리형": dict(runs=(7, 7), skip=0.0, mins=(70, 100), speed=1 / 5.5, long_mult=1.6),
    "주말몰아형": dict(runs=(2, 2), skip=0.0, mins=(85, 95), speed=1 / 6.0, long_mult=1.0),
}
ZONE_SPEED = [0.9, 1.0, 1.12, 1.2, 1.35]
DAYS = {1: [5], 2: [2, 5], 3: [1, 3, 5], 4: [0, 2, 4, 6], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 3, 4, 6], 7: list(range(7))}


def make_runner(rng, level, watch=None, hilly=None, breaks=True, absences=True):
    r = dict(level=level,
             age=rng.randint(20, 59),
             female=rng.random() < 0.5,
             watch=rng.random() < 0.5 if watch is None else watch,
             hilly=rng.random() < 0.3 if hilly is None else hilly,
             absences=absences)
    r["brk"] = None
    if breaks and rng.random() < 0.2:
        start = rng.randint(8, 40)
        r["brk"] = (start, start + rng.randint(2, 8))
    base = {"초보": 32, "중급": 42, "상급": 52, "무리형": 46, "주말몰아형": 40}[level]
    r["vdot_eq0"] = rng.gauss(base, 3.0)       # 남성·35세 기준으로 바꾼 실제 실력(VDOT)
    r["vdot_gain"] = {"초보": 6.0, "중급": 3.0, "상급": 1.2, "무리형": 2.0, "주말몰아형": 3.0}[level] * rng.uniform(0.5, 1.5)
    return r


def week_sessions(rng, r, week):
    """그 주의 (요일, 구간별 분) 목록."""
    P = PROFILE[r["level"]]
    if r["brk"] and r["brk"][0] <= week < r["brk"][1]:
        return []
    n = rng.randint(*P["runs"])
    if r["absences"] and rng.random() < P["skip"]:
        n -= 1
    if n <= 0:
        return []
    days = DAYS[n]
    out = []
    lv = r["level"]
    for i, d in enumerate(days):
        m = rng.uniform(*P["mins"])
        is_long = (i == len(days) - 1 and n >= 3)
        if is_long:
            m *= P["long_mult"]
        z = [0.0] * 5
        if lv == "초보":
            if rng.random() < 0.2:
                z = [0, 0.6 * m, 0.4 * m, 0, 0]
            else:
                z = [0.10 * m, 0.85 * m, 0.05 * m, 0, 0]
        elif lv == "중급":
            if i == 1 and n >= 3:
                z = [10, 25, 0, 18, 0]
            else:
                z = [0.10 * m, 0.80 * m, 0.10 * m, 0, 0]
        elif lv == "상급":
            if i == 1:
                z = [10, 25, 0, 20, 4]
            elif i == 3:
                z = [10, 20, 25, 0, 0]
            else:
                z = [0.10 * m, 0.85 * m, 0.05 * m, 0, 0]
        elif lv == "무리형":
            z = [0.05 * m, 0.6 * m, 0.2 * m, 0.15 * m, 0]
        else:  # 주말몰아형
            z = [0.1 * m, 0.85 * m, 0.05 * m, 0, 0]
        # 폰만/워치 구간 판정 오차
        if r["watch"]:
            down, up = 0.03, 0.03
        else:
            down, up = 0.10, 0.05
        x = rng.random()
        if x < down:
            z = z[1:] + [0.0]
            z[0] += 0  # 한 칸 낮게 읽힘
        elif x < down + up:
            z = [0.0] + z[:4]
            z[4] += 0
        dist = sum(mm * P["speed"] * ZONE_SPEED[k] for k, mm in enumerate(z))
        elev = dist * (10 if r["hilly"] else 2)
        out.append((d, z, dist, elev))
    return out


def typical_long(r):
    P = PROFILE[r["level"]]
    return sum(P["mins"]) / 2 * P["long_mult"] * P["speed"]


def simulate(r, rng, weeks=52, rest_mode_weeks=None, extra_hook=None, *, state_type=GrowthState):
    """한 명의 52주. 주마다 X·wd·C 스냅샷을 남긴다."""
    st = state_type(typical_long_km=typical_long(r))
    snaps = []
    for w in range(weeks):
        sess = {d: (z, dist, elev) for d, z, dist, elev in week_sessions(rng, r, w)}
        for d in range(7):
            day = w * 7 + d
            if d in sess:
                z, dist, elev = sess[d]
                st.run(day, z, dist, elev)
            st.end_day(day, rest_mode=bool(rest_mode_weeks and w in rest_mode_weeks))
        snaps.append((list(st.X), list(st.wd), st.C))
    return st, snaps


def population(n=300, seed=20261118, weeks=52, *, state_type=GrowthState):
    rng = random.Random(seed)
    people = []
    for i in range(n):
        x = rng.random()
        lv = "초보" if x < LEVEL_SHARE[0] else ("중급" if x < LEVEL_SHARE[0] + LEVEL_SHARE[1] else "상급")
        r = make_runner(rng, lv)
        st, snaps = simulate(r, rng, weeks, state_type=state_type)
        r["state"] = st
        r["snaps"] = snaps
        people.append(r)
    return people
