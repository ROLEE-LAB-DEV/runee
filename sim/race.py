"""100 m segment CS / D-prime arcade race model, all speeds in m/s."""
from dataclasses import dataclass
import math

STRATEGIES = ('선행', '균형', '추입')


@dataclass
class Runner:
    a: list
    b: list
    strategy: str = '균형'
    gear: float = 0
    name: str = ''

    def stats(self, a_weight=.5, gear_cap=.05):
        # Total budget is the sum of per-stat relative bonuses. Equal allocation
        # deliberately stress-tests unrestricted gear. No post-gear clipping.
        bonus = min(max(0, self.gear), gear_cap) / 7
        return [(a * a_weight + b * (1 - a_weight)) * (1 + bonus)
                for a, b in zip(self.a, self.b)]


def finish_time(runner, distance, sigma, rng, gear_cap=.05, a_weight=.5,
                course='rolling', condition=None, trace=False):
    heart, speed, endurance, sprint, legs, economy, recovery = runner.stats(a_weight, gear_cap)
    # Uniform bounded daily condition, reduced by recovery. One draw per race.
    draw = rng.uniform(-1, 1) if condition is None else condition
    condition_factor = 1 + draw * sigma * (1 - .005 * min(100, recovery))
    cs = (2.2 + .032 * speed) * (1 + .0015 * (economy - 50)) * condition_factor
    capacity = 70 + 3.2 * sprint
    tank = capacity
    elapsed = 0.
    records = []
    for position in range(0, distance, 100):
        fraction = position / distance
        remaining = distance - position
        fatigue = 1 - max(0, fraction - .6) / .4 * (.035 + .0014 * (100 - endurance)) * (distance / 5000) ** .35
        grade = .03 if course == 'rolling' and .30 <= fraction < .40 else (-.03 if course == 'rolling' and .40 <= fraction < .50 else 0)
        terrain = 1 - max(grade, 0) * (3 - .018 * legs)
        if grade < 0:
            terrain += .02
            fatigue *= 1 - .008 * (1 - legs / 100)
        base = cs * fatigue * terrain * (1 if distance == 5000 else .98)
        if runner.strategy == '선행':
            effort = 1.085 if fraction < .28 else (1.015 if remaining > 1000 else 1.08)
        elif runner.strategy == '추입':
            effort = .985 if remaining > 1000 else 1.16
        else:
            effort = 1.015 if remaining > 1000 else 1.085
        requested = base * effort
        # Fatigue-adjusted CS makes late efforts cost tank; hills cost effort.
        threshold = base
        burn_discount = 1 - .003 * min(100, heart)
        if requested > threshold:
            cost = 100 * (1 - threshold / requested) * burn_discount
            if cost > tank:
                # Spend remaining tank and run the rest at CS; exact time integral.
                fast_distance = tank / ((1 - threshold / requested) * burn_discount)
                segment_time = fast_distance / requested + (100 - fast_distance) / threshold
                tank = 0.
            else:
                segment_time = 100 / requested
                tank -= cost
        else:
            segment_time = 100 / requested
            tank = min(capacity, tank + (threshold - requested) * segment_time * .45)
        elapsed += segment_time
        if trace:
            records.append((position + 100, elapsed, tank))
    return (elapsed, records) if trace else elapsed


def race(runners, distance, sigma, rng, gear_cap=.05):
    """Normally eight entrants, also supports controlled 1:1 comparisons."""
    times = [finish_time(r, distance, sigma, rng, gear_cap) for r in runners]
    # Shuffle tie order: 0% gear and identical entrants must have a fair tie.
    indices = list(range(len(runners)))
    rng.shuffle(indices)
    return sorted(indices, key=times.__getitem__), times
