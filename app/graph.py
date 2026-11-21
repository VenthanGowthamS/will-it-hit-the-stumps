"""LangGraph flow: validate -> simulate -> build_facts -> explain -> critique.

A failed critique loops back to explain once with the issues listed. A second
failure, or any LLM error, ends on the rules template, so every run finishes
with an approved explanation. Progress goes out as custom stream events.
"""

from __future__ import annotations

import functools
from typing import Callable, Literal, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from app import physics
from app.critic import critique as run_critic
from app.explainers import LLM, SYSTEM_PROMPT, build_prompt, rules_explain, split_explanation
from app.facts import build_facts as make_facts
from app.models import DeliveryInputs

MAX_LLM_ATTEMPTS = 2


class DeliveryState(TypedDict, total=False):
    run_id: str
    inputs: dict
    prediction: dict
    facts: dict
    explanation: str
    could_be_wrong: str
    issues: list[str]
    attempts: int
    explainer_mode: Literal["llm", "rules"]
    llm_failed: bool


def _emit(event: str, data: dict) -> None:
    get_stream_writer()({"event": event, "data": data})


def _step(name: str):
    """Emit step started/ended events around a node."""

    def wrap(fn):
        @functools.wraps(fn)
        async def node(state: DeliveryState):
            _emit("step", {"node": name, "status": "started"})
            out = await fn(state)
            _emit("step", {"node": name, "status": "ended"})
            return out

        return node

    return wrap


@_step("validate")
async def validate(state: DeliveryState):
    # Re-validate even though the API already did: the graph must never run on
    # values outside the slider ranges. Clamps numbers, rejects unknown keys.
    return {"inputs": DeliveryInputs.clamped(state["inputs"]).model_dump(), "attempts": 0, "issues": []}


@_step("simulate")
async def simulate(state: DeliveryState):
    pred = physics.predict(**state["inputs"])
    pred["run_id"] = state.get("run_id", "r_local")
    _emit("prediction", pred)
    return {"prediction": pred}


@_step("build_facts")
async def build_facts(state: DeliveryState):
    return {"facts": make_facts(state["inputs"], state["prediction"])}


def make_explain(llm: LLM | None, llm_allowed: Callable[[], bool]):
    @_step("explain")
    async def explain(state: DeliveryState):
        attempts = state.get("attempts", 0) + 1
        facts = state["facts"]
        if llm is None or not llm_allowed():
            reason = "no LLM configured" if llm is None else "daily LLM cap reached"
            _emit("error", {"message": reason, "fallback": "rules"})
            text, could = rules_explain(facts)
            _emit("explanation_delta", {"text": f"{text}\nCould be wrong: {could}", "reset": True})
            return {"explanation": text, "could_be_wrong": could, "explainer_mode": "rules",
                    "attempts": attempts, "llm_failed": True}

        prompt = build_prompt(facts, state.get("issues") or None)
        chunks: list[str] = []
        try:
            first = True
            async for piece in llm.stream(SYSTEM_PROMPT, prompt):
                chunks.append(piece)
                _emit("explanation_delta", {"text": piece, "reset": first})
                first = False
        except Exception as exc:  # any Gemini error -> rules, the run still finishes
            _emit("error", {"message": f"{type(exc).__name__}: {exc}"[:200], "fallback": "rules"})
            text, could = rules_explain(facts)
            _emit("explanation_delta", {"text": f"{text}\nCould be wrong: {could}", "reset": True})
            return {"explanation": text, "could_be_wrong": could, "explainer_mode": "rules",
                    "attempts": attempts, "llm_failed": True}

        text, could = split_explanation("".join(chunks))
        return {"explanation": text, "could_be_wrong": could, "explainer_mode": "llm",
                "attempts": attempts, "llm_failed": False}

    return explain


@_step("critique")
async def critique(state: DeliveryState):
    issues = run_critic(state["explanation"], state.get("could_be_wrong", ""), state["facts"])
    _emit("critique", {"passed": not issues, "issues": issues, "attempt": state["attempts"],
                       "explainer_mode": state["explainer_mode"]})
    return {"issues": issues}


def route_after_critique(state: DeliveryState) -> str:
    if not state["issues"]:
        return "finalize"
    if state.get("llm_failed") or state["attempts"] >= MAX_LLM_ATTEMPTS:
        return "rules_fallback"
    return "explain"


@_step("rules_fallback")
async def rules_fallback(state: DeliveryState):
    text, could = rules_explain(state["facts"])
    _emit("explanation_delta", {"text": f"{text}\nCould be wrong: {could}", "reset": True})
    return {"explanation": text, "could_be_wrong": could, "explainer_mode": "rules", "issues": []}


@_step("finalize")
async def finalize(state: DeliveryState):
    _emit("final", {
        "explanation": state["explanation"],
        "could_be_wrong": state["could_be_wrong"],
        "explainer_mode": state["explainer_mode"],
        "attempts": state["attempts"],
        "verdict": state["facts"]["verdict"],
    })
    return {}


def build_graph(llm: LLM | None = None, llm_allowed: Callable[[], bool] = lambda: True):
    g = StateGraph(DeliveryState)
    for name, fn in [
        ("validate", validate),
        ("simulate", simulate),
        ("build_facts", build_facts),
        ("explain", make_explain(llm, llm_allowed)),
        ("critique", critique),
        ("rules_fallback", rules_fallback),
        ("finalize", finalize),
    ]:
        g.add_node(name, fn)
    g.add_edge(START, "validate")
    g.add_edge("validate", "simulate")
    g.add_edge("simulate", "build_facts")
    g.add_edge("build_facts", "explain")
    g.add_edge("explain", "critique")
    g.add_conditional_edges("critique", route_after_critique, ["finalize", "explain", "rules_fallback"])
    g.add_edge("rules_fallback", "finalize")
    g.add_edge("finalize", END)
    return g.compile()


async def run_events(graph, inputs: dict, run_id: str = "r_local"):
    """Yield {event, data} dicts for one delivery."""
    async for chunk in graph.astream({"inputs": inputs, "run_id": run_id}, stream_mode="custom"):
        yield chunk
