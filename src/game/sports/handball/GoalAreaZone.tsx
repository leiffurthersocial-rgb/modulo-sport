"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { playerRuntime } from "@/game/player/playerRuntime";
import type { HandballSim } from "./HandballSim";
import type { GoalPlacement } from "./handballTypes";

/**
 * Makes the 6 m goal-area line — the line field players may not cross — read
 * at a glance from first person:
 *  - the area itself is tinted (as on many real courts),
 *  - the line is drawn as a bold band on top of the painted markings,
 *  - when the human approaches it with the ball the band glows from white to
 *    red and a low translucent "curtain" rises along the line.
 */
const ZONE_COLOR = new THREE.Color("#4f86c6");
const LINE_IDLE = new THREE.Color("#ffffff");
const LINE_WARN = new THREE.Color("#ff4b3a");
const CURTAIN_HEIGHT = 0.45;
const BAND = 0.12;
const SEGMENTS = 28;

/** Outline of the goal-area edge in (u = distance into court, v = z). */
function outline(r: number, gw: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = -Math.PI / 2 + (i / SEGMENTS) * (Math.PI / 2);
    pts.push([r * Math.cos(t), -gw + r * Math.sin(t)]);
  }
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = (i / SEGMENTS) * (Math.PI / 2);
    pts.push([r * Math.cos(t), gw + r * Math.sin(t)]);
  }
  return pts;
}

function buildZone(goal: GoalPlacement, r: number, gw: number) {
  const inward = -goal.dir;
  const toWorld = (u: number, v: number, y: number) => new THREE.Vector3(goal.x + inward * u, y, v);
  const edge = outline(r, gw);

  // Filled area: fan from the goal-line midpoint.
  const fill: number[] = [];
  const centre = toWorld(0, 0, 0);
  const pts = [[0, -gw - r] as [number, number], ...edge, [0, gw + r] as [number, number]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = toWorld(pts[i][0], pts[i][1], 0);
    const b = toWorld(pts[i + 1][0], pts[i + 1][1], 0);
    fill.push(centre.x, 0, centre.z, a.x, 0, a.z, b.x, 0, b.z);
  }
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute("position", new THREE.Float32BufferAttribute(fill, 3));

  // Band (flat ribbon centred on the line) and curtain (vertical ribbon with alpha fade).
  const band: number[] = [];
  const curtain: number[] = [];
  const curtainCol: number[] = [];
  for (let i = 0; i < edge.length - 1; i++) {
    const [u0, v0] = edge[i];
    const [u1, v1] = edge[i + 1];
    // normals in (u,v): outward from the goal, approximated per segment
    const n0 = normalAt(u0, v0, gw);
    const n1 = normalAt(u1, v1, gw);
    const h = BAND / 2;
    const a0 = toWorld(u0 - n0[0] * h, v0 - n0[1] * h, 0);
    const b0 = toWorld(u0 + n0[0] * h, v0 + n0[1] * h, 0);
    const a1 = toWorld(u1 - n1[0] * h, v1 - n1[1] * h, 0);
    const b1 = toWorld(u1 + n1[0] * h, v1 + n1[1] * h, 0);
    band.push(...a0.toArray(), ...b0.toArray(), ...b1.toArray(), ...a0.toArray(), ...b1.toArray(), ...a1.toArray());

    const p0 = toWorld(u0, v0, 0);
    const p1 = toWorld(u1, v1, 0);
    const q0 = toWorld(u0, v0, CURTAIN_HEIGHT);
    const q1 = toWorld(u1, v1, CURTAIN_HEIGHT);
    curtain.push(...p0.toArray(), ...p1.toArray(), ...q1.toArray(), ...p0.toArray(), ...q1.toArray(), ...q0.toArray());
    // RGBA: opaque at the floor, transparent at the top
    curtainCol.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0);
  }
  const bandGeo = new THREE.BufferGeometry();
  bandGeo.setAttribute("position", new THREE.Float32BufferAttribute(band, 3));
  const curtainGeo = new THREE.BufferGeometry();
  curtainGeo.setAttribute("position", new THREE.Float32BufferAttribute(curtain, 3));
  curtainGeo.setAttribute("color", new THREE.Float32BufferAttribute(curtainCol, 4));
  return { fillGeo, bandGeo, curtainGeo };
}

function normalAt(u: number, v: number, gw: number): [number, number] {
  const cv = v < 0 ? -gw : gw;
  const dv = v - cv;
  const len = Math.hypot(u, dv) || 1;
  return [u / len, dv / len];
}

export function GoalAreaZone({ sim, goal }: { sim: HandballSim; goal: GoalPlacement }) {
  const r = sim.geo.goalAreaRadius;
  const gw = sim.geo.goalWidth / 2;
  const { fillGeo, bandGeo, curtainGeo } = useMemo(() => buildZone(goal, r, gw), [goal, r, gw]);
  const mats = useMemo(
    () => ({
      fill: new THREE.MeshBasicMaterial({
        color: ZONE_COLOR,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      band: new THREE.MeshBasicMaterial({
        color: LINE_IDLE.clone(),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      curtain: new THREE.MeshBasicMaterial({
        color: LINE_WARN.clone(),
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    }),
    [],
  );
  const curtainMesh = useRef<THREE.Mesh>(null);
  const warn = useRef(0);

  useEffect(
    () => () => {
      fillGeo.dispose();
      bandGeo.dispose();
      curtainGeo.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [fillGeo, bandGeo, curtainGeo, mats],
  );

  useFrame((_, dt) => {
    const h = sim.human;
    let target = 0;
    if (h.role === "field" && sim.cfg.rules.goalAreaRule && sim.mode.rulesEnforced) {
      const d = sim.goalAreaDistance(h.pos, goal);
      const hasBall = sim.ball.holder === h;
      // Full warning within 0.6 m with the ball; a softer hint without it.
      const reach = hasBall ? 2.6 : 1.4;
      const k = THREE.MathUtils.clamp(1 - (d - 0.3) / reach, 0, 1);
      target = (hasBall ? 1 : 0.35) * k * (playerRuntime.grounded ? 1 : 0.4);
    }
    warn.current += (target - warn.current) * Math.min(1, dt * 8);
    const w = warn.current;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 110);
    mats.band.color.copy(LINE_IDLE).lerp(LINE_WARN, Math.min(1, w * 1.3));
    mats.band.opacity = 0.85 + 0.15 * w * pulse;
    mats.curtain.opacity = w * (0.45 + 0.25 * pulse);
    if (curtainMesh.current) curtainMesh.current.visible = w > 0.02;
  });

  return (
    <group>
      <mesh geometry={fillGeo} material={mats.fill} position-y={0.0015} renderOrder={1} />
      <mesh geometry={bandGeo} material={mats.band} position-y={0.0075} renderOrder={2} />
      <mesh ref={curtainMesh} geometry={curtainGeo} material={mats.curtain} renderOrder={3} visible={false} />
    </group>
  );
}
