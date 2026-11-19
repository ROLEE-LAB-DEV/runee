"""runee v0.3 균형 시뮬레이션 전체 실행.

    python sim/v03/run.py          (전체, 약 2~4분)
    python sim/v03/run.py --quick  (경주 횟수를 줄인 빠른 점검)

결과: sim/v03/results/결과표.md, sim/v03/results/summary.json, sim/v03/results/sample_race.json
모든 숫자는 가상 모델의 결과이며 실제 러너에 대한 예측이 아니다.
"""
import sys, os, json, random, time, copy, statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

import growth
from growth import STATS, display, mastery_avg, mastery, form
import population as pop
import race as racemod
from race import race, course, STRATS
import contests

QUICK = "--quick" in sys.argv
SEED = 20261118
OUT = HERE / "results"
OUT.mkdir(exist_ok=True)
MD = []
SUM = {}


def md(s=""):
    MD.append(s)


def table(header, rows):
    md("| " + " | ".join(header) + " |")
    md("|" + "---|" * len(header))
    for r in rows:
        md("| " + " | ".join(str(x) for x in r) + " |")
    md()


def pct(x, d=1):
    return f"{x * 100:.{d}f}%"


def mean(xs):
    return sum(xs) / len(xs) if xs else float("nan")


def q(xs, p):
    s = sorted(xs)
    return s[min(len(s) - 1, max(0, int(round(p * (len(s) - 1)))))]


TARGET = {"초보": {4: 18, 12: 27, 26: 36, 52: 45}, "중급": {4: 21, 12: 32, 26: 44, 52: 54}, "상급": {4: 23, 12: 35, 26: 48, 52: 60}}

# 외형 단계 문턱(숙련 평균). 초보가 약 3주·10주·반년·1년 남짓에 닿도록 정했다(중·상급은 더 빠름).
STAGE_TH = [0, 4, 10, 20, 30]
GEAR_CAP = (3, 1.5)   # 장비 보정 추천 상한: 총량, 능력치 하나당 (점)


def stage_of(m):
    s = 1
    for k, th in enumerate(STAGE_TH):
        if m >= th:
            s = k + 1
    return s


def avg_display(snap):
    return mean(display(snap[0], snap[1]))


# ---------------------------------------------------------------- A. 성장
def part_growth():
    t0 = time.time()
    P = pop.population(300, SEED)
    md("## A. 성장")
    md()
    md(f"가상 러너 {len(P)}명 × 52주. 초보 50% · 중급 35% · 상급 15%. 결석(주마다 20/15/10% 확률로 한 번 빠짐)과 장기 휴식(20%가 2~8주)을 포함한 평균이다.")
    md()
    rows = []
    res = {}
    for lv in ["초보", "중급", "상급"]:
        g = [p for p in P if p["level"] == lv]
        row = [lv, len(g)]
        res[lv] = {}
        for w in (4, 12, 26, 52):
            vals = [avg_display(p["snaps"][w - 1]) for p in g]
            res[lv][w] = mean(vals)
            row.append(f"{mean(vals):.1f} / {TARGET[lv][w]} ({q(vals, 0.1):.0f}~{q(vals, 0.9):.0f})")
        # 2년째 기울기 추정: 52주 숙련 기울기(마지막 8주)
        sl = mean([(mastery_avg(p["snaps"][51][0]) - mastery_avg(p["snaps"][43][0])) / 8 for p in g])
        row.append(f"+{sl:.2f}/주")
        rows.append(row)
    md("### A-1. 능력치 평균(다섯 능력치) — 실제 / 목표 (하위 10%~상위 10%)")
    table(["집단", "인원", "4주", "12주", "26주", "52주", "52주 무렵 성장 속도"], rows)
    SUM["growth_curve"] = res

    md("### A-0. 같은 달리기를 나눠 저장해도 경험치가 같은가")
    def _tot(sessions, prevhard=False):
        st = growth.GrowthState(5.0)
        st.end_day(0)
        if prevhard:
            st.run(1, [0, 0, 0, 20, 0], 4, 0)
        st.end_day(1)
        before = sum(st.X)
        for z, d in sessions:
            st.run(2, z, d, 0)
        st.end_day(2)
        return sum(st.X) - before
    rows = [["Z2 50분 10km(최근 최장 5km)", f"{_tot([([0, 50, 0, 0, 0], 10)]):.2f}", f"{_tot([([0, 25, 0, 0, 0], 5)] * 2):.2f}"],
            ["전날 고강도 뒤 Z4 20분", f"{_tot([([0, 0, 0, 20, 0], 4)], True):.2f}", f"{_tot([([0, 0, 0, 10, 0], 2)] * 2, True):.2f}"]]
    table(["상황", "한 기록", "둘로 나눈 기록"], rows)

    md("### A-2. 52주 능력치별 평균")
    rows = []
    for lv in ["초보", "중급", "상급"]:
        g = [p for p in P if p["level"] == lv]
        d = [display(*p["snaps"][51][:2]) for p in g]
        rows.append([lv] + [f"{mean([x[s] for x in d]):.1f}" for s in range(5)])
    table(["집단"] + STATS, rows)

    md("### A-3. 한도에 걸린 비율 (달리기 횟수 기준, 겹칠 수 있음)")
    rows = []
    for lv in ["초보", "중급", "상급"]:
        g = [p for p in P if p["level"] == lv]
        c = {}
        lost = {}
        for p in g:
            for k, v in p["state"].cnt.items():
                c[k] = c.get(k, 0) + v
            for k, v in p["state"].lost.items():
                lost[k] = lost.get(k, 0) + v
        ses = c["sessions"]
        rows.append([lv, ses, pct(c["daily_cut"] / ses), pct(c["weekly_cut"] / ses), pct(c["ramp_cut"] / ses), pct(c["spike_cut"] / ses),
                     f"{c['easy_bonus'] / len(g):.0f}주"])
    table(["집단", "달리기 수", "하루 한도", "주간 한도", "주간 급증", "거리 110% 초과", "쉬운 주 보너스(1인 평균)"], rows)

    # A-4. 극단 유형
    rng = random.Random(SEED + 1)
    ext = {}
    for lv in ["무리형", "주말몰아형"]:
        vals = []
        mins = []
        for i in range(30):
            r = pop.make_runner(rng, lv, breaks=False, absences=False)
            st, sn = pop.simulate(r, rng)
            vals.append(avg_display(sn[51]))
        ext[lv] = mean(vals)
    md("### A-4. 많이 달리는 사람이 무조건 최강이 되지 않는가")
    P_min = {"초보": "주 2~3회 × 30~40분, 주 약 90분", "중급": "주 3~4회 × 40~60분, 주 약 190분", "상급": "주 5~6회 × 45~75분, 주 약 340분",
             "무리형": "매일 70~100분(고강도 35%), 주 약 600분", "주말몰아형": "주말 2회 × 90분, 주 약 180분"}
    rows = [[lv, P_min[lv], f"{res[lv][52]:.1f}"] for lv in ["초보", "중급", "상급"]]
    rows += [[lv, P_min[lv], f"{ext[lv]:.1f}"] for lv in ["무리형", "주말몰아형"]]
    table(["유형", "주간 달리기(대략)", "52주 능력치 평균"], rows)
    SUM["extremes"] = ext

    # A-5. 워치 유무
    md("### A-5. 워치 없는 사람이 불리하지 않은가 (52주 평균)")
    md("폰만 쓰는 사람은 구간 판정이 10% 확률로 한 칸 낮게, 5% 확률로 한 칸 높게 읽힌다고 가정했다(워치는 각 3%).")
    md()
    rows = []
    for lv in ["초보", "중급", "상급"]:
        a = [avg_display(p["snaps"][51]) for p in P if p["level"] == lv and p["watch"]]
        b = [avg_display(p["snaps"][51]) for p in P if p["level"] == lv and not p["watch"]]
        rows.append([lv, f"{mean(a):.1f} ({len(a)}명)", f"{mean(b):.1f} ({len(b)}명)", f"{mean(b) - mean(a):+.1f}"])
    table(["집단", "워치", "폰만", "차이"], rows)

    # A-6. 쉬었다 돌아오기
    md("### A-6. 쉬었다 돌아오기 (꾸준한 중급 30명, 26주 달린 뒤 쉬고 같은 패턴으로 복귀)")
    rows = []
    rr = {}
    for buf in (True, False):
        R = copy.deepcopy(growth.RULES)
        if not buf:
            R["return_speed"] = 1.0
        for gap in (2, 4, 8):
            rng = random.Random(SEED + gap)
            drops, recs, mdrop = [], [], []
            for i in range(30):
                r = pop.make_runner(rng, "중급", breaks=False, absences=False)
                r["brk"] = (26, 26 + gap)
                old = growth.RULES
                growth.RULES = R
                # GrowthState.run/end_day 기본 인자가 RULES 를 잡고 있으므로 직접 넘긴다
                st = growth.GrowthState(typical_long_km=pop.typical_long(r))
                snaps = []
                for w in range(52):
                    sess = {d: (z, dist, elev) for d, z, dist, elev in pop.week_sessions(rng, r, w)}
                    for d in range(7):
                        day = w * 7 + d
                        if d in sess:
                            z, dist, elev = sess[d]
                            st.run(day, z, dist, elev, R)
                        st.end_day(day, R=R)
                    snaps.append((list(st.X), list(st.wd), st.C))
                growth.RULES = old
                pre = avg_display(snaps[25])
                low = avg_display(snaps[26 + gap - 1])
                drops.append(pre - low)
                rec = None
                for w in range(26 + gap, 52):
                    if avg_display(snaps[w]) >= pre:
                        rec = w - (26 + gap) + 1
                        break
                recs.append(rec if rec is not None else 99)
            key = ("완충" if buf else "완충 없음", gap)
            rr[f"{key[0]}-{gap}"] = dict(drop=mean(drops), rec_med=statistics.median(recs))
            rows.append([key[0], f"{gap}주", f"{mean(drops):.1f}점", f"{statistics.median(recs):.0f}주" if statistics.median(recs) < 99 else "26주 안에 못 돌아옴"])
    table(["복귀 규칙", "쉰 기간", "쉬는 동안 줄어든 평균", "쉬기 전 수준 회복(중앙값)"], rows)
    SUM["return"] = rr

    # 휴식 모드
    rng = random.Random(SEED + 99)
    d1 = []
    for i in range(20):
        r = pop.make_runner(rng, "중급", breaks=False, absences=False)
        r["brk"] = (26, 30)
        st, sn = pop.simulate(r, rng, rest_mode_weeks=set(range(26, 30)))
        d1.append(avg_display(sn[25]) - avg_display(sn[29]))
    md(f"- 휴식 모드(부상·여행 등으로 이용자가 켬)로 4주 쉬면 줄어든 평균: **{mean(d1):.2f}점** (단련이 멈춘다).")
    md()

    # A-7. 컨디션
    md("### A-7. 컨디션 (성장값이 아닌 상태값, 보통 50)")
    rows = []
    for lv in ["초보", "중급", "상급"]:
        g = [p for p in P if p["level"] == lv]
        cs = [sn[2] for p in g for sn in p["snaps"][4:]]
        rows.append([lv, f"{mean(cs):.1f}", f"{q(cs, 0.1):.0f}~{q(cs, 0.9):.0f}"])
    brk = [p for p in P if p["brk"]]
    cs_brk = [p["snaps"][p["brk"][1] - 1][2] for p in brk if p["brk"][1] - p["brk"][0] >= 2]
    rows.append(["장기 휴식 마지막 주", f"{mean(cs_brk):.1f}", f"{q(cs_brk, 0.1):.0f}~{q(cs_brk, 0.9):.0f}"])
    table(["집단", "평균", "하위 10%~상위 10%"], rows)

    # A-8. 외형 단계
    md("### A-8. 외형 단계에 닿는 주차 (숙련 평균 기준, 중앙값)")
    md("문턱(숙련 평균): " + " / ".join(f"{k + 1}단계 {th}" for k, th in enumerate(STAGE_TH)))
    md()
    rows = []
    stage_weeks = {}
    for lv in ["초보", "중급", "상급"]:
        g = [p for p in P if p["level"] == lv]
        row = [lv]
        stage_weeks[lv] = {}
        for k in range(1, 5):
            ws = []
            for p in g:
                hit = None
                for w in range(52):
                    if mastery_avg(p["snaps"][w][0]) >= STAGE_TH[k]:
                        hit = w + 1
                        break
                ws.append(hit if hit else 999)
            med = statistics.median(ws)
            reached = sum(1 for x in ws if x < 999) / len(ws)
            stage_weeks[lv][k + 1] = med
            row.append(f"{med:.0f}주" if med < 999 else f"52주 넘음({pct(reached, 0)} 도달)")
        rows.append(row)
    table(["집단", "2단계", "3단계", "4단계", "5단계"], rows)
    SUM["stage_weeks"] = stage_weeks
    SUM["stage_th"] = STAGE_TH
    md(f"(성장 부분 실행 {time.time() - t0:.1f}초)")
    md()
    return P


# ---------------------------------------------------------------- B. 캐릭터 경주
TYPES = {"균형형": [50, 50, 50, 50, 50], "지구력형": [50, 50, 70, 30, 50], "스퍼트형": [50, 50, 30, 70, 50],
         "심폐형": [70, 50, 50, 50, 30], "각력형": [50, 50, 50, 30, 70]}


def rel_wins(stats, crs, rng, n):
    wins = {s: 0 for s in STRATS}
    picks = {s: 0 for s in STRATS}
    for r in range(n):
        ss = [STRATS[(r + i) % 3] for i in range(8)]
        rng.shuffle(ss)
        t = race([dict(stats=stats, strat=s, name=str(i)) for i, s in enumerate(ss)], crs, rng)
        wins[ss[min(range(8), key=lambda i: t[i])]] += 1
        for s in ss:
            picks[s] += 1
    return {s: wins[s] / picks[s] * 8 for s in STRATS}


def recommend(stats):
    """내 능력치 모양에 맞춘 작전(자기 평균과 비교). 화면의 '코치 한마디' 후보."""
    c, t, e, s, l = stats
    m = sum(stats) / 5
    if s - m >= 4 and s >= e:
        return "추입"
    if e - m >= 4 or c - m >= 4:
        return "선행"
    return "균형"


def part_race(P):
    t0 = time.time()
    n = 60 if QUICK else 200
    rng = random.Random(SEED + 7)
    md("## B. 캐릭터 대회(능력치만)")
    md()
    md("### B-1. 같은 능력치 8명, 작전을 섞었을 때 작전별 상대 우승률 (1.00 = 공평, 8명 중 1명 꼴)")
    md(f"조건마다 {n}경주. 흔들림 ±{racemod.RP['sigma'] * 100:.1f}%.")
    md()
    rows = []
    b1 = {}
    for tn, st in TYPES.items():
        for D, name in ((5000, "5km"), (10000, "10km"), (21097, "하프")):
            for kind in ("평지", "언덕"):
                rv = rel_wins(st, course(D, kind), rng, n)
                b1[f"{tn}-{name}-{kind}"] = rv
                best = max(rv, key=rv.get)
                rows.append([tn, name, kind] + [f"{rv[s]:.2f}" for s in STRATS] + [best])
    table(["유형", "거리", "코스", "선행", "균형", "추입", "가장 유리"], rows)
    avg = {s: mean([v[s] for v in b1.values()]) for s in STRATS}
    md("전체 평균: " + ", ".join(f"{s} {avg[s]:.2f}" for s in STRATS))
    md()
    SUM["strategy_by_type"] = b1

    md("### B-2. 상대 일곱 명이 모두 같은 작전일 때 내 작전별 상대 우승률 (균형형, 5km 평지)")
    rows = []
    b2 = {}
    nn = 60 if QUICK else 300
    for opp in STRATS:
        row = [f"상대 모두 {opp}"]
        for me in STRATS:
            w = 0
            for r in range(nn):
                t = race([dict(stats=[50] * 5, strat=me, name="me")] + [dict(stats=[50] * 5, strat=opp, name=str(i)) for i in range(7)], course(5000), rng)
                w += min(range(8), key=lambda i: t[i]) == 0
            b2[f"{opp}-{me}"] = w / nn * 8
            row.append(f"{w / nn * 8:.2f}")
        rows.append(row)
    table(["상대", "나: 선행", "나: 균형", "나: 추입"], rows)
    SUM["field"] = b2

    md("### B-3. 실제에 가까운 조(26주·52주 가상 러너, 능력치 평균 10점 단위 체급 안에서 무작위 8명, 작전은 무작위)")
    rows = []
    b3 = {}
    for wk in (26, 52):
        stats_all = [display(*p["snaps"][wk - 1][:2]) for p in P]
        conds = [p["snaps"][wk - 1][2] for p in P]
        # 실제 운영처럼 10점 단위 체급 안에서 무작위로 8명
        bands = {}
        for i in range(len(P)):
            bands.setdefault(int(mean(stats_all[i]) // 10), []).append(i)
        for sig in (0.01, 0.02, 0.03):
            for mode in ("무작위 작전",):
                RP = copy.deepcopy(racemod.RP)
                RP["sigma"] = sig
                lead = ups = tot = 0
                strat_w = {s: 0 for s in STRATS}
                strat_p = {s: 0 for s in STRATS}
                rounds = 2 if QUICK else 8
                for _ in range(rounds):
                    groups = []
                    for b, mem in bands.items():
                        mem = list(mem)
                        rng.shuffle(mem)
                        groups += [mem[i:i + 8] for i in range(0, len(mem) - 7, 8)]
                    for gi in groups:
                        ss = [rng.choice(STRATS) if mode == "무작위 작전" else recommend(stats_all[i]) for i in gi]
                        t = race([dict(stats=stats_all[i], strat=s, cond=conds[i], name=str(k)) for k, (i, s) in enumerate(zip(gi, ss))], course(5000), rng, RP)
                        order = sorted(range(8), key=lambda k: t[k])
                        avgs = [mean(stats_all[i]) for i in gi]
                        top = max(range(8), key=lambda k: avgs[k])
                        lead += order[0] == top
                        bottom = set(sorted(range(8), key=lambda k: avgs[k])[:4])
                        ups += any(k in bottom for k in order[:3])
                        tot += 1
                        strat_w[ss[order[0]]] += 1
                        for s in ss:
                            strat_p[s] += 1
                share = {s: strat_w[s] / tot for s in STRATS}
                b3[f"{wk}-{sig}-{mode}"] = dict(lead=lead / tot, upset=ups / tot, share=share, pick={s: strat_p[s] / (tot * 8) for s in STRATS})
                rows.append([f"{wk}주", f"±{sig * 100:.0f}%", mode, pct(lead / tot, 0), pct(ups / tot, 0),
                             " / ".join(f"{s} {pct(share[s], 0)}" for s in STRATS),
                             " / ".join(f"{pct(strat_p[s] / (tot * 8), 0)}" for s in STRATS)])
    table(["시점", "흔들림", "작전 고르기", "능력치 1위 우승", "하위 절반 입상 경주", "우승 작전 비중(선행/균형/추입)", "고른 비율"], rows)
    SUM["realistic"] = b3

    # 관전용 견본
    rng2 = random.Random(SEED + 11)
    stats_all = [display(*p["snaps"][25][:2]) for p in P]
    idx = sorted(range(len(P)), key=lambda i: mean(stats_all[i]))[120:128]
    ents = [dict(stats=[round(x, 1) for x in stats_all[i]], strat=STRATS[k % 3], cond=round(P[i]["snaps"][25][2]), name=f"러너{k + 1}") for k, i in enumerate(idx)]
    times, rec = race(ents, course(5000, "막판언덕"), rng2, record=True)
    sample = dict(
        format="runee-race-replay/0.1",
        race=dict(kind="캐릭터 대회", dist_m=5000, course="막판언덕", seed=SEED + 11, sigma=racemod.RP["sigma"], engine="sim/v03/race.py"),
        entrants=[dict(name=e["name"], stats=dict(zip(STATS, e["stats"])), strat=e["strat"], cond=e["cond"]) for e in ents],
        checkpoints=rec["checkpoints"],
        events=rec["events"],
        result=[dict(rank=k + 1, name=ents[i]["name"], time_s=round(times[i], 1)) for k, i in enumerate(sorted(range(8), key=lambda i: times[i]))],
        playback=dict(seconds=45, rule="체크포인트 20개를 2.25초씩. 이벤트는 해당 체크포인트에서 자막으로."),
    )
    (OUT / "sample_race.json").write_text(json.dumps(sample, ensure_ascii=False, indent=1), encoding="utf-8")
    md(f"관전용 구간 자료 견본: `sim/v03/results/sample_race.json` (체크포인트 {len(rec['checkpoints'])}개, 이벤트 {len(rec['events'])}개)")
    md()
    md(f"(경주 부분 실행 {time.time() - t0:.1f}초)")
    md()


# ---------------------------------------------------------------- C. 장비
def twin_rate(level, gear, rng, n):
    """능력치가 같은 8명 중 장비 쌍둥이와 맨몸 쌍둥이. 장비 쪽이 앞서 들어온 비율."""
    w = 0
    for r in range(n):
        st = [level] * 5
        gs = [level + g for g in gear]
        s_twin = rng.choice(STRATS)
        ents = [dict(stats=gs, strat=s_twin, name="G"), dict(stats=st, strat=s_twin, name="N")]
        ents += [dict(stats=st, strat=rng.choice(STRATS), name=str(i)) for i in range(6)]
        t = race(ents, course(rng.choice([5000, 10000]), rng.choice(["평지", "언덕"])), rng)
        w += t[0] < t[1]
    return w / n


def part_gear():
    t0 = time.time()
    n = 80 if QUICK else 400
    rng = random.Random(SEED + 21)
    md("## C. 장비 보정 상한")
    md()
    md(f"능력치가 같은 8명 경주에 장비를 낀 쌍둥이와 맨몸 쌍둥이를 넣고(같은 작전), 장비 쪽이 먼저 들어온 비율. 거리 5·10km, 평지·언덕 무작위. 조건마다 {n}경주(95% 오차 약 ±{1.96 * (0.25 / n) ** 0.5 * 100:.0f}%p).")
    md()
    res = {}
    rows = []
    for lv in (30, 60):
        row = [f"능력치 {lv}"]
        res[lv] = {}
        res[lv]["0"] = twin_rate(lv, [0] * 5, rng, n)
        row.append(pct(res[lv]["0"], 0))
        for s in range(5):
            g = [0] * 5
            g[s] = 4
            v = twin_rate(lv, g, rng, n)
            res[lv][f"{STATS[s]}+4"] = v
            row.append(pct(v, 0))
        rows.append(row)
    table(["수준", "장비 없음"] + [f"{s} +4만" for s in STATS], rows)

    md("### 총량을 고르게 나눴을 때와 가장 센 두 능력치에 몰았을 때")
    rows = []
    for lv in (30, 60):
        for T in (6, 8, 10):
            u = twin_rate(lv, [T / 5] * 5, rng, n)
            # 가장 값진 두 능력치(지속력·심폐력 또는 지구력)에 능력치 하나당 상한 4까지 몰기
            g = [0] * 5
            left = T
            for s in (1, 2, 0, 3, 4):
                a = min(4, left)
                g[s] = a
                left -= a
            c = twin_rate(lv, g, rng, n)
            res[lv][f"고르게{T}"] = u
            res[lv][f"몰기{T}"] = c
            rows.append([f"능력치 {lv}", f"+{T}점", pct(u, 0), pct(c, 0), "/".join(str(round(x, 1)) for x in g)])
    table(["수준", "총량", "고르게 나눔", "몰아 넣음(하나당 ≤4)", "몰아 넣은 배분(심폐/지속/지구/스퍼트/각력)"], rows)
    md(f"### 추천 상한 검증: 총량 +{GEAR_CAP[0]}점, 능력치 하나당 +{GEAR_CAP[1]}점")
    md("두 능력치에 몰 수 있는 10가지 조합을 모두 시험했다. 표는 고르게 나눈 경우와 10가지 중 가장 높은 값.")
    md()
    rows = []
    for lv in (30, 60):
        T, per = GEAR_CAP
        u = twin_rate(lv, [T / 5] * 5, rng, n)
        worst = (0, None)
        for a in range(5):
            for b in range(a + 1, 5):
                g = [0] * 5
                g[a] = per
                g[b] = T - per
                v = twin_rate(lv, g, rng, n)
                if v > worst[0]:
                    worst = (v, f"{STATS[a]}+{per}·{STATS[b]}+{T - per}")
        single = max(twin_rate(lv, [per if k == s_ else 0 for k in range(5)], rng, n) for s_ in range(5))
        res[lv]["추천-고르게"] = u
        res[lv]["추천-최악"] = worst[0]
        res[lv]["추천-하나+3최대"] = single
        rows.append([f"능력치 {lv}", pct(u, 0), f"{pct(worst[0], 0)} ({worst[1]})", pct(single, 0)])
    table(["수준", f"고르게(각 +{GEAR_CAP[0] / 5:.1f})", "두 능력치에 몰기 최댓값", f"한 능력치 +{GEAR_CAP[1]} 최댓값"], rows)
    md("### 최악 조건 검증(반대 검토 지적): 능력치 20, 컨디션 65(흔들림 작음), 8명 모두 균형, 5km 평지")
    from _gearworst import twin as twin_worst
    T, per = GEAR_CAP
    rows = []
    nn = 300 if QUICK else 1500
    worst_all = 0
    for name, g in (("고르게", [T / 5] * 5), ("지구력+스퍼트", [0, 0, per, T - per, 0]), ("지속력+지구력", [0, per, T - per, 0, 0]),
                    ("심폐력+지구력", [per, 0, T - per, 0, 0]), ("지구력+각력", [0, 0, per, 0, T - per])):
        p_, hi = twin_worst(20, g, nn, SEED + 41)
        worst_all = max(worst_all, p_)
        rows.append([name, pct(p_, 1), pct(hi, 1)])
    table(["배분", "장비 쪽 승률", "95% 위쪽"], rows)
    res["최악조건-최대"] = worst_all
    SUM["gear"] = res
    md(f"(장비 부분 실행 {time.time() - t0:.1f}초)")
    md()


# ---------------------------------------------------------------- D·E. 합산·기록 대회
def part_contests(P):
    t0 = time.time()
    rng = random.Random(SEED + 31)
    md("## D. 합산 대회 3안 비교 (26주 시점 가상 러너, 5km)")
    md()
    md("운영 순서대로 시험한다: ① 접수 때 **지난 기록(4주 전)**으로 실력 체급을 고정 ② 10%는 지난 기록을 일부러 8% 느리게 냈고(체급 낮추기), 다른 10%는 이번 대회를 일부러 5% 천천히 달렸다 ③ '즉시 승급'은 등록 기록과 이번 기록 중 빠른 쪽으로 체급을 정한다(빠르면 바로 위로, 늦어도 내려가지 않음) ④ ㄷ안은 출발 간격을 경주 엔진에 실제로 넣는다 ⑤ 남는 사람은 앞 조부터 한 명씩 더해 8~9명 조로 만든다(입상은 3위까지) ⑥ 대회 주간에 달리지 않은 사람은 빠진다.")
    md()
    md("- 역전율: 이번 대회 보정 기록이 2% 넘게 느린 사람이 더 높은 순위를 받은 짝의 비율. 오른쪽은 차이 구간별 역전율(짝 수).")
    md("- 입상률: 3위 안에 든 비율(8명 조라 공평하면 37.5%). '느리게 등록'은 일부러 체급을 낮춘 사람의 입상률.")
    md("- 노력 상관: 대회 주간에 실제로 인정된 경험치와 순위의 순위상관(능력치의 단련 지표와 따로 잰 값).")
    md()
    data = contests.entrant_data(P, 26, rng, display)
    sf = lambda e: rng.choice(STRATS)
    rows = []
    out = {}
    opts = [("ㄱ", dict(w_real=0.7), "ㄱ 가중합(실제 70 : 캐릭터 30)"),
            ("ㄱ", dict(w_real=0.5), "ㄱ 가중합(실제 50 : 캐릭터 50)"),
            ("ㄴ", dict(), "ㄴ 그날 힘(대회 주간 훈련으로 능력치 최대 +8%)"),
            ("ㄷ", dict(H=1.0), "ㄷ 출발 핸디캡(차이만큼 앞에서 출발)"),
            ("ㄷ", dict(H=0.5), "ㄷ 출발 핸디캡(차이의 절반)")]
    rounds = 1 if QUICK else 4
    GN = {False: "모두 섞음", "reg": "실력 체급(지난 기록)", "promote": "실력 체급 + 즉시 승급"}
    for grouped in (False, "reg", "promote"):
        for opt, kw, name in opts:
            r = contests.evaluate(data, opt, rng, grouped, sf, n_rounds=rounds, **kw)
            out[f"{GN[grouped]}-{name}"] = r
            ps = r["podium_share"]
            bands = " / ".join(f"{k} {pct(v[0], 0)}({v[1]})" for k, v in r["bands"].items())
            rows.append([GN[grouped], name, pct(r["inversion"], 0), bands,
                         " / ".join(f"{pct(ps.get(lv, 0), 0)}" for lv in ["초보", "중급", "상급"]),
                         f"{pct(r['sandbag_podium'], 0)} / {pct(r['slow_podium'], 0)} / {pct(r['honest_podium'], 0)}", f"{r['effort_corr']:.2f}"])
    table(["조 편성", "방식", "역전율(2% 넘는 짝)", "차이 구간별 역전율(짝 수)", "입상률 초보/중급/상급", "입상률 느리게 등록 / 대회에서 천천히 / 정직", "노력 상관"], rows)
    SUM["combined"] = out

    md("## E. 기록 대회: 연령·성별 보정 산식 검산")
    md("가상 모델에서 나이·성별에 따른 기록 차이를 넣고, 보정 계수로 되돌렸을 때의 결과다(모델이 넣은 차이를 모델이 지우는 확인이라, 실제 공정성 증명은 아니다).")
    md()
    fr = contests.record_contest_fairness(P, 26, rng, 5 if QUICK else 20)
    groups = sorted(fr["절대"])
    table(["순위 방식", "실력(나이·성별 뺀 값)과 순위상관"] + [f"{g} 상위10% 비율" for g in groups],
          [[m, f"{fr['상관-' + m]:.2f}"] + [pct(fr[m][g], 0) for g in groups] for m in ("절대", "보정")])
    md("집단별 비율은 집단마다 인원이 25명 안팎이고 초보·상급 비율이 달라 흔들린다. 순위상관이 핵심 지표다.")
    md()
    SUM["record_fairness"] = fr
    md(f"(대회 부분 실행 {time.time() - t0:.1f}초)")
    md()


def main():
    t0 = time.time()
    md("# runee v0.3 균형 시뮬레이션 결과")
    md()
    md(f"`python sim/v03/run.py` {'--quick ' if QUICK else ''}실행 결과. 시드 {SEED}. **가상 모델의 결과이며 실제 러너에 대한 예측이 아니다.**")
    md()
    md("숙련·단련 곡선 상수: " + ", ".join(f"{k}={v}" for k, v in growth.CURVE.items()))
    md()
    P = part_growth()
    print("A 끝", round(time.time() - t0, 1), flush=True)
    part_race(P)
    print("B 끝", round(time.time() - t0, 1), flush=True)
    part_gear()
    print("C 끝", round(time.time() - t0, 1), flush=True)
    part_contests(P)
    print("D 끝", round(time.time() - t0, 1), flush=True)
    md(f"전체 실행 {time.time() - t0:.1f}초")
    (OUT / ("결과표-quick.md" if QUICK else "결과표.md")).write_text("\n".join(MD), encoding="utf-8")
    (OUT / ("summary-quick.json" if QUICK else "summary.json")).write_text(json.dumps(SUM, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print("저장:", OUT)


if __name__ == "__main__":
    main()
