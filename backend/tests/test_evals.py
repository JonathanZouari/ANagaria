import json
import subprocess
import sys
from pathlib import Path

from tests.evals.runner import HERE, evaluate_case, grade, load_cases


def test_dataset_and_replays():
    cases = load_cases()
    replay = json.loads((HERE / "replay.json").read_text(encoding="utf-8"))
    assert len(cases) == 30
    assert len({c["id"] for c in cases}) == len(cases)
    by_id = {r["id"]: r for r in replay}
    for case in cases:
        calls, reply, problems = evaluate_case(case, by_id[case["id"]])
        assert not problems, (case["id"], calls, reply)


def test_grader_detects_wrong_values_extra_calls_and_missing_question():
    case = {"expected": [{"name": "update_cell", "args": {"cell": 2, "drawers": 3}}]}
    wrong = [{"name": "update_cell", "args": {"cell": 2, "drawers": 2}}]
    assert grade(case, wrong, "")
    assert grade(case, case["expected"] * 2, "")
    assert grade({"expected": [], "question": True}, [], "הבנתי")
    assert not grade({"expected": [], "question": True}, [], "לאיזה תא התכוונתם?")


def test_live_requires_explicit_cost_confirmation():
    result = subprocess.run([sys.executable, "-m", "tests.evals", "--live"],
                            cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True)
    assert result.returncode != 0
    assert "--confirm-cost" in result.stderr
