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

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
