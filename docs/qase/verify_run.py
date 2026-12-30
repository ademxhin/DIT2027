"""Compare the two local browser reports with the cases exported by Qase."""

import json
import sys
from pathlib import Path

from verify_import import check, verify

HERE = Path(__file__).resolve().parent
EXPORT = HERE / "DIT2027-2026-12-30.json"


def verify_run(directory):
    verify(EXPORT)
    cases = json.loads(EXPORT.read_text(encoding="utf-8"))["suites"][0]["cases"]
    expected = {f"DIT2027-{case['id']}": case for case in cases}
    total = 0
    for file, ids in [("catalog.json", range(1, 12)), ("views.json", range(12, 16))]:
        report = json.loads((directory / file).read_text(encoding="utf-8"))
        check([r["id"] for r in report["cases"]], [f"DIT2027-{i}" for i in ids], file)
        for result in report["cases"]:
            code = result["id"]
            source = expected[code]
            for key in ("title", "preconditions"):
                check(result[key], source[key], f"{code} {key}")
            check(result["status"], "passed", code)
            check(len(result["steps"]), len(source["steps"]), f"{code} steps")
            for actual, step in zip(result["steps"], source["steps"]):
                label = f"{code} step {step['position']}"
                for key in ("position", "action"):
                    check(actual[key], step[key], label)
                check(actual["expected"], step["expected_result"], label)
                check(actual["status"], "passed", label)
                if not actual.get("observed"):
                    raise SystemExit(f"Missing observation for {label}")
                total += 1
    check(total, 48, "observed steps")
    print("TC01–TC15: 48 passed steps with observations. TC16 requires separate verification.")


if __name__ == "__main__":
    verify_run(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parents[1] / "evidence" / "run")
