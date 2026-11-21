"""Explainers: a rules template (always works) and a Gemini one (streams).

Both read only the fact sheet. Neither computes or changes a number.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from typing import AsyncIterator, Protocol

COULD_BE_WRONG_RE = re.compile(r"(?:^|\n)\s*\**\s*(?:where i )?could be wrong\s*\**\s*:\s*", re.I)


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else f"{items[0]} and {items[1]}"


def rules_explain(facts: dict) -> tuple[str, str]:
    """Template explanation filled from the fact sheet."""
    reason = facts["miss_reason"]
    pitched = (
        "It is a full toss, so it does not bounce"
        if facts["full_toss"]
        else f"It pitches {facts['pitched_m_from_stumps']} m in front of the stumps"
    )

    if reason == "short":
        text = (
            f"The model says this ball misses: it stops short of the stumps after bouncing "
            f"{facts['bounces']} times. {pitched} and runs out of speed "
            f"{facts['stopped_after_m']} m down the pitch."
        )
    else:
        h = facts["height_at_stumps_cm"]
        s = facts["sideways_at_stumps_cm"]
        side = "in line with the middle stump" if s == 0 else f"{s} cm from the middle stump"
        if reason is None:
            text = (
                f"The model says this ball hits the stumps. {pitched} and arrives {h} cm high, "
                f"under the top of the stumps at {facts['stumps_height_cm']} cm, and {side}."
            )
        elif reason == "over":
            text = (
                f"The model says this ball misses, going over the top. {pitched} and is still "
                f"{h} cm high when it gets there, above the stumps at {facts['stumps_height_cm']} cm."
            )
        else:
            text = (
                f"The model says this ball misses, passing wide of the stumps. It arrives {s} cm "
                f"from the middle stump, outside the hit zone of "
                f"{facts['hit_zone_half_width_cm']} cm either side."
            )
            if facts["turn_from_spin_cm"]:
                text += f" Spin turns it {facts['turn_from_spin_cm']} cm off the pitch."

    could = f"My model leaves out {_join(facts['limits'][:2])}."
    if facts["marginal"]:
        by = (f"{facts['closest_margin_cm']} cm" if facts["closest_margin_cm"]
              else "a fraction of a centimetre")
        could += f" This is a close call, decided by {by}, so a small change to my assumed constants could flip it."
    return text, could


def split_explanation(raw: str) -> tuple[str, str]:
    parts = COULD_BE_WRONG_RE.split(raw.strip(), maxsplit=1)
    if len(parts) == 2:
        return parts[0].strip(), parts[1].strip()
    return raw.strip(), ""


SYSTEM_PROMPT = """You explain one cricket delivery predicted by a small physics model.
Use ONLY the facts in the JSON you are given. Do not compute new numbers.
Every number you write must appear in the facts (you may round it).
Say "hit" or "miss" plainly, matching the facts, and give the miss reason if it is a miss.
Do not say swing, wind, seam, drift, dip or the batter caused anything: the model does not compute them.
Use plain words for a general audience. No physics jargon. At most 70 words in total.

Write exactly this format:
<two or three plain sentences on what the model predicts and why>
Could be wrong: <one sentence naming one or two items from facts.limits>"""


def build_prompt(facts: dict, issues: list[str] | None = None) -> str:
    shown = {k: v for k, v in facts.items() if k != "allowed_numbers"}
    prompt = "Facts:\n" + json.dumps(shown, indent=1)
    if issues:
        prompt += (
            "\n\nYour previous answer was rejected by the checker for these reasons. Fix them:\n- "
            + "\n- ".join(issues)
        )
    return prompt


class LLM(Protocol):
    def stream(self, system: str, prompt: str) -> AsyncIterator[str]: ...


class LLMUnavailable(RuntimeError):
    pass


class GeminiLLM:
    """Streams text from Gemini. Any failure raises, and the graph falls back."""

    def __init__(self, api_key: str | None = None, model: str | None = None, timeout_s: float = 20.0):
        self.api_key = api_key or os.environ.get("GEMINI_API_KEY")
        self.model = model or os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
        self.timeout_s = timeout_s

    async def stream(self, system: str, prompt: str) -> AsyncIterator[str]:
        if not self.api_key:
            raise LLMUnavailable("GEMINI_API_KEY is not set")
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=self.api_key)
        config = types.GenerateContentConfig(
            system_instruction=system, temperature=0.3, max_output_tokens=300
        )
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.timeout_s
        stream = await asyncio.wait_for(
            client.aio.models.generate_content_stream(model=self.model, contents=prompt, config=config),
            timeout=self.timeout_s,
        )
        iterator = stream.__aiter__()
        while True:
            remaining = deadline - loop.time()
            if remaining <= 0:
                raise TimeoutError("Gemini stream timed out")
            try:
                chunk = await asyncio.wait_for(iterator.__anext__(), timeout=remaining)
            except StopAsyncIteration:
                break
            if chunk.text:
                yield chunk.text
