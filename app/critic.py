"""Deterministic critic. Plain code, not an LLM, so it cannot be talked round.

Checks an explanation against the fact sheet (PLAN.md section 7 graders):
outcome agreement, number faithfulness, limitation named, no invented cause,
plain and short. An empty issue list means pass.
"""

from __future__ import annotations

import re

MAX_WORDS = 80

NUMBER_RE = re.compile(r"(?<![\w.])-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.])-?\d+(?:\.\d+)?")
HIT_RE = re.compile(r"\bhit(?:s|ting)?\b(?!\s+zone)", re.I)
MISS_RE = re.compile(r"\bmiss(?:es|ed|ing)?\b", re.I)
NEGATION_RE = re.compile(r"\b(?:not|never|no|won't|wouldn't|doesn't|does not|can't|cannot|fails to|n't)\s+(?:\w+\s+)?$", re.I)

REASON_WORDS = {
    "over": re.compile(r"\bover\b|\babove\b|\btoo high\b|\bclears?\b", re.I),
    "wide": re.compile(r"\bwide\b|\bpast\b|\boutside\b|\bbeside\b", re.I),
    "short": re.compile(r"\bstops? short\b|\bstopped\b|\bnever reach|\b(?:does not|doesn't) reach|\bstops before\b", re.I),
}
# Phrases that state a specific miss reason, used to catch the wrong one.
REASON_CLAIMS = {
    "over": re.compile(r"\bover the top\b|\babove the stumps\b|\bover the stumps\b|\btoo high\b", re.I),
    "wide": re.compile(r"\bwide of\b|\bpasses wide\b|\bgoes wide\b|\bmisses wide\b|\bpassing wide\b", re.I),
    "short": REASON_WORDS["short"],
}

# Things the model does not compute, so the "why" may not credit them.
INVENTED_CAUSES = re.compile(
    r"\bswing(?:s|ing)?\b|\bswung\b|\bwind\b|\bbreeze\b|\bseam\b|\bbatter\b(?!'s stumps)|\bbatsman\b"
    r"|\bdrift(?:s|ed|ing)?\b|\bdip(?:s|ped|ping)?\b|\bhumid|\bworn\b|\bwear\b|\breverse\b",
    re.I,
)

# Items the model leaves out. The "could be wrong" line must name one.
LIMIT_WORDS = re.compile(
    r"\bswing\b|\bdrift\b|\bdip\b|\bseam\b|\buneven\b|\bvariable bounce\b|\bwind\b|\bhumid"
    r"|\bwear\b|\bworn\b|\bbails?\b|\bbatter\b|\bcrack|\brough\b|\bassumed\b|\bconstants?\b",
    re.I,
)

JARGON = re.compile(
    r"\bcoefficient|\brestitution\b|\brunge\b|\brk4\b|\bintegrat|\bvectors?\b|\baerodynamic"
    r"|\bmagnus\b|\bkinematic|\bparabol|\bdrag coefficient\b|\bnewton|\bmomentum\b|\bderivative",
    re.I,
)


def _parse_number(raw: str) -> tuple[float, int]:
    raw = raw.replace(",", "")
    decimals = len(raw.split(".")[1]) if "." in raw else 0
    return abs(float(raw)), decimals


def numbers_in(text: str) -> list[tuple[float, int, str]]:
    return [(*_parse_number(m.group()), m.group()) for m in NUMBER_RE.finditer(text)]


def number_is_allowed(value: float, decimals: int, allowed: list[float]) -> bool:
    for a in allowed:
        if abs(round(a, decimals) - value) < 1e-9:
            return True
    return False


def says_hit(text: str) -> bool:
    """True if the text makes an un-negated claim that the ball hits."""
    for m in HIT_RE.finditer(text):
        before = text[max(0, m.start() - 30): m.start()]
        if not NEGATION_RE.search(before):
            return True
    return False


def says_miss(text: str) -> bool:
    if MISS_RE.search(text):
        return True
    for m in HIT_RE.finditer(text):
        if NEGATION_RE.search(text[max(0, m.start() - 30): m.start()]):
            return True
    return False


def critique(explanation: str, could_be_wrong: str, facts: dict) -> list[str]:
    issues: list[str] = []
    outcome = facts["outcome"]
    reason = facts["miss_reason"]
    full = f"{explanation} {could_be_wrong}".strip()

    if not explanation.strip():
        return ["explanation is empty"]

    # 1. Outcome agreement (the explanation part only).
    if outcome == "hit":
        if says_miss(explanation) or not says_hit(explanation):
            issues.append("says miss, prediction is hit")
        for r, pattern in REASON_CLAIMS.items():
            if pattern.search(explanation):
                issues.append(f"gives a miss reason ({r}) but the prediction is a hit")
    else:
        if says_hit(explanation) or not says_miss(explanation):
            issues.append("says hit, prediction is miss")
        if not REASON_WORDS[reason].search(explanation):
            issues.append(f"does not give the miss reason ({reason})")
        for r, pattern in REASON_CLAIMS.items():
            if r != reason and pattern.search(explanation):
                issues.append(f"gives the wrong miss reason ({r}, should be {reason})")

    # 2. Number faithfulness.
    allowed = facts["allowed_numbers"]
    for value, decimals, raw in numbers_in(full):
        if not number_is_allowed(value, decimals, allowed):
            issues.append(f"number {raw} is not in the fact sheet")

    # 3. Limitation named.
    if not could_be_wrong.strip():
        issues.append("no 'could be wrong' line")
    elif not LIMIT_WORDS.search(could_be_wrong):
        issues.append("'could be wrong' line names nothing the model leaves out")

    # 4. No invented cause.
    m = INVENTED_CAUSES.search(explanation)
    if m:
        issues.append(f"credits '{m.group()}', which the model does not compute")

    # 5. Plain and short.
    words = len(full.split())
    if words > MAX_WORDS:
        issues.append(f"too long: {words} words, limit {MAX_WORDS}")
    j = JARGON.search(full)
    if j:
        issues.append(f"uses jargon: '{j.group()}'")

    return issues
