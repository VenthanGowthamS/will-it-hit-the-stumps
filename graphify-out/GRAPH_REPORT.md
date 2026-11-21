# Graph Report - will-it-hit-the-stumps  (2026-11-22)

## Corpus Check
- 28 files · ~22,793 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 3, .bin 2, .gltf 2)

## Summary
- 343 nodes · 732 edges · 17 communities (14 shown, 3 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 25 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0bd2cb5e`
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
- characters.js
- prepare_characters.py

## God Nodes (most connected - your core abstractions)
1. `predict()` - 28 edges
2. `build_graph()` - 24 edges
3. `critique()` - 20 edges
4. `Cricketer` - 12 edges
5. `run_events()` - 12 edges
6. `rules_explain()` - 12 edges
7. `collect()` - 12 edges
8. `facts_for()` - 12 edges
9. `build_facts()` - 12 edges
10. `integrate()` - 11 edges

## Surprising Connections (you probably didn't know these)
- `main()` --calls--> `GeminiLLM`  [EXTRACTED]
  scripts/make_replays.py → app/explainers.py
- `llm_graph()` --calls--> `run_events()`  [EXTRACTED]
  evals/run_evals.py → app/graph.py
- `collect()` --calls--> `run_events()`  [EXTRACTED]
  tests/test_graph.py → app/graph.py
- `go()` --calls--> `run_events()`  [EXTRACTED]
  tests/test_graph.py → app/graph.py
- `critic_suite()` --calls--> `predict()`  [EXTRACTED]
  evals/run_evals.py → app/physics.py

## Import Cycles
- None detected.

## Communities (17 total, 3 thin omitted)

### Community 0 - "main.py"
Cohesion: 0.06
Nodes (21): run_events(), DailyCap, RateLimiter, api_config(), api_evals_latest(), api_predict(), api_presets(), api_run() (+13 more)

### Community 1 - "predict"
Cohesion: 0.11
Nodes (26): Constants, constants_for(), Flight, integrate(), launch_state(), predict(), _sample(), State (+18 more)

### Community 2 - "graph.py"
Cohesion: 0.14
Nodes (13): build_facts(), critique(), DeliveryState, _emit(), finalize(), route_after_critique(), rules_fallback(), simulate() (+5 more)

### Community 3 - "app.js"
Cohesion: 0.05
Nodes (34): arm, ball, BATTER, bounceMarker, bowler, camera, CAMS, canvas (+26 more)

### Community 4 - "run_evals.py"
Cohesion: 0.09
Nodes (22): build_prompt(), GeminiLLM, _join(), LLM, LLMUnavailable, rules_explain(), split_explanation(), make_explain() (+14 more)

### Community 5 - "test_graph.py"
Cohesion: 0.12
Nodes (30): critique(), number_is_allowed(), numbers_in(), _parse_number(), says_hit(), says_miss(), build_graph(), change_number() (+22 more)

### Community 6 - "bowl"
Cohesion: 0.24
Nodes (12): bowl(), handleEvent(), inputs(), livePredict(), matchingPreset(), parseSSE(), playReplay(), resetPanel() (+4 more)

### Community 7 - "build_facts"
Cohesion: 0.29
Nodes (5): allowed_numbers(), applicable_limits(), build_facts(), _cm(), _walk_numbers()

### Community 8 - "P"
Cohesion: 0.21
Nodes (12): bowlerPath(), drawGhost(), P(), placeSideCam(), poseBowler(), resetStumps(), samplePath(), setCam() (+4 more)

### Community 9 - "ci"
Cohesion: 1.00
Nodes (3): ci(), pct(), renderEvals()

### Community 10 - "speckle"
Cohesion: 0.67
Nodes (3): grassTex, pitchTex, speckle()

### Community 11 - "schedulePredict"
Cohesion: 0.67
Nodes (3): schedulePredict(), setInputs(), showValues()

### Community 15 - "characters.js"
Cohesion: 0.08
Nodes (32): BACK_FOOT, boneSegments(), clamp01(), closest(), Cricketer, dominantBone(), ease(), findSkinned() (+24 more)

### Community 16 - "prepare_characters.py"
Cohesion: 0.27
Nodes (4): main(), rewrite(), _textures(), to_jpeg()

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `predict()` connect `predict` to `main.py`, `graph.py`, `run_evals.py`, `test_graph.py`, `build_facts`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `build_graph()` (e.g. with `LLM` and `build_facts()`) actually correct?**
  _`build_graph()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **Should `main.py` be split into smaller, more focused modules?**
  _Cohesion score 0.06184012066365008 - nodes in this community are weakly interconnected._
- **Why does `build_graph()` connect `test_graph.py` to `main.py`, `graph.py`, `run_evals.py`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `predict` be split into smaller, more focused modules?**
  _Cohesion score 0.11033681765389082 - nodes in this community are weakly interconnected._
- **Why does `run_events()` connect `main.py` to `graph.py`, `run_evals.py`, `test_graph.py`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Should `graph.py` be split into smaller, more focused modules?**
  _Cohesion score 0.13675213675213677 - nodes in this community are weakly interconnected._