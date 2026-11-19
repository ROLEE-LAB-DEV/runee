"""방 B 검수 질문(A-1·A-2) 답용: 장비 상한의 코스·거리·체급별 최악 조합과 유형별 승률.

    python sim/v03/gear_check.py        (약 8분)
결과: sim/v03/results/gear_check.md
"""
import sys, random, math, json
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass
from race import race, course, STRATS
from growth import STATS

T, PER = 3.0, 1.5
SEED = 20261119


def duel(lv, gA, gB, dist, kind, n, seed):
    """능력치 lv 8명 경주. A(장비 gA)가 B(장비 gB)보다 먼저 들어온 비율. A·B는 같은 작전(무작위)."""
    rng = random.Random(seed)
    w = 0
    crs = course(dist, kind)
    for _ in range(n):
        s = rng.choice(STRATS)
        ents = [dict(stats=[lv + g for g in gA], strat=s, name="A"), dict(stats=[lv + g for g in gB], strat=s, name="B")]
        ents += [dict(stats=[lv] * 5, strat=rng.choice(STRATS), name=str(i)) for i in range(6)]
        t = race(ents, crs, rng)
        w += t[0] < t[1]
    return w / n


def ci_hi(p, n):
    return p + 1.96 * math.sqrt(max(p * (1 - p), 1e-9) / n)


def allocs(total, per):
    out = {"고르게": [total / 5] * 5}
    for a in range(5):
        for b in range(a + 1, 5):
            g = [0.0] * 5
            g[a] = per
            g[b] = total - per
            out[f"{STATS[a]}+{per:g}·{STATS[b]}+{total - per:g}"] = g
    return out


def main():
    md = ["# 장비 상한 점검 — 방 B 검수 질문 답 (sim/v03/gear_check.py)", "",
          "가상 모델 결과이며 실제 예측이 아니다. 능력치가 같은 8명 경주에서 장비 쪽(A)이 맨몸 쌍둥이(B)보다 먼저 들어온 비율. A·B는 같은 작전(경주마다 무작위), 나머지 6명은 무작위 작전, 흔들림 ±2%, 컨디션 50.", ""]
    md.append(f"## 1. 코스·거리·체급별로 가장 유리한 조합 (상한 총 +{T:g}, 하나당 +{PER:g})")
    md.append("11가지 배분(고르게 + 두 능력치 몰기 10가지)을 각 300경주로 고른 뒤, 가장 높은 배분을 다른 씨앗 1,500경주로 다시 쟀다.")
    md.append("")
    md.append("| 체급 | 거리 | 코스 | 가장 유리한 배분 | 승률(1,500경주) | 95% 위쪽 |")
    md.append("|---|---|---|---|---|---|")
    worst = 0
    res = {}
    for lv, lvn in ((20, "초보(능력치 20)"), (60, "숙련(능력치 60)")):
        for dist, dn in ((5000, "5km"), (10000, "10km"), (21097, "하프")):
            for kind in ("평지", "언덕", "막판언덕"):
                best = (0, None, None)
                for name, g in allocs(T, PER).items():
                    p = duel(lv, g, [0] * 5, dist, kind, 300, SEED + hash((lv, dist, kind, name)) % 10000)
                    if p > best[0]:
                        best = (p, name, g)
                p2 = duel(lv, best[2], [0] * 5, dist, kind, 1500, SEED + 7)
                worst = max(worst, p2)
                res[f"{lv}-{dn}-{kind}"] = dict(alloc=best[1], p=p2)
                md.append(f"| {lvn} | {dn} | {kind} | {best[1]} | {p2 * 100:.1f}% | {ci_hi(p2, 1500) * 100:.1f}% |")
                print(lvn, dn, kind, best[1], round(p2, 3), flush=True)
    md.append("")
    md.append(f"가장 높은 값: **{worst * 100:.1f}%**")
    md.append("")
    md.append("## 2. 잠정 상한(총 +8, 하나당 +4)에서 가장 유리한 조합 — 비교용 (5km, 각 1,000경주)")
    md.append("")
    md.append("| 체급 | 코스 | 배분 | 승률 |")
    md.append("|---|---|---|---|")
    for lv in (20, 60):
        for kind, g, name in (("평지", [0, 4, 4, 0, 0], "지속력+4·지구력+4"), ("막판언덕", [0, 0, 0, 4, 4], "스퍼트+4·각력+4")):
            p = duel(lv, g, [0] * 5, 5000, kind, 1000, SEED + 11)
            res[f"old-{lv}-{kind}"] = p
            md.append(f"| {lv} | {kind} | {name} | {p * 100:.1f}% |")
    md.append("")
    md.append("## 3. 유형별 맞대결 (방 B 1-1 표의 비율, 상한 T 기준, 5·10km 평지·언덕 각 400경주 평균)")
    md.append("배분은 가장 센 몰기(지구력·스퍼트 순서로 하나당 상한까지)로 같게 했다.")
    md.append("")
    md.append("| 체급 | A | B | A 승률 |")
    md.append("|---|---|---|---|")

    def gear(frac):
        tot = T * frac
        g = [0.0] * 5
        for s in (2, 3, 1, 0, 4):
            a = min(PER, tot)
            g[s] = a
            tot -= a
        return g
    pairs = [("돈 쓰고 꾸준히(T의 90%)", 0.9, "돈 안 쓰고 꾸준히(T의 80%)", 0.8),
             ("돈 쓰고 꾸준히(T의 90%)", 0.9, "돈 안 쓰고 꾸준히(T의 90%)", 0.9),
             ("꾸준히 다 모음(T의 100%)", 1.0, "돈만 씀(T의 60%)", 0.6),
             ("돈만 씀(T의 60%)", 0.6, "장비 없음", 0.0)]
    for lv in (20, 60):
        for an, af, bn, bf in pairs:
            ps = []
            k = 0
            for dist in (5000, 10000):
                for kind in ("평지", "언덕"):
                    k += 1
                    ps.append(duel(lv, gear(af), gear(bf), dist, kind, 400, SEED + 100 + k))
            p = sum(ps) / len(ps)
            res[f"type-{lv}-{an}-{bn}"] = p
            md.append(f"| {lv} | {an} | {bn} | {p * 100:.1f}% |")
            print(lv, an, bn, round(p, 3), flush=True)
    md.append("")
    md.append("## 4. 흔들림과 조 인원에 따른 최악 조건 (반대 검토 2차 지적)")
    md.append("능력치 20, 컨디션 65, 모두 균형, 5km 평지, 장비 쪽 지구력+1.5·스퍼트+1.5, 각 2,000경주.")
    md.append("")
    md.append("| 흔들림 | 조 인원 | 장비 쪽 승률 | 95% 위쪽 |")
    md.append("|---|---|---|---|")
    import copy
    import race as racemod
    for sig in (0.01, 0.015, 0.02):
        for size in (4, 8):
            P = copy.deepcopy(racemod.RP)
            P["sigma"] = sig
            rng = random.Random(SEED + 300)
            w = 0
            g = [0, 0, PER, T - PER, 0]
            for _ in range(2000):
                ents = [dict(stats=[20 + x for x in g], strat="균형", cond=65, name="A"), dict(stats=[20] * 5, strat="균형", cond=65, name="B")]
                ents += [dict(stats=[20] * 5, strat="균형", cond=65, name=str(i)) for i in range(size - 2)]
                t = race(ents, course(5000), rng, P)
                w += t[0] < t[1]
            p = w / 2000
            res[f"sigma-{sig}-{size}"] = p
            md.append(f"| ±{sig * 100:g}% | {size}명 | {p * 100:.1f}% | {ci_hi(p, 2000) * 100:.1f}% |")
            print("sigma", sig, size, round(p, 3), flush=True)
    md.append("")
    (HERE / "results" / "gear_check.md").write_text("\n".join(md), encoding="utf-8")
    (HERE / "results" / "gear_check.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
