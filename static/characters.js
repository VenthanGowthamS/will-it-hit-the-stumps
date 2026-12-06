// Bowler and batter built from the CC0 Quaternius base character
// (static/assets/characters, see CREDITS.md). The model has a skeleton but no
// animations, so everything here is done in code:
//   1. slimBody: the pack only has a "superhero" build, so the mesh is pulled
//      in towards each bone to give an athlete's build instead.
//   2. makeKit: a loose shirt and trousers made from a reshaped copy of the
//      body (muscle detail smoothed out), a belt, the bowler's striped
//      sleeveless sweater and dark shoe soles, plus collar, cuffs, cap, pads,
//      gloves, helmet and bat.
//   3. Poses: keyframes of joint angles blended with smooth easing.
//
// Model space: the character faces +Z, up is +Y, and its left side is +X.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const BASE = "/assets/characters/";
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const deg = THREE.MathUtils.degToRad;
const clamp01 = (t) => Math.min(Math.max(t, 0), 1);
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// bone -> [child that ends its segment, slim factor, cloth smoothing, shirt puff, trouser/other puff]
// slim: how much of the distance from the bone line each vertex keeps.
// cloth: 0..1, how far the kit is pulled to a smooth elliptical tube.
const SEGMENTS = {
  pelvis: ["spine_01", 0.96, 0.7],
  spine_01: ["spine_02", 0.92, 0.75],
  spine_02: ["spine_03", 0.88, 0.75],
  spine_03: ["neck_01", 0.85, 0.7],
  neck_01: ["Head", 0.86, 0],
  clavicle_l: ["upperarm_l", 0.84, 0.4],
  clavicle_r: ["upperarm_r", 0.84, 0.4],
  upperarm_l: ["lowerarm_l", 0.76, 0.6],
  upperarm_r: ["lowerarm_r", 0.76, 0.6],
  lowerarm_l: ["hand_l", 0.84, 0.5],
  lowerarm_r: ["hand_r", 0.84, 0.5],
  thigh_l: ["calf_l", 0.85, 0.7],
  thigh_r: ["calf_r", 0.85, 0.7],
  calf_l: ["foot_l", 0.88, 0.75],
  calf_r: ["foot_r", 0.88, 0.75],
};

const SKIN_BONES = /^(Head|neck_01|hand_|index_|middle_|pinky_|ring_|thumb_)/;
const HAND_BONES = /^(hand_|index_|middle_|pinky_|ring_|thumb_)/;
const SHOE_BONES = /^(foot_|ball_)/;
const SHIRT_BONES = /^(spine_02|spine_03|clavicle_|upperarm_|lowerarm_)/;

const SHIRT = new THREE.Color(0xf8f7f2);
const TROUSERS = new THREE.Color(0xebe6d8);
const SHOES = new THREE.Color(0xe4e1d8);
const GLOVES = new THREE.Color(0xf4f4f0);
const NAVY = 0x1b2a4a;
const NAVY_C = new THREE.Color(NAVY);
const GREEN_C = new THREE.Color(0x1f6b45);
const SWEATER = new THREE.Color(0xf1e8cf);   // cream knit
const BELT = new THREE.Color(0x4a3426);      // brown leather
const SOLE = new THREE.Color(0x2b2e33);

export async function loadCricketers() {
  const loader = new GLTFLoader();
  const [body, hair] = await Promise.all([
    loader.loadAsync(BASE + "Superhero_Male_FullBody.gltf"),
    loader.loadAsync(BASE + "Hair_SimpleParted.gltf"),
  ]);
  const mesh = findSkinned(body.scene, (o) => o.material?.name === "MI_Superhero_Male");
  body.scene.updateMatrixWorld(true);
  const segs = boneSegments(mesh);
  slimBody(mesh.geometry, segs);          // shared by both clones
  return {
    bowler: new Cricketer(body.scene, hair.scene, "bowler", segs),
    batter: new Cricketer(body.scene, hair.scene, "batter", segs),
  };
}

function findSkinned(root, test) {
  let found = null;
  root.traverse((o) => { if (!found && o.isSkinnedMesh && test(o)) found = o; });
  return found;
}

// Bone segments in the mesh's bind space, indexed by skeleton bone index.
function boneSegments(mesh) {
  const bones = mesh.skeleton.bones;
  const byName = Object.fromEntries(bones.map((b) => [b.name, b]));
  const toMesh = (b) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(mesh.bindMatrixInverse);
  return bones.map((b) => {
    const s = SEGMENTS[b.name];
    if (!s) return null;
    const a = toMesh(b), e = toMesh(byName[s[0]]);
    const dir = e.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    // Two axes across the segment, for the elliptical cross-section.
    const ref = Math.abs(dir.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const u = ref.clone().sub(dir.clone().multiplyScalar(ref.dot(dir))).normalize();
    const v = new THREE.Vector3().crossVectors(dir, u);
    return { name: b.name, a, dir, len, u, v, slim: s[1], cloth: s[2] };
  });
}

function closest(seg, p, out) {
  const t = clamp01(out.copy(p).sub(seg.a).dot(seg.dir) / seg.len);
  return { t, q: out.copy(seg.a).addScaledVector(seg.dir, t * seg.len) };
}

// Pull every vertex towards the bone line(s) that move it, weighted by skin
// weights, so the body is slimmer but still skins correctly.
function slimBody(geo, segs) {
  const pos = geo.attributes.position, idx = geo.attributes.skinIndex, w = geo.attributes.skinWeight;
  const p = new THREE.Vector3(), acc = new THREE.Vector3(), tmp = new THREE.Vector3(), tgt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    acc.set(0, 0, 0);
    let wsum = 0;
    for (let k = 0; k < 4; k++) {
      const wk = w.getComponent(i, k);
      if (!wk) continue;
      const seg = segs[idx.getComponent(i, k)];
      if (seg) {
        const { q } = closest(seg, p, tmp);
        tgt.copy(p).sub(q).multiplyScalar(seg.slim).add(q);
      } else tgt.copy(p);
      acc.addScaledVector(tgt, wk);
      wsum += wk;
    }
    if (wsum > 0) pos.setXYZ(i, acc.x / wsum, acc.y / wsum, acc.z / wsum);
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
}

function dominantBone(idx, w, i) {
  let best = 0, bone = 0;
  for (let k = 0; k < 4; k++) {
    const wk = w.getComponent(i, k);
    if (wk > best) { best = wk; bone = idx.getComponent(i, k); }
  }
  return bone;
}

// A body frame in the mesh's bind space, so clothing details can be placed by
// height (along the spine), side-to-side and front-to-back distance.
function bodyFrame(mesh) {
  const at = (n) => mesh.skeleton.getBoneByName(n).getWorldPosition(new THREE.Vector3()).applyMatrix4(mesh.bindMatrixInverse);
  const o = at("pelvis");
  const up = at("neck_01").sub(o).normalize();
  const right = at("upperarm_r").sub(at("upperarm_l"));
  right.addScaledVector(up, -right.dot(up)).normalize();
  const fwd = at("ball_l").sub(at("foot_l"));
  fwd.addScaledVector(up, -fwd.dot(up)).addScaledVector(right, -fwd.dot(right)).normalize();
  const h = (n) => at(n).sub(o).dot(up);
  return {
    o, up, right, fwd,
    waist: lerp(h("spine_01"), h("spine_02"), 0.35),
    neck: h("neck_01"),
    hands: [at("hand_l"), at("hand_r")],
  };
}

// The kit: a copy of the body reshaped into smooth tubes (cloth hides muscle
// detail), puffed out per region, and coloured per vertex. Head and bare skin
// are cut away (alpha 0). Belt, sweater stripes, glove bands and shoe soles
// are painted by position, so they follow the body in every pose.
function makeKit(body, role, segs, frame) {
  const geo = body.geometry.clone();
  for (const k of Object.keys(geo.attributes)) if (/^(uv1|uv2|uv3|color_1)$/.test(k)) geo.deleteAttribute(k);
  const pos = geo.attributes.position, idx = geo.attributes.skinIndex, w = geo.attributes.skinWeight;
  const names = body.skeleton.bones.map((b) => b.name);
  const n = pos.count, BINS = 14;
  const dom = new Int32Array(n);
  const p = new THREE.Vector3(), tmp = new THREE.Vector3();

  // Pass 1: per (bone, slice) RMS of the cross-section, to fit an ellipse.
  const stats = new Map();
  const local = new Float32Array(n * 3); // t, x, y
  for (let i = 0; i < n; i++) {
    dom[i] = dominantBone(idx, w, i);
    const seg = segs[dom[i]];
    if (!seg || !seg.cloth) continue;
    p.fromBufferAttribute(pos, i);
    const { t, q } = closest(seg, p, tmp);
    const d = p.clone().sub(q);
    const x = d.dot(seg.u), y = d.dot(seg.v);
    local.set([t, x, y], i * 3);
    const key = dom[i] * 100 + Math.min(BINS - 1, Math.floor(t * BINS));
    const s = stats.get(key) || { xx: 0, yy: 0, c: 0 };
    s.xx += x * x; s.yy += y * y; s.c += 1;
    stats.set(key, s);
  }
  // Pass 2: move each vertex part of the way to that ellipse.
  for (let i = 0; i < n; i++) {
    const seg = segs[dom[i]];
    if (!seg || !seg.cloth) continue;
    const [t, x, y] = local.subarray(i * 3, i * 3 + 3);
    const s = stats.get(dom[i] * 100 + Math.min(BINS - 1, Math.floor(t * BINS)));
    if (!s || s.c < 6) continue;
    const a = Math.sqrt((2 * s.xx) / s.c), b = Math.sqrt((2 * s.yy) / s.c);
    const r = Math.hypot(x, y);
    if (r < 1e-5) continue;
    const phi = Math.atan2(y, x);
    const re = (a * b) / Math.hypot(b * Math.cos(phi), a * Math.sin(phi));
    const k = lerp(r, re, seg.cloth) / r;
    const q = seg.a.clone().addScaledVector(seg.dir, t * seg.len);
    p.copy(q).addScaledVector(seg.u, x * k).addScaledVector(seg.v, y * k);
    pos.setXYZ(i, p.x, p.y, p.z);
  }

  // Position of each vertex in the body frame: height, side, front.
  const H = new Float32Array(n), S = new Float32Array(n), F = new Float32Array(n);
  let soleTop = Infinity;
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i).sub(frame.o);
    H[i] = p.dot(frame.up); S[i] = p.dot(frame.right); F[i] = p.dot(frame.fwd);
    if (SHOE_BONES.test(names[dom[i]])) soleTop = Math.min(soleTop, H[i]);
  }
  soleTop += 0.022;
  const TORSO = /^(pelvis|spine_0[123])$/;
  const vNeck = (i) => H[i] - (frame.neck - 0.19 + 1.7 * Math.abs(S[i]));  // > 0 inside the V

  // Colours, cut-outs and how far each region stands off the skin.
  const colors = new Float32Array(n * 4);
  const puff = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const name = names[dom[i]];
    let c = SHIRT_BONES.test(name) ? SHIRT : TROUSERS, a = 1, f = 0.02;
    if (/^(thigh_|calf_)/.test(name)) f = 0.026;            // straight-cut trousers
    if (/^(upperarm_|lowerarm_)/.test(name)) f = 0.018;     // sleeves
    if (SHOE_BONES.test(name)) { c = H[i] < soleTop ? SOLE : SHOES; f = 0.012; }
    else if (role === "bowler" && /^lowerarm_/.test(name)) a = 0;      // sleeves rolled up
    else if (role === "batter" && HAND_BONES.test(name)) {
      c = GLOVES; f = 0.016;
      // navy band round the wrist of each glove
      if (Math.min(...frame.hands.map((q) => tmp.fromBufferAttribute(pos, i).distanceTo(q))) < 0.04) c = NAVY_C;
    }
    else if (SKIN_BONES.test(name)) a = 0;

    if (a && (TORSO.test(name) || /^clavicle_/.test(name))) {
      const above = H[i] - frame.waist;
      if (TORSO.test(name) && Math.abs(above) < 0.02) { c = BELT; f = 0.03; }         // belt
      else if (above <= 0) c = TROUSERS;
      else {
        c = SHIRT;
        if (role === "bowler") {
          // Sleeveless cream sweater over the shirt, with navy and green
          // stripes at the V-neck and the hem.
          const v = F[i] > 0 ? vNeck(i) : -1;
          const hem = above - 0.02;
          if (v > 0) { c = SHIRT; f = 0.022; }
          else {
            c = SWEATER; f = 0.034;
            if (v > -0.018 || (hem > 0.014 && hem < 0.03)) c = NAVY_C;
            else if (v > -0.03 || (hem > 0.03 && hem < 0.042)) c = GREEN_C;
          }
        }
      }
    }
    colors.set([c.r, c.g, c.b, a], i * 4);
    puff[i] = f;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  geo.setAttribute("puff", new THREE.BufferAttribute(puff, 1));
  pos.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, alphaTest: 0.5 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float puff;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed += normalize(normal) * puff;");
  };
  const kit = new THREE.SkinnedMesh(geo, mat);
  kit.bind(body.skeleton, body.bindMatrix);
  // rgb = kit colour, a = 1 where the kit covers the body (same vertex order).
  return { kit, cover: colors };
}

// Paint the body the kit's colour wherever the kit covers it, so any gap in
// the cloth (seat, crotch, armpits) shows cloth, not the base model's dark suit.
function paintUnderKit(body, cover) {
  body.geometry = body.geometry.clone();
  body.geometry.setAttribute("cover", new THREE.BufferAttribute(cover, 4));
  body.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 cover;\nvarying vec4 vCover;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n vCover = cover;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vCover;")
      .replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vCover.rgb, step(0.5, vCover.a));");
  };
}

class Cricketer {
  constructor(bodyScene, hairScene, role, segs) {
    this.role = role;
    this.model = SkeletonUtils.clone(bodyScene);
    this.root = new THREE.Group();
    this.root.add(this.model);

    const body = findSkinned(this.model, (o) => o.material?.name === "MI_Superhero_Male");
    this.model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        if (o.material) o.material.vertexColors = false; // the pack's COLOR_0 is not a tint
      }
    });
    body.material = body.material.clone();
    body.material.color.setHex(role === "bowler" ? 0xc08d6a : 0xa77656);

    this.model.updateMatrixWorld(true);
    const { kit, cover } = makeKit(body, role, segs, bodyFrame(body));
    paintUnderKit(body, cover);
    kit.castShadow = true;
    kit.frustumCulled = false;
    this.model.add(kit);

    this.bones = Object.fromEntries(body.skeleton.bones.map((b) => [b.name, b]));
    this.rest = new Map(body.skeleton.bones.map((b) => [b, b.quaternion.clone()]));
    this._q = new THREE.Quaternion();
    this._p = new THREE.Quaternion();
    this._r = new THREE.Quaternion();

    const head = this.restModelPos("Head");
    const neck = this.restModelPos("neck_01");
    this.attachAtRest("neck_01", makeCollar(), neck.clone().add(new THREE.Vector3(0, 0.035, 0.005)));

    if (role === "bowler") {
      const hairSrc = findSkinned(hairScene, () => true);
      const hair = new THREE.SkinnedMesh(hairSrc.geometry, hairSrc.material);
      hair.bind(body.skeleton, body.bindMatrix);
      hair.castShadow = true;
      hair.frustumCulled = false;
      this.model.add(hair);
      this.attachAtRest("Head", makeCap(), head.clone().add(new THREE.Vector3(0, 0.115, 0.0)));
      for (const side of ["l", "r"]) {
        const elbow = this.restModelPos("lowerarm_" + side), wrist = this.restModelPos("hand_" + side);
        this.attachAtRest("lowerarm_" + side, makeCuff(), elbow.clone().lerp(wrist, 0.08));
      }
    } else {
      this.attachAtRest("Head", makeHelmet(), head.clone().add(new THREE.Vector3(0, 0.1, 0.01)));
      for (const side of ["l", "r"]) {
        const knee = this.restModelPos("calf_" + side), ankle = this.restModelPos("foot_" + side);
        const pad = makePad(knee.distanceTo(ankle) + 0.12);
        this.attachAtRest("calf_" + side, pad, knee.clone().lerp(ankle, 0.42).add(new THREE.Vector3(0, 0.04, 0.07)));
      }
      this.bat = makeBat();
      this.root.add(this.bat);
    }
  }

  restModelPos(name) {
    // Bone position in model space at the rest pose.
    this.resetPose();
    this.model.updateMatrixWorld(true);
    const inv = this.model.matrixWorld.clone().invert();
    return this.bones[name].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  }

  // Parent obj to a bone so that, at the rest pose, it sits at modelPos with
  // the model's own orientation. It then follows the bone in any pose.
  attachAtRest(name, obj, modelPos) {
    this.resetPose();
    this.model.updateMatrixWorld(true);
    const bone = this.bones[name];
    const want = new THREE.Matrix4().compose(
      modelPos.clone().applyMatrix4(this.model.matrixWorld),
      this.model.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3(1, 1, 1));
    const local = bone.matrixWorld.clone().invert().multiply(want);
    local.decompose(obj.position, obj.quaternion, obj.scale);
    bone.add(obj);
  }

  resetPose() {
    for (const [b, q] of this.rest) b.quaternion.copy(q);
    this.model.position.set(0, 0, 0);
  }

  // Rotate a bone about an axis given in the character's own (model) space.
  rot(name, axis, angleDeg) {
    const bone = this.bones[name];
    if (!bone || !angleDeg) return;
    this.model.getWorldQuaternion(this._r);
    bone.parent.getWorldQuaternion(this._p);
    const q = this._q.setFromAxisAngle(axis, deg(angleDeg));
    const m = this._p.clone().invert().multiply(this._r).multiply(q)
      .multiply(this._r.clone().invert()).multiply(this._p);
    bone.quaternion.premultiply(m);
  }

  // Curl the fingers (radians per joint): ~1.2 is a fist around a bat handle.
  curl(amount) {
    for (const f of ["index", "middle", "ring", "pinky"]) {
      for (const seg of ["01", "02", "03"]) {
        this.bones[`${f}_${seg}_r`]?.rotateZ(amount);
        this.bones[`${f}_${seg}_l`]?.rotateZ(-amount);
      }
    }
  }

  // Apply a pose: an object of joint angles in degrees (see BOWLER_KEYS).
  // Arms first, so the later spine twist carries them with the chest.
  apply(p) {
    this.rot("upperarm_l", Z, -(78 - (p.abdL || 0)));
    this.rot("upperarm_r", Z, 78 - (p.abdR || 0));
    this.rot("upperarm_l", X, -p.armL);
    this.rot("upperarm_r", X, -p.armR);
    if (p.acrossR) this.rot("upperarm_r", Y, p.acrossR);
    this.rot("lowerarm_l", X, -p.elbowL);
    this.rot("lowerarm_r", X, -p.elbowR);
    this.rot("thigh_l", X, -p.thighL);
    this.rot("thigh_r", X, -p.thighR);
    this.rot("calf_l", X, p.kneeL);
    this.rot("calf_r", X, p.kneeR);
    this.rot("foot_l", X, Math.max(-20, Math.min(30, p.thighL - p.kneeL)));
    this.rot("foot_r", X, Math.max(-20, Math.min(30, p.thighR - p.kneeR)));
    for (const [bone, share] of [["spine_01", 0.4], ["spine_02", 0.3], ["spine_03", 0.3]]) {
      this.rot(bone, Y, p.twist * share);
      this.rot(bone, X, p.lean * share);
    }
    this.rot("neck_01", Y, p.neck || 0);
    this.rot("neck_01", X, p.nod || 0);
    this.model.position.y = p.rise || 0;
  }

  // ---- bowler ----
  // u: 0 start of run-up, 1 release, ~1.6 end of follow-through.
  // distance: metres run so far (drives the stride).
  poseBowler(u, distance, time = 0) {
    this.resetPose();
    this.curl(0.55);
    let p;
    if (u < 0.66) p = runCycle(distance, 1);
    else if (u < 0.76) p = mixPose(runCycle(distance, 1), GATHER, ease((u - 0.66) / 0.1));
    else if (u < 0.86) p = mixPose(GATHER, BACK_FOOT, ease((u - 0.76) / 0.1));
    else if (u < 1.0) p = mixPose(BACK_FOOT, RELEASE, ease((u - 0.86) / 0.14));
    else if (u < 1.22) p = mixPose(RELEASE, FOLLOW_THROUGH, ease((u - 1.0) / 0.22));
    else if (u < 1.45) p = mixPose(FOLLOW_THROUGH, runCycle(distance, 0.6), ease((u - 1.22) / 0.23));
    else p = mixPose(runCycle(distance, 0.6), standing(time), ease((u - 1.45) / 0.12));
    this.apply(p);
  }

  // ---- batter ----
  // trigger 0..1: small step back and across as the ball is bowled.
  // lift 0..1: bat lifted over the shoulder to leave the ball.
  poseBatter({ lift = 0, trigger = 0, time = 0, look = 62 } = {}) {
    this.resetPose();
    this.curl(1.25);
    const l = ease(lift), tr = ease(trigger);
    const breathe = Math.sin(time * 1.7) * 1.2;
    const tap = (1 - tr) * Math.max(0, Math.sin(time * 2.2)) * 6; // gentle bat tap
    this.apply({
      lean: 22 - 6 * tr + breathe, twist: 8 + 6 * l, neck: look - 4 * l, nod: 6,
      thighL: 20 - 4 * tr, thighR: 14, kneeL: 30 - 8 * tr, kneeR: 26 - 4 * tr,
      armL: 38 + 52 * l + tap * 0.5, armR: 32 + 52 * l + tap * 0.5,
      elbowL: 38 + 68 * l, elbowR: 48 + 66 * l, abdL: 4, abdR: 4,
      rise: -0.02 + 0.01 * tr,
    });
    this.rot("upperarm_l", Y, -30);
    this.rot("upperarm_r", Y, 30);
    this.rot("thigh_l", Z, -7);
    this.rot("thigh_r", Z, 7);
    // Back-and-across: weight moves towards the stumps and the off stump.
    this.model.position.x += -0.12 * tr;
    this.model.position.z += 0.06 * tr;
    this.placeBat(l, tap / 6);
  }

  placeBat(k, tap = 0) {
    this.root.updateMatrixWorld(true);
    const a = this.bones.hand_l.getWorldPosition(new THREE.Vector3());
    const b = this.bones.hand_r.getWorldPosition(new THREE.Vector3());
    const grip = a.add(b).multiplyScalar(0.5);
    const mq = this.model.getWorldQuaternion(new THREE.Quaternion());
    // Grounded: toe just in front of the back foot. Lifted: blade up and back.
    const toe = this.model.localToWorld(new THREE.Vector3(0.06, 0.03 + 0.06 * tap, 0.34));
    const down = toe.sub(grip).normalize();
    const up = new THREE.Vector3(-0.15, 1, -0.55).applyQuaternion(mq).normalize();
    const dir = down.lerp(up, k).normalize();
    const parentInv = this.root.matrixWorld.clone().invert();
    this.bat.position.copy(grip.applyMatrix4(parentInv));
    const localDir = dir.applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.bat.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), localDir);
  }
}

// ---------- poses (degrees; + arm swing = forward, + lean = forward) ----------

function mixPose(a, b, t) {
  const o = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = lerp(a[k] || 0, b[k] || 0, t);
  return o;
}

// Running: legs and opposite arms swing together, the body bobs twice a cycle.
// One cycle (two steps) covers about 2.8 m.
function runCycle(distance, amount) {
  const ph = (distance / 2.8) * Math.PI * 2;
  const s = Math.sin(ph), c = Math.cos(ph);
  const swingL = Math.max(0, c), swingR = Math.max(0, -c);
  return {
    lean: 14 * amount + 4, twist: -8 * s * amount, neck: 8 * s * amount, nod: -4,
    thighL: 12 + 38 * s * amount, thighR: 12 - 38 * s * amount,
    kneeL: 18 + 78 * Math.pow(swingL, 1.4) * amount, kneeR: 18 + 78 * Math.pow(swingR, 1.4) * amount,
    armL: -32 * s * amount + 8, armR: 14 * s * amount + 30,   // ball held near the chest
    elbowL: 88, elbowR: 105, abdL: 8, abdR: 6,
    rise: 0.035 * Math.abs(Math.cos(ph)) * amount - 0.03,
  };
}

function standing(time) {
  const b = Math.sin(time * 1.6);
  return {
    lean: 4 + b, twist: 0, neck: 0, nod: 0,
    thighL: 2, thighR: -2, kneeL: 5, kneeR: 5,
    armL: 4, armR: 4, elbowL: 18, elbowR: 18, abdL: 6, abdR: 6, rise: -0.005,
  };
}

// The bound: front knee up, both arms up, body in the air.
const GATHER = {
  lean: 2, twist: -25, neck: 15, nod: 0,
  thighL: 75, thighR: -8, kneeL: 95, kneeR: 30,
  armL: 125, armR: 105, elbowL: 35, elbowR: 125, abdL: 10, abdR: 0, rise: 0.22,
};
// Back foot lands: side-on, leaning back, front arm high, bowling arm down behind.
const BACK_FOOT = {
  lean: -14, twist: -72, neck: 45, nod: 4,
  thighL: 48, thighR: -14, kneeL: 28, kneeR: 32,
  armL: 165, armR: -55, elbowL: 12, elbowR: 8, abdL: 10, abdR: 0, rise: 0,
};
// Release: chest turns to the batter, front leg braced, bowling arm straight up.
const RELEASE = {
  lean: 18, twist: 0, neck: 0, nod: 0,
  thighL: 28, thighR: -38, kneeL: 6, kneeR: 34,
  armL: -35, armR: -192, elbowL: 45, elbowR: 0, abdL: 20, abdR: 0, rise: 0,
};
// Follow-through: bent over, bowling arm swept down across the body.
const FOLLOW_THROUGH = {
  lean: 48, twist: 32, neck: -20, nod: -10,
  thighL: 12, thighR: 45, kneeL: 34, kneeR: 75,
  armL: -45, armR: -318, acrossR: 25, elbowL: 50, elbowR: 25, abdL: 15, abdR: -10, rise: -0.06,
};

// ---------- kit made in code ----------

// Bat: handle with a dark grip, willow blade 10.8 cm wide (Law 5), about 85 cm in all.
function makeBat() {
  const g = new THREE.Group();
  const willow = new THREE.MeshStandardMaterial({ color: 0xe6cf9c, roughness: 0.6 });
  const grip = new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.9 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.30, 12), grip);
  handle.position.y = -0.08;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.56, 0.04), willow);
  blade.position.y = -0.51;
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.012, 0.5, 8, 1, false, 0, Math.PI), willow);
  spine.rotation.y = Math.PI / 2;
  spine.position.set(0, -0.5, -0.02);
  g.add(handle, blade, spine);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Batting pad: a rounded white block with three vertical ridges and a knee roll.
function makePad(len) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xfbfbf7, roughness: 0.75 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, len - 0.13, 4, 12), white);
  body.scale.set(1.2, 1, 0.55);
  g.add(body);
  for (const x of [-0.045, 0, 0.045]) {
    const ridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, len - 0.2, 3, 6), white);
    ridge.position.set(x, -0.02, 0.032);
    g.add(ridge);
  }
  const knee = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), white);
  knee.scale.set(1.1, 0.8, 0.6);
  knee.position.set(0, len / 2 - 0.03, 0.02);
  g.add(knee);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Shirt collar: an open ring around the base of the neck.
function makeCollar() {
  const geo = new THREE.TorusGeometry(0.068, 0.014, 8, 28, Math.PI * 1.7);
  geo.rotateX(Math.PI / 2);
  geo.rotateY(Math.PI / 2 + Math.PI * 0.15);
  geo.rotateX(-0.25);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xfafaf6, roughness: 0.9 }));
  m.castShadow = true;
  return m;
}

// Rolled sleeve at the elbow. The arm runs along model X at rest.
function makeCuff() {
  const geo = new THREE.TorusGeometry(0.05, 0.018, 8, 20);
  geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf8f7f2, roughness: 0.9 }));
  m.castShadow = true;
  return m;
}

// Navy cap: crown and a bill pointing forward (+Z).
function makeCap() {
  const g = new THREE.Group();
  const navy = new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.85 });
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.118, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), navy);
  crown.scale.set(1, 0.8, 1.08);
  const bill = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 20, 1, false, -Math.PI / 2.6, Math.PI / 1.3), navy);
  bill.scale.set(1, 1, 0.9);
  bill.position.set(0, -0.005, 0.07);
  bill.rotation.x = 0.12;
  g.add(crown, bill);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Helmet: navy shell, peak and a steel grille.
function makeHelmet() {
  const g = new THREE.Group();
  const navy = new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.4, metalness: 0.1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.3, metalness: 0.8 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), navy);
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 24, 1, false, -Math.PI / 2.4, Math.PI / 1.2), navy);
  peak.position.set(0, 0.0, 0.03);
  const grille = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.006, 6, 24, Math.PI), steel);
  grille.rotation.x = Math.PI / 2 + 0.5;
  grille.position.set(0, -0.06, 0.02);
  g.add(shell, peak, grille);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
