// Bowler and batter built from the CC0 Quaternius base character
// (static/assets/characters, see CREDITS.md). The model has a skeleton but no
// animations, so poses are set bone by bone in code.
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

const SKIN_BONES = /^(Head|neck_01|hand_|index_|middle_|pinky_|ring_|thumb_)/;
const HAND_BONES = /^(hand_|index_|middle_|pinky_|ring_|thumb_)/;
const SHOE_BONES = /^(foot_|ball_)/;
const PAD_BONES = /^calf_/;

const SHIRT = new THREE.Color(0xf7f6f1);
const TROUSERS = new THREE.Color(0xe9e4d6);
const SHIRT_BONES = /^(spine_|clavicle_|upperarm_|lowerarm_|neck)/;
const SHOES = new THREE.Color(0xdedbd2);
const PADS = new THREE.Color(0xfbfbf8);
const GLOVES = new THREE.Color(0xf2f2ee);

export async function loadCricketers() {
  const loader = new GLTFLoader();
  const [body, hair] = await Promise.all([
    loader.loadAsync(BASE + "Superhero_Male_FullBody.gltf"),
    loader.loadAsync(BASE + "Hair_SimpleParted.gltf"),
  ]);
  return {
    bowler: new Cricketer(body.scene, hair.scene, "bowler"),
    batter: new Cricketer(body.scene, hair.scene, "batter"),
  };
}

function findSkinned(root, test) {
  let found = null;
  root.traverse((o) => { if (!found && o.isSkinnedMesh && test(o)) found = o; });
  return found;
}

// A slightly inflated copy of the body, coloured per vertex by the bone that
// moves it most: whites on the torso and legs, shoes on the feet, pads and
// gloves for the batter, and transparent (cut away) on the head and hands.
function makeKit(body, role) {
  const geo = body.geometry.clone();
  const idx = geo.attributes.skinIndex, w = geo.attributes.skinWeight;
  const names = body.skeleton.bones.map((b) => b.name);
  const colors = new Float32Array(idx.count * 4);
  for (let i = 0; i < idx.count; i++) {
    let best = 0, bone = 0;
    for (let k = 0; k < 4; k++) {
      const wk = w.getComponent(i, k);
      if (wk > best) { best = wk; bone = idx.getComponent(i, k); }
    }
    const name = names[bone];
    let c = SHIRT_BONES.test(name) ? SHIRT : TROUSERS, a = 1;
    if (SHOE_BONES.test(name)) c = SHOES;
    else if (role === "bowler" && /^lowerarm_/.test(name)) a = 0; // sleeves rolled up
    else if (role === "batter" && PAD_BONES.test(name)) c = PADS;
    else if (role === "batter" && HAND_BONES.test(name)) c = GLOVES;
    else if (SKIN_BONES.test(name)) a = 0;
    colors.set([c.r, c.g, c.b, a], i * 4);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  for (const k of Object.keys(geo.attributes)) if (/^(uv1|uv2|uv3|color_1)$/.test(k)) geo.deleteAttribute(k);
  const inflate = role === "batter" ? 0.016 : 0.011;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, alphaTest: 0.5 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>\n transformed += normalize(normal) * ${inflate.toFixed(3)};`
    );
  };
  const kit = new THREE.SkinnedMesh(geo, mat);
  kit.bind(body.skeleton, body.bindMatrix);
  return kit;
}

class Cricketer {
  constructor(bodyScene, hairScene, role) {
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
    body.material.color.setHex(0xb88563); // warm the dark skin texture a little

    this.model.add(makeKit(body, role));

    if (role === "bowler") {
      const hairSrc = findSkinned(hairScene, () => true);
      const hair = new THREE.SkinnedMesh(hairSrc.geometry, hairSrc.material);
      hair.bind(body.skeleton, body.bindMatrix);
      hair.castShadow = true;
      hair.frustumCulled = false;
      this.model.add(hair);
    }

    this.bones = Object.fromEntries(body.skeleton.bones.map((b) => [b.name, b]));
    this.rest = new Map(body.skeleton.bones.map((b) => [b, b.quaternion.clone()]));
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

    if (role === "batter") {
      // Helmet and pads are fixed to bones at the rest pose, so they follow
      // the head and shins in any pose.
      this.helmet = makeHelmet();
      this.attachAtRest("Head", this.helmet, this.restModelPos("Head").add(new THREE.Vector3(0, 0.1, 0.01)));
      for (const side of ["l", "r"]) {
        const knee = this.restModelPos("calf_" + side), ankle = this.restModelPos("foot_" + side);
        const pad = makePad(knee.distanceTo(ankle) + 0.1);
        this.attachAtRest("calf_" + side, pad, knee.clone().lerp(ankle, 0.45).add(new THREE.Vector3(0, 0.03, 0.06)));
      }
      this.bat = makeBat();
      this.root.add(this.bat);
    }
    this._q = new THREE.Quaternion();
    this._p = new THREE.Quaternion();
    this._r = new THREE.Quaternion();
  }

  restModelPos(name) {
    // Bone position in model space at the rest pose (call before any posing).
    this.resetPose();
    this.model.updateMatrixWorld(true);
    const inv = this.model.matrixWorld.clone().invert();
    return this.bones[name].getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
  }

  // Parent obj to a bone so that, at the rest pose, it sits at modelPos with
  // the model's own orientation.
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
  }

  // Rotate a bone about an axis given in the character's own (model) space.
  rot(name, axis, angleDeg) {
    const bone = this.bones[name];
    if (!bone || !angleDeg) return;
    this.model.getWorldQuaternion(this._r);
    bone.parent.getWorldQuaternion(this._p);
    const q = this._q.setFromAxisAngle(axis, deg(angleDeg));
    // parentWorld^-1 * modelWorld * q * modelWorld^-1 * parentWorld
    const m = this._p.clone().invert().multiply(this._r).multiply(q)
      .multiply(this._r.clone().invert()).multiply(this._p);
    bone.quaternion.premultiply(m);
  }

  // Arms down from the T-pose, then optional swing (+ forward) and elbow bend.
  arms(leftSwing, rightSwing, leftElbow = 20, rightElbow = 20) {
    this.rot("upperarm_l", Z, -78);
    this.rot("upperarm_r", Z, 78);
    this.rot("upperarm_l", X, -leftSwing);
    this.rot("upperarm_r", X, -rightSwing);
    this.rot("lowerarm_l", X, -leftElbow);
    this.rot("lowerarm_r", X, -rightElbow);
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

  legs(leftThigh, rightThigh, leftKnee, rightKnee) {
    this.rot("thigh_l", X, -leftThigh);
    this.rot("thigh_r", X, -rightThigh);
    this.rot("calf_l", X, leftKnee);
    this.rot("calf_r", X, rightKnee);
    // keep the feet roughly level
    this.rot("foot_l", X, leftThigh - leftKnee);
    this.rot("foot_r", X, rightThigh - rightKnee);
  }

  // ---- bowler ----
  // u: 0 start of run-up, 1 release, up to ~1.6 end of follow-through.
  poseBowler(u, distance) {
    this.resetPose();
    this.curl(0.5);
    const stride = Math.sin(distance / 1.1 * Math.PI);
    const run = u < 1.55 ? 1 : 0;
    if (u < 0.75) {
      // Running in: lean, pumping arms, ball held in front.
      this.rot("spine_01", X, 12);
      this.legs(35 * stride * run, -35 * stride * run, 15 + 45 * Math.max(0, -stride), 15 + 45 * Math.max(0, stride));
      this.arms(-30 * stride, 25 + 20 * stride, 60, 70);
    } else if (u <= 1.0) {
      // Delivery stride: body turns side-on, bowling arm goes back, over, up.
      const k = (u - 0.75) / 0.25;
      this.rot("spine_01", Y, 35 * (1 - k));
      this.rot("spine_02", X, -14 + 34 * k);
      this.legs(30, -25, 10, 35 * (1 - k));
      this.arms(70 - 50 * k, -30 - 170 * k, 10, 5);
    } else {
      // Follow-through: arm comes down across the body, bowler runs off.
      const k = Math.min((u - 1) / 0.35, 1);
      this.rot("spine_01", X, 28 * k);
      this.rot("spine_01", Y, -25 * k);
      this.legs(20 * stride * run, -20 * stride * run, 20 + 30 * Math.max(0, -stride), 20 + 30 * Math.max(0, stride));
      this.arms(-20 + 10 * k, -200 - 140 * k, 20, 10);
    }
  }

  // ---- batter ----
  // k: 0 = stance with bat grounded, 1 = bat lifted high to leave the ball.
  poseBatter(k, look) {
    this.resetPose();
    this.curl(1.2);
    this.rot("spine_01", X, 18);
    this.rot("spine_02", Y, 10);
    this.rot("neck_01", Y, look);
    this.legs(18, 12, 28, 22);
    this.rot("thigh_l", Z, -6);
    this.rot("thigh_r", Z, 6);
    // Hands together in front, then up over the shoulder to leave the ball.
    this.rot("upperarm_l", Z, -75 + 10 * k);
    this.rot("upperarm_r", Z, 75 - 10 * k);
    this.rot("upperarm_l", X, -(35 + 55 * k));
    this.rot("upperarm_r", X, -(30 + 55 * k));
    this.rot("upperarm_l", Y, -32);
    this.rot("upperarm_r", Y, 32);
    this.rot("lowerarm_l", X, -(35 + 70 * k));
    this.rot("lowerarm_r", X, -(45 + 70 * k));
    this.placeBat(k);
  }

  placeBat(k) {
    this.root.updateMatrixWorld(true);
    const a = this.bones.hand_l.getWorldPosition(new THREE.Vector3());
    const b = this.bones.hand_r.getWorldPosition(new THREE.Vector3());
    const grip = a.add(b).multiplyScalar(0.5);
    // Grounded: toe near the feet, in front. Lifted: blade points up and back.
    const toeLocal = new THREE.Vector3(0.05, 0.02, 0.32);
    const toe = this.model.localToWorld(toeLocal.clone());
    const down = toe.sub(grip).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.model.getWorldQuaternion(new THREE.Quaternion()))
      .add(new THREE.Vector3(0, 0, -0.5).applyQuaternion(this.model.getWorldQuaternion(new THREE.Quaternion()))).normalize();
    const dir = down.lerp(up, k).normalize();
    const parentInv = this.root.matrixWorld.clone().invert();
    this.bat.position.copy(grip.applyMatrix4(parentInv));
    const rootQ = this.root.getWorldQuaternion(new THREE.Quaternion());
    const localDir = dir.applyQuaternion(rootQ.invert());
    this.bat.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), localDir);
  }
}

// Bat: handle with a dark grip, willow blade 10.8 cm wide (Law 5), about 85 cm in all.
function makeBat() {
  const g = new THREE.Group();
  const willow = new THREE.MeshStandardMaterial({ color: 0xe6cf9c, roughness: 0.6 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x1d2b4f, roughness: 0.9 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.30, 12), grip);
  handle.position.y = -0.08;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.56, 0.045), willow);
  blade.position.y = -0.23 - 0.28;
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.012, 0.5, 8, 1, false, 0, Math.PI), willow);
  spine.rotation.y = Math.PI / 2;
  spine.position.set(0, -0.5, -0.02);
  g.add(handle, blade, spine);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Batting pad: a rounded white block with three vertical ridges.
function makePad(len) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xfbfbf7, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, len - 0.12, 4, 12), white);
  body.scale.set(1.15, 1, 0.55);
  g.add(body);
  for (const x of [-0.04, 0, 0.04]) {
    const ridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, len - 0.16, 3, 6), white);
    ridge.position.set(x, 0, 0.03);
    g.add(ridge);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Helmet: navy shell, peak and a steel grille, attached to the head bone.
function makeHelmet() {
  const g = new THREE.Group();
  const navy = new THREE.MeshStandardMaterial({ color: 0x1b2a4a, roughness: 0.4, metalness: 0.1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.3, metalness: 0.8 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), navy);
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 24, 1, false, -Math.PI / 2.4, Math.PI / 1.2), navy);
  peak.position.set(0, 0.0, 0.03);
  const grille = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.006, 6, 24, Math.PI), steel);
  grille.rotation.x = Math.PI / 2 + 0.5;
  grille.position.set(0, -0.06, 0.02);
  g.add(shell, peak, grille);
  g.userData.isHelmet = true;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
