import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { VolleyballSim } from "@/game/sports/volleyball/VolleyballSim";
import { playerRuntime } from "@/game/player/playerRuntime";

type NetApi = { netCrossY(from: THREE.Vector3, vel: THREE.Vector3): number | null };

/** Stand at `from`, looking across the net with a bit of random aim. */
function aimFrom(from: THREE.Vector3, s: number) {
  playerRuntime.position.copy(from);
  playerRuntime.yaw = (s * Math.PI) / 2 + (Math.random() - 0.5) * 0.8;
  playerRuntime.pitch = (Math.random() - 0.5) * 0.5;
}

function makeSim() {
  return new VolleyballSim({ modeId: "match" as never, teamSize: 4, difficulty: "normal", pointsToWin: 15, netHeight: 2.35, humanCharacterId: "leo", hallHeight: 7 });
}

describe("volleyball hits clear the net", () => {
  it("spikes from above the tape always clear it", () => {
    const sim = makeSim();
    const s = sim.side(sim.human.team);
    let ok = 0;
    for (let i = 0; i < 120; i++) {
      const from = new THREE.Vector3(s * (0.4 + Math.random() * 3.5), sim.netTop + 0.1 + Math.random(), (Math.random() * 2 - 1) * 4);
      aimFrom(from, s);
      playerRuntime.grounded = false;
      const plan = sim.planHit("hit", Math.random(), from, true);
      playerRuntime.grounded = true;
      const y = (sim as unknown as NetApi).netCrossY(from, plan.vel);
      if (y !== null && y > sim.netTop + 0.1) ok++;
    }
    expect(ok).toBe(120);
  });

  it("standing hits from mid-court clear it", () => {
    const sim = makeSim();
    const s = sim.side(sim.human.team);
    let ok = 0;
    for (let i = 0; i < 120; i++) {
      const from = new THREE.Vector3(s * (2 + Math.random() * 5), 0.9 + Math.random() * 1.4, (Math.random() * 2 - 1) * 4);
      aimFrom(from, s);
      playerRuntime.grounded = true;
      const plan = sim.planHit("hit", Math.random(), from, true);
      const y = (sim as unknown as NetApi).netCrossY(from, plan.vel);
      if (y !== null && y > sim.netTop + 0.1) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(118);
  });
});

describe("volleyball on fire", () => {
  it("two kills in a row by one player light them up; losing a point puts it out", () => {
    const sim = makeSim();
    type Priv = { phase: string; pointTo(team: number, reason: string, credit: unknown): void };
    const p = sim as unknown as Priv;
    const me = sim.human;
    const them = me.team === 0 ? 1 : 0;
    p.phase = "rally";
    p.pointTo(me.team, "Kill", { a: me, stat: "kills" });
    expect(me.onFire).toBe(0);
    p.phase = "rally";
    p.pointTo(me.team, "Kill", { a: me, stat: "kills" });
    expect(me.onFire).toBeGreaterThan(0);
    p.phase = "rally";
    p.pointTo(them, "Out", null);
    expect(me.onFire).toBe(0);
  });
});

describe("spike practice bullseye", () => {
  it("pays a bonus, adds time, and moves and shrinks the target", () => {
    const sim = new VolleyballSim({ modeId: "spike-practice" as never, teamSize: 4, difficulty: "normal", pointsToWin: 15, netHeight: 2.35, humanCharacterId: "leo", hallHeight: 7 });
    const t = sim.practiceTarget;
    const before = { x: t.x, z: t.z, r: t.r };
    (sim as unknown as { phase: string }).phase = "rally";
    sim.ball.lastHitter = sim.human;
    sim.ball.lastTeam = 0;
    sim.ball.pos.set(t.x, 0.1, t.z);
    const time = sim.practice.timeLeft;
    (sim as unknown as { onLanding(): void }).onLanding();
    expect(sim.practice.bullseyes).toBe(1);
    expect(sim.practice.points).toBe(4);
    expect(sim.practice.timeLeft).toBeCloseTo(time + 2);
    expect(Math.hypot(t.x - before.x, t.z - before.z)).toBeGreaterThan(0.5);
    expect(t.r).toBeLessThan(before.r);
  });
});
