"""Build the fact sheet: the only numbers and claims the explainer may use.

Every number here comes from the physics model. The LLM never sees the raw
trajectory, only this dict.
"""

from __future__ import annotations

from app import physics

MARGINAL_CM = 3

VERDICTS = {
    None: "Hit",
    "over": "Miss, over the top",
    "wide": "Miss, wide",
    "short": "Miss, stops short",
}


def _cm(metres: float) -> int:
    return int(round(metres * 100))


def applicable_limits(inputs: dict, prediction: dict, marginal: bool) -> list[str]:
    """Model limits that matter most for this delivery, most relevant first."""
    limits: list[str] = []
    if inputs["spin_rpm"]:
        limits.append("drift and dip from spin in the air")
    limits.append("swing in the air")
    if prediction["bounce"] is not None:
        limits += ["uneven bounce", "seam movement off the pitch"]
    if marginal:
        limits.append("the bails")
    limits += ["wind and humidity", "ball wear", "the batter"]
    seen: list[str] = []
    for item in limits:
        if item not in seen and item in physics.LEFT_OUT:
            seen.append(item)
    return seen


def build_facts(inputs: dict, prediction: dict) -> dict:
    outcome = prediction["outcome"]
    reason = prediction["miss_reason"]
    at = prediction["at_stumps"]
    bounce = prediction["bounce"]

    facts: dict = {
        "outcome": outcome,
        "miss_reason": reason,
        "verdict": VERDICTS[reason],
        "inputs": dict(inputs),
        "full_toss": bounce is None,
        "pitched_m_from_stumps": None if bounce is None else round(bounce["from_stumps_m"], 1),
        "bounces": prediction["bounces"],
        "stumps_height_cm": _cm(physics.STUMPS_HEIGHT),
        "hit_zone_half_width_cm": _cm(physics.HALF_HIT_WIDTH),
    }

    if at is not None:
        margins = prediction["margin_m"]
        # Hit: the smaller of the two margins inside the zone. Miss: the worse
        # (more negative) of the two, i.e. how far outside the zone it went.
        closest = min(margins["height"], margins["width"])
        facts.update(
            {
                "height_at_stumps_cm": _cm(at["z"]),
                "sideways_at_stumps_cm": abs(_cm(at["y"])),
                "arrival_speed_kmh": int(round(at["speed_kmh"])),
                "flight_time_s": round(at["t"], 2),
                "margin_cm": {"height": _cm(margins["height"]), "width": _cm(margins["width"])},
                "closest_margin_cm": abs(_cm(closest)),
            }
        )
        marginal = abs(closest) * 100 < MARGINAL_CM
    else:
        facts.update({"stopped_after_m": round(prediction["end"]["x"] - physics.RELEASE_X, 1)})
        marginal = False
    facts["marginal"] = marginal

    # How much the sideways position comes from spin turning off the pitch.
    # Another physics call, still code, never the LLM.
    turn_cm = 0
    if inputs["spin_rpm"] and bounce is not None and at is not None:
        no_spin = physics.predict(**{**inputs, "spin_rpm": 0})
        if no_spin["at_stumps"] is not None:
            turn_cm = abs(_cm(at["y"] - no_spin["at_stumps"]["y"]))
    facts["turn_from_spin_cm"] = turn_cm

    facts["limits"] = applicable_limits(inputs, prediction, marginal)
    facts["allowed_numbers"] = allowed_numbers(facts)
    return facts


def _walk_numbers(value) -> list[float]:
    if isinstance(value, bool) or value is None:
        return []
    if isinstance(value, (int, float)):
        return [float(value)]
    if isinstance(value, dict):
        return [n for v in value.values() for n in _walk_numbers(v)]
    if isinstance(value, (list, tuple)):
        return [n for v in value for n in _walk_numbers(v)]
    return []


def allowed_numbers(facts: dict) -> list[float]:
    """Every number the explainer may state, plus the same values in metres."""
    base = _walk_numbers({k: v for k, v in facts.items() if k != "allowed_numbers"})
    nums = set()
    for n in base:
        nums.add(abs(n))
    for key in ("height_at_stumps_cm", "sideways_at_stumps_cm", "stumps_height_cm",
                "hit_zone_half_width_cm", "closest_margin_cm", "turn_from_spin_cm"):
        if key in facts:
            nums.add(abs(facts[key]) / 100)
    for v in (facts.get("margin_cm") or {}).values():
        nums.add(abs(v) / 100)
    return sorted(nums)
