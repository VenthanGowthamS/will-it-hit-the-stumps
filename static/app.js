// Will it hit the stumps? Browser side.
// Physics axes: x along the pitch, y sideways, z up. Three.js is y-up, so a
// physics point (x, y, z) is drawn at three (x, z, y): swap y and z only here.
import * as THREE from "three";
import { loadCricketers } from "./characters.js";

const L = 20.12;            // stumps to stumps, m
const R = 0.036;            // ball radius, m
const STUMP_H = 0.711;
const WICKET_W = 0.2286;
const RELEASE = { x: 1.22, y: 0, z: 2.1 };
const PLAYBACK = 0.5;       // ball plays at half speed so people can follow it
const SLIDERS = ["speed_kmh", "release_angle_deg", "line_deg", "spin_rpm"];

const $ = (id) => document.getElementById(id);
const P = (x, y, z) => new THREE.Vector3(x, z, y); // physics -> three

// ---------- scene ----------
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4e0);
scene.fog = new THREE.Fog(0x9fc4e0, 60, 160);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);

scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a6b2f, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(-8, 18, -10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 });
sun.target.position.set(L / 2, 0, 0);
scene.add(sun, sun.target);

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(...repeat); }
  return tex;
}

function speckle(ctx, w, h, colours, n) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colours[(Math.random() * colours.length) | 0];
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

// Outfield: mown stripes with speckle.
const grassTex = canvasTexture(512, 512, (ctx, w, h) => {
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? "#4f8a3a" : "#5a9a43";
    ctx.fillRect(0, (i * h) / 8, w, h / 8);
  }
  speckle(ctx, w, h, ["#3f7a2e", "#6aab50", "#467f34"], 9000);
}, [12, 12]);
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(80, 64),
  new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(L / 2, 0, 0);
ground.receiveShadow = true;
scene.add(ground);

// Pitch strip: 3.05 m wide, dry earth with crease lines painted on.
const PITCH_EXTRA = 1.6;
const stripLen = L + 2 * PITCH_EXTRA;
const pitchTex = canvasTexture(256, 2048, (ctx, w, h) => {
  ctx.fillStyle = "#c9b48a";
  ctx.fillRect(0, 0, w, h);
  speckle(ctx, w, h, ["#b9a274", "#d8c69e", "#a8916a", "#c2ab80"], 30000);
  const toY = (x) => ((x + PITCH_EXTRA) / stripLen) * h;
  ctx.fillStyle = "#ffffff";
  for (const end of [0, L]) {
    const dir = end === 0 ? 1 : -1;
    ctx.fillRect(0, toY(end) - 2, w, 4);                        // bowling crease
    ctx.fillRect(0, toY(end + dir * 1.22) - 2, w, 4);          // popping crease
    for (const s of [-1, 1]) ctx.fillRect(w / 2 + s * (1.32 / 3.05) * w - 2, toY(end) - dir * 10, 4, toY(end + dir * 1.22) - toY(end) + dir * 10); // return creases
  }
});
const pitch = new THREE.Mesh(
  new THREE.PlaneGeometry(3.05, stripLen),
  new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.95 })
);
pitch.rotation.x = -Math.PI / 2;
pitch.rotation.z = Math.PI / 2;
pitch.position.set(L / 2, 0.002, 0);
pitch.receiveShadow = true;
scene.add(pitch);

// Stumps: three 3.5 cm cylinders spanning 22.86 cm, with bails.
const woodTex = canvasTexture(64, 256, (ctx, w, h) => {
  ctx.fillStyle = "#e9d3a6"; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) {
    ctx.strokeStyle = `rgba(150,110,60,${0.15 + Math.random() * 0.2})`;
    ctx.beginPath(); const x = Math.random() * w; ctx.moveTo(x, 0); ctx.lineTo(x + Math.random() * 6 - 3, h); ctx.stroke();
  }
});
const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7 });
function wicket(x) {
  const g = new THREE.Group();
  const stumps = [];
  const r = 0.0175;
  for (const s of [-1, 0, 1]) {
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(r, r, STUMP_H, 16), woodMat);
    stump.position.copy(P(0, s * (WICKET_W / 2 - r), STUMP_H / 2));
    stump.castShadow = true;
    g.add(stump); stumps.push(stump);
  }
  const bails = [];
  for (const s of [-1, 1]) {
    const bail = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, WICKET_W / 2 - 0.004, 8), woodMat);
    bail.rotation.x = Math.PI / 2;
    bail.position.copy(P(0, s * WICKET_W / 4, STUMP_H + 0.008));
    bail.castShadow = true;
    g.add(bail); bails.push(bail);
  }
  g.position.copy(P(x, 0, 0));
  scene.add(g);
  return { group: g, stumps, bails };
}
wicket(0);
const target = wicket(L);

// Ball: red leather with a white seam ring.
const ball = new THREE.Group();
const leather = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16),
  new THREE.MeshStandardMaterial({ color: 0xa31621, roughness: 0.45 }));
leather.castShadow = true;
const seam = new THREE.Mesh(new THREE.TorusGeometry(R * 1.002, 0.0025, 6, 48),
  new THREE.MeshStandardMaterial({ color: 0xf3ead8 }));
ball.add(leather, seam);
ball.visible = false;
scene.add(ball);

// Bowler: a simple jointed figure, used only until (or if) the real character
// model fails to load. See characters.js for the Quaternius bowler and batter.
const kit = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.8 });
const skin = new THREE.MeshStandardMaterial({ color: 0x9a6b4a, roughness: 0.7 });
const bowler = new THREE.Group();
const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 6, 12), kit);
torso.position.y = 1.25;
const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), skin);
head.position.y = 1.72;
const legs = [-1, 1].map((s) => {
  const pivot = new THREE.Group(); pivot.position.set(0, 0.92, s * 0.1);
  const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.75, 4, 8), kit);
  leg.position.y = -0.45; pivot.add(leg); return pivot;
});
const shoulder = new THREE.Group(); shoulder.position.set(0, 1.55, -0.2);
const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.6, 4, 8), skin);
arm.position.y = 0.35; shoulder.add(arm);
const otherArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.55, 4, 8), skin);
otherArm.position.set(0, 1.25, 0.24);
bowler.add(torso, head, shoulder, otherArm, ...legs);
bowler.traverse((o) => { if (o.isMesh) o.castShadow = true; });
scene.add(bowler);
const RUN_FROM = -9, RUN_TO = 0.9, FOLLOW = 0.6; // u in [0, 1 + FOLLOW]
const ARM_Y = 0.2; // bowler offset so the bowling shoulder is over the line of the ball
let people = null;  // {bowler, batter} once the character model has loaded
function bowlerPath(u) {
  if (u <= 1) return [RUN_FROM + (RUN_TO - RUN_FROM) * u, 0];
  const v = Math.min((u - 1) / FOLLOW, 1);
  return [RUN_TO + 1.8 * v, 1.5 * v * v];
}
function poseBowler(u) {          // u: 0 start of run-up, 1 release, 1+FOLLOW end of follow-through
  const [x, side] = bowlerPath(u);
  if (people) {
    // Right (bowling) shoulder sits 0.2 m to the model's right, so shift the
    // body the other way to bring the arm over the line of the ball.
    people.bowler.root.position.copy(P(x + 0.2, -0.2 + side, 0));
    people.bowler.poseBowler(u, x - RUN_FROM, performance.now() / 1000);
    return;
  }
  bowler.position.copy(P(x, ARM_Y + side, 0));
  const stride = Math.sin(u * Math.PI * 9) * 0.6 * (u < 1 + FOLLOW ? 1 : 0);
  legs[0].rotation.z = stride; legs[1].rotation.z = -stride;
  // Arm angle about the sideways axis: pi = down by the side, 0 = straight up.
  let arm;
  if (u < 0.7) arm = Math.PI - 0.4 + 0.4 * Math.sin(u * 30);
  else if (u <= 1) arm = Math.PI * (1 - (u - 0.7) / 0.3);
  else arm = -Math.PI * 0.85 * Math.min((u - 1) / (FOLLOW * 0.5), 1);
  shoulder.rotation.z = arm;
}
poseBowler(1 + FOLLOW);

// Batter at the striker's end: side-on stance just in front of the popping
// crease, body beside the line of the ball, looking down the pitch.
const BATTER = { x: L - 1.15, y: 0.5, look: 62 };
let batterLift = 0;    // 0 = bat grounded in the stance, 1 = lifted to leave the ball
let batterTrigger = 0; // 0 = still, 1 = stepped back and across as the ball is bowled
loadCricketers().then((p) => {
  people = p;
  scene.remove(bowler);
  p.bowler.root.rotation.y = Math.PI / 2;   // model +Z (its front) -> down the pitch
  p.batter.root.rotation.y = Math.PI;       // faces across the pitch, left shoulder to the bowler
  p.batter.root.position.copy(P(BATTER.x, BATTER.y, 0));
  scene.add(p.bowler.root, p.batter.root);
  poseBowler(anim ? 0 : 1 + FOLLOW);
  p.batter.poseBatter({ look: BATTER.look });
}).catch((e) => console.warn("Character model not loaded; using the simple figure.", e));

// Ghost path and bounce marker.
let ghost = null;
const bounceMarker = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 32),
  new THREE.MeshBasicMaterial({ color: 0xf0c419, side: THREE.DoubleSide }));
bounceMarker.rotation.x = -Math.PI / 2;
bounceMarker.visible = false;
scene.add(bounceMarker);

const GHOST_GAP = 0.22; // metres between dots
const ghostMat = new THREE.MeshBasicMaterial({ color: 0xf0c419, transparent: true, opacity: 0.9 });
const ghostDot = new THREE.SphereGeometry(0.022, 10, 6);
function drawGhost(pred) {
  if (ghost) { scene.remove(ghost); ghost.dispose(); }
  // Dots spaced evenly along the path, so the imagined ball path reads clearly.
  const pts = pred.trajectory.map(([, x, y, z]) => P(x, y, z));
  const dots = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = pts[i].distanceTo(pts[i - 1]);
    let d = GHOST_GAP - carry;
    while (d <= seg) { dots.push(pts[i - 1].clone().lerp(pts[i], d / seg)); d += GHOST_GAP; }
    carry = seg - (d - GHOST_GAP);
  }
  ghost = new THREE.InstancedMesh(ghostDot, ghostMat, Math.max(dots.length, 1));
  const m = new THREE.Matrix4();
  dots.forEach((v, i) => ghost.setMatrixAt(i, m.makeTranslation(v.x, v.y, v.z)));
  ghost.count = dots.length;
  scene.add(ghost);
  if (pred.bounce) {
    bounceMarker.position.copy(P(pred.bounce.x, pred.bounce.y, 0.004));
    bounceMarker.visible = true;
  } else bounceMarker.visible = false;
}

// ---------- cameras ----------
// Side-on is a tracking camera 9 m off the pitch: it sits by the bowler during
// the run-up, follows the ball, and rests on the batter's end (bounce + stumps).
const SIDE = { dist: 9, height: 1.3, lookZ: 0.8, near: RELEASE.x + 2, far: L - 3.2 };
let sideFocus = SIDE.far;
const CAMS = {
  bowler: { pos: P(-5.5, -0.4, 2.9), look: P(L, 0, 0.4) },
};
let camName = "bowler";
function placeSideCam() {
  camera.position.copy(P(sideFocus, SIDE.dist, SIDE.height));
  camera.lookAt(P(sideFocus, 0, SIDE.lookZ));
}
function sideTarget() {
  if (!anim) return SIDE.far;
  if (anim.phase === "runup") return SIDE.near;
  if (anim.phase === "flight") return Math.min(Math.max(ball.position.x, SIDE.near), SIDE.far);
  return SIDE.far;
}
function setCam(name) {
  camName = name;
  if (name === "side") { sideFocus = sideTarget(); placeSideCam(); }
  else { camera.position.copy(CAMS[name].pos); camera.lookAt(CAMS[name].look); }
  document.querySelectorAll("[data-cam]").forEach((b) => b.classList.toggle("active", b.dataset.cam === name));
}
document.querySelectorAll("[data-cam]").forEach((b) => b.addEventListener("click", () => setCam(b.dataset.cam)));
setCam("bowler");

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

// ---------- animation ----------
let anim = null; // {kind, start, ...}
function samplePath(rows, t) {
  if (t <= rows[0][0]) return rows[0];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] >= t) {
      const a = rows[i - 1], b = rows[i], f = (t - a[0]) / (b[0] - a[0] || 1);
      return a.map((v, k) => v + (b[k] - v) * f);
    }
  }
  return rows[rows.length - 1];
}

function resetStumps() {
  target.stumps.forEach((s, i) => { s.rotation.set(0, 0, 0); s.position.copy(P(0, (i - 1) * (WICKET_W / 2 - 0.0175), STUMP_H / 2)); });
  target.bails.forEach((b, i) => { b.rotation.set(Math.PI / 2, 0, 0); b.position.copy(P(0, (i ? 1 : -1) * WICKET_W / 4, STUMP_H + 0.008)); });
}

const RUNUP_S = 1.4;
function startDelivery(pred, onDone) {
  resetStumps();
  ball.visible = false;
  anim = { start: performance.now(), pred, onDone, phase: "runup", hitAt: null };
}

function tick(now) {
  if (anim) {
    const el = (now - anim.start) / 1000;
    if (anim.phase === "runup") {
      poseBowler(Math.min(el / RUNUP_S, 1));
      if (el >= RUNUP_S && anim.pred) { anim.phase = "flight"; anim.flightStart = now; ball.visible = true; }
    } else if (anim.phase === "flight") {
      poseBowler(Math.min(1 + el - RUNUP_S, 1 + FOLLOW));
      const rows = anim.pred.trajectory;
      const t = ((now - anim.flightStart) / 1000) * PLAYBACK;
      const [, x, y, z] = samplePath(rows, t);
      ball.position.copy(P(x, y, z));
      ball.rotation.z -= 0.35;
      if (t >= rows[rows.length - 1][0]) {
        anim.phase = "after"; anim.afterStart = now;
        anim.onDone && anim.onDone();
      }
    } else if (anim.phase === "after") {
      const u = Math.min((now - anim.afterStart) / 600, 1);
      if (anim.pred.outcome === "hit") {
        target.stumps.forEach((s, i) => { s.rotation.z = -u * (0.5 + 0.3 * (i === 1)); s.rotation.x = (i - 1) * u * 0.3; });
        target.bails.forEach((b, i) => { b.position.copy(P(u * 1.2, (i ? 1 : -1) * (WICKET_W / 4 + u * 0.3), STUMP_H + 0.008 + Math.sin(u * Math.PI) * 0.4)); b.rotation.y = u * 4; });
      }
      // let the ball run on a little past the stumps
      if (anim.pred.outcome !== "hit") {
        const rows = anim.pred.trajectory, last = rows[rows.length - 1], prev = rows[Math.max(0, rows.length - 4)];
        const dt = Math.max(last[0] - prev[0], 1e-3), s = u * 0.15; // 0.15 s more of flight
        const at = (k) => last[k] + ((last[k] - prev[k]) / dt) * s;
        ball.position.copy(P(at(1), at(2), Math.max(R, at(3))));
      }
      if (u >= 1) anim = null;
    }
  }
  if (people) {
    // Batter: trigger step as the bowler gathers, lift the bat once the ball
    // is on its way, put it back down afterwards. Both ease towards a target.
    const dt = Math.min((now - (tick.last ?? now)) / 1000, 0.1);
    const runU = anim && anim.phase === "runup" ? (now - anim.start) / 1000 / RUNUP_S : 0;
    const inPlay = anim && (anim.phase === "flight" || anim.phase === "after");
    const wantTrigger = inPlay || runU > 0.8 ? 1 : 0;
    const wantLift = inPlay && (anim.phase === "after" || now - anim.flightStart > 120) ? 1 : 0;
    const step = (v, want, up, down) => v + Math.max(-dt * down, Math.min(dt * up, want - v));
    batterTrigger = step(batterTrigger, wantTrigger, 3, 1.2);
    batterLift = step(batterLift, wantLift, 2.6, 1.0);
    people.batter.poseBatter({ lift: batterLift, trigger: batterTrigger, time: now / 1000, look: BATTER.look });
    if (!anim) poseBowler(1 + FOLLOW); // standing, breathing
  }
  if (camName === "side") {
    const dt = Math.min((now - (tick.last ?? now)) / 1000, 0.1);
    sideFocus += (sideTarget() - sideFocus) * (1 - Math.exp(-dt * 10));
    placeSideCam();
  }
  tick.last = now;
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---------- UI state ----------
let presets = [];
let replayData = {};
const replayBox = $("replay");

function inputs() {
  const o = Object.fromEntries(SLIDERS.map((k) => [k, Number($(k).value)]));
  o.pitch_type = $("pitch_type").value;
  return o;
}
function setInputs(v) {
  SLIDERS.forEach((k) => { $(k).value = v[k]; });
  $("pitch_type").value = v.pitch_type;
  showValues();
}
function showValues() {
  SLIDERS.forEach((k) => { $(`${k}-out`).textContent = $(k).value; });
}
function verdictText(p) {
  if (p.outcome === "hit") return "Hit";
  return { over: "Miss, over the top", wide: "Miss, wide", short: "Miss, stops short" }[p.miss_reason];
}
function showPredictLine(p) {
  const el = $("predict-line");
  el.textContent = `Model says: ${verdictText(p)}`;
  el.style.color = p.outcome === "hit" ? "var(--hit)" : "var(--miss)";
}
function showVerdict(p) {
  const v = $("verdict");
  v.hidden = false;
  v.className = `verdict ${p.outcome}`;
  v.textContent = verdictText(p);
}

function matchingPreset(v) {
  return presets.find((p) => Object.entries(p.inputs).every(([k, val]) => String(v[k]) === String(val)));
}

// Live prediction as sliders move: physics only, no LLM.
let predictTimer = null, predictSeq = 0;
async function livePredict() {
  const v = inputs();
  if (replayBox.checked) {
    const pr = matchingPreset(v);
    const saved = pr && replayData[pr.id];
    if (saved) { const p = saved.events.find((e) => e.event === "prediction").data; drawGhost(p); showPredictLine(p); }
    else $("predict-line").textContent = "Replay mode: pick a preset";
    return;
  }
  const seq = ++predictSeq;
  try {
    const res = await fetch("/api/predict", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const p = await res.json();
    if (seq !== predictSeq) return;
    drawGhost(p);
    showPredictLine(p);
  } catch (e) {
    $("predict-line").textContent = "Offline: switch on replay mode and pick a preset";
  }
}
function schedulePredict() {
  showValues();
  $("verdict").hidden = true;
  clearTimeout(predictTimer);
  predictTimer = setTimeout(livePredict, 60);
}
[...SLIDERS, "pitch_type"].forEach((k) => $(k).addEventListener("input", schedulePredict));
replayBox.addEventListener("change", schedulePredict);

// ---------- the run ----------
const STEP_NAMES = ["validate", "simulate", "build_facts", "explain", "critique", "rules_fallback", "finalize"];
function resetPanel() {
  $("steps").innerHTML = "";
  $("explanation").textContent = "";
  $("explanation").classList.remove("muted");
  $("could").hidden = true;
  $("critic").hidden = true;
  $("verdict").hidden = true;
}
function stepChip(node, status) {
  let li = document.querySelector(`#steps li[data-node="${node}"]`);
  if (!li) { li = document.createElement("li"); li.dataset.node = node; li.textContent = node; $("steps").appendChild(li); }
  li.className = status;
}

function handleEvent(name, data, state) {
  switch (name) {
    case "step": stepChip(data.node, data.status); break;
    case "prediction":
      state.prediction = data;
      drawGhost(data);
      showPredictLine(data);
      anim && (anim.pred = data);
      break;
    case "explanation_delta":
      if (data.reset) $("explanation").textContent = "";
      $("explanation").textContent += data.text;
      break;
    case "critique": {
      const c = $("critic");
      c.hidden = false;
      c.className = `critic ${data.passed ? "pass" : "fail"}`;
      c.textContent = data.passed
        ? `Critic (code): passed attempt ${data.attempt} from the ${data.explainer_mode === "llm" ? "LLM" : "rules"} explainer.`
        : `Critic (code): rejected attempt ${data.attempt}: ${data.issues.join("; ")}. Retrying…`;
      break;
    }
    case "error": stepChip(`LLM off → rules`, "started"); break;
    case "final":
      $("explanation").textContent = data.explanation;
      $("could").hidden = false;
      $("could").textContent = `Where I could be wrong: ${data.could_be_wrong}`;
      $("mode-chip").textContent = data.explainer_mode === "llm" ? "Explainer: Gemini" : "Explainer: rules";
      state.final = data;
      break;
  }
}

function parseSSE(buffer, onEvent) {
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop();
  for (const block of blocks) {
    let name = "message", data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event: ")) name = line.slice(7);
      else if (line.startsWith("data: ")) data += line.slice(6);
    }
    if (data) onEvent(name, JSON.parse(data));
  }
  return rest;
}

async function playReplay(saved, state) {
  stepChip("replay", "ended");
  for (const e of saved.events) {
    await new Promise((r) => setTimeout(r, Math.min(e.delay_ms ?? 40, 400)));
    handleEvent(e.event, e.data, state);
  }
}

async function bowl() {
  const btn = $("bowl");
  btn.disabled = true;
  resetPanel();
  const v = inputs();
  const state = {};
  const landed = new Promise((resolve) => startDelivery(null, resolve));
  try {
    const pr = matchingPreset(v);
    if (replayBox.checked) {
      if (!pr || !replayData[pr.id]) throw new Error("Replay mode only has the three presets");
      await playReplay(replayData[pr.id], state);
    } else {
      let res;
      try {
        res = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
      } catch (netErr) {
        if (pr && replayData[pr.id]) { replayBox.checked = true; await playReplay(replayData[pr.id], state); }
        else throw new Error("Network is down. Switch on replay mode and pick a preset.");
      }
      if (res) {
        if (res.status === 429) throw new Error("Too many runs this minute. Wait a moment.");
        if (!res.ok) throw new Error(`Server said ${res.status}`);
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf = parseSSE(buf + value, (n, d) => handleEvent(n, d, state));
        }
      }
    }
    if (state.prediction) { await landed; showVerdict(state.prediction); }
  } catch (e) {
    anim = null; poseBowler(1 + FOLLOW);
    $("explanation").textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}
$("bowl").addEventListener("click", bowl);

// ---------- presets, replay data, evals, keep-warm ----------
async function loadJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  return r.json();
}

function pct(x) { return x == null ? "–" : `${Math.round(x * 100)}%`; }
function ci(g) { return g ? `${pct(g.rate)} <span class="muted">(${pct(g.lo)}–${pct(g.hi)})</span>` : "–"; }

function renderEvals(ev) {
  const el = $("eval-body");
  if (!ev || ev.available === false) { el.textContent = "No eval results yet."; return; }
  const ex = ev.explainer;
  const variants = Object.entries(ex.variants);
  const graders = ex.graders;
  let html = `<p class="muted">Run ${ev.date}. Physics suite: ${ev.physics.passed}/${ev.physics.total} checks pass. ` +
    `Explainer: ${ex.scenarios} scenarios × ${ex.runs} runs. Pass rates with Wilson 95% intervals.</p>`;
  html += `<table><thead><tr><th>Grader</th>${variants.map(([k, v]) => `<th>${v.label}</th>`).join("")}</tr></thead><tbody>`;
  for (const g of [...graders, "all"]) {
    html += `<tr><td>${g === "all" ? "<b>All graders</b>" : g}</td>${variants.map(([, v]) => `<td class="num">${v.ran ? ci(v.graders[g]) : '<span class="muted">not run</span>'}</td>`).join("")}</tr>`;
  }
  html += `<tr><td>pass@${ex.runs} / pass^${ex.runs}</td>${variants.map(([, v]) => `<td class="num">${v.ran ? `${pct(v.pass_at_k)} / ${pct(v.pass_hat_k)}` : "–"}</td>`).join("")}</tr>`;
  html += `</tbody></table>`;
  const c = ev.critic;
  html += `<p>Critic suite (evaluating the evaluator): caught <b>${c.broken_caught}/${c.broken_total}</b> broken explanations, ` +
    `wrongly rejected <b>${c.correct_rejected}/${c.correct_total}</b> correct ones.</p>`;
  if (ex.note) html += `<p class="muted">${ex.note}</p>`;
  el.innerHTML = html;
}

(async function init() {
  showValues();
  try { presets = await loadJSON("/api/presets"); }
  catch { presets = (await loadJSON("/replay/index.json")).presets; }
  for (const p of presets) {
    try { replayData[p.id] = await loadJSON(`/replay/${p.id}.json`); } catch { /* replay optional */ }
  }
  document.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", () => {
    const p = presets.find((x) => x.id === b.dataset.preset);
    setInputs(p.inputs); schedulePredict(); bowl();
  }));
  try {
    const cfg = await loadJSON("/api/config");
    $("mode-chip").textContent = cfg.llm ? `Explainer: Gemini (${cfg.model})` : "Explainer: rules (no API key)";
  } catch { $("mode-chip").textContent = "Offline"; }
  try { renderEvals(await loadJSON("/api/evals/latest")); }
  catch { try { renderEvals(await loadJSON("/replay/evals.json")); } catch { renderEvals(null); } }
  livePredict();
  // Keep the Cloud Run instance warm while the page is open.
  setInterval(() => fetch("/healthz").catch(() => {}), 30000);
})();
