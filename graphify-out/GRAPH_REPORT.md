# Graph Report - will-it-hit-the-stumps  (2026-11-22)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 285 nodes · 617 edges · 15 communities (12 shown, 3 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 25 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `77a4dd8e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11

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
- `explainer_suite()` --calls--> `GeminiLLM`  [EXTRACTED]
  evals/run_evals.py → app/explainers.py
- `llm_graph()` --calls--> `run_events()`  [EXTRACTED]
  evals/run_evals.py → app/graph.py
- `collect()` --calls--> `run_events()`  [EXTRACTED]
  tests/test_graph.py → app/graph.py
- `go()` --calls--> `run_events()`  [EXTRACTED]
  tests/test_graph.py → app/graph.py

## Import Cycles
- None detected.

## Communities (15 total, 3 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (23): GeminiLLM, LLMUnavailable, run_events(), DailyCap, RateLimiter, api_config(), api_evals_latest(), api_predict() (+15 more)

### Community 1 - "Community 1"
Cohesion: 0.11
Nodes (26): Constants, constants_for(), Flight, integrate(), launch_state(), predict(), _sample(), State (+18 more)

### Community 2 - "Community 2"
Cohesion: 0.11
Nodes (21): build_prompt(), _join(), LLM, rules_explain(), split_explanation(), build_facts(), build_graph(), critique() (+13 more)

### Community 3 - "Community 3"
Cohesion: 0.05
Nodes (32): arm, ball, bounceMarker, bowler, camera, CAMS, canvas, ghostDot (+24 more)

### Community 4 - "Community 4"
Cohesion: 0.10
Nodes (18): number_is_allowed(), numbers_in(), _parse_number(), says_hit(), says_miss(), change_number(), _Counter, critic_suite() (+10 more)

### Community 5 - "Community 5"
Cohesion: 0.15
Nodes (24): critique(), BrokenLLM, collect(), facts_for(), final_of(), ScriptedLLM, test_critic_accepts_rounded_and_metre_numbers(), test_critic_rejects_changed_number() (+16 more)

### Community 6 - "Community 6"
Cohesion: 0.24
Nodes (12): bowl(), handleEvent(), inputs(), livePredict(), matchingPreset(), parseSSE(), playReplay(), resetPanel() (+4 more)

### Community 7 - "Community 7"
Cohesion: 0.33
Nodes (5): allowed_numbers(), applicable_limits(), build_facts(), _cm(), _walk_numbers()

### Community 8 - "Community 8"
Cohesion: 0.29
Nodes (8): drawGhost(), P(), poseBowler(), resetStumps(), samplePath(), startDelivery(), tick(), wicket()

### Community 9 - "Community 9"
Cohesion: 1.00
Nodes (3): ci(), pct(), renderEvals()

### Community 10 - "Community 10"
Cohesion: 0.67
Nodes (3): grassTex, pitchTex, speckle()

### Community 11 - "Community 11"
Cohesion: 0.67
Nodes (3): schedulePredict(), setInputs(), showValues()

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `predict()` connect `Community 1` to `Community 0`, `Community 2`, `Community 4`, `Community 5`, `Community 7`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `build_graph()` (e.g. with `LLM` and `build_facts()`) actually correct?**
  _`build_graph()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05310734463276836 - nodes in this community are weakly interconnected._
- **Why does `build_graph()` connect `Community 2` to `Community 0`, `Community 4`, `Community 5`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.10631229235880399 - nodes in this community are weakly interconnected._
- **Why does `run_events()` connect `Community 0` to `Community 2`, `Community 4`, `Community 5`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.11025641025641025 - nodes in this community are weakly interconnected._