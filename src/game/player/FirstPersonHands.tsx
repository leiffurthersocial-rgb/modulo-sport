"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useSettings } from "@/stores/settingsStore";
import { useApp } from "@/stores/appStore";
import { fpHands, type HandPose } from "./fpHands";
import { playerRuntime } from "./playerRuntime";

/**
 * First-person arms in the mannequin style: tapered sleeves, dark joints and
 * light hands. Each arm is a two-bone IK chain from a shoulder behind the
 * camera to a hand target taken from a pose table (camera space: x right,
 * y up, -z forward). Poses blend smoothly; one-shots snap in fast.
 */

type V3 = [number, number, number];
interface HandTarget {
  pos: V3;
  /** Direction the fingers point. */
  fingers: V3;
  /** Palm normal (side facing what the hand touches). */
  palm: V3;
  /** 0 = flat, 1 = fist. */
  curl: number;
}
interface PoseDef {
  right: HandTarget;
  /** Defaults to the right hand mirrored. */
  left?: HandTarget;
}

const T = (pos: V3, fingers: V3, palm: V3, curl: number): HandTarget => ({ pos, fingers, palm, curl });

const POSES: Record<Exclude<HandPose, "hidden">, PoseDef> = {
  low: { right: T([0.27, -0.52, -0.34], [0.05, 0.25, -1], [-0.8, 0, -0.2], 0.5) },
  ready: { right: T([0.22, -0.31, -0.46], [-0.25, 0.3, -1], [-0.7, 0.15, -0.5], 0.45) },
  hold: {
    right: T([0.27, -0.44, -0.6], [-0.1, 0.25, -1], [0.1, 1, 0.1], 0.6),
    left: T([-0.22, -0.4, -0.48], [0.25, 0.05, -1], [0.55, 0.6, -0.2], 0.6),
  },
  charge: {
    right: T([0.3, 0.06, -0.1], [0, 1, 0.25], [0, 0.15, -1], 0.15),
    left: T([-0.16, -0.18, -0.52], [0.1, 0.5, -1], [0.3, 0, -1], 0.2),
  },
  throw: {
    right: T([0.11, -0.12, -0.7], [-0.15, -0.1, -1], [0, -0.7, -0.6], 0.15),
    left: T([-0.22, -0.4, -0.38], [0.2, 0.2, -1], [0.8, 0, -0.2], 0.45),
  },
  pass: { right: T([0.1, -0.2, -0.64], [0, 0.9, -0.5], [-0.2, 0, -1], 0.1) },
  catch: { right: T([0.13, -0.12, -0.5], [0, 1, -0.35], [-0.35, 0, -1], 0.3) },
  bump: { right: T([0.035, -0.36, -0.53], [-0.35, -0.35, -1], [-1, 0.25, 0], 0.65) },
  set: { right: T([0.1, 0.13, -0.36], [0.05, 1, -0.2], [-0.25, 0.65, -0.65], 0.5) },
  spikeLoad: {
    right: T([0.27, 0.22, -0.04], [0, 1, 0.3], [0, 0.1, -1], 0.1),
    left: T([-0.12, 0.08, -0.48], [0, 1, -0.35], [0, 0, -1], 0.15),
  },
  spike: {
    right: T([0.12, -0.2, -0.64], [0, -0.25, -1], [0, -1, -0.2], 0.1),
    left: T([-0.22, -0.42, -0.36], [0.2, 0.2, -1], [0.8, 0, -0.2], 0.45),
  },
  block: { right: T([0.17, 0.17, -0.5], [0, 1, -0.1], [0, 0, -1], 0.05) },
  toss: {
    right: T([0.24, -0.3, -0.4], [-0.2, 0.4, -1], [-0.7, 0.1, -0.5], 0.4),
    left: T([-0.12, -0.32, -0.52], [0.2, 0.2, -1], [0, 1, 0], 0.45),
  },
  celebrate: { right: T([0.22, 0.25, -0.36], [0, 1, 0], [-0.6, 0, -0.8], 1) },
  guard: {
    right: T([0.13, -0.15, -0.33], [-0.1, 0.7, -0.7], [-0.7, 0, -0.5], 1),
    left: T([-0.12, -0.12, -0.42], [0.1, 0.7, -0.7], [0.7, 0, -0.5], 1),
  },
  cover: {
    right: T([0.06, -0.04, -0.26], [0, 1, 0.05], [-0.2, 0, -1], 1),
    left: T([-0.06, -0.04, -0.27], [0, 1, 0.05], [0.2, 0, -1], 1),
  },
  jab: {
    right: T([0.13, -0.15, -0.33], [-0.1, 0.7, -0.7], [-0.7, 0, -0.5], 1),
    left: T([-0.04, -0.07, -0.74], [0, 0, -1], [0, -1, 0], 1),
  },
  cross: {
    right: T([0.03, -0.07, -0.76], [0, 0, -1], [0, -1, 0], 1),
    left: T([-0.13, -0.15, -0.34], [0.1, 0.7, -0.7], [0.7, 0, -0.5], 1),
  },
  hook: {
    right: T([-0.06, -0.06, -0.56], [-1, 0.05, -0.35], [0, -0.2, -1], 1),
    left: T([-0.14, -0.15, -0.32], [0.1, 0.7, -0.7], [0.7, 0, -0.5], 1),
  },
  hurt: {
    right: T([0.24, -0.3, -0.3], [-0.2, 0.6, -0.8], [-0.7, 0, -0.5], 0.8),
    left: T([-0.22, -0.28, -0.32], [0.2, 0.6, -0.8], [0.7, 0, -0.5], 0.8),
  },
};

const mirror = (t: HandTarget): HandTarget => ({
  pos: [-t.pos[0], t.pos[1], t.pos[2]],
  fingers: [-t.fingers[0], t.fingers[1], t.fingers[2]],
  palm: [-t.palm[0], t.palm[1], t.palm[2]],
  curl: t.curl,
});

function targetsFor(pose: Exclude<HandPose, "hidden">): [HandTarget, HandTarget] {
  const p = POSES[pose];
  return [p.right, p.left ?? mirror(p.right)];
}

const UPPER = 0.3;
const FORE = 0.28;
const SHOULDER: [V3, V3] = [
  [0.2, -0.34, 0.06],
  [-0.2, -0.34, 0.06],
];

interface ArmState {
  hand: THREE.Vector3;
  fingers: THREE.Vector3;
  palm: THREE.Vector3;
  curl: number;
}

const newArm = (t: HandTarget): ArmState => ({
  hand: new THREE.Vector3(...t.pos),
  fingers: new THREE.Vector3(...t.fingers).normalize(),
  palm: new THREE.Vector3(...t.palm).normalize(),
  curl: t.curl,
});

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _inv = new THREE.Matrix4();
const Y = new THREE.Vector3(0, 1, 0);

/** Places a unit cylinder (height 1 along y) between two points. */
function segment(mesh: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  _a.subVectors(to, from);
  const len = _a.length();
  mesh.position.copy(from).addScaledVector(_a, 0.5);
  mesh.quaternion.setFromUnitVectors(Y, _a.multiplyScalar(1 / Math.max(len, 1e-5)));
  mesh.scale.set(1, len, 1);
}

export function FirstPersonHands() {
  const camera = useThree((s) => s.camera);
  const show = useSettings((s) => s.showHands);
  const rig = useRef<THREE.Group>(null);
  const parts = useRef<Array<Record<string, THREE.Object3D | null>>>([{}, {}]);
  const fingers = useRef<Array<Array<THREE.Object3D | null>>>([[], []]);
  const arms = useRef<[ArmState, ArmState]>([newArm(POSES.low.right), newArm(mirror(POSES.low.right))]);
  const sway = useRef({ x: 0, y: 0, yaw: playerRuntime.yaw, pitch: playerRuntime.pitch, phase: 0, punch: 0 });

  const mats = useMemo(
    () => ({
      // Jersey knit: rough with a soft fabric sheen.
      sleeve: new THREE.MeshPhysicalMaterial({ color: fpHands.sleeve, roughness: 0.82, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color("#ffffff") }),
      // Sweatband.
      joint: new THREE.MeshPhysicalMaterial({ color: "#f1f1ee", roughness: 0.95, sheen: 1, sheenRoughness: 0.8, sheenColor: new THREE.Color("#ffffff") }),
      // Skin: warm sheen fakes light scattering under the skin at grazing angles.
      skin: new THREE.MeshPhysicalMaterial({ color: fpHands.skin, roughness: 0.48, sheen: 0.7, sheenRoughness: 0.45, sheenColor: new THREE.Color("#ff7a5c") }),
    }),
    [],
  );
  const geo = useMemo(
    () => ({
      upper: new THREE.CylinderGeometry(0.041, 0.047, 1, 20, 1, true),
      sleeve: new THREE.CylinderGeometry(0.052, 0.06, 1, 22, 1, true),
      fore: new THREE.CylinderGeometry(0.03, 0.04, 1, 20, 1, true),
      band: new THREE.CylinderGeometry(0.036, 0.037, 1, 20, 1, false),
      joint: new THREE.SphereGeometry(1, 20, 14),
      palm: (() => {
        // Rounded palm instead of a box.
        const g = new THREE.SphereGeometry(1, 20, 14);
        g.scale(0.041, 0.05, 0.017);
        return g;
      })(),
      finger: (() => {
        const g = new THREE.CapsuleGeometry(0.0105, 0.05, 4, 8);
        g.translate(0, 0.036, 0);
        return g;
      })(),
      thumb: (() => {
        const g = new THREE.CapsuleGeometry(0.012, 0.04, 4, 8);
        g.translate(0, 0.03, 0);
        return g;
      })(),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geo).forEach((g) => g.dispose());
    },
    [mats, geo],
  );

  useFrame((_, rawDt) => {
    const g = rig.current;
    if (!g) return;
    const app = useApp.getState();
    const visible = show && fpHands.base !== "hidden" && app.screen === "game";
    g.visible = visible;
    if (!visible) return;
    const dt = Math.min(rawDt, 0.05);
    if (mats.sleeve.color.getHexString() !== fpHands.sleeve.slice(1)) mats.sleeve.color.set(fpHands.sleeve);
    if (mats.skin.color.getHexString() !== fpHands.skin.slice(1)) mats.skin.color.set(fpHands.skin);
    // Ability glow: hands light up in the ability colour while it is armed / active.
    const pulse = fpHands.glow > 0 ? fpHands.glow * (0.55 + Math.sin(performance.now() / 110) * 0.25) : 0;
    mats.skin.emissive.set(fpHands.glowColor);
    mats.skin.emissiveIntensity = pulse * 1.4;
    mats.sleeve.emissive.set(fpHands.glowColor);
    mats.sleeve.emissiveIntensity = pulse * 0.35;

    // Rig follows the camera exactly.
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);

    // Pose selection
    if (fpHands.oneShotLeft > 0) {
      fpHands.oneShotLeft -= dt;
      if (fpHands.oneShotLeft <= 0) fpHands.oneShot = null;
    }
    const pose = (fpHands.oneShot ?? fpHands.base) as Exclude<HandPose, "hidden">;
    let [tr, tl] = targetsFor(pose === ("hidden" as HandPose) ? "low" : pose);
    // Volleyball-style charge without a ball: wind up from ready to spike load.
    if (pose === "charge" && !fpHands.grip) {
      const [r0, l0] = targetsFor("ready");
      const [r1, l1] = targetsFor("spikeLoad");
      tr = blend(r0, r1, fpHands.charge);
      tl = blend(l0, l1, fpHands.charge);
    }
    // Grip: the gripping hand goes to the ball (converted to camera space).
    let gripLocal: THREE.Vector3 | null = null;
    if (fpHands.grip) {
      _inv.copy(g.matrixWorld).invert();
      g.updateMatrixWorld();
      _inv.copy(g.matrixWorld).invert();
      gripLocal = _c.copy(fpHands.grip).applyMatrix4(_inv);
    }

    // Bob + sway
    const sw = sway.current;
    const speed = Math.hypot(playerRuntime.velocity.x, playerRuntime.velocity.z);
    const grounded = playerRuntime.grounded;
    sw.phase += dt * (grounded ? Math.min(speed, 9) * 1.6 : 0);
    const amp = grounded ? Math.min(1, speed / 6) : 0;
    const reduced = useSettings.getState().reducedMotion;
    const dyaw = angleWrap(playerRuntime.yaw - sw.yaw);
    const dpitch = playerRuntime.pitch - sw.pitch;
    sw.yaw = playerRuntime.yaw;
    sw.pitch = playerRuntime.pitch;
    const k = 1 - Math.exp(-dt * 10);
    sw.x += (THREE.MathUtils.clamp(dyaw * 0.9, -0.05, 0.05) - sw.x) * k;
    sw.y += (THREE.MathUtils.clamp(-dpitch * 0.9, -0.05, 0.05) - sw.y) * k;
    const bobX = reduced ? 0 : Math.cos(sw.phase) * 0.012 * amp + sw.x;
    const bobY = reduced ? 0 : -Math.abs(Math.sin(sw.phase)) * 0.016 * amp + sw.y + (grounded ? 0 : 0.03);

    const fast = fpHands.oneShot ? 26 : 13;
    const kk = 1 - Math.exp(-dt * fast);
    for (let side = 0; side < 2; side++) {
      const arm = arms.current[side];
      const t = side === 0 ? tr : tl;
      _a.set(t.pos[0] + bobX, t.pos[1] + bobY, t.pos[2]);
      const grips = gripLocal && ((fpHands.gripHand === "right") === (side === 0));
      if (grips && gripLocal) {
        // Hold under / behind the ball.
        const behind = pose === "charge" ? 0.09 : 0.02;
        const under = pose === "charge" ? -0.05 : pose === "toss" ? -0.12 : -0.1;
        _a.set(gripLocal.x + (side === 0 ? 0.015 : -0.015), gripLocal.y + under, gripLocal.z + behind);
      }
      arm.hand.lerp(_a, kk);
      arm.fingers.lerp(_b.set(...t.fingers).normalize(), kk).normalize();
      arm.palm.lerp(_b.set(...t.palm).normalize(), kk).normalize();
      arm.curl += (t.curl - arm.curl) * kk;
      layoutArm(side, arm, parts.current[side], fingers.current[side]);
    }
  }, -10);

  const arm = (side: 0 | 1) => {
    const reg = (name: string) => (o: THREE.Object3D | null) => void (parts.current[side][name] = o);
    const thumbSide = side === 0 ? 1 : -1;
    return (
      <group key={side}>
        <mesh ref={reg("upper")} geometry={geo.upper} material={mats.skin} frustumCulled={false} />
        <mesh ref={reg("sleeve")} geometry={geo.sleeve} material={mats.sleeve} frustumCulled={false} />
        <mesh ref={reg("elbow")} geometry={geo.joint} material={mats.skin} scale={0.043} frustumCulled={false} />
        <mesh ref={reg("fore")} geometry={geo.fore} material={mats.skin} frustumCulled={false} />
        <mesh ref={reg("wrist")} geometry={geo.joint} material={mats.skin} scale={0.03} frustumCulled={false} />
        <mesh ref={reg("band")} geometry={geo.band} material={mats.joint} frustumCulled={false} />
        <group ref={reg("hand")}>
          <mesh geometry={geo.palm} material={mats.skin} position={[0, 0.05, 0]} frustumCulled={false} />
          {[-0.027, -0.009, 0.009, 0.027].map((x, i) => (
            <group key={i} position={[x * thumbSide, 0.092, 0]} ref={(o) => void (fingers.current[side][i] = o)}>
              <mesh geometry={geo.finger} material={mats.skin} scale={[1, i === 0 || i === 3 ? 0.85 : 1, 1]} frustumCulled={false} />
            </group>
          ))}
          <group position={[0.04 * thumbSide, 0.03, 0.008]} rotation={[0.5, 0, -0.75 * thumbSide]} ref={(o) => void (fingers.current[side][4] = o)}>
            <mesh geometry={geo.thumb} material={mats.skin} frustumCulled={false} />
          </group>
        </group>
      </group>
    );
  };

  return (
    <group ref={rig} renderOrder={10}>
      {arm(0)}
      {arm(1)}
    </group>
  );
}

function blend(a: HandTarget, b: HandTarget, t: number): HandTarget {
  const l = (x: V3, y: V3): V3 => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
  return { pos: l(a.pos, b.pos), fingers: l(a.fingers, b.fingers), palm: l(a.palm, b.palm), curl: a.curl + (b.curl - a.curl) * t };
}

function angleWrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _w = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _x = new THREE.Vector3();
const _yy = new THREE.Vector3();
const _z = new THREE.Vector3();

/** Two-bone IK + hand orientation for one arm. */
const _sl = new THREE.Vector3();
const _sl2 = new THREE.Vector3();

function layoutArm(side: number, arm: ArmState, p: Record<string, THREE.Object3D | null>, f: Array<THREE.Object3D | null>) {
  const sx = side === 0 ? 1 : -1;
  _s.set(...SHOULDER[side]);
  // Wrist sits a little behind the hand centre along the fingers.
  _w.copy(arm.hand).addScaledVector(arm.fingers, -0.045);
  _dir.subVectors(_w, _s);
  let d = _dir.length();
  const maxReach = UPPER + FORE - 0.002;
  if (d > maxReach) {
    _dir.multiplyScalar(maxReach / d);
    _w.copy(_s).add(_dir);
    d = maxReach;
  }
  d = Math.max(d, 0.08);
  _dir.normalize();
  const a = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
  // Elbows bend down and outward.
  _pole.set(0.7 * sx, -1, 0.25);
  _pole.addScaledVector(_dir, -_pole.dot(_dir)).normalize();
  _e.copy(_s).addScaledVector(_dir, a).addScaledVector(_pole, h);

  if (p.upper) segment(p.upper, _s, _e);
  // Short jersey sleeve over the top ~60 % of the upper arm.
  if (p.sleeve) segment(p.sleeve, _s, _sl.copy(_s).lerp(_e, 0.6));
  if (p.fore) segment(p.fore, _e, _w);
  // Sweatband just above the wrist.
  if (p.band) segment(p.band, _sl.copy(_w).lerp(_e, 0.2), _sl2.copy(_w).lerp(_e, 0.04));
  p.elbow?.position.copy(_e);
  p.wrist?.position.copy(_w);
  const hand = p.hand;
  if (hand) {
    hand.position.copy(_w);
    // Basis: y = fingers, z = palm normal, x = y × z.
    _yy.copy(arm.fingers);
    _z.copy(arm.palm).addScaledVector(_yy, -arm.palm.dot(_yy));
    if (_z.lengthSq() < 1e-4) _z.set(0, 0, -1).addScaledVector(_yy, -_yy.z);
    _z.normalize();
    _x.crossVectors(_yy, _z).normalize();
    _m.makeBasis(_x, _yy, _z);
    _q.setFromRotationMatrix(_m);
    hand.quaternion.copy(_q);
  }
  // Finger curl: rotate toward the palm (+z) about local x.
  for (let i = 0; i < 4; i++) f[i]?.rotation.set(arm.curl * 1.5, 0, 0);
  const th = f[4];
  if (th) th.rotation.set(0.5 + arm.curl * 0.6, 0, -0.75 * sx + arm.curl * 0.5 * sx);
}
