"""합산 대회 3안 비교와 기록 대회 연령·성별 보정 점검 (가상 모델)."""
import math, random
from race import race, course

WR5K = {False: 755.0, True: 846.0}   # 남녀 5km 세계기록 근사(초). 연령 등급 계산용 [게임용 근사]


def age_factor(age):
    """35세 이후 1년에 0.75%씩 느려진다고 보는 근사. 실제 운영은 WMA 표를 쓴다."""
    return 1 - 0.0075 * max(0, age - 35)


def real_vdot(r, week):
    eq = r["vdot_eq0"] + r["vdot_gain"] * (1 - math.exp(-week / 20))
    return eq * age_factor(r["age"]) * (0.89 if r["female"] else 1.0)


def five_k_time(vdot):
    return 1840.0 * (30.0 / vdot) ** 0.85


def ag_time(r, t):
    """연령·성별 보정 기록: 35세 남성 기준으로 바꾼 시간(작을수록 좋음)."""
    return t * (age_factor(r["age"]) * (0.89 if r["female"] else 1.0)) ** 0.85


def entrant_data(people, week, rng, display_fn, sandbag_share=0.10, sandbag_slow=0.08, slow_share=0.10, slow_by=0.05):
    """week 대회 참가 자료. 체급은 '지난 기록'(week-4의 기록)으로 접수 전에 고정한다.
    sandbag_share 비율의 사람은 지난 기록을 일부러 sandbag_slow 만큼 느리게 냈다고 둔다."""
    out = []
    for r in people:
        X, wd, C = r["snaps"][week - 1]
        Xp = r["snaps"][week - 2][0]
        t = five_k_time(real_vdot(r, week)) * (1 + rng.uniform(-0.015, 0.015))
        t_prev = five_k_time(real_vdot(r, week - 4)) * (1 + rng.uniform(-0.015, 0.015))
        # 유형: 정직 / 지난 기록을 일부러 느리게(sand) / 이번 대회에서 일부러 천천히(slow)
        x = rng.random()
        sand = x < sandbag_share
        slow = sandbag_share <= x < sandbag_share + slow_share
        if sand:
            t_prev *= 1 + sandbag_slow
        if slow:
            t *= 1 + slow_by
        # 노력: 대회 주간에 실제로 인정된 경험치(능력치 계산의 단련 지표와 따로 잰다)
        effort = sum(X) - sum(Xp)
        if effort <= 0:
            continue   # 대회 주간에 달리지 않은 사람은 출전하지 못한다
        out.append(dict(r=r, stats=display_fn(X, wd), cond=C, real=t, ag=ag_time(r, t),
                        reg=ag_time(r, t_prev), sand=sand, slow=slow, effort=effort, level=r["level"]))
    return out


PROMOTE = 0.0    # 체급 = 등록 기록과 이번 기록 중 빠른 쪽(이번 기록이 빠르면 바로 위 체급, 늦으면 내려가지 않음)


def heats(data, rng, grouped, size=8):
    """grouped: False(모두 섞음) / "reg"(지난 기록으로 고정) / "promote"(지난 기록 + 즉시 승급)"""
    d = list(data)
    if grouped == "promote":
        d.sort(key=lambda x: x["ag"] if x["ag"] < x["reg"] * (1 - PROMOTE) else x["reg"])
    elif grouped:
        d.sort(key=lambda x: x["reg"])          # 실력 체급: 접수 때 고정한 지난 보정 기록
    else:
        rng.shuffle(d)
    # 조 수 = 인원 // 8, 남는 사람은 앞 조부터 한 명씩 더해 8~9명 조로(빠지는 사람 없음)
    k = max(1, len(d) // size)
    sizes = [len(d) // k + (1 if i < len(d) % k else 0) for i in range(k)]
    hs, pos = [], 0
    for z in sizes:
        hs.append(d[pos:pos + z])
        pos += z
    return hs


def ref_time(heat):
    """출발 전에 알 수 있는 캐릭터 5km 기준 시간(조의 평균 지속력으로 계산)."""
    from race import RP
    v = RP["v0"] + RP["v1"] * sum(e["stats"][1] for e in heat) / len(heat)
    return 5000.0 / v


def run_option(opt, heat, rng, crs, H=1.0, w_real=0.7, boost_cap=0.08, boost_ref=None, strat_fn=None):
    """반환: 최종 순위에 쓸 값(작을수록 좋음)"""
    if opt == "ㄴ":
        ref = boost_ref or 300.0
        ents = []
        for i, e in enumerate(heat):
            b = min(boost_cap, boost_cap * e["effort"] / ref)
            ents.append(dict(stats=[s * (1 + b) for s in e["stats"]], strat=strat_fn(e), cond=e["cond"], name=str(i)))
        return race(ents, crs, rng)
    if opt == "ㄷ":
        # 실제 보정 기록 차이(%)만큼 캐릭터가 실제로 앞에서 출발한다(경주 엔진 안에서)
        best_ag = min(e["ag"] for e in heat)
        T = ref_time(heat)
        ents = [dict(stats=e["stats"], strat=strat_fn(e), cond=e["cond"], name=str(i),
                     delay=H * T * (e["ag"] / best_ag - 1)) for i, e in enumerate(heat)]
        return race(ents, crs, rng)
    ents = [dict(stats=e["stats"], strat=strat_fn(e), cond=e["cond"], name=str(i)) for i, e in enumerate(heat)]
    ct = race(ents, crs, rng)
    if opt == "ㄱ":
        best_ag = min(e["ag"] for e in heat)
        best_c = min(ct)
        score = [w_real * (best_ag / e["ag"]) * 100 + (1 - w_real) * (best_c / c) * 100 for e, c in zip(heat, ct)]
        return [-x for x in score]
    raise ValueError(opt)


BANDS = [(0.0, 0.02, "0~2%"), (0.02, 0.05, "2~5%"), (0.05, 9.9, "5% 넘음")]


def evaluate(data, opt, rng, grouped, strat_fn, n_rounds=3, **kw):
    crs = course(5000)
    pairs = {b[2]: [0, 0] for b in BANDS}
    podium, entries = {}, {}
    sand_p = [0, 0]
    slow_p = [0, 0]
    honest_p = [0, 0]
    corr = []
    for _ in range(n_rounds):
        for heat in heats(data, rng, grouped):
            res = run_option(opt, heat, rng, crs, strat_fn=strat_fn, **kw)
            m = len(heat)
            order = sorted(range(m), key=lambda i: res[i])
            rank = {i: k for k, i in enumerate(order)}
            for a in range(m):
                lv = heat[a]["level"]
                entries[lv] = entries.get(lv, 0) + 1
                top = rank[a] < 3          # 조는 8~9명(9명 조의 공평한 입상률은 33%)
                podium[lv] = podium.get(lv, 0) + top
                tgt = sand_p if heat[a]["sand"] else (slow_p if heat[a]["slow"] else honest_p)
                tgt[0] += top
                tgt[1] += 1
                for b in range(a + 1, m):
                    ea, eb = heat[a], heat[b]
                    gap = max(ea["ag"], eb["ag"]) / min(ea["ag"], eb["ag"]) - 1   # 느린 기록 / 빠른 기록 − 1
                    slower_ahead = (ea["ag"] > eb["ag"]) == (rank[a] < rank[b])
                    for lo, hi, name in BANDS:
                        if lo <= gap < hi:
                            pairs[name][0] += slower_ahead
                            pairs[name][1] += 1
            eff_order = sorted(range(m), key=lambda i: -heat[i]["effort"])
            erank = {i: k for k, i in enumerate(eff_order)}
            d2 = sum((rank[i] - erank[i]) ** 2 for i in range(m))
            corr.append(1 - 6 * d2 / (m * (m * m - 1)))
    inv = {k: (v[0] / v[1] if v[1] else float("nan"), v[1]) for k, v in pairs.items()}
    tot = [sum(v[0] for k, v in pairs.items() if k != "0~2%"), sum(v[1] for k, v in pairs.items() if k != "0~2%")]
    return dict(
        inversion=tot[0] / max(1, tot[1]),
        bands=inv,
        podium_share={lv: podium.get(lv, 0) / entries[lv] for lv in entries},
        sandbag_podium=sand_p[0] / max(1, sand_p[1]),
        slow_podium=slow_p[0] / max(1, slow_p[1]),
        honest_podium=honest_p[0] / max(1, honest_p[1]),
        effort_corr=sum(corr) / len(corr),
    )


def record_contest_fairness(people, week, rng, n_rounds=20):
    """기록 대회: 절대 기록 순위와 연령·성별 보정 순위에서 집단별 상위 10% 비중."""
    out = {}
    for mode in ("절대", "보정"):
        top = {}
        cnt = {}
        for _ in range(n_rounds):
            rows = []
            for r in people:
                t = five_k_time(real_vdot(r, week)) * (1 + rng.uniform(-0.015, 0.015))
                key = t if mode == "절대" else ag_time(r, t)
                grp = ("여" if r["female"] else "남") + ("20~34" if r["age"] < 35 else ("35~49" if r["age"] < 50 else "50~59"))
                rows.append((key, grp))
            rows.sort()
            k = max(1, len(rows) // 10)
            for i, (_, g) in enumerate(rows):
                cnt[g] = cnt.get(g, 0) + 1
                if i < k:
                    top[g] = top.get(g, 0) + 1
        out[mode] = {g: top.get(g, 0) / cnt[g] for g in sorted(cnt)}
    # 순위와 '타고난 조건을 뺀 실력(35세 남성 기준 VDOT)'의 순위상관
    for mode in ("절대", "보정"):
        cs = []
        for _ in range(n_rounds):
            rows = []
            for r in people:
                t = five_k_time(real_vdot(r, week)) * (1 + rng.uniform(-0.015, 0.015))
                key = t if mode == "절대" else ag_time(r, t)
                eq = r["vdot_eq0"] + r["vdot_gain"] * (1 - math.exp(-week / 20))
                rows.append((key, -eq))
            n = len(rows)
            ra = {i: k for k, i in enumerate(sorted(range(n), key=lambda i: rows[i][0]))}
            rb = {i: k for k, i in enumerate(sorted(range(n), key=lambda i: rows[i][1]))}
            d2 = sum((ra[i] - rb[i]) ** 2 for i in range(n))
            cs.append(1 - 6 * d2 / (n * (n * n - 1)))
        out["상관-" + mode] = sum(cs) / len(cs)
    return out
