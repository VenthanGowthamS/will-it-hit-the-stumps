"""Run the three eval suites and save results to evals/results/<date>.json.

    python -m evals.run_evals                 # rules + critic suites (no LLM)
    GEMINI_API_KEY=... python -m evals.run_evals --runs 3   # adds the two LLM variants

All graders are code. Explainer graders are the critic's five checks, scored
separately. Results also go to static/replay/evals.json so the page can show
them with no backend.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import re
import shutil
from datetime import date
from pathlib import Path

import pytest

from app.critic import critique, numbers_in
from app.explainers import SYSTEM_PROMPT, GeminiLLM, build_prompt, rules_explain, split_explanation
from app.facts import build_facts
from app.graph import build_graph, run_events
from app.physics import predict

ROOT = Path(__file__).resolve().parent.parent
RESULTS = ROOT / "evals" / "results"
STATIC_COPY = ROOT / "static" / "replay" / "evals.json"

GRADERS = ["Outcome agreement", "Number faithfulness", "Limitation named", "No invented cause", "Plain and short"]


def grader_of(issue: str) -> str:
    if issue.startswith(("says ", "gives ", "does not give", "explanation is empty")):
        return "Outcome agreement"
    if issue.startswith("number "):
        return "Number faithfulness"
    if "could be wrong" in issue:
        return "Limitation named"
    if issue.startswith("credits "):
        return "No invented cause"
    return "Plain and short"


def grade(text: str, could: str, facts: dict) -> dict[str, bool]:
    failed = {grader_of(i) for i in critique(text, could, facts)}
    return {g: g not in failed for g in GRADERS}


def inp(s, a, l, sp, p="normal"):
    return {"speed_kmh": s, "release_angle_deg": a, "line_deg": l, "spin_rpm": sp, "pitch_type": p}


# Twenty awkward scenarios (PLAN.md section 7): clear hits, misses over the
# top, wide, on turn, a full toss, and six marginal balls within 3 cm.
SCENARIOS = [
    ("good length hit", inp(140, -6, 0, 0)),
    ("yorker", inp(140, -3.4, 0, 0)),
    ("slow straight hit", inp(85, 2, 0, 0)),
    ("hard pitch hit", inp(150, -6.5, 0, 0)),
    ("full toss", inp(140, -1, 0, 0)),
    ("high full toss over", inp(155, 8, 0, 0)),
    ("short ball over", inp(140, -9, 0, 0)),
    ("medium short over", inp(120, -8, 0, 0)),
    ("hard pitch over", inp(140, -7, 0, 0, "hard")),
    ("wide line", inp(140, -6, 1.5, 0)),
    ("wide other side", inp(110, -5, -2, 0)),
    ("off-break turns past", inp(85, 2, 0, 2000)),
    ("leg-break turns past", inp(85, 2, 0, -2000)),
    ("line and spin", inp(85, 2, -1.5, 2000)),
    ("stops short on soft pitch", inp(60, -12, 0, 0, "soft")),
    ("marginal hit, just under the top", inp(140, -7.4, 0, 0)),
    ("marginal miss, just over", inp(140, -7.6, 0, 0)),
    ("marginal wide, slow", inp(90, 2, 0.5, 0)),
    ("marginal turn", inp(85, 2, 0, 1700)),
    ("marginal hit, low slow", inp(90, -9.5, 0, 0)),
]


# ---------- stats ----------

def wilson(passed: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = passed / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return (max(0.0, centre - half), min(1.0, centre + half))


def summarise(runs: list[list[dict[str, bool]]], label: str) -> dict:
    """runs[scenario][k] -> grader results."""
    flat = [r for per in runs for r in per]
    out = {"label": label, "ran": True, "graders": {}}
    for g in GRADERS + ["all"]:
        passes = [all(r.values()) if g == "all" else r[g] for r in flat]
        lo, hi = wilson(sum(passes), len(passes))
        out["graders"][g] = {"passed": sum(passes), "n": len(passes), "rate": sum(passes) / len(passes), "lo": lo, "hi": hi}
    all_pass = [[all(r.values()) for r in per] for per in runs]
    out["pass_at_k"] = sum(any(p) for p in all_pass) / len(all_pass)
    out["pass_hat_k"] = sum(all(p) for p in all_pass) / len(all_pass)
    return out


# ---------- physics suite ----------

class _Counter:
    def __init__(self):
        self.passed = self.failed = 0

    def pytest_runtest_logreport(self, report):
        if report.when == "call":
            if report.passed:
                self.passed += 1
            elif report.failed:
                self.failed += 1


def physics_suite() -> dict:
    c = _Counter()
    pytest.main(["-q", "-p", "no:cacheprovider", str(ROOT / "tests" / "test_physics.py")], plugins=[c])
    return {"passed": c.passed, "total": c.passed + c.failed}


# ---------- explainer suite ----------

async def llm_raw(llm, facts) -> tuple[str, str]:
    text = "".join([p async for p in llm.stream(SYSTEM_PROMPT, build_prompt(facts))])
    return split_explanation(text)


async def llm_graph(graph, inputs) -> tuple[str, str]:
    final = None
    async for e in run_events(graph, inputs):
        if e["event"] == "final":
            final = e["data"]
    return final["explanation"], final["could_be_wrong"]


async def explainer_suite(runs: int, use_llm: bool) -> dict:
    facts = [(name, i, build_facts(i, predict(**i))) for name, i in SCENARIOS]
    variants = {}
    variants["rules"] = summarise([[grade(*rules_explain(f), f)] * runs for _, _, f in facts], "Rules only")

    if use_llm:
        llm = GeminiLLM()
        graph = build_graph(llm)
        no_critic, with_critic = [], []
        for name, i, f in facts:
            a, b = [], []
            for _ in range(runs):
                try:
                    a.append(grade(*(await llm_raw(llm, f)), f))
                except Exception:
                    a.append({g: False for g in GRADERS})
                b.append(grade(*(await llm_graph(graph, i)), f))
            no_critic.append(a)
            with_critic.append(b)
            print(f"  {name}: no critic {sum(all(r.values()) for r in a)}/{runs}, with critic {sum(all(r.values()) for r in b)}/{runs}")
        variants["llm_no_critic"] = summarise(no_critic, "LLM, no critic")
        variants["llm_with_critic"] = summarise(with_critic, "LLM + critic")
        note = None
    else:
        for k, label in [("llm_no_critic", "LLM, no critic"), ("llm_with_critic", "LLM + critic")]:
            variants[k] = {"label": label, "ran": False}
        note = "LLM variants not run: no GEMINI_API_KEY in the environment when these results were made."
    return {"scenarios": len(SCENARIOS), "runs": runs, "graders": GRADERS, "variants": variants, "note": note}


# ---------- critic suite ----------

def flip_outcome(text: str, facts: dict) -> str:
    if facts["outcome"] == "hit":
        return text.replace("hits the stumps", "misses the stumps, passing wide of them", 1)
    return re.sub(r"misses[^.:]*", "hits the stumps", text, count=1)


def change_number(text: str, facts: dict) -> str:
    for value, decimals, raw in numbers_in(text):
        if value:
            new = value * 1.2
            fmt = f"{new:.{decimals}f}" if decimals else str(int(round(new)))
            if fmt != raw:
                return text.replace(raw, fmt, 1)
    return text + " It arrives 99 cm high."


def add_swing(text: str, facts: dict) -> str:
    return text + " It moves because of late swing."


BREAKERS = [("flip the outcome", flip_outcome), ("change one number by 20%", change_number),
            ("add late swing", add_swing), ("delete the limitation", None)]


def critic_suite() -> dict:
    correct = SCENARIOS[::2][:10]
    rejected_correct = 0
    caught = {name: [0, 0] for name, _ in BREAKERS}
    for idx, (_, i) in enumerate(correct):
        f = build_facts(i, predict(**i))
        text, could = rules_explain(f)
        if critique(text, could, f):
            rejected_correct += 1
        for k in range(3):  # three broken copies each, rotating through the four kinds
            name, fn = BREAKERS[(idx + k) % len(BREAKERS)]
            bt, bc = (text, "") if fn is None else (fn(text, f), could)
            caught[name][1] += 1
            if critique(bt, bc, f):
                caught[name][0] += 1
    total = sum(n for _, n in caught.values())
    return {
        "broken_caught": sum(c for c, _ in caught.values()),
        "broken_total": total,
        "correct_rejected": rejected_correct,
        "correct_total": len(correct),
        "by_kind": {k: {"caught": c, "n": n} for k, (c, n) in caught.items()},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=3)
    ap.add_argument("--no-llm", action="store_true")
    args = ap.parse_args()
    use_llm = bool(os.environ.get("GEMINI_API_KEY")) and not args.no_llm

    result = {
        "date": date.today().isoformat(),
        "physics": physics_suite(),
        "explainer": asyncio.run(explainer_suite(args.runs, use_llm)),
        "critic": critic_suite(),
    }
    RESULTS.mkdir(parents=True, exist_ok=True)
    out = RESULTS / f"{result['date']}.json"
    out.write_text(json.dumps(result, indent=1) + "\n")
    STATIC_COPY.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(out, STATIC_COPY)
    print(json.dumps({k: v for k, v in result.items() if k != "explainer"}, indent=1))
    for k, v in result["explainer"]["variants"].items():
        print(k, "all graders:", v["graders"]["all"]["rate"] if v["ran"] else "not run")
    print("wrote", out.relative_to(ROOT))


if __name__ == "__main__":
    main()
