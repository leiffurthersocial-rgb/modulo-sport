import { describe, expect, it } from "vitest";
import { getMatch } from "@/stores/matchStore";
import { playerRuntime } from "@/game/player/playerRuntime";
import { aiShoot } from "@/game/sports/handball/handballAI";
import { makeHandball } from "./helpers";

const DT = 1 / 60;

describe("handball quick match (all-AI)", () => {
  it("plays a full timed match where both teams shoot and the clock ends it", () => {
    const { sim, ball } = makeHandball("quick-match", { seconds: 90 });
    const h = sim.human as unknown as { isHuman: boolean };
    h.isHuman = false; // let the AI drive "you" too
    (sim as unknown as Record<string, unknown>).syncHuman = () => {};
    (sim as unknown as Record<string, unknown>).humanActions = () => {};
    let t = 0;
    while (getMatch().phase !== "ended" && t < 300) {
      sim.update(DT, DT);
      ball.step(DT, !!sim.ball.holder);
      t += DT;
    }
    expect(getMatch().phase).toBe("ended");
    expect(sim.teamShots[0] + sim.teamShots[1]).toBeGreaterThan(4);
    expect(sim.teamShots[1]).toBeGreaterThan(0); // the opponents attack too
  });
});

describe("handball shootout", () => {
  it("costs a life per expired shot clock and ends after three", () => {
    const { sim } = makeHandball("shootout");
    (sim as unknown as Record<string, unknown>).humanActions = () => {};
    let t = 0;
    while (sim.phase !== "ended" && t < 60) {
      playerRuntime.position.copy(sim.human.pos);
      sim.update(DT, DT);
      t += DT;
    }
    expect(sim.phase).toBe("ended");
    // 3 s countdown + three ~7 s shot clocks with short pauses.
    expect(t).toBeGreaterThan(20);
    expect(t).toBeLessThan(35);
    expect(sim.score[0]).toBe(0);
  });

  it("rewards decent shooting with goals, then the keeper wins eventually", () => {
    let total = 0;
    for (let run = 0; run < 4; run++) {
      const { sim, ball } = makeHandball("shootout", { human: "lennard" });
      (sim as unknown as Record<string, unknown>).humanActions = () => {};
      let t = 0;
      let hold = 0;
      while (sim.phase !== "ended" && t < 600) {
        playerRuntime.position.copy(sim.human.pos);
        sim.update(DT, DT);
        if (sim.phase === "live" && sim.ball.holder === sim.human) {
          hold += DT;
          if (hold > 1) {
            const h = sim.human as unknown as { isHuman: boolean };
            h.isHuman = false;
            aiShoot(sim, sim.human, false);
            h.isHuman = true;
            hold = 0;
          }
        } else hold = 0;
        ball.step(DT, !!sim.ball.holder);
        t += DT;
      }
      expect(sim.phase, "run ends").toBe("ended");
      total += sim.score[0];
    }
    const avg = total / 4;
    expect(avg).toBeGreaterThan(1.5);
    expect(avg).toBeLessThan(15);
  });
});

describe("on fire", () => {
  it("lights up a player who scores twice in a row and goes out when the other team scores", () => {
    const { sim } = makeHandball("quick-match");
    const mode = (sim as unknown as { mode: { onGoal(t: number, s: unknown, f: unknown): void; update(dt: number): void } }).mode;
    mode.update(DT); // start
    const scorer = sim.athletes.find((a) => a.team === 1 && a.role === "field")!;
    mode.onGoal(1, scorer, null);
    expect(scorer.onFire).toBe(0);
    mode.onGoal(1, scorer, null);
    expect(scorer.onFire).toBeGreaterThan(0);
    sim.update(DT, DT);
    expect(scorer.hotHand).toBeGreaterThan(0);
    mode.onGoal(0, sim.human, null);
    expect(scorer.onFire).toBe(0);
  });
});

describe("golden ball", () => {
  it("makes the next goal count double, once", () => {
    const { sim } = makeHandball("quick-match");
    const mode = (sim as unknown as { mode: { onGoal(t: number, s: unknown, f: unknown): void; update(dt: number): void } }).mode;
    mode.update(DT);
    sim.goldenBall = true;
    mode.onGoal(0, sim.human, null);
    expect(sim.score[0]).toBe(2);
    expect(sim.goldenBall).toBe(false);
    mode.onGoal(0, sim.human, null);
    expect(sim.score[0]).toBe(3);
  });
});
