"""Request validation. Only these slider values ever reach the graph or the LLM."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

RANGES = {
    "speed_kmh": (60.0, 155.0),
    "release_angle_deg": (-12.0, 8.0),
    "line_deg": (-3.0, 3.0),
    "spin_rpm": (-2500.0, 2500.0),
}


class DeliveryInputs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    speed_kmh: float = Field(ge=60, le=155)
    release_angle_deg: float = Field(ge=-12, le=8)
    line_deg: float = Field(ge=-3, le=3)
    spin_rpm: float = Field(ge=-2500, le=2500)
    pitch_type: Literal["hard", "normal", "soft"] = "normal"

    @classmethod
    def clamped(cls, raw: dict) -> "DeliveryInputs":
        """Clamp numbers into range, then validate (unknown keys still fail)."""
        data = dict(raw)
        for key, (lo, hi) in RANGES.items():
            if key in data and isinstance(data[key], (int, float)) and not isinstance(data[key], bool):
                data[key] = min(hi, max(lo, float(data[key])))
        return cls.model_validate(data)


PRESETS = [
    {"id": "yorker", "name": "Yorker", "inputs": {"speed_kmh": 140, "release_angle_deg": -3.4, "line_deg": 0, "spin_rpm": 0, "pitch_type": "normal"}},
    {"id": "short", "name": "Short ball", "inputs": {"speed_kmh": 140, "release_angle_deg": -9, "line_deg": 0, "spin_rpm": 0, "pitch_type": "normal"}},
    {"id": "offbreak", "name": "Off-break", "inputs": {"speed_kmh": 85, "release_angle_deg": 2, "line_deg": 0, "spin_rpm": 2000, "pitch_type": "normal"}},
]
