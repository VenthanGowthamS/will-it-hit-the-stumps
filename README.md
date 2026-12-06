# Will it hit the stumps?

A small physical-AI demo that explains **world models** with one cricket delivery.

Set the speed, release angle, line, spin and pitch type. Before the ball moves, a physics model predicts its whole path and says **hit** or **miss**. Then the 3D ball follows that path, and a LangGraph agent explains the prediction in plain words and says where the model could be wrong.

> Predict first, act second, and know the limits of your prediction.

![A 140 km/h good-length ball, side-on: the dotted line is the predicted path, then the ball follows it and hits the stumps](docs/media/delivery-side-on.gif)

<img src="docs/media/behind-the-arm.jpg" alt="Behind-the-arm view with the predicted path drawn before the ball is bowled" width="420">

*Side-on: the dotted line is the world model's prediction, drawn before the ball moves. Behind the arm: the same path from the bowler's end.*

Built for the Codex Singapore meetup on Friday 20 November 2026.

## Stack

| Layer | Choice |
| --- | --- |
| World model | Point-mass physics in Python (gravity, drag, bounce, spin) |
| Agent | LangGraph: validate → simulate → build_facts → explain → critique, with a retry loop and a rules fallback |
| Language | Gemini Flash-Lite (free tier), rules-based explainer as fallback |
| Backend | FastAPI with a server-sent events stream |
| 3D | Plain Three.js (0.170.0). Bowler and batter from the CC0 Quaternius base character, posed in code; pitch, stumps, ball, bat and kit made in code |
| Hosting | Google Cloud Run, `asia-southeast1`, min 0 / max 1 instance, spend cap |
| Evals | Physics checks, explainer faithfulness graders, critic-of-the-critic |

## Repo layout

```
app/physics.py       World model: RK4 point mass, gravity, drag, bounce, spin turn
app/facts.py         Fact sheet: the only numbers the explainer may use
app/critic.py        Deterministic critic (outcome, numbers, limitation, invented cause, length)
app/explainers.py    Rules template and streaming Gemini explainer
app/graph.py         LangGraph: validate → simulate → build_facts → explain → critique (+ retry, rules fallback)
app/main.py          FastAPI: /api/predict, /api/run (SSE), /api/presets, /api/evals/latest, /healthz
static/              Three.js page; characters.js poses the bowler and batter;
                     static/assets/ holds the CC0 character; static/replay/ the saved preset runs
tests/               Physics suite, graph/critic tests, API contract tests
evals/run_evals.py   Physics, explainer and critic suites; results in evals/results/
scripts/make_replays.py  Re-record the replay files
graphify-out/        Code knowledge graph (graph.json, GRAPH_REPORT.md, graph.html)
docs/PLAN.md         Full build plan
prototype/sim.py     Original physics prototype
```

## Run it

```bash
uv venv --python 3.12 .venv
```

```bash
uv pip install --python .venv/bin/python -r requirements-dev.txt
```

```bash
.venv/bin/python -m pytest
```

```bash
.venv/bin/uvicorn app.main:app --reload
```

Open http://localhost:8000. With no `GEMINI_API_KEY` the rules explainer is used. To use Gemini, export `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-3.5-flash-lite`) before starting the server.

Evals (LLM variants run only when `GEMINI_API_KEY` is set):

```bash
.venv/bin/python -m evals.run_evals
```

## Code graph (Graphify)

`graphify-out/` holds a knowledge graph of the code built locally with tree-sitter (no LLM). `CLAUDE.md` tells coding agents to query it first. To use it on your Mac:

```bash
uv tool install graphifyy
```

```bash
graphify claude install
```

```bash
graphify hook install
```

```bash
open graphify-out/graph.html
```

After code changes, `graphify update .` refreshes the graph. `graphify label . --backend=ollama` names the communities with a local model; otherwise they show as "Community N".

## Status

- [x] Build plan
- [x] Physics prototype
- [x] Physics module and the six physics checks in pytest
- [x] Milestone 1: works end to end on a laptop with the rules explainer
- [x] Gemini explainer with streaming, automatic rules fallback, daily cap and per-IP limit (not yet tried with a real key)
- [x] Critic node, conditional edge and retry loop, verdict shown in the panel
- [x] Eval runner; rules and critic suites published on the page
- [x] Replay mode with the three presets
- [ ] Milestone 2: Cloud Run deploy (needs your GCP projects, budget alert and spend cap)
- [x] Real human bowler and a batter (CC0 Quaternius character, 1.5 MB)
- [ ] Other CC0 assets (HDRI sky, grass and pitch textures, cricket pack)
- [ ] LLM eval variants (needs a Gemini key)
