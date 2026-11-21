# Graph Report - will-it-hit-the-stumps  (2026-11-22)

## Corpus Check
- 26 files · ~18,701 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: (none) 3, .ini 1, .css 1)

## Summary
- 288 nodes · 625 edges · 15 communities (12 shown, 3 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 25 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `be493a53`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- main.py
- predict
- graph.py
- app.js
- run_evals.py
- test_graph.py
- bowl
- build_facts
- P
- ci
- speckle
- schedulePredict

## God Nodes (most connected - your core abstractions)
1. `predict()` - 28 edges
2. `build_graph()` - 24 edges
3. `critique()` - 20 edges
4. `run_events()` - 12 edges
5. `rules_explain()` - 12 edges
6. `collect()` - 12 edges
7. `facts_for()` - 12 edges
8. `build_facts()` - 12 edges
9. `integrate()` - 11 edges
10. `explainer_suite()` - 11 edges

## Surprising Connections (you probably didn't know these)
- `test_split_explanation()` --calls--> `split_explanation()`  [EXTRACTED]
  tests/test_graph.py → app/explainers.py
- `llm_graph()` --calls--> `run_events()`  [EXTRACTED]
  evals/run_evals.py → app/graph.py
- `record()` --calls--> `run_events()`  [EXTRACTED]
  scripts/make_replays.py → app/graph.py
- `collect()` --calls--> `run_events()`  [EXTRACTED]
  tests/test_graph.py → app/graph.py
- `go()` --calls--> `run_events()`  [EXTRACTED]
  tests/test_graph.py → app/graph.py

## Import Cycles
- None detected.

## Communities (15 total, 3 thin omitted)

### Community 0 - "main.py"
Cohesion: 0.07
Nodes (19): run_events(), DailyCap, RateLimiter, api_config(), api_evals_latest(), api_predict(), api_presets(), api_run() (+11 more)

### Community 1 - "predict"
Cohesion: 0.11
Nodes (26): Constants, constants_for(), Flight, integrate(), launch_state(), predict(), _sample(), State (+18 more)

### Community 2 - "graph.py"
Cohesion: 0.12
Nodes (18): LLM, split_explanation(), build_facts(), build_graph(), critique(), DeliveryState, _emit(), finalize() (+10 more)

### Community 3 - "app.js"
Cohesion: 0.05
Nodes (33): arm, ball, bounceMarker, bowler, camera, CAMS, canvas, ghostDot (+25 more)

### Community 4 - "run_evals.py"
Cohesion: 0.08
Nodes (19): build_prompt(), GeminiLLM, _join(), LLMUnavailable, rules_explain(), _Counter, critic_suite(), explainer_suite() (+11 more)

### Community 5 - "test_graph.py"
Cohesion: 0.11
Nodes (30): critique(), number_is_allowed(), numbers_in(), _parse_number(), says_hit(), says_miss(), change_number(), BrokenLLM (+22 more)

### Community 6 - "bowl"
Cohesion: 0.24
Nodes (12): bowl(), handleEvent(), inputs(), livePredict(), matchingPreset(), parseSSE(), playReplay(), resetPanel() (+4 more)

### Community 7 - "build_facts"
Cohesion: 0.33
Nodes (5): allowed_numbers(), applicable_limits(), build_facts(), _cm(), _walk_numbers()

### Community 8 - "P"
Cohesion: 0.24
Nodes (11): drawGhost(), P(), placeSideCam(), poseBowler(), resetStumps(), samplePath(), setCam(), sideTarget() (+3 more)

### Community 9 - "ci"
Cohesion: 1.00
Nodes (3): ci(), pct(), renderEvals()

### Community 10 - "speckle"
Cohesion: 0.67
Nodes (3): grassTex, pitchTex, speckle()

### Community 11 - "schedulePredict"
Cohesion: 0.67
Nodes (3): schedulePredict(), setInputs(), showValues()

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `predict()` connect `predict` to `main.py`, `graph.py`, `run_evals.py`, `test_graph.py`, `build_facts`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `build_graph()` (e.g. with `LLM` and `build_facts()`) actually correct?**
  _`build_graph()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **Should `main.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06852497096399536 - nodes in this community are weakly interconnected._
- **Why does `build_graph()` connect `graph.py` to `main.py`, `run_evals.py`, `test_graph.py`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Should `predict` be split into smaller, more focused modules?**
  _Cohesion score 0.10631229235880399 - nodes in this community are weakly interconnected._
- **Why does `run_events()` connect `main.py` to `graph.py`, `run_evals.py`, `test_graph.py`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `graph.py` be split into smaller, more focused modules?**
  _Cohesion score 0.12299465240641712 - nodes in this community are weakly interconnected._