"""Evaluate tool selection without changing a customer's design."""
import argparse
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import agent

HERE = Path(__file__).parent

# Representative context supplied to the model on every turn, like the chat endpoint.
DESIGN = {
    "version": 1, "locked": False,
    "design": {"category": "walkin", "height_cm": 240, "depth_cm": 60,
               "material": "oak", "doors": "hinged", "mirror": False, "handle": "bar",
               "walls": [{"wall": w, "width_cm": 180,
                          "cells": [{"cell": c, "kind": "shelves", "shelves": 2, "drawers": 0}
                                    for c in range(1, 4)]} for w in range(1, 3)]},
    "issues": [], "quote": {"available": True, "total": 12000, "currency": "ILS", "example_prices": True},
}


def load_cases():
    return json.loads((HERE / "cases.json").read_text(encoding="utf-8"))


def history_for(case):
    context = dict(DESIGN)
    if case.get("selected"):
        selected = case["selected"]
        context["selected_in_ui"] = {"wall": selected["wall"], "cell": selected["cell"]}
    return [{"role": "user", "content": [
        {"type": "text", "text": case["prompt"]},
        {"type": "text", "text": "<current_design>" + json.dumps(context, ensure_ascii=False) + "</current_design>"},
    ]}]


class RecordingGateway:
    """Records model tool requests and returns harmless simulated tool results."""
    def __init__(self):
        self.calls = []

    def execute(self, block):
        args = block.input if isinstance(block.input, dict) else {}
        self.calls.append({"name": block.name, "args": args})
        result = {"ok": True, "simulated": True}
        if block.name == "get_options":
            result.update({"materials": [{"code": "oak", "name": "אלון טבעי"}, {"code": "walnut", "name": "אגוז"}],
                           "ranges_cm": {"width": [60, 400], "height": [180, 280], "depth": [35, 70]}})
        elif block.name == "get_order_status":
            result.update({"signed_in": True, "orders": []})
        return {"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(result)}


class Block:
    def __init__(self, **values):
        self.__dict__.update(values)

    def model_dump(self, **_):
        return dict(self.__dict__)


class ReplayClient:
    """Deterministic synthetic responses for testing the harness only."""
    def __init__(self, calls, reply):
        self.calls, self.reply, self.sent = calls, reply, False
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    def create(self, **_):
        if not self.sent and self.calls:
            self.sent = True
            blocks = [Block(type="tool_use", id=f"t{i}", name=c["name"], input=c["args"])
                      for i, c in enumerate(self.calls)]
            return SimpleNamespace(stop_reason="tool_use", content=blocks)
        return SimpleNamespace(stop_reason="end_turn", content=[Block(type="text", text=self.reply)])


def canonical(call):
    args = dict(call["args"])
    if call["name"] in {"set_dimensions", "update_cell"}:
        args.setdefault("wall", 1)
    if call["name"] == "set_category" and args.get("category") == "wardrobe":
        args.pop("walls", None)  # The domain always uses one wall for a wardrobe.
    return {"name": call["name"], "args": args}


def grade(case, calls, reply):
    expected = [canonical(c) for c in case["expected"]]
    actual = [canonical(c) for c in calls]
    problems = []
    if actual != expected:
        problems.append("tool calls differ")
    if case.get("question") and "?" not in reply:
        problems.append("clarifying question missing")
    return problems


def evaluate_case(case, replay=None):
    gateway = RecordingGateway()
    if replay is None:
        _, reply = agent.run_turn(history_for(case), gateway)
    else:
        fake = ReplayClient(replay["calls"], replay["reply"])
        with patch.object(agent, "_client", fake):
            _, reply = agent.run_turn(history_for(case), gateway)
    return gateway.calls, reply, grade(case, gateway.calls, reply)


def main():
    parser = argparse.ArgumentParser(description="Noa behavior evaluations")
    parser.add_argument("--live", action="store_true", help="Call the real AI service (costs money)")
    parser.add_argument("--confirm-cost", action="store_true", help="Explicitly authorize paid API calls")
    args = parser.parse_args()
    if args.live and not args.confirm_cost:
        parser.error("--live requires --confirm-cost; live requests cost money")
    cases = load_cases()
    replays = {r["id"]: r for r in json.loads((HERE / "replay.json").read_text(encoding="utf-8"))}
    print("LIVE: paid AI requests; tool execution is simulated." if args.live else
          "OFFLINE: synthetic replay tests the harness, not the AI model.")
    passed = 0
    for case in cases:
        try:
            calls, reply, problems = evaluate_case(case, None if args.live else replays[case["id"]])
        except Exception as exc:
            problems = [f"evaluation failed: {type(exc).__name__}"]
            calls = []
        if problems:
            print(f"FAIL {case['id']}: {', '.join(problems)} | actual={json.dumps(calls, ensure_ascii=False)}")
        else:
            passed += 1
    print(f"Score: {passed}/{len(cases)} ({100 * passed / len(cases):.1f}%)")
    return 0 if passed == len(cases) else 1


if __name__ == "__main__":
    raise SystemExit(main())
