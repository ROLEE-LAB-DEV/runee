"""교차 점검 반례와 날짜·시각·운동 ID 회귀 시험."""
import unittest

import growth
from run import original_growth


ORIGINAL = original_growth()
EASY_CAP = (0, 150, 0, 0, 0)
HARD_EXTRA = (0, 0, 0, 0, 20)


def receive(state, day, minutes, distance, elevation, start, workout_id):
    state.run(day, minutes, distance, elevation, start_time=start, workout_id=workout_id)


class DailyCapTests(unittest.TestCase):
    def assert_growth_equal(self, first, second):
        for key in ("X", "wd", "w_pre", "week_xp", "active_weeks"):
            left, right = getattr(first, key), getattr(second, key)
            self.assertEqual(len(left), len(right), key)
            for a, b in zip(left, right):
                self.assertAlmostEqual(a, b, places=9, msg=key)
        for key in ("week_L", "week_min", "week_easy", "C", "acute", "chronic"):
            self.assertAlmostEqual(getattr(first, key), getattr(second, key), places=9, msg=key)
        for key in ("rewarded_load_by_day", "dist_hist"):
            left, right = getattr(first, key), getattr(second, key)
            self.assertEqual(left.keys(), right.keys(), key)
            for day in left:
                self.assertAlmostEqual(left[day], right[day], places=9, msg=key)
        for key in ("hard_days", "week_days", "run_days", "last_run", "return_until"):
            self.assertEqual(getattr(first, key), getattr(second, key), key)
        self.assertEqual(first.cnt["easy_bonus"], second.cnt["easy_bonus"])

    def test_review_hard_run_after_cap(self):
        old = ORIGINAL.GrowthState(50)
        old_extra = ORIGINAL.GrowthState(50)
        for state in (old, old_extra):
            state.run(0, EASY_CAP, 10, 0)
        old_extra.run(0, HARD_EXTRA, 4, 0)
        for state in (old, old_extra):
            state.end_day(0)
            self.assertEqual(state.week_L, 225)
        self.assertEqual(round(sum(old.X), 3), 188.184)
        self.assertEqual(round(sum(old_extra.X), 3), 209.249)
        self.assertEqual(round(old.X[3], 2), 17.33)
        self.assertEqual(round(old_extra.X[3], 2), 45.00)

        base, extra = growth.GrowthState(50), growth.GrowthState(50)
        for state in (base, extra):
            receive(state, 0, EASY_CAP, 10, 0, 480, "easy")
        receive(extra, 0, HARD_EXTRA, 4, 0, 720, "hard")
        for state in (base, extra):
            state.end_day(0)
            self.assertEqual(state.rewarded_load_by_day[0], 225)
            self.assertEqual(round(sum(state.X), 3), 188.184)
            self.assertEqual(round(state.X[3], 2), 17.33)
        self.assert_growth_equal(base, extra)
        # 인정되지 않은 고강도가 다음 날의 연속 고강도 감액도 만들지 않는다.
        for state in (base, extra):
            receive(state, 1, HARD_EXTRA, 4, 0, 480, "next-hard")
            state.end_day(6)
        self.assert_growth_equal(base, extra)

    def test_easy_run_after_cap_cannot_create_week_bonus(self):
        hard_cap = (0, 0, 0, 0, 60)
        easy_extra = (0, 140, 0, 0, 0)
        old = ORIGINAL.GrowthState(50)
        old_extra = ORIGINAL.GrowthState(50)
        for state in (old, old_extra):
            state.run(0, hard_cap, 12, 0)
        old_extra.run(0, easy_extra, 10, 0)
        for state, ratio, bonuses in ((old, 0, 0), (old_extra, 0.7, 1)):
            state.end_day(0)
            self.assertEqual(state.week_L, 225)
            self.assertAlmostEqual(state.week_easy / state.week_min, ratio)
            state.end_day(6)
            self.assertEqual(state.cnt["easy_bonus"], bonuses)

        base, extra = growth.GrowthState(50), growth.GrowthState(50)
        for state in (base, extra):
            receive(state, 0, hard_cap, 12, 0, 480, "hard")
        receive(extra, 0, easy_extra, 10, 0, 720, "easy")
        for state in (base, extra):
            state.end_day(0)
            self.assertEqual(state.rewarded_load_by_day[0], 225)
            self.assertEqual(state.week_easy / state.week_min, 0)
            state.end_day(6)
            self.assertEqual(state.cnt["easy_bonus"], 0)
        self.assert_growth_equal(base, extra)

    def test_record_crossing_cap_matches_its_accepted_prefix(self):
        prefix, whole = growth.GrowthState(50), growth.GrowthState(50)
        for state in (prefix, whole):
            receive(state, 0, (0, 125, 0, 0, 0), 10, 0, 480, "easy")
        receive(prefix, 0, (0, 0, 0, 0, 10), 2, 150, 720, "hard")
        receive(whole, 0, HARD_EXTRA, 4, 300, 720, "hard")
        for state in (prefix, whole):
            state.end_day(0)
            self.assertEqual(state.rewarded_load_by_day[0], 225)
            self.assertEqual(state.dist_hist[0], 12)
        self.assert_growth_equal(prefix, whole)

    def test_room_a_split_distance(self):
        whole, split = growth.GrowthState(5), growth.GrowthState(5)
        receive(whole, 2, (0, 50, 0, 0, 0), 10, 0, 480, "whole")
        for i in range(2):
            receive(split, 2, (0, 25, 0, 0, 0), 5, 0, 480 + i * 25, f"part-{i}")
        for state in (whole, split):
            state.end_day(2)
            self.assertEqual(round(sum(state.X), 2), 50.39)
        self.assert_growth_equal(whole, split)

    def test_room_a_split_back_to_back_hard_runs(self):
        whole, split = growth.GrowthState(5), growth.GrowthState(5)
        for state in (whole, split):
            receive(state, 1, (0, 0, 0, 20, 0), 4, 0, 480, "prior")
            state.end_day(1)
        before = sum(whole.X)
        receive(whole, 2, (0, 0, 0, 20, 0), 4, 0, 480, "whole")
        for i in range(2):
            receive(split, 2, (0, 0, 0, 10, 0), 2, 0, 480 + i * 10, f"part-{i}")
        for state in (whole, split):
            state.end_day(2)
            self.assertEqual(round(sum(state.X) - before, 2), 68.81)
        self.assert_growth_equal(whole, split)

    def test_split_mixed_record_across_multiple_caps(self):
        whole, split = growth.GrowthState(20), growth.GrowthState(20)
        for state in (whole, split):
            receive(state, 0, (0, 0, 0, 25, 0), 5, 10, 480, "prior")
            state.end_day(0)
        receive(whole, 1, (10, 100, 0, 35, 15), 22, 300, 480, "whole")
        for i in range(4):
            receive(split, 1, (2.5, 25, 0, 8.75, 3.75), 5.5, 75, 480 + i * 40, f"part-{i}")
        for state in (whole, split):
            state.end_day(1)
            self.assertAlmostEqual(state.week_L, 325)
            self.assertAlmostEqual(state.rewarded_load_by_day[1], 208.75)
        self.assert_growth_equal(whole, split)

    def test_ordered_intensity_segments_work_as_one_or_several_records(self):
        easy = growth.RunSegment(480, EASY_CAP, 10, 0)
        hard = growth.RunSegment(720, HARD_EXTRA, 4, 10)
        whole, split = growth.GrowthState(50), growth.GrowthState(50)
        whole.run_segments(0, [easy, hard], workout_id="whole")
        split.run_segments(0, [hard], workout_id="part-2")
        split.run_segments(0, [easy], workout_id="part-1")
        for state in (whole, split):
            state.end_day(0)
            self.assertEqual(round(sum(state.X), 3), 188.184)
        self.assert_growth_equal(whole, split)

    def test_receive_order_does_not_change_start_time_order(self):
        easy = (0, EASY_CAP, 10, 0, 480, "easy")
        hard = (0, HARD_EXTRA, 4, 0, 720, "hard")
        forward, reverse, hard_first = [growth.GrowthState(50) for _ in range(3)]
        for state, records in ((forward, (easy, hard)), (reverse, (hard, easy))):
            for record in records:
                receive(state, *record)
            state.end_day(0)
        receive(hard_first, 0, HARD_EXTRA, 4, 0, 360, "hard")
        receive(hard_first, *easy)
        hard_first.end_day(0)
        self.assert_growth_equal(forward, reverse)
        self.assertGreater(hard_first.X[3], forward.X[3])

    def test_records_wait_for_their_own_day(self):
        state = growth.GrowthState(50)
        receive(state, 1, (0, 25, 0, 0, 0), 5, 0, 300, "tomorrow")
        receive(state, 0, EASY_CAP, 10, 0, 480, "today")
        state.end_day(0)
        self.assertEqual(state.rewarded_load_by_day, {0: 225})
        state.end_day(1)
        self.assertEqual(state.rewarded_load_by_day, {0: 225, 1: 50})

    def test_late_record_replays_closed_week_and_following_days(self):
        timely, delayed = growth.GrowthState(50), growth.GrowthState(50)
        old_record = (6, EASY_CAP, 10, 0, 480, "sunday-easy")
        receive(timely, *old_record)
        for state in (timely, delayed):
            receive(state, 6, HARD_EXTRA, 4, 0, 720, "sunday-hard")
            receive(state, 7, (0, 0, 0, 20, 0), 4, 0, 480, "monday")
            receive(state, 8, (0, 25, 0, 0, 0), 5, 0, 480, "tuesday")
            state.end_day(6)
            state.end_day(7, rest_mode=True)
        self.assertEqual(delayed.cnt["easy_bonus"], 0)
        receive(delayed, *old_record)
        self.assertEqual(delayed.rewarded_load_by_day, {6: 225, 7: 80})
        self.assertEqual(delayed.cnt["easy_bonus"], 1)
        self.assert_growth_equal(timely, delayed)
        for state in (timely, delayed):
            state.end_day(8)
        self.assert_growth_equal(timely, delayed)

    def test_same_id_before_and_after_settlement_counts_once(self):
        record = (6, (0, 25, 0, 0, 0), 4, 10, 480, "same-id")
        once, repeated = growth.GrowthState(50), growth.GrowthState(50)
        receive(once, *record)
        receive(repeated, *record)
        receive(repeated, *record)
        for state in (once, repeated):
            state.end_day(6)
        receive(repeated, *record)
        receive(repeated, 7, *record[1:])
        for state in (once, repeated):
            state.end_day(7)
        self.assertEqual(repeated.cnt["sessions"], 1)
        self.assertEqual(repeated.rewarded_load_by_day, {6: 50})
        self.assert_growth_equal(once, repeated)


if __name__ == "__main__":
    unittest.main(verbosity=2)
