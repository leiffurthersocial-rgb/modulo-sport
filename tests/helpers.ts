import { HandballSim } from "@/game/sports/handball/HandballSim";
import { defaultHandballRules, type Difficulty } from "@/game/sports/handball/handballRules";
import { defaultGym } from "@/data/environment/gym.default";
import { useApp } from "@/stores/appStore";

export const BALL_R = 0.0875;
const hall = defaultGym.dimensions;

/** Minimal stand-in for the Rapier ball body: drag, gravity, floor and wall bounces. */
export class FakeBall {
  p = { x: 0, y: 1, z: 0 };
  v = { x: 0, y: 0, z: 0 };
  w = { x: 0, y: 0, z: 0 };
  gs = 1;
  mass() {
    return 0.34;
  }
  translation() {
    return { ...this.p };
  }
  linvel() {
    return { ...this.v };
  }
  angvel() {
    return { ...this.w };
  }
  setTranslation(t: { x: number; y: number; z: number }) {
    this.p = { x: t.x, y: t.y, z: t.z };
  }
  setLinvel(t: { x: number; y: number; z: number }) {
    this.v = { x: t.x, y: t.y, z: t.z };
  }
  setAngvel(t: { x: number; y: number; z: number }) {
    this.w = { x: t.x, y: t.y, z: t.z };
  }
  setGravityScale(g: number) {
    this.gs = g;
  }
  applyImpulse(i: { x: number; y: number; z: number }) {
    const m = this.mass();
    this.v.x += i.x / m;
    this.v.y += i.y / m;
    this.v.z += i.z / m;
  }
  collider() {
    return { setCollisionGroups() {} };
  }
  step(dt: number, held: boolean) {
    if (held) return;
    const d = Math.exp(-0.08 * dt);
    this.v.x *= d;
    this.v.z *= d;
    this.v.y = this.v.y * d - 9.81 * this.gs * dt;
    this.p.x += this.v.x * dt;
    this.p.y += this.v.y * dt;
    this.p.z += this.v.z * dt;
    if (this.p.y < BALL_R) {
      this.p.y = BALL_R;
      if (this.v.y < 0) {
        this.v.y = -this.v.y * 0.68;
        if (this.v.y < 0.4) this.v.y = 0;
        this.v.x *= 0.92;
        this.v.z *= 0.92;
      }
    }
    const L = hall.length / 2 - BALL_R;
    const W = hall.width / 2 - BALL_R;
    if (Math.abs(this.p.x) > L) {
      this.p.x = Math.sign(this.p.x) * L;
      this.v.x *= -0.5;
    }
    if (Math.abs(this.p.z) > W) {
      this.p.z = Math.sign(this.p.z) * W;
      this.v.z *= -0.5;
    }
  }
}

export function makeHandball(modeId: string, opts: { difficulty?: Difficulty; teamSize?: number; seconds?: number; human?: string } = {}) {
  useApp.setState({ go: () => {} } as never);
  const rules = { ...defaultHandballRules, teamSize: opts.teamSize ?? 3, matchDuration: opts.seconds ?? 120 };
  const sim = new HandballSim({
    modeId: modeId as never,
    rules,
    difficulty: opts.difficulty ?? "normal",
    humanCharacterId: opts.human ?? "leif",
    hall,
    ballRadius: BALL_R,
  });
  const ball = new FakeBall();
  sim.setBallBody(ball as never);
  return { sim, ball };
}
