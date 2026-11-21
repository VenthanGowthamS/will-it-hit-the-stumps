"""Graph, critic and explainer behaviour, with fake LLMs (no network)."""

import asyncio
import itertools

import pytest

from app.critic import critique
from app.explainers import rules_explain, split_explanation
from app.facts import build_facts
from app.graph import build_graph, run_events
from app.models import PRESETS
from app.physics import predict

GOOD = {"speed_kmh": 140, "release_angle_deg": -6, "line_deg": 0, "spin_rpm": 0, "pitch_type": "normal"}
OFFBREAK = PRESETS[2]["inputs"]


def facts_for(inputs):
    return build_facts(inputs, predict(**inputs))


class ScriptedLLM:
    """Returns the scripted answers in order, one per call."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.prompts = []

    async def stream(self, system, prompt):
        self.prompts.append(prompt)
        text = self.answers.pop(0)
        for i in range(0, len(text), 20):
            yield text[i:i + 20]


class BrokenLLM:
    async def stream(self, system, prompt):
        raise ConnectionError("network down")
        yield  # pragma: no cover


def collect(graph, inputs):
    async def go():
        return [e async for e in run_events(graph, inputs)]

    return asyncio.run(go())


def final_of(events):
    finals = [e for e in events if e["event"] == "final"]
    assert len(finals) == 1
    return finals[0]["data"]


# ---- critic -------------------------------------------------------------

def test_rules_explainer_passes_critic_on_a_grid():
    grid = itertools.product([60, 100, 140, 155], [-12, -6, -3.4, -1, 2, 8], [-3, 0, 1.5],
                             [-2500, 0, 2000], ["hard", "normal", "soft"])
    for s, a, l, sp, p in grid:
        inputs = dict(speed_kmh=s, release_angle_deg=a, line_deg=l, spin_rpm=sp, pitch_type=p)
        f = facts_for(inputs)
        text, could = rules_explain(f)
        assert critique(text, could, f) == [], (inputs, text, could)


def test_critic_rejects_flipped_outcome():
    f = facts_for(GOOD)
    issues = critique("The model says this ball misses the stumps.", "It leaves out swing.", f)
    assert "says miss, prediction is hit" in issues


def test_critic_rejects_negated_hit_on_a_hit():
    f = facts_for(GOOD)
    assert critique("The ball does not hit the stumps.", "It leaves out swing.", f)


def test_critic_rejects_changed_number():
    f = facts_for(GOOD)  # height at stumps 58 cm
    issues = critique("It hits the stumps, arriving 70 cm high.", "It leaves out swing.", f)
    assert any("70" in i for i in issues)


def test_critic_accepts_rounded_and_metre_numbers():
    f = facts_for(GOOD)
    assert critique("It hits, arriving 0.58 m high after pitching 5 m away.", "It leaves out swing.", f) == []


def test_critic_rejects_invented_cause():
    f = facts_for(OFFBREAK)
    text = "The model says it misses, going wide of the stumps because of late swing."
    issues = critique(text, "It leaves out drift.", f)
    assert any("swing" in i for i in issues)


def test_critic_requires_a_limitation():
    f = facts_for(GOOD)
    assert "no 'could be wrong' line" in critique("It hits the stumps.", "", f)
    assert any("names nothing" in i for i in critique("It hits the stumps.", "I am sure.", f))


def test_critic_rejects_wrong_miss_reason():
    f = facts_for(PRESETS[1]["inputs"])  # short ball: over the top
    issues = critique("It misses, passing wide of the stumps.", "It leaves out swing.", f)
    assert any("wrong miss reason" in i or "does not give" in i for i in issues)


def test_critic_rejects_long_and_jargon():
    f = facts_for(GOOD)
    long = "It hits the stumps. " + "word " * 90
    assert any("too long" in i for i in critique(long, "It leaves out swing.", f))
    assert any("jargon" in i for i in critique("It hits; the restitution is low.", "It leaves out swing.", f))


def test_split_explanation():
    text, could = split_explanation("It hits.\nCould be wrong: it leaves out swing.")
    assert text == "It hits." and could == "it leaves out swing."
    assert split_explanation("No marker here.") == ("No marker here.", "")


def test_prompt_contains_only_facts_and_issues():
    llm = ScriptedLLM("x")
    graph = build_graph(llm)
    collect(graph, GOOD)
    prompt = llm.prompts[0]
    assert "trajectory" not in prompt and "allowed_numbers" not in prompt


# ---- graph --------------------------------------------------------------

def test_graph_without_llm_ends_on_rules():
    events = collect(build_graph(None), GOOD)
    names = [e["event"] for e in events]
    assert names.index("prediction") < names.index("final")
    final = final_of(events)
    assert final["explainer_mode"] == "rules" and final["verdict"] == "Hit"
    assert "error" in names


def test_graph_good_llm_answer_passes_first_time():
    answer = ("The model says this ball hits the stumps. It pitches 5.4 m in front and arrives 58 cm high.\n"
              "Could be wrong: it leaves out swing in the air and uneven bounce.")
    llm = ScriptedLLM(answer)
    events = collect(build_graph(llm), GOOD)
    final = final_of(events)
    assert final["explainer_mode"] == "llm" and final["attempts"] == 1
    critiques = [e["data"] for e in events if e["event"] == "critique"]
    assert critiques == [{"passed": True, "issues": [], "attempt": 1, "explainer_mode": "llm"}]


def test_graph_wrong_answer_is_rejected_and_retried():
    wrong = "The model says this ball misses.\nCould be wrong: swing."
    right = "The model says this ball hits the stumps.\nCould be wrong: it leaves out swing."
    llm = ScriptedLLM(wrong, right)
    events = collect(build_graph(llm), GOOD)
    critiques = [e["data"] for e in events if e["event"] == "critique"]
    assert [c["passed"] for c in critiques] == [False, True]
    assert "says miss, prediction is hit" in llm.prompts[1]  # issues fed back
    final = final_of(events)
    assert final["explainer_mode"] == "llm" and final["attempts"] == 2


def test_graph_two_failures_fall_back_to_rules():
    wrong = "The model says this ball misses.\nCould be wrong: swing."
    llm = ScriptedLLM(wrong, wrong)
    events = collect(build_graph(llm), GOOD)
    final = final_of(events)
    assert final["explainer_mode"] == "rules"
    assert [e["data"]["node"] for e in events if e["event"] == "step" and e["data"]["status"] == "started"].count("explain") == 2


def test_graph_llm_error_falls_back_to_rules():
    events = collect(build_graph(BrokenLLM()), OFFBREAK)
    final = final_of(events)
    assert final["explainer_mode"] == "rules" and final["verdict"] == "Miss, wide"
    assert any(e["event"] == "error" and "network down" in e["data"]["message"] for e in events)


def test_graph_daily_cap_uses_rules_without_calling_llm():
    llm = ScriptedLLM()
    events = collect(build_graph(llm, llm_allowed=lambda: False), GOOD)
    assert final_of(events)["explainer_mode"] == "rules" and llm.prompts == []


def test_graph_clamps_out_of_range_inputs():
    events = collect(build_graph(None), {**GOOD, "speed_kmh": 999})
    pred = next(e["data"] for e in events if e["event"] == "prediction")
    assert pred["inputs"]["speed_kmh"] == 155
