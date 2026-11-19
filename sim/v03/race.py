"""runee v0.3 캐릭터 경주 엔진 (게임 규칙, 가상 모델).

능력치가 하는 일
- 지속력: 기본 순항 속도
- 지구력: 체력 통 크기
- 심폐력: 같은 속도에서 체력 소모를 줄인다
- 스퍼트: 막판 최고 가속 폭
- 각력: 오르막에서 덜 느려지고, 내리막에서 덜 지친다
- 컨디션: 그날 흔들림 폭만 바꾼다(성능을 깎지 않는다)

작전(출발 전 하나): 선행 / 균형 / 추입
- 선행: 초반에 빨리 나가 앞자리를 잡는다. 앞에 있으면 막히지 않고, 뒤 선수는 추월에 체력을 쓴다.
         선행끼리 붙으면 자리 다툼으로 더 지친다.
- 균형: 고른 속도. 체력 낭비가 가장 적다.
- 추입: 초반에 아끼고 바람막이(앞 선수 뒤)로 체력을 아낀 뒤 긴 막판 가속. 무리 속에 갇히면 막힌다.
"""
import math

STRATS = ["선행", "균형", "추입"]

RP = dict(
    v0=3.3, v1=0.004,           # 순항 속도 m/s = v0 + v1*지속력
    # 구간별 직접 효과: 그 구간 속도 x (1 + a*(능력치-50)/100)
    a_early=0.375,              # 초반 0~30%: 심폐력 70% + 각력 30%
    a_late=0.25, late_from=0.5, # 후반 50%~: 지구력
    a_final=0.625, final_from=0.8,  # 막판 80%~: 스퍼트 70% + 각력 30%
    cap0=60.0, cap1=0.5,        # 체력 통 = cap0 + cap1*지구력
    eff1=0.004,                 # 소모 배수 = 1 - eff1*(심폐력-50)
    kick0=0.04, kick1=0.07,     # 막판 가속 폭 = kick0 + kick1*스퍼트/100
    tank_use=0.92,              # 능력치 50 선수가 r=1로 끝까지 달리면 통의 92%를 쓴다
    draft_gap=1.0, draft_save=0.06,   # 앞 선수와 1초 안이면 소모 6% 절약(바람막이)
    war_gap=1.0, war=0.06, war_until=0.5,   # 선두 1초 안 무리에 선행 둘 이상: 초반 50%까지 소모 +6%
    pass_cost=0.25,             # 한 명 추월할 때 체력 소모
    block_gap=3.0, block_p=0.08, block_max=0.4, block_factor=0.5, block_len=0.5,  # 막판 가속 시작 때 막힘
    up_slow=3.0, up_cost=4.0, down_fast=1.5, down_cost=3.0,
    floor=0.86,                 # 탈진 속도 배수
    sigma=0.02,                 # 그날 흔들림 최대 폭(균등분포), 컨디션 50 기준
    # 작전별 속도 계획: r = 순항 속도 대비 배수 (0~30% / 30~70% / 70%~막판)
    # 2026-11-18 격자 탐색(64조합, sim/v03 기록)에서 고른 값
    plan={
        "선행": dict(r=[1.02, 1.00, 1.00], kick_at=0.90, kick_mult=0.9),
        "균형": dict(r=[1.00, 1.00, 1.00], kick_at=0.88, kick_mult=1.0, adaptive=2, adapt_cap=1.02),
        "추입": dict(r=[0.98, 1.00, 1.00], kick_at=0.80, kick_mult=1.3),
    },
    phases=[0.3, 0.7],
)


def course(dist, kind="평지", steps=100):
    g = [0.0] * steps
    if kind == "언덕":      # 30~40% 오르막 3%, 40~50% 내리막 3%
        for j in range(steps):
            f = j / steps
            if 0.3 <= f < 0.4:
                g[j] = 0.03
            elif 0.4 <= f < 0.5:
                g[j] = -0.03
    elif kind == "막판언덕":  # 80~92% 오르막 3%
        for j in range(steps):
            f = j / steps
            if 0.8 <= f < 0.92:
                g[j] = 0.03
    return dict(dist=dist, kind=kind, grades=g, steps=steps)


def cond_factor(C):
    """컨디션 30→흔들림 1.2배, 50→1.0배, 70→0.8배"""
    return max(0.8, min(1.2, 1.0 - (C - 50) * 0.01))


def race(entrants, crs, rng, P=RP, record=False):
    """entrants: [dict(stats=[심폐,지속,지구,스퍼트,각력], strat, cond=50, name)]"""
    D = crs["dist"]
    N = crs["steps"]
    step = D / N
    k = P["tank_use"] * (P["cap0"] + P["cap1"] * 50) / D
    n = len(entrants)
    R = []
    for e in entrants:
        s = e["stats"]
        amp = P["sigma"] * cond_factor(e.get("cond", 50))
        u = rng.uniform(-amp, amp)
        cap = P["cap0"] + P["cap1"] * (50 + s[2] - sum(s) / 5)
        R.append(dict(cap=cap,
            vc=(P["v0"] + P["v1"] * s[1]) * (1 + u),
            tank=P["cap0"] + P["cap1"] * (50 + s[2] - sum(s) / 5),
            # 빠른 순항 속도(지속력)는 그만큼 체력을 더 쓴다 → 수준이 달라도 체력 균형은 같다
            # 체력 쪽 효과(체력 통·소모·언덕 부담)는 '내 다섯 능력치 평균에 비해' 얼마나 높은지로 계산한다.
            # 그래야 능력치 수준(체급)이 달라도 작전 균형이 같다. 속도 효과는 절대값이다.
            eff=max(0.7, min(1.3, 1 - P["eff1"] * (s[0] - sum(s) / 5))),
            legrel=s[4] - sum(s) / 5,
            kmax=P["kick0"] + P["kick1"] * s[3] / 100,
            leg=s[4], plan=P["plan"][e["strat"]], strat=e["strat"],
            early_stat=0.7 * s[0] + 0.3 * s[4], late_stat=s[2], final_stat=0.7 * s[3] + 0.3 * s[4],
            t=float(e.get("delay", 0.0)), blocked_until=-1.0, kicking=False, exhausted=False,  # delay: 출발 핸디캡(초)
        ))
    log = [] if record else None
    events = [] if record else None
    rec_every = max(1, N // 20)
    for j in range(N):
        d0 = j * step
        frac = j / N   # 구간 위치(부록 A-2). d0/D 로 계산하면 하프 거리에서 부동소수점 오차로 경계가 한 구간 밀린다
        tj = [x["t"] for x in R]   # 이 지점을 지난 시각(같은 지점끼리 비교)
        order = sorted(range(n), key=lambda i: tj[i])
        rank_before = {i: r for r, i in enumerate(order)}
        for idx, i in enumerate(order):
            x = R[i]
            pl = x["plan"]
            ahead_t = tj[order[idx - 1]] if idx > 0 else None
            draft = j > 0 and ahead_t is not None and (tj[i] - ahead_t) <= P["draft_gap"]
            # 선행끼리 자리 다툼
            # 선두 다툼: 앞 두 자리를 선행 두 명이 1초 안에서 다투면 둘 다 더 지친다
            # 선두 다툼: 선두 1초 안 무리에 선행이 둘 이상이면, 그 무리의 선행은 더 지친다
            war = False
            if j > 0 and x["strat"] == "선행" and frac < P["war_until"] and tj[i] - tj[order[0]] <= P["war_gap"]:
                front = [o for o in order if tj[o] - tj[order[0]] <= P["war_gap"] and R[o]["strat"] == "선행"]
                war = len(front) >= 2
            g = crs["grades"][j]
            dm = x["eff"] * (1 - P["draft_save"] if draft else 1.0) * (1 + P["war"] if war else 1.0)
            if g > 0:
                dm *= 1 + P["up_cost"] * g * max(0.5, 1.0 - 0.6 * x["legrel"] / 100)
                hs = 1 - P["up_slow"] * g * max(0.5, 1.0 - 0.6 * x["legrel"] / 100)
            elif g < 0:
                dm *= 1 + P["down_cost"] * (-g) * max(0.0, 0.5 - x["legrel"] / 100)
                hs = 1 + P["down_fast"] * (-g)
            else:
                hs = 1.0
            rem = D - d0
            if frac >= pl["kick_at"]:
                if not x["kicking"]:
                    x["kicking"] = True
                    # 막힘: 바로 앞 3초 안에 있는 선수 수에 비례
                    cnt = sum(1 for o in order[:idx] if tj[i] - tj[o] <= P["block_gap"])
                    if rng.random() < min(P["block_max"], P["block_p"] * cnt):
                        x["blocked_until"] = frac + (1 - pl["kick_at"]) * P["block_len"]
                        if record:
                            events.append(dict(step=j, who=entrants[i]["name"], type="막힘"))
                    if record:
                        events.append(dict(step=j, who=entrants[i]["name"], type="스퍼트 시작"))
                mult = pl["kick_mult"] * (P["block_factor"] if frac < x["blocked_until"] else 1.0)
                r_des = 1 + x["kmax"] * mult
                r_feas = (max(x["tank"], 0.0) / (k * dm * rem)) ** (1 / 3)
                r = min(r_des, max(r_feas, P["floor"]))
            else:
                ph = 0 if frac < P["phases"][0] else (1 if frac < P["phases"][1] else 2)
                r = pl["r"][ph]
                need = k * dm * rem
                if pl.get("adaptive") and ph >= pl["adaptive"] and x["tank"] > need:
                    # 균형: 여유 체력이 있으면 남은 거리에 고르게 나눠 쓴다
                    r = max(r, min(pl.get("adapt_cap", 1.03), (x["tank"] / (k * dm * rem)) ** (1 / 3)))
                if x["tank"] < need:
                    r = min(r, max(P["floor"], (max(x["tank"], 0.0) / (k * dm * rem)) ** (1 / 3)))
            if x["tank"] <= 0:
                r = P["floor"]
                if not x["exhausted"]:
                    x["exhausted"] = True
                    if record:
                        events.append(dict(step=j, who=entrants[i]["name"], type="탈진"))
            pm = 1.0
            if frac < 0.3:
                pm += P["a_early"] * (x["early_stat"] - 50) / 100
            if frac >= P["late_from"]:
                pm += P["a_late"] * (x["late_stat"] - 50) / 100
            if frac >= P["final_from"]:
                pm += P["a_final"] * (x["final_stat"] - 50) / 100
            v = x["vc"] * r * hs * pm
            if x["tank"] > 0:
                x["tank"] -= k * dm * r ** 3 * step
            x["t"] += step / v
        # 추월 비용
        order2 = sorted(range(n), key=lambda i: R[i]["t"])
        for r2, i in enumerate(order2):
            passed = rank_before[i] - r2 if j > 0 else 0   # 출발선 자리는 추월로 치지 않는다
            if passed > 0:
                R[i]["tank"] -= P["pass_cost"] * passed
                if record and r2 <= 2:
                    events.append(dict(step=j, who=entrants[i]["name"], type="추월", n=passed))
        if record and (j % rec_every == rec_every - 1):
            log.append(dict(cp=len(log) + 1, dist_m=round((j + 1) * step),
                            order=[entrants[i]["name"] for i in order2],
                            time_s=[round(R[i]["t"], 1) for i in order2],
                            tank_pct=[round(max(0.0, R[i]["tank"]) / R[i]["cap"] * 100) for i in order2]))
    times = [x["t"] for x in R]
    if record:
        return times, dict(checkpoints=log, events=events)
    return times
