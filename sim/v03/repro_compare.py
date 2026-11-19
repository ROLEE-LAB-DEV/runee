"""독립 재현 비교: sim/v03 엔진(기준)으로 codex-재현/cases.json 을 풀고, codex-재현/out.json 과 견준다.

    python sim/v03/repro_compare.py
결과: sim/v03/results/repro_ref.json, sim/v03/results/재현비교.md
"""
import sys, json, random
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass
from growth import GrowthState, display, mastery_avg
from race import race, course

STAGE_TH = [0, 4, 10, 20, 30]


def stage(X):
    m = mastery_avg(X)
    return max(k + 1 for k, th in enumerate(STAGE_TH) if m >= th)


def reference(cases):
    out = {"growth": {}, "races": {}}
    for g in cases["growth"]:
        st = GrowthState(g["typical_long_km"])
        by_day = {}
        for s in g["sessions"]:
            by_day.setdefault(s["day"], []).append(s)
        rep = {}
        for day in range(g["days"]):
            for s in by_day.get(day, []):
                st.run(day, s["minutes"], s["dist_km"], s["elev_m"])
            st.end_day(day, rest_mode=day in g["rest_mode_days"])
            if day in g["report_days"]:
                rep[str(day)] = dict(X=list(st.X), wd=list(st.wd), C=st.C, display=display(st.X, st.wd), stage=stage(st.X))
        out["growth"][g["id"]] = rep
    for r in cases["races"]:
        rng = random.Random(r["seed"])
        t = race([dict(stats=e["stats"], strat=e["strat"], cond=e.get("cond", 50), delay=e.get("delay", 0.0), name=e["name"]) for e in r["entrants"]],
                 course(r["dist_m"], r["course"]), rng)
        out["races"][r["id"]] = {e["name"]: tt for e, tt in zip(r["entrants"], t)}
    return out


def rel(a, b):
    return abs(a - b) / max(1e-9, abs(b)) if b else abs(a)


def main():
    cases = json.loads((HERE / "codex-재현" / "cases.json").read_text(encoding="utf-8"))
    ref = reference(cases)
    (HERE / "results" / "repro_ref.json").write_text(json.dumps(ref, ensure_ascii=False, indent=1), encoding="utf-8")
    outp = HERE / "codex-재현" / "out.json"
    if not outp.exists():
        print("codex-재현/out.json 없음 — 기준 답만 저장")
        return
    got = json.loads(outp.read_text(encoding="utf-8"))
    md = ["# 독립 재현 비교 (기준: sim/v03, 비교: sim/v03/codex-재현)", "",
          "상대 오차 = |재현 − 기준| / |기준|. 0.1% 안이면 일치로 본다.", "",
          "| 사례 | 항목 | 기준 | 재현 | 상대 오차 | 판정 |", "|---|---|---|---|---|---|"]
    bad = 0
    for gid, rep in ref["growth"].items():
        for day, v in rep.items():
            gv = got.get("growth", {}).get(gid, {}).get(day)
            if gv is None:
                md.append(f"| {gid} {day}일 | 전체 | — | 없음 | — | 누락 |")
                bad += 1
                continue
            for key in ("X", "wd", "display"):
                for s in range(5):
                    a, b = float(gv[key][s]), v[key][s]
                    e = rel(a, b)
                    if e > 1e-3:
                        bad += 1
                    md.append(f"| {gid} {day}일 | {key}[{s}] | {b:.4f} | {a:.4f} | {e * 100:.3f}% | {'일치' if e <= 1e-3 else '**다름**'} |")
            for key in ("C", "stage"):
                a, b = float(gv[key]), float(v[key])
                e = rel(a, b)
                bad += e > 1e-3
                md.append(f"| {gid} {day}일 | {key} | {b:.4f} | {a:.4f} | {e * 100:.3f}% | {'일치' if e <= 1e-3 else '**다름**'} |")
    for rid, rv in ref["races"].items():
        for name, b in rv.items():
            a = got.get("races", {}).get(rid, {}).get(name)
            if a is None:
                md.append(f"| {rid} | {name} | {b:.3f} | 없음 | — | 누락 |")
                bad += 1
                continue
            e = rel(float(a), b)
            bad += e > 1e-3
            md.append(f"| {rid} | {name} 결승(초) | {b:.3f} | {float(a):.3f} | {e * 100:.3f}% | {'일치' if e <= 1e-3 else '**다름**'} |")
    md.insert(2, f"**다른 항목 {bad}개**")
    (HERE / "results" / "재현비교.md").write_text("\n".join(md), encoding="utf-8")
    print("다른 항목", bad)


if __name__ == "__main__":
    main()
