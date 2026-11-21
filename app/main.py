"""FastAPI app: serves the static page and the /api routes (PLAN.md section 6)."""

from __future__ import annotations

import itertools
import json
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app import physics
from app.explainers import GeminiLLM
from app.graph import build_graph, run_events
from app.limits import DailyCap, RateLimiter
from app.models import PRESETS, DeliveryInputs

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / "static"
EVAL_RESULTS = ROOT / "evals" / "results"

app = FastAPI(title="Will it hit the stumps?", docs_url=None, redoc_url=None)

run_limiter = RateLimiter(limit=int(os.environ.get("RUNS_PER_MINUTE", "10")), window_s=60)
llm_cap = DailyCap()
_llm = GeminiLLM() if os.environ.get("GEMINI_API_KEY") else None
graph = build_graph(_llm, llm_allowed=llm_cap.take)
_run_ids = itertools.count(1)


def client_ip(request: Request) -> str:
    # Cloud Run puts the real client first in X-Forwarded-For.
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.post("/api/predict")
def api_predict(inputs: DeliveryInputs):
    return physics.predict(**inputs.model_dump())


@app.post("/api/run")
async def api_run(inputs: DeliveryInputs, request: Request):
    if not run_limiter.allow(client_ip(request)):
        raise HTTPException(status_code=429, detail="Too many runs; try again in a minute.")
    run_id = f"r_{next(_run_ids):02d}"

    async def stream():
        try:
            async for chunk in run_events(graph, inputs.model_dump(), run_id):
                yield f"event: {chunk['event']}\ndata: {json.dumps(chunk['data'])}\n\n"
        except Exception as exc:  # never leave the page hanging
            yield f"event: error\ndata: {json.dumps({'message': str(exc)[:200], 'fallback': 'none'})}\n\n"

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/presets")
def api_presets():
    return PRESETS


@app.get("/api/evals/latest")
def api_evals_latest():
    files = sorted(EVAL_RESULTS.glob("*.json"))
    if not files:
        return JSONResponse({"available": False}, status_code=404)
    return json.loads(files[-1].read_text())


@app.get("/api/config")
def api_config():
    return {"llm": _llm is not None, "model": _llm.model if _llm else None}


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


app.mount("/", StaticFiles(directory=STATIC), name="static")
