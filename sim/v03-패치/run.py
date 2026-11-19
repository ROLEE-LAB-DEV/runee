"""방 A의 기존·패치 성장 엔진을 같은 300명과 52주 일정으로 비교한다."""
import importlib.util
from pathlib import Path
from statistics import median

import growth
from population import LEVELS, population


WEEKS = (4, 12, 26, 52)
STAGE_THRESHOLDS = (4, 10, 20, 30)


def original_growth():
    path = Path(__file__).resolve().parents[1] / "v03" / "growth.py"
    spec = importlib.util.spec_from_file_location("original_growth", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def summarize(engine):
    people = population(n=300, seed=20261118, weeks=WEEKS[-1], state_type=engine.GrowthState)
    summary = {}
    for level in LEVELS:
        group = [runner for runner in people if runner["level"] == level]
        averages = []
        for week in WEEKS:
            displays = [engine.display(*runner["snaps"][week - 1][:2]) for runner in group]
            averages.append(sum(sum(stats) / len(stats) for stats in displays) / len(group))
        mastery = [
            [engine.mastery_avg(snapshot[0]) for snapshot in runner["snaps"]]
            for runner in group
        ]
        stages = []
        for threshold in STAGE_THRESHOLDS:
            hits = [
                next((week for week, value in enumerate(weeks, 1) if value >= threshold), 999)
                for weeks in mastery
            ]
            reached = sum(week != 999 for week in hits) / len(group)
            stages.append((median(hits), reached))
        summary[level] = len(group), averages, stages
    return summary


def stage_text(stage):
    week, reached = stage
    if week > WEEKS[-1]:
        return f"52주 넘음({reached:.1%} 도달)"
    return f"{week:g}주"


def table(header, rows):
    print("| " + " | ".join(header) + " |")
    print("| " + " | ".join("---" for _ in header) + " |")
    for row in rows:
        print("| " + " | ".join(str(cell) for cell in row) + " |")
    print()


def main():
    before = summarize(original_growth())
    after = summarize(growth)
    scores = []
    stages = []
    for level in LEVELS:
        count, old_scores, old_stages = before[level]
        patched_count, new_scores, new_stages = after[level]
        assert count == patched_count
        scores.append([level, count] + [
            f"{old:.4f} → {new:.4f} ({new - old:+.4f})"
            for old, new in zip(old_scores, new_scores)
        ])
        stages.append([level] + [
            f"{stage_text(old)} → {stage_text(new)}"
            for old, new in zip(old_stages, new_stages)
        ])
    table(["집단", "인원"] + [f"{week}주" for week in WEEKS], scores)
    table(["집단"] + [f"{stage}단계" for stage in range(2, 6)], stages)


if __name__ == "__main__":
    main()
