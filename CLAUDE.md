# Context for coding agents

Read `docs/PLAN.md` before changing anything. It is the spec.

## Rules

- The physics model is the source of truth. The LLM never computes or changes a number; it only explains the fact sheet built by `build_facts`.
- The critic is deterministic code, not an LLM.
- Every run must finish with an explanation: on any Gemini error, fall back to the rules explainer.
- No free text from users reaches the LLM. Only validated slider values.
- Units are SI throughout (metres, seconds, kg). Physics axes: x along the pitch, y sideways, z up. Three.js is y-up, so swap y and z only when drawing.
- Keep all 3D assets local under `static/assets/` and record each one in `CREDITS.md`. CC0 or MIT only.
- Never commit API keys. `GEMINI_API_KEY` comes from the environment.
- Cloud Run settings stay at min 0, max 1 instance.

## Commands

```bash
python3 prototype/sim.py      # physics prototype
pytest                        # once tests/ exists
uvicorn app.main:app --reload # once app/ exists
```

## Order of work

Follow the schedule in `docs/PLAN.md` section 9. Feature freeze is Wednesday 18 November 2026.
