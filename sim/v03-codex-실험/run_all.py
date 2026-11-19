"""Run all six experiments, or select numbers with --only."""

import argparse
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module

sys.dont_write_bytecode = True

EXPERIMENTS = {
    1: ("gear", "run"),
    2: ("economy", "run"),
    3: ("combined", "run"),
    4: ("training", "run_growth"),
    5: ("tactics", "run"),
    6: ("training", "run_loopholes"),
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", type=int, choices=EXPERIMENTS, nargs="+")
    parser.add_argument("--workers", type=int, default=min(8, os.process_cpu_count() or 1))
    args = parser.parse_args()
    if args.workers < 1:
        parser.error("--workers must be positive")
    with ProcessPoolExecutor(max_workers=args.workers) as executor:
        for number in args.only or EXPERIMENTS:
            module, entry = EXPERIMENTS[number]
            print(f"[{number}/6] {module}.{entry}", flush=True)
            getattr(import_module(module), entry)(executor)
    print("Done. CSV files are in results/.", flush=True)


if __name__ == "__main__":
    main()
