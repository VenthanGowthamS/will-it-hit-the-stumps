"""Save the three preset runs as event lists for replay mode.

    python -m scripts.make_replays

Uses Gemini if GEMINI_API_KEY is set, else the rules explainer.
"""

from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path

from app.explainers import GeminiLLM
from app.graph import build_graph, run_events
from app.models import PRESETS

import os

OUT = Path(__file__).resolve().parent.parent / "static" / "replay"


async def record(graph, preset) -> dict:
    events = []
    last = time.monotonic()
    async for e in run_events(graph, preset["inputs"], run_id=f"replay_{preset['id']}"):
        now = time.monotonic()
        events.append({**e, "delay_ms": int((now - last) * 1000)})
        last = now
    return {"id": preset["id"], "name": preset["name"], "inputs": preset["inputs"], "events": events}


async def main():
    llm = GeminiLLM() if os.environ.get("GEMINI_API_KEY") else None
    graph = build_graph(llm)
    OUT.mkdir(parents=True, exist_ok=True)
    for p in PRESETS:
        data = await record(graph, p)
        (OUT / f"{p['id']}.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
        final = next(e["data"] for e in data["events"] if e["event"] == "final")
        print(p["id"], final["verdict"], final["explainer_mode"])
    (OUT / "index.json").write_text(json.dumps({"presets": PRESETS}, indent=1) + "\n")


if __name__ == "__main__":
    asyncio.run(main())
