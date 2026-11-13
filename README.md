# Will it hit the stumps?

A small physical-AI demo that explains **world models** with one cricket delivery.

Set the speed, release angle, line, spin and pitch type. Before the ball moves, a physics model predicts its whole path and says **hit** or **miss**. Then the 3D ball follows that path, and a LangGraph agent explains the prediction in plain words and says where the model could be wrong.

> Predict first, act second, and know the limits of your prediction.

Built for the Codex Singapore meetup on Friday 20 November 2026.

## Stack

| Layer | Choice |
| --- | --- |
| World model | Point-mass physics in Python (gravity, drag, bounce, spin) |
| Agent | LangGraph: validate → simulate → build_facts → explain → critique, with a retry loop and a rules fallback |
| Language | Gemini Flash-Lite (free tier), rules-based explainer as fallback |
| Backend | FastAPI with a server-sent events stream |
| 3D | Plain Three.js with CC0 assets (Poly Haven, Quaternius) |
| Hosting | Google Cloud Run, `asia-southeast1`, min 0 / max 1 instance, spend cap |
| Evals | Physics checks, explainer faithfulness graders, critic-of-the-critic |

## Repo layout

```
docs/PLAN.md         Full build plan: architecture, LangGraph design, physics, API, evals, deploy, schedule
prototype/sim.py     Working physics prototype; run it to reproduce the sample deliveries
CLAUDE.md            Context for coding agents (Claude Code, Windsurf)
CREDITS.md           Asset credits and licences
```

Planned once the build starts: `app/` (FastAPI and the graph), `static/` (Three.js page and assets), `tests/`, `evals/`.

## Try the prototype

```bash
python3 prototype/sim.py
```

It prints seven sample deliveries (yorker, short ball, off-break and others), a closed-form check and a time-step check. No dependencies beyond Python 3.

## Status

- [x] Build plan
- [x] Physics prototype
- [ ] Milestone 1: works end to end on a laptop with the rules explainer (Sat 14 Nov)
- [ ] Milestone 2: live on Cloud Run with real 3D assets (Sun 15 Nov)
- [ ] Gemini explainer and critic loop (Mon 16 to Tue 17 Nov)
- [ ] Evals published on the page, feature freeze (Wed 18 Nov)
- [ ] Rehearsal and backup video (Thu 19 Nov)
