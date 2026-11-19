"""Run the published boundary counterexample with reconstructed peer records."""

import random
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "v03"))

from contests import heats, run_option
from race import STRATS, course

ROUTE = course(5000)
SEED = 2120
REPEATS = 300
TARGET = 7
UPPER = (1560, 1590, 1620, 1650, 1680, 1710, 1740)
LOWER = (1789, 1799, 1809, 1819, 1829, 1839, 1849)


def fixture(today, lower=LOWER):
    records = (*UPPER, today, 1770, *lower)
    return [dict(id=i, reg=1800 if i == TARGET else t, ag=t, real=t,
                 stats=[30] * 5, cond=60, strat=STRATS[1])
            for i, t in enumerate(records)]


def podium_hits(group, repeats=REPEATS):
    rng = random.Random(SEED)
    target_pos = next(i for i, entry in enumerate(group) if entry["id"] == TARGET)
    hits = 0
    for _ in range(repeats):
        scores = run_option("ㄷ", group, rng, ROUTE, H=1, strat_fn=lambda e: e["strat"])
        hits += sorted(range(len(group)), key=scores.__getitem__).index(target_pos) < 3
    return hits


def reproduce(today, lower=LOWER):
    groups = heats(fixture(today, lower), random.Random(SEED), "promote")
    for index, group in enumerate(groups, 1):
        for place, entry in enumerate(group, 1):
            if entry["id"] == TARGET:
                return dict(seconds=today, group=index, position=place,
                            hits=podium_hits(group), repeats=REPEATS)
    raise AssertionError("target missing")


if __name__ == "__main__":
    for time in (1769, 1770, 1771):
        print(reproduce(time))
