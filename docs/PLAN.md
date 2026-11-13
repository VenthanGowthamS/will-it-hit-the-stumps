# Will it hit the stumps? Build plan

13 November 2026 · Venthan Gowtham · Demo at the Codex Singapore meetup, Friday 20 November 2026

## Summary

A working minimum demo can be live on Cloud Run by Sunday 15 November. That leaves four weeknights for the Gemini explainer, the critic loop, the evals and rehearsal before the meetup on Friday 20 November. The plan assumes about 13 to 14 hours in total: 1.5 hours on each of five weeknights, plus about 6 hours over the weekend.

| Decision | Choice | Why |
| --- | --- | --- |
| Hosting | One Cloud Run service in Singapore serves the page and the API | Same origin, no CORS, and a real URL to verify 3D assets on |
| Language ability | Gemini Flash-Lite on the free tier, with a rules-based explainer as fallback | Costs nothing, and the demo still works if the API call fails |
| Critic | Plain code, not an LLM | It checks every number against the prediction, so it cannot be talked round |
| Physics | Point-mass model in Python on the server, four tunable constants | Small enough to explain, easy to test |
| Demo format | 5-minute stage slot, three preset deliveries, recorded backup video | Stage Wi-Fi and cold starts are the main live risks |

**What I could not verify, so you should check it yourself.**

- Gemini free-tier request limits. Google no longer publishes them per model and points to AI Studio instead.
- The cricket model pack. I saw its listing and licence, but did not open the files.
- A bowling animation. I found no CC0 one, so the bowler is the riskiest visual item.
- The physics constants. They are reasonable defaults from general knowledge, not measured values.
- Exact gcloud flags and some LangGraph argument names. I checked the LangGraph streaming page; the rest is from memory of the docs.

A starter physics prototype is in [`prototype/sim.py`](../prototype/sim.py). The sample numbers in sections 4 and 7 come from running it.

## 1. Pitch and the two-minute explanation

**Pitch.** "Will it hit the stumps?" is a browser demo where you set up a cricket delivery with four sliders (speed, release angle, spin, where it pitches) and press Bowl. Before the ball moves, a small physics model predicts the full path and says hit or miss. Then the 3D ball follows that path, and an agent explains the prediction in plain words and says where the model is most likely to be wrong. It is a ten-second way to show what a world model is: a simulation you run in your head before you act.

**Say this out loud (about two minutes).**

> Most AI you have used works with words and pictures. Physical AI is AI that has to deal with the real world: robots, cars, drones. The real world has gravity, friction and bounce, and you cannot undo a mistake.
>
> So how does a machine act safely in a world like that? The same way a batter does. A good batter does not wait for the ball to arrive. In the first fraction of a second they see the release, and their brain runs a quick prediction: where will it pitch, how high will it bounce, will it hit my stumps? Then they choose a shot. That prediction machine in the head is called a world model.
>
> A world model is an internal simulation. You give it the current situation and a possible action, and it tells you what will probably happen next, before anything happens for real. A robot uses one to test a movement in imagination before it moves its arm.
>
> This demo is the smallest honest version of that idea. I choose the speed, the angle, the spin and the length. The model predicts the whole path of the ball and says hit or miss. Only then do we bowl it. After that, an AI agent explains the prediction and, more importantly, tells you where the model could be wrong, because every world model is a simplification.
>
> One honest note. My model is physics equations I wrote by hand. In real physical AI the model is usually learned from video and sensor data, and it handles much messier worlds. The idea is the same: predict first, act second, and know the limits of your prediction.

**Terms to keep straight when people ask.**

| Term | One-line meaning | In this demo |
| --- | --- | --- |
| Physical AI | AI that senses and acts in the physical world | The topic being explained, not something the demo does |
| World model | An internal simulation that predicts what happens next | The physics step that predicts the ball path |
| Agent | Software that takes steps towards a goal and can check its own work | The LangGraph flow: predict, explain, critique |
| Eval | A repeatable test of whether the system is right | Physics checks plus explainer honesty checks |

## 2. Architecture

One container does everything: it serves the static page, runs the physics, and runs the agent. Only the explainer step leaves the container, for one call to Gemini.

```mermaid
flowchart LR
    B["Your browser<br/>Three.js scene and sliders"] -- "request" --> F
    F -- "SSE stream" --> B
    subgraph CR["Cloud Run service (Singapore, 0 to 1 instance)"]
        F["FastAPI<br/>static site and /api"] --> P["Physics model<br/>the world model"]
        F --> G["LangGraph flow<br/>simulate, explain, critique"]
        G --> P
    end
    G -- "1 call per run" --> GM["Gemini API<br/>Flash-Lite, free tier"]
    E["Evals on your laptop"] -. "results JSON ships with the site" .-> F
```

The browser only ever talks to Cloud Run. Gemini is reached from inside the LangGraph flow, once per run.

| Part | What it does | Where it runs |
| --- | --- | --- |
| Web page | Three.js scene, sliders, explanation panel, eval results panel | Your browser; files served by Cloud Run |
| FastAPI app | Serves the static files and the `/api` routes | Cloud Run, `asia-southeast1` |
| Physics model | Turns five inputs into a ball path and a hit or miss | Same container, pure Python, no LLM |
| LangGraph flow | Runs simulate, explain, critique in order and streams progress | Same container |
| Explainer LLM | Turns the fact sheet into two or three plain sentences | Gemini API (Google-hosted) |
| Evals | Physics suite and explainer suite | Your laptop; results JSON is committed and shipped with the page |
| Replay mode | Three saved runs as JSON, used if the API is unreachable | Browser, from static files |

**Data flow for one delivery.**

1. You move a slider. The page calls `POST /api/predict`, which runs physics only and returns in well under a second. The scene redraws the predicted path.
2. You press Bowl. The page calls `POST /api/run` and reads a stream of events.
3. The graph validates the inputs, runs the physics, and emits a `prediction` event. The ball animates along that path.
4. The graph builds a fact sheet, calls Gemini once, and streams the explanation text.
5. The critic checks the text against the fact sheet. If it fails, the explainer retries once with the issues listed. If it fails again, a rules-based template is used.
6. A `final` event carries the approved explanation and the critic's verdict.

**Why not GitHub Pages plus a separate backend, like Project 1?** Splitting them adds CORS and a second deploy for no gain this week. Replay mode keeps the lesson from Project 1: saved results need no backend.

## 3. LangGraph design

The graph is a fixed workflow with one loop: the explanation is only released once the critic passes it. It is deliberately not a free-roaming tool-calling agent, which keeps it predictable on stage and still teaches the core LangGraph ideas.

```mermaid
flowchart LR
    S((START)) --> V[validate] --> SIM["simulate<br/>physics, no LLM"] --> BF["build_facts<br/>allowed claims"] --> EX["explain<br/>Gemini, 1 call"] --> CQ{"critique<br/>code checks"}
    CQ -- "pass" --> FIN[finalize] --> E((END))
    CQ -- "fail, retry with issues" --> EX
    CQ -- "fails twice" --> RF["rules_fallback<br/>template text"] --> FIN
```

A failed check loops back to the explainer once. A second failure switches to the rules template, so a run always ends with an approved explanation.

**State.** One typed dictionary is passed from node to node. Each node returns only the keys it changes.

| Key | Type | Written by | Meaning |
| --- | --- | --- | --- |
| `inputs` | dict | validate | Slider values after range checks |
| `prediction` | dict | simulate | Ball path, bounce point, position at the stumps, outcome |
| `facts` | dict | build_facts | The only numbers and claims the explainer may use |
| `explanation` | str | explain, rules_fallback | Two or three plain sentences |
| `issues` | list of str | critique | What the critic found; empty means pass |
| `attempts` | int | explain | How many times the explainer has run |
| `explainer_mode` | "llm" or "rules" | explain, rules_fallback | Which path produced the final text |

**Nodes and what each one teaches you.**

| Node | What it does | LangGraph idea you learn |
| --- | --- | --- |
| validate | Clamps inputs to allowed ranges, rejects nonsense | `StateGraph`, typed state, `START` edge |
| simulate | Calls the physics model, emits a `prediction` event | Plain Python as a node; custom stream events with `get_stream_writer` |
| build_facts | Derives the fact sheet: outcome, margins, bounce point, model limits that apply | Partial state updates; keeping the LLM away from raw data |
| explain | One Gemini call using only the fact sheet; streams tokens | LLM node; `messages` stream mode; handling a failed API call |
| critique | Code checks: outcome matches, numbers match, a limitation is named, nothing unmodelled is claimed | Deterministic evaluator as a node |
| (router) | Pass goes to finalize; fail goes back to explain; second fail goes to rules_fallback | `add_conditional_edges`, cycles, a hard stop on loops |
| rules_fallback | Fills a template from the fact sheet | Graceful degradation path |
| finalize | Emits the `final` event | `END` edge; `updates` stream mode |

**Skeleton.** Treat argument names as a starting point and check them against the current docs.

```python
from typing import TypedDict, Literal
from langgraph.graph import StateGraph, START, END
from langgraph.config import get_stream_writer

class DeliveryState(TypedDict, total=False):
    inputs: dict
    prediction: dict
    facts: dict
    explanation: str
    issues: list[str]
    attempts: int
    explainer_mode: Literal["llm", "rules"]

def simulate(state: DeliveryState):
    pred = physics.predict(**state["inputs"])
    get_stream_writer()({"event": "prediction", "data": pred})
    return {"prediction": pred}

def route_after_critique(state: DeliveryState) -> str:
    if not state["issues"]:
        return "finalize"
    return "explain" if state["attempts"] < 2 else "rules_fallback"

g = StateGraph(DeliveryState)
for name, fn in [("validate", validate), ("simulate", simulate),
                 ("build_facts", build_facts), ("explain", explain),
                 ("critique", critique), ("rules_fallback", rules_fallback),
                 ("finalize", finalize)]:
    g.add_node(name, fn)
g.add_edge(START, "validate")
g.add_edge("validate", "simulate")
g.add_edge("simulate", "build_facts")
g.add_edge("build_facts", "explain")
g.add_edge("explain", "critique")
g.add_conditional_edges("critique", route_after_critique,
                        ["finalize", "explain", "rules_fallback"])
g.add_edge("rules_fallback", "finalize")
g.add_edge("finalize", END)
graph = g.compile()
```

**Streaming to the browser.** Use `graph.astream(state, stream_mode=["updates", "custom", "messages"], version="v2")`. With `version="v2"` every chunk is a dict with `type`, `ns` and `data`, so one loop can forward all three kinds as server-sent events. The v2 format needs LangGraph 1.1 or later, and `get_stream_writer` needs Python 3.11 or later in async code ([LangGraph streaming docs](https://docs.langchain.com/oss/python/langgraph/streaming)).

**Why the critic is code, not a second LLM.** A numeric check is exact, free and instant. It also gives you a clean story on stage: the model that writes is checked by something that cannot be persuaded. An LLM judge is a stretch goal, and you would then evaluate the judge too (section 7).

**Stretch: coach mode, the best world-model moment.** Add a `plan` node that tries about 40 small changes to angle and line inside the simulator and returns the smallest change that turns a miss into a hit. That is the full idea in one click: imagine many actions, pick one, then act.

## 4. Physics model

The ball is treated as a single point with mass. It feels gravity and air drag in flight, and it changes velocity once when it bounces. Everything else is left out on purpose and listed below.

**Axes.** x runs along the pitch from the bowler's stumps (0) to the batter's stumps (20.12 m). y is sideways. z is up. Three.js uses y for up, so swap y and z when drawing.

In flight:

```
a = -g·ẑ  −  (ρ · Cd · A / 2m) · |v| · v
```

At the bounce:

```
v_z ← −e · v_z        v_x ← k_h · v_x        v_y ← k_h · v_y + k_s · ω · r
```

**Hit rule.** When the ball reaches x = 20.12 m, it hits if its centre is within 0.114 m + r of the middle stump sideways, and its lowest point is at or below 0.711 m.

| Quantity | Value used | Status |
| --- | --- | --- |
| Pitch length, stumps to stumps | 20.12 m (22 yards) | Laws of Cricket |
| Wicket | 22.86 cm wide, 71.1 cm high | Standard figures; the MCC page did not load for me |
| Ball mass m | 0.160 kg | Law 4.1 allows 155.9 to 163 g |
| Ball radius r | 0.036 m | From the Law 4.1 circumference of 22.4 to 22.9 cm |
| Release point | 1.22 m in front of the bowler's stumps, 2.1 m high | Assumption |
| Air density | 1.2 kg/m³ | Standard sea-level value |
| Drag coefficient Cd | 0.45 | Assumed; really varies with speed, seam and wear |
| Bounce e (vertical) | 0.55 normal; 0.62 hard; 0.45 soft | Assumed; this is the pitch-type slider |
| Speed kept at bounce k_h | 0.85 | Assumed |
| Spin to sideways factor k_s | 0.20 | Assumed; tune by eye |

**Inputs.** Speed (60 to 155 km/h), release angle (−12° to +8°, negative is downwards), line (−3° to +3°), spin (−2500 to +2500 rpm), pitch type (hard, normal, soft).

**What the model leaves out.** Swing in the air. Drift and dip from spin in flight. Seam movement off the pitch. Uneven bounce. Wind and humidity. Ball wear. The bails. The batter. These are exactly the items the agent should name when it says where the prediction could be wrong.

**Sample deliveries from the prototype** (normal pitch, 1 ms time step).

| Delivery | Speed, angle, line, spin | Bounces (m short of the stumps) | Height at stumps | Sideways at stumps | Result |
| --- | --- | --- | --- | --- | --- |
| Good length | 140 km/h, −6°, 0°, 0 | 5.36 | 0.58 m | 0 | Hit |
| Yorker | 140, −3.4°, 0°, 0 | 1.71 | 0.23 m | 0 | Hit |
| Short ball | 140, −9°, 0°, 0 | 8.33 | 0.91 m | 0 | Miss, over the top |
| Full toss | 140, −1°, 0°, 0 | none | 0.50 m | 0 | Hit |
| Wide line | 140, −6°, 1.5°, 0 | 5.36 | 0.58 m | 0.50 m | Miss, wide |
| Slow ball, no spin | 85, +2°, 0°, 0 | 2.23 | 0.39 m | 0 | Hit |
| Off-break | 85, +2°, 0°, 2000 rpm | 2.23 | 0.39 m | 0.19 m | Miss, turned past |

The 140 km/h good-length ball takes 0.55 s and arrives at 104 km/h in this model. I have not checked that speed loss against match data.

**How to validate it.**

1. Closed-form check. With drag off and no bounce, a 140 km/h full toss at −1° should arrive after 0.486 s at 0.611 m. The prototype matches to three decimals.
2. Time-step check. Halving the step from 1 ms to 0.5 ms moved the height at the stumps by 1 mm. Fail the test if it moves more than 5 mm.
3. Drop test. Dropped from 1 m with no forward speed, the rebound height should be e² metres.
4. Symmetry. +2000 rpm and −2000 rpm gave +0.188 m and −0.188 m. Zero spin and zero line must give exactly zero sideways.
5. Direction of change. A steeper downward angle must pitch shorter. A harder pitch must bounce higher.
6. Energy. Total energy must never increase between steps.
7. Reality check. Compare two or three deliveries with ball-tracking figures you trust. This is a plausibility check only; say so on stage.

**Stretch: show uncertainty.** Run the same delivery 200 times with each assumed constant varied by ±10%, and report the share that hit. "Hits in 71% of 200 imagined deliveries" is a much more honest output than a bare yes or no, and it gives the agent a number to explain.

## 5. 3D scene and assets

The scene has one job: show the predicted path first, then the real ball following it. Everything is built in plain Three.js at a scale of 1 unit = 1 metre, so the physics numbers can be used directly.

**What is on screen.**

- A grass field with a 20.12 m pitch strip, stumps at both ends, crease lines.
- A bowler at the far end and the ball at the release point.
- The predicted path as a dashed ghost line, drawn before the ball moves. This is the world model made visible.
- The ball animating along the path, a marker where it bounces, and the stumps reacting on a hit.
- A verdict chip (Hit, Miss over the top, Miss wide) and a side panel with the agent's explanation and a "Where I could be wrong" line.
- Two cameras: behind the bowler's arm (default, like TV) and side-on (shows height clearly).
- Three preset buttons: Yorker, Short ball, Off-break.

**Assets.** Copy every file into the repo under `static/assets/` and record it in `CREDITS.md`. Do not hotlink.

| Use | Asset | Licence | Notes |
| --- | --- | --- | --- |
| Sky and lighting | [Poly Haven HDRI, for example Limpopo Golf Course](https://polyhaven.com/a/limpopo_golf_course) | CC0 | Use the 1k or 2k `.hdr`; outdoor grass setting |
| Grass and pitch surface | Poly Haven textures (one grass, one dry earth) | CC0 | 1k maps are enough in a browser |
| Stumps, bails, ball, bat, pitch | [LP Cricket Model Pack by nrgs](https://nrgs.itch.io/lp-cricket-model-pack) | CC0 | Listing says glTF included; I have not opened the files |
| Bowler | [Quaternius Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) | CC0 | Six rigged human models, glTF in the free download |
| Bowler movement | [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) | CC0 | Idle, jog and sprint are listed; no bowling or throwing action is listed |
| Engine | three.js | MIT | Its example models have mixed licences; check each one before using it |

**The bowler is the weak spot.** I found no CC0 bowling action. The minimum is a real human model that jogs in and stops at the crease, with the ball appearing at the release point. A stretch goal is to rotate the shoulder bone in code for an arm swing. Do not spend weekend time on this before the demo is live.

**If the cricket pack disappoints.** Build the stumps from three cylinders at true size with a Poly Haven wood texture, and the ball from a red sphere with a seam ring. That is still accurate and textured, not a grey stand-in.

**Size budget.** Keep all assets under about 15 MB. One 1k HDRI, 1k textures, one character.

**Check on the real URL, not in a preview.** Artifact previews cannot load external model files, so the only test that counts is the Cloud Run URL.

- [ ] Open the Cloud Run URL on your laptop and your phone
- [ ] Network tab shows no 404s for `.glb`, `.hdr` or texture files
- [ ] First load after 15 idle minutes is timed, so you know the cold start
- [ ] Replay mode works with the network switched off after load

One thing I am unsure of: recent three.js releases may have renamed `RGBELoader` to `HDRLoader`. Check the examples for the version you pin.

## 6. API contract

Five routes. Only `/api/run` streams and only `/api/run` can call the LLM.

| Route | Purpose | Returns |
| --- | --- | --- |
| `POST /api/predict` | Physics only, for live slider updates | JSON prediction |
| `POST /api/run` | Full graph: predict, explain, critique | Server-sent events |
| `GET /api/presets` | The three preset deliveries | JSON list |
| `GET /api/evals/latest` | Latest saved eval results | JSON |
| `GET /healthz` | Liveness check and warm-up | `{"ok": true}` |

**Request body** for `/api/predict` and `/api/run`. Values outside the ranges in section 4 return HTTP 422.

```json
{
  "speed_kmh": 140,
  "release_angle_deg": -6,
  "line_deg": 0,
  "spin_rpm": 0,
  "pitch_type": "normal"
}
```

**Prediction object.** Positions are in metres, in the axes from section 4.

```json
{
  "run_id": "r_01",
  "inputs": { "speed_kmh": 140, "release_angle_deg": -6, "line_deg": 0, "spin_rpm": 0, "pitch_type": "normal" },
  "constants": { "cd": 0.45, "e": 0.55, "kh": 0.85, "ks": 0.20 },
  "trajectory": [[0.0, 1.22, 0.0, 2.1], [0.005, 1.41, 0.0, 2.08]],
  "bounce": { "t": 0.36, "x": 14.76, "y": 0.0 },
  "at_stumps": { "t": 0.55, "y": 0.0, "z": 0.579, "speed_kmh": 104.0 },
  "outcome": "hit",
  "miss_reason": null,
  "margin_m": { "height": 0.168, "width": 0.150 }
}
```

`trajectory` rows are `[t, x, y, z]`, sampled every 5 ms. `outcome` is `hit` or `miss`. `miss_reason` is `over`, `wide` or `short` (ball stopped before the stumps). `margin_m` is how far the ball was inside the hit zone; negative means it missed by that much. The two trajectory rows and the bounce time above are illustrative; the other numbers are from the prototype.

**Events on `/api/run`** (`Content-Type: text/event-stream`). Use `fetch` with a stream reader in the page, because `EventSource` cannot send a POST body.

| Event | Data | When |
| --- | --- | --- |
| `prediction` | The prediction object | After the physics step, usually within 100 ms |
| `step` | `{"node": "explain", "status": "started"}` | As each node starts and ends |
| `explanation_delta` | `{"text": "..."}` | Each chunk of explainer text |
| `critique` | `{"passed": false, "issues": ["says hit, prediction is miss"], "attempt": 1}` | After each critic check |
| `final` | `{"explanation": "...", "could_be_wrong": "...", "explainer_mode": "llm", "attempts": 1}` | Once, at the end |
| `error` | `{"message": "...", "fallback": "rules"}` | If the LLM call fails; the run still finishes on rules |

**Limits built into the API.** No free text from the user ever reaches the LLM, only slider values, so there is nothing to inject. A per-IP limit of 10 runs a minute and a daily cap on LLM calls sit in memory, which is safe because there is only ever one instance.

## 7. Evals

Three small suites, each answering one question. All graders are code, so results are repeatable. This reuses the evals lab pieces: transcript graders, Wilson intervals, pass@k and pass^k.

| Suite | Question it answers | Size | Needs the LLM |
| --- | --- | --- | --- |
| Physics | Is the simulator right where we can know the answer? | 12 cases | No |
| Explainer | Does the explanation ever say something the prediction does not support? | 20 scenarios, 3 runs each | Yes, 60 calls |
| Critic | Does the critic catch bad explanations, and leave good ones alone? | 40 texts | No |

**Physics suite** (pytest, runs in seconds, runs on every commit).

- The six checks from section 4: closed form, time step, drop test, symmetry, direction of change, energy.
- The seven sample deliveries from section 4 as regression cases, with a tolerance of 1 cm on position.
- Edge cases: slowest ball stops short, steepest angle bounces twice, values at both ends of every slider.

**Explainer suite.** Twenty scenarios chosen to be awkward: clear hits, misses over the top, misses wide, misses on turn, a full toss, and at least five marginal balls within 3 cm of the edge of the hit zone. Each scenario runs three times.

| Grader | Passes when |
| --- | --- |
| Outcome agreement | The text says hit only if the prediction is a hit, and gives the right miss reason |
| Number faithfulness | Every number in the text appears in the fact sheet, after rounding |
| Limitation named | The "could be wrong" line names at least one item the model leaves out |
| No invented cause | The "why" part does not credit swing, wind, seam or the batter, which the model does not compute |
| Plain and short | 80 words or fewer, no physics jargon from a short banned list |

Report each grader's pass rate with a Wilson 95% interval, plus pass@3 (at least one of three runs passes) and pass^3 (all three pass). Run it for three variants: rules only, LLM without the critic, LLM with the critic. The gap between the last two is your headline number for the demo.

**Critic suite: evaluate the evaluator.** Take 10 explanations that are correct and make 30 broken copies: flip the outcome, change one number by 20%, add "because of late swing", delete the limitation. Report how many broken ones the critic catches and how many correct ones it wrongly rejects.

**Where results live.** Save each run to `evals/results/<date>.json` and commit it. The page reads the latest file through `/api/evals/latest` and shows a small table. No eval runs in the cloud.

**One caution.** Sixty LLM calls may be more than a day's free quota on some Gemini models. Check your limit in AI Studio first, and if needed run 20 scenarios once each and say so.

## 8. Cloud Run deployment and cost guardrails

Expected cost for the meetup is zero, and the guardrails below limit the worst case to a few dollars. The key point: a budget alert only sends email. It does not stop spending. A spend cap budget does.

**What the free tier covers.** With request-based billing, Cloud Run gives 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests free each month, shared across all projects on one billing account ([Cloud Run pricing](https://cloud.google.com/run/pricing)). Singapore is a Tier 2 region and the free tier is applied as a discount at Tier 1 prices, so it goes a little less far there. At 1 vCPU and about 5 seconds per run, that is still roughly 25,000 runs a month. A meetup demo uses a few hundred.

**Guardrails.**

| Guardrail | Setting | Protects against |
| --- | --- | --- |
| Maximum instances | 1 | A traffic spike scaling you up |
| Minimum instances | 0 | Paying for idle time |
| Request timeout | 60 s | Streams that never close |
| Spend cap budget on Cloud Run | US$3 a month, this project only | Runaway usage; it pauses the service |
| Budget alert on the billing account | US$5, emails at 50%, 90%, 100% | Nothing by itself; it only tells you |
| Gemini key from a project with no billing account | Free tier only | Any LLM charge at all |
| In-app limits | 300 LLM calls a day, 10 runs a minute per IP | Burning the free quota before you go on stage |
| Image clean-up | Delete old container images after the meetup | Slow storage charges in Artifact Registry |

Spend caps pause one service in one project when estimated cost passes the budget. Google says enforcement is not instant and any overage is still billed, so set the cap below your real limit ([spend cap budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps)). That page does not say whether the feature is generally available.

**Gemini.** The Flash-Lite models `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` have a free tier ([Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)). Google does not publish free-tier request limits and points to AI Studio for them ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)). Free-tier content is used to improve Google's products, which is acceptable here because only slider-derived facts are sent. If you ever move to the paid tier, `gemini-3.5-flash-lite` at US$0.30 in and US$2.50 out per million tokens works out to about US$2.50 per 1,000 runs, assuming 1,600 input and 800 output tokens per run.

My understanding is that a key stays on the free tier while its project has no billing account linked. Confirm the tier shown next to the key in AI Studio.

**Steps.**

1. Create two projects. One with billing for Cloud Run. One without billing, used only to create the Gemini key in AI Studio.
2. Before deploying anything, create the US$5 budget alert and the US$3 Cloud Run spend cap in the Billing console.
3. Add a `Dockerfile` and `requirements.txt` (`fastapi`, `uvicorn`, `langgraph>=1.1`, `langchain-google-genai`, `pydantic`).
4. Deploy from source with the command below.
5. Open the URL, run the checklist in section 5, and time a cold start.
6. After the meetup, leave it scaled to zero or delete the service, and delete old images.

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
```

```bash
gcloud config set project YOUR_RUN_PROJECT
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud run deploy stumps \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --min-instances 0 --max-instances 1 \
  --cpu 1 --memory 512Mi \
  --concurrency 10 --timeout 60 \
  --set-env-vars GEMINI_MODEL=gemini-3.5-flash-lite,LLM_DAILY_CAP=300,GEMINI_API_KEY=YOUR_KEY
```

The flags are from memory; run `gcloud run deploy --help` if one is rejected. Passing the key as an environment variable is the quick route for a solo free-tier key. Move it to Secret Manager if anyone else gets access to the project. Never commit the key.

**Cold starts.** With minimum instances at 0, the first request after an idle period is slow. Open `/healthz` five minutes before you go on stage, and have the page ping it every 30 seconds while it is open.

## 9. Schedule and demo script

The minimum demo is live by Sunday night. Everything from Monday on improves a demo that already works, and nothing new is added after Wednesday.

| Day | Time | Build | Done when |
| --- | --- | --- | --- |
| Fri 13 Nov | 1.5 h | Repo scaffold. Physics module from the prototype. The six physics checks in pytest. Create both cloud projects, the budget alert and the spend cap. | `pytest` is green and a command-line call prints hit or miss |
| Sat 14 Nov | 3 h | FastAPI with `/api/predict`. LangGraph with validate, simulate, build_facts, rules_fallback, finalize. `/api/run` streaming events. Page with sliders, pitch, stumps, ghost path and moving ball, using simple textured shapes. | **Milestone 1:** it works end to end on your laptop with the rules explainer |
| Sun 15 Nov | 3 h | Dockerfile and first Cloud Run deploy. Then real assets: HDRI, grass, cricket pack, bowler model. Replay mode with three saved runs. Verify on laptop and phone. | **Milestone 2:** the public URL shows the full scene and a working Bowl button |
| Mon 16 Nov | 1.5 h | Gemini explain node with streaming text. Automatic fall back to rules on any error. Daily cap and per-IP limit. | The panel fills with a Gemini explanation, and still works with the key removed |
| Tue 17 Nov | 1.5 h | Critique node, the conditional edge and the retry loop. Show the critic's verdict in the panel. | A deliberately wrong explanation is rejected and retried |
| Wed 18 Nov | 1.5 h | Run the explainer and critic suites. Commit results. Eval panel on the page. Preset buttons. **Feature freeze.** | The page shows real pass rates |
| Thu 19 Nov | 1.5 h | Rehearse twice with a timer. Record a 90-second backup video. Fix bugs only. Tune spin and bounce by eye. | You finish inside 5 minutes twice |
| Fri 20 Nov | 15 min | Redeploy nothing. Warm the service. Test on the venue network and on your phone hotspot. | Demo |

**Stretch goals, in this order, only if a night finishes early.**

1. Hit probability from 200 varied runs (section 4).
2. Coach mode: the smallest change that turns a miss into a hit (section 3).
3. Bowler arm swing.
4. Pickleball version: same graph and page, new constants and a net instead of stumps.

**Demo script (5 minutes).**

| Time | You do | You say |
| --- | --- | --- |
| 0:00 | Scene on screen, nothing moving | "A batter gets about half a second. They cannot wait and see. They predict. That prediction machine is called a world model, and it is the core idea in physical AI." |
| 0:40 | Press Yorker | "Watch the dotted line. That is the model imagining the ball before it is bowled. It says hit. Now the real ball." Read the agent's two sentences. |
| 1:30 | Press Short ball, then drag the angle slider | "Same bowler, shorter length. The model says it clears the stumps. As I move one slider the prediction updates instantly. That is cheap imagination, which is why robots use it." |
| 2:20 | Press Off-break | "Now spin. It turns past the stumps. Look at the last line from the agent: where it could be wrong. My model has no drift in the air and assumes an even pitch." |
| 3:10 | Show the graph diagram and the eval panel | "Under the hood are three steps in LangGraph: simulate, explain, critique. The critic is plain code that checks every number. Here is how often the explainer passed with and without it." |
| 4:00 | Show the cost line | "It runs on Cloud Run, scales to zero, and has a spend cap. This week it cost me nothing." |
| 4:30 | Show the URL or a QR code | "Predict first, act second, and know the limits of your prediction. Try to bowl me out." |

If the network fails, switch to replay mode and say so. If the page fails, play the video and talk over it.

## 10. Risks and what to cut

The two risks most likely to hurt on the night are the venue network and a cold start. Both are covered by replay mode and the backup video.

| Risk | What you do about it |
| --- | --- |
| Venue Wi-Fi fails or the first request is slow | Warm the service, carry a phone hotspot, replay mode, backup video |
| Gemini quota runs out or the API errors | Automatic rules fallback; the demo looks the same apart from wording |
| Models fail to load or look wrong on the hosted URL | Verified on Sunday; textured cylinders and sphere as fallback |
| LangGraph behaves differently from the skeleton | Reach Milestone 1 with a plain function chain if needed, then port to the graph on Monday |
| A weeknight is lost | Follow the cut order below; Wednesday's freeze does not move |
| A cricket fan says the bounce or turn looks wrong | Say the constants are assumed and show the limits list; tune by eye on Thursday |
| No bowling animation | Bowler jogs in and stops; cut the arm swing |
| An unexpected bill | Spend cap, maximum 1 instance, Gemini key with no billing |

**Cut order, first to go at the top.**

1. Pickleball version
2. Coach mode
3. Hit probability
4. Bowler arm swing, then the bowler model itself
5. Token-by-token streaming; send the explanation in one piece
6. Critic suite
7. Second camera
8. Explainer suite reduced to 20 scenarios run once

**Never cut.** The physics tests, the ghost path, the hit or miss verdict, the rules explainer, the hosted URL, the backup video.

## Sources

Pages opened on 13 November 2026:

- [Cloud Run pricing](https://cloud.google.com/run/pricing): free tier, regions, request-based billing
- [Spend cap budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps): supported services and limits of enforcement
- [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing): model IDs, free tier, paid prices, data use
- [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits): free-tier limits are shown only in AI Studio
- [LangGraph streaming](https://docs.langchain.com/oss/python/langgraph/streaming): stream modes, `get_stream_writer`, the v2 format
- [Quaternius Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) and [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html): licence, formats, animation list

Seen in search results only, not opened:

- [MCC Law 4, the ball](https://lords.org/mcc/laws/the-ball) and [Law 6, the pitch](https://www.lords.org/mcc/the-laws/the-pitch)
- [Poly Haven licence](https://polyhaven.com/license) and [Limpopo Golf Course HDRI](https://polyhaven.com/a/limpopo_golf_course)
- [LP Cricket Model Pack](https://nrgs.itch.io/lp-cricket-model-pack)
- [Disable billing with notifications](https://docs.cloud.google.com/billing/docs/how-to/disable-billing-with-notifications): the heavier alternative to a spend cap

Physics constants, gcloud flags and three.js details are from general knowledge and are marked as assumptions where they appear.
