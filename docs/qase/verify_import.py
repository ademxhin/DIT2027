"""Compare a Qase JSON export of the P1 suite with the source CSV."""

import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def check(value, expected, label):
    if value != expected:
        raise SystemExit(f"Mismatch in {label}: {value!r} != {expected!r}")


def verify(export):
    with (HERE / "cases.csv").open(encoding="utf-8-sig", newline="") as src:
        rows = list(csv.DictReader(src))
    check(len(rows), 16, "CSV cases")
    check(len({row["title"] for row in rows}), 16, "unique titles")
    data = json.loads(export.read_text(encoding="utf-8-sig"))
    suites = [s for s in data["suites"] if s["title"] == "Π1 — e-shop.gr · v1.0"]
    check(len(suites), 1, "matching suites")
    cases = suites[0]["cases"]
    check(len(cases), len(rows), "Qase cases")
    check(sorted(case["id"] for case in cases), list(range(1, 17)), "Qase IDs")
    count = 0
    for row, case in zip(rows, sorted(cases, key=lambda c: c["id"])):
        code = f"DIT2027-{case['id']}"
        for key in ("title", "description", "preconditions", "steps_type"):
            check(case[key], row[key], f"{code} {key}")
        steps = case["steps"]
        check([s["position"] for s in steps], list(range(1, len(steps) + 1)), code)
        for source, target in (("steps_actions", "action"), ("steps_result", "expected_result")):
            actual = [f"{s['position']}. {s[target]}" for s in steps]
            check(actual, row[source].splitlines(), f"{code} {target}")
        count += len(steps)
    check(count, 52, "total steps")
    print("Verified 16 unique Qase cases, 52 ordered steps and 52 expected results.")


if __name__ == "__main__":
    verify(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "DIT2027-2026-12-30.json")
