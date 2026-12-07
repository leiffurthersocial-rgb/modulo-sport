import * as THREE from "three";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { InputManager } from "@/game/core/InputManager";
import { playerRuntime } from "@/game/player/playerRuntime";
import { getApp } from "@/stores/appStore";
import { getMatch, type MatchResult } from "@/stores/matchStore";
import type { HandballSim } from "./HandballSim";
import type { Athlete, FlightInfo, TeamId } from "./handballTypes";
import { aiShoot } from "./handballAI";
import { rand, yawTowards } from "./handballMath";

export type HandballModeId = "quick-match" | "free-play" | "penalty-shootout" | "training";

export interface ModeController {
  aiEnabled: boolean;
  /** Field-player AI (keepers always run). */
  fieldAI: boolean;
  rulesEnforced: boolean;
  allowBallCall: boolean;
  magnus: number;
  setupTeams(): void;
  update(dt: number): void;
  onGoal(team: TeamId, scorer: Athlete | null, flight: FlightInfo | null): void;
  onSave(keeper: Athlete, flight: FlightInfo): void;
  onFlightEnded(flight: FlightInfo): void;
  checkOutOfBounds(): void;
}

export function createModeController(sim: HandballSim): ModeController {
  switch (sim.cfg.modeId) {
    case "free-play":
      return new FreePlayMode(sim);
    case "penalty-shootout":
      return new ShootoutMode(sim);
    case "training":
      return new TrainingMode(sim);
    default:
      return new QuickMatchMode(sim);
  }
}

// ---------------------------------------------------------------------------- shared helpers
function goalCelebration(sim: HandballSim, team: TeamId, scorer: Athlete | null, flight: FlightInfo | null) {
  const m = getMatch();
  const humanTeam = sim.human.team;
  const g = sim.targetGoal(team);
  let tag = "";
  let spectacular = false;
  if (flight && scorer) {
    const dist = Math.hypot(flight.origin.x - g.x, flight.origin.z);
    const b = sim.ball.pos;
    const topCorner = b.y > sim.cfg.rules.goal.height - 0.4 && Math.abs(b.z) > sim.geo.goalWidth / 2 - 0.4;
    if (topCorner) tag = "Top corner";
    else if (flight.speed > 18.5) tag = "Rocket";
    else if (dist > 9.5) tag = "From distance";
    else if (scorer.isHuman && !playerRuntime.grounded) tag = "Jump shot";
    spectacular = topCorner || flight.speed > 18.5 || dist > 9.5;
  }
  if (scorer) {
    scorer.pose.action = "celebrate";
    scorer.pose.actionTime = 0;
    for (const a of sim.athletes) {
      if (a.team === team && a !== scorer && a.role === "field") {
        a.ai.state = "celebrate";
        a.pose.action = "celebrate";
        a.pose.actionTime = rand(-0.4, 0);
      }
    }
  }
  const ownGoal = !scorer;
  const forHuman = team === humanTeam;
  m.toast({
    kind: "goal",
    title: ownGoal ? "Own goal" : "GOAL!",
    subtitle: scorer ? `${scorer.name}${tag ? ` · ${tag}` : ""}` : sim.teamName(team),
  });
  AudioManager.whistle("short");
  AudioManager.applause(forHuman ? 0.9 : 0.45);
  AudioManager.play("impact", forHuman ? 0.8 : 0.4);
  CameraEffects.impulse(forHuman ? 0.28 : 0.12);
  if (spectacular && forHuman) CameraEffects.slowMotion(0.3, 0.9);
}

function computeRating(sim: HandballSim, won: boolean | null) {
  const s = sim.human.stats;
  const acc = s.shots ? s.shotsOnTarget / s.shots : 0;
  let r = 6 + s.goals * 0.9 + s.assists * 0.6 + s.steals * 0.4 + s.saves * 0.3 + s.passesCompleted * 0.05 - s.turnovers * 0.3;
  if (s.shots >= 2) r += (acc - 0.5) * 1.2;
  if (won === true) r += 0.6;
  if (won === false) r -= 0.4;
  return Math.round(Math.max(3, Math.min(10, r)) * 10) / 10;
}

function finish(sim: HandballSim, headline: string, extra?: MatchResult["extra"], won: boolean | null = null, played = 0) {
  const result: MatchResult = {
    modeId: sim.cfg.modeId,
    score: [sim.score[0], sim.score[1]],
    humanTeam: sim.human.team,
    stats: { ...sim.human.stats },
    teamShots: [...sim.teamShots] as [number, number],
    durationPlayed: played,
    rating: computeRating(sim, won),
    headline,
    extra,
  };
  getMatch().patch({ result });
  InputManager.exitPointerLock();
  getApp().go("results");
}

function outOfBounds(sim: HandballSim) {
  const b = sim.ball;
  const r = sim.cfg.ballRadius;
  const hx = sim.geo.length / 2;
  const hz = sim.geo.width / 2;
  const overEnd = Math.abs(b.pos.x) > hx + r;
  const overSide = Math.abs(b.pos.z) > hz + r;
  if (!overEnd && !overSide) return;
  // Inside the goal (handled by goal detection) — ignore.
  if (overEnd && Math.abs(b.pos.z) < sim.geo.goalWidth / 2 && b.pos.y < sim.cfg.rules.goal.height) return;
  const last = b.lastTouch;
  const lastTeam: TeamId = last ? last.team : 0;
  const other: TeamId = lastTeam === 0 ? 1 : 0;
  const at = b.pos.clone();
  at.x = Math.max(-hx + 0.5, Math.min(hx - 0.5, at.x));
  at.z = Math.max(-hz + 0.5, Math.min(hz - 0.5, at.z));
  AudioManager.whistle("short");
  if (overEnd) {
    const endGoal = b.pos.x < 0 ? sim.goals[0] : sim.goals[1];
    const defending = endGoal.team;
    if (last && last.team === defending && last.role === "field") {
      getMatch().toast({ kind: "info", title: "Out", subtitle: `Throw-in ${sim.teamName(other)}` });
      sim.startStoppage(other, "throw-in", at);
    } else {
      getMatch().toast({ kind: "info", title: "Goal throw", subtitle: sim.teamName(defending) });
      sim.startStoppage(defending, "keeper", at);
    }
  } else {
    getMatch().toast({ kind: "info", title: "Out", subtitle: `Throw-in ${sim.teamName(other)}` });
    sim.startStoppage(other, "throw-in", at);
  }
}

function standardPhases(sim: HandballSim, dt: number, onGoalEnd: () => void, timed: boolean, onTimeUp: () => void) {
  switch (sim.phase) {
    case "countdown":
      sim.phaseTimer -= dt;
      sim.tickCountdown();
      if (sim.phaseTimer <= 0) {
        AudioManager.whistle("short");
        sim.pendingRestart = null;
        sim.setPhase("live");
      }
      break;
    case "live":
      if (timed) {
        sim.clock = Math.max(0, sim.clock - dt);
        if (sim.clock <= 0) onTimeUp();
      }
      break;
    case "stoppage":
      sim.phaseTimer -= dt;
      if (sim.phaseTimer <= 0) sim.resumeFromStoppage();
      break;
    case "goal":
      sim.phaseTimer -= dt;
      if (sim.phaseTimer <= 0) onGoalEnd();
      break;
    case "ended":
      sim.phaseTimer -= dt;
      break;
  }
}

// ---------------------------------------------------------------------------- QUICK MATCH
class QuickMatchMode implements ModeController {
  aiEnabled = true;
  fieldAI = true;
  rulesEnforced = true;
  allowBallCall = false;
  magnus = 0.0009;
  private concede: TeamId = 1;
  private finished = false;
  private started = false;

  constructor(private sim: HandballSim) {}

  setupTeams() {
    const s = this.sim;
    const r = s.cfg.rules;
    s.addAI(0, r.teamSize - 1, r.goalkeepers);
    s.addAI(1, r.teamSize, r.goalkeepers);
    s.clock = r.matchDuration;
    getMatch().patch({ timed: true, clock: r.matchDuration });
  }

  start() {
    this.sim.setupThrowOff(0);
    this.sim.setPhase("countdown", this.sim.cfg.rules.throwOffDelay + 1);
  }

  update(dt: number) {
    const s = this.sim;
    if (!this.started) {
      this.started = true;
      this.start();
      return;
    }
    standardPhases(
      s,
      dt,
      () => {
        s.setupThrowOff(this.concede);
        s.setPhase("countdown", s.cfg.rules.throwOffDelay);
      },
      true,
      () => {
        AudioManager.whistle("final");
        s.setPhase("ended", 3);
        const [a, b] = s.score;
        getMatch().toast({ kind: "achievement", title: "Full time", subtitle: `${a} – ${b}` });
      },
    );
    if (s.phase === "ended" && s.phaseTimer <= 0 && !this.finished) {
      this.finished = true;
      const [a, b] = s.score;
      const won = a === b ? null : a > b;
      finish(s, a > b ? "Victory" : a < b ? "Defeat" : "Draw", undefined, won, s.cfg.rules.matchDuration);
    }
  }

  onGoal(team: TeamId, scorer: Athlete | null, flight: FlightInfo | null) {
    const s = this.sim;
    s.score[team]++;
    if (scorer) {
      scorer.stats.goals++;
      const lp = s.ball.lastPass;
      if (lp && lp.to === scorer && lp.from.team === team && s.time - lp.time < 8) lp.from.stats.assists++;
      if (scorer.isHuman) {
        s.goalStreak++;
        if (s.goalStreak === 2) getMatch().toast({ kind: "achievement", title: "Brace!", subtitle: "Two goals" });
        if (s.goalStreak === 3) getMatch().toast({ kind: "achievement", title: "Hat-trick!", subtitle: "Three goals" });
      }
    }
    goalCelebration(s, team, scorer, flight);
    this.concede = team === 0 ? 1 : 0;
    s.ball.flight = null;
    s.setPhase("goal", 2.8);
  }

  onSave(keeper: Athlete) {
    if (keeper.team !== this.sim.human.team) {
      AudioManager.play("impact", 0.3);
    } else getMatch().toast({ kind: "info", title: "Saved!", subtitle: keeper.name });
  }

  onFlightEnded() {}

  checkOutOfBounds() {
    if (this.sim.cfg.rules.outOfBounds === "lines") outOfBounds(this.sim);
  }
}

// ---------------------------------------------------------------------------- FREE PLAY
class FreePlayMode implements ModeController {
  aiEnabled = true;
  fieldAI = true;
  rulesEnforced = false;
  allowBallCall = true;
  magnus = 0.0009;
  private started = false;

  constructor(private sim: HandballSim) {}

  setupTeams() {
    this.sim.addAI(0, 1, false);
    this.sim.addAI(1, 0, true);
    getMatch().patch({ timed: false, modeInfo: { label: "Free Play", value: "Press E to call the ball" } });
  }

  update(dt: number) {
    const s = this.sim;
    if (!this.started) {
      this.started = true;
      for (const a of s.athletes) {
        const p = s.formationSpot(a, true, new THREE.Vector3());
        if (a.role === "keeper") p.set(s.ownGoal(a.team).x - 0.7 * s.ownGoal(a.team).dir, 0, 0);
        s.placeAthlete(a, p, yawTowards(p, new THREE.Vector3(10, 0, 0)));
      }
      s.placeAthlete(s.human, new THREE.Vector3(-2, 0, 0), -Math.PI / 2);
      s.giveBall(s.human, false);
      s.setPhase("live");
    }
    if (s.phase === "goal") {
      s.phaseTimer -= dt;
      if (s.phaseTimer <= 0) {
        s.giveBall(s.human);
        s.setPhase("live");
      }
    }
  }

  onGoal(team: TeamId, scorer: Athlete | null, flight: FlightInfo | null) {
    const s = this.sim;
    s.score[team]++;
    if (scorer) scorer.stats.goals++;
    goalCelebration(s, team, scorer, flight);
    s.setPhase("goal", 1.6);
  }

  onSave(keeper: Athlete) {
    getMatch().toast({ kind: "info", title: "Saved", subtitle: keeper.name });
  }

  onFlightEnded() {}
  checkOutOfBounds() {}
}

// ---------------------------------------------------------------------------- PENALTY SHOOTOUT
class ShootoutMode implements ModeController {
  aiEnabled = true;
  fieldAI = false;
  rulesEnforced = false;
  allowBallCall = false;
  magnus = 0.0007;
  private round = 0;
  private turn: "human" | "ai" = "human";
  private results: [Array<boolean | null>, Array<boolean | null>] = [[], []];
  private state: "setup" | "ready" | "shot" | "resolved" | "done" = "setup";
  private timer = 0;
  private shooter: Athlete | null = null;

  constructor(private sim: HandballSim) {}

  setupTeams() {
    this.sim.addAI(0, 0, true);
    this.sim.addAI(1, 1, true);
    this.shooter = this.sim.athletes.find((a) => a.team === 1 && a.role === "field") ?? null;
    this.publish();
  }

  private publish() {
    getMatch().patch({
      timed: false,
      modeInfo: {
        label: this.round < 5 ? `Round ${this.round + 1} / 5` : "Sudden death",
        value: this.turn === "human" ? "Your throw" : "Opponent throws",
        shootout: [this.results[0].slice(), this.results[1].slice()],
      },
    });
  }

  private setupTurn() {
    const s = this.sim;
    const g1 = s.goals[1];
    const g0 = s.goals[0];
    s.ball.flight = null;
    if (this.turn === "human") {
      const spot = new THREE.Vector3(g1.x - s.geo.penaltyDistance - 0.25, 0, 0);
      s.placeAthlete(s.human, spot, -Math.PI / 2);
      if (this.shooter) s.placeAthlete(this.shooter, new THREE.Vector3(0, 0, 6), Math.PI);
      s.giveBall(s.human, false);
    } else {
      const spot = new THREE.Vector3(g0.x + s.geo.penaltyDistance + 0.25, 0, 0);
      if (this.shooter) {
        s.placeAthlete(this.shooter, spot, Math.PI / 2);
        s.giveBall(this.shooter, false);
      }
      const watch = new THREE.Vector3(g0.x + s.geo.penaltyDistance + 3.5, 0, 3.2);
      s.placeAthlete(s.human, watch, yawTowards(watch, new THREE.Vector3(g0.x, 0, 0)));
    }
    for (const k of s.athletes) {
      if (k.role !== "keeper") continue;
      const g = s.ownGoal(k.team);
      s.placeAthlete(k, new THREE.Vector3(g.x - g.dir * 0.6, 0, 0), yawTowards(new THREE.Vector3(g.x, 0, 0), new THREE.Vector3(0, 0, 0)));
    }
    this.state = "ready";
    this.timer = this.turn === "human" ? 10 : 1.8;
    s.setPhase("live");
    playerRuntime.frozen = true;
    AudioManager.whistle("short");
    this.publish();
  }

  update(dt: number) {
    const s = this.sim;
    playerRuntime.frozen = true;
    if (this.state === "setup") {
      this.setupTurn();
      return;
    }
    if (this.state === "done") {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = "resolved";
        const [a, b] = s.score;
        finish(s, a > b ? "Shootout won" : "Shootout lost", [{ label: "Rounds", value: String(this.results[0].length) }], a > b);
      }
      return;
    }
    this.timer -= dt;
    if (this.state === "ready") {
      if (this.turn === "ai" && this.timer <= 0 && this.shooter && s.ball.holder === this.shooter) {
        aiShoot(s, this.shooter, true);
        this.state = "shot";
        this.timer = 2.5;
      } else if (this.turn === "human" && s.ball.holder !== s.human) {
        this.state = "shot";
        this.timer = 2.5;
      } else if (this.turn === "human" && this.timer <= 0) {
        getMatch().toast({ kind: "warning", title: "Time!", subtitle: "Throw within 10 seconds" });
        this.record(false);
      }
    } else if (this.state === "shot" && this.timer <= 0) {
      this.record(false);
    } else if (this.state === "resolved" && this.timer <= 0) {
      this.next();
    }
    if (s.phase === "goal") s.phaseTimer -= dt;
  }

  private record(goal: boolean) {
    if (this.state !== "shot" && this.state !== "ready") return;
    const team = this.turn === "human" ? 0 : 1;
    this.results[team].push(goal);
    if (!goal) {
      AudioManager.play("impact", 0.3);
      getMatch().toast({ kind: "info", title: this.turn === "human" ? "Missed" : "Stopped!", subtitle: this.turn === "human" ? "" : "Great save" });
    }
    this.state = "resolved";
    this.timer = 1.6;
    this.publish();
  }

  private next() {
    const s = this.sim;
    const [a, b] = [this.results[0].filter(Boolean).length, this.results[1].filter(Boolean).length];
    const n0 = this.results[0].length;
    const n1 = this.results[1].length;
    if (this.turn === "human") {
      this.turn = "ai";
    } else {
      this.turn = "human";
      this.round++;
    }
    // Decided?
    const remaining0 = Math.max(0, 5 - n0);
    const remaining1 = Math.max(0, 5 - n1);
    let decided = false;
    if (n0 <= 5 && n1 <= 5 && (a > b + remaining1 || b > a + remaining0)) decided = true;
    if (n0 >= 5 && n0 === n1 && a !== b) decided = true;
    if (decided) {
      AudioManager.whistle("final");
      if (a > b) AudioManager.applause(1);
      s.ball.holder = null;
      this.state = "done";
      this.timer = 2.2;
      return;
    }
    this.setupTurn();
  }

  onGoal(team: TeamId, scorer: Athlete | null, flight: FlightInfo | null) {
    const s = this.sim;
    s.score[team]++;
    if (scorer?.isHuman) scorer.stats.goals++;
    goalCelebration(s, team, scorer, flight);
    s.setPhase("goal", 1.5);
    this.record(true);
  }

  onSave(keeper: Athlete) {
    if (keeper.team === 0) getMatch().toast({ kind: "streak", title: "Saved!", subtitle: keeper.name });
    this.record(false);
  }

  onFlightEnded() {}
  checkOutOfBounds() {}
}

// ---------------------------------------------------------------------------- TRAINING
export interface TrainingState {
  targets: THREE.Vector3[];
  lit: number;
  points: number;
  streak: number;
  hits: number;
  timeLeft: number;
  flash: number; // seconds of hit flash remaining
}

class TrainingMode implements ModeController {
  aiEnabled = false;
  fieldAI = false;
  rulesEnforced = false;
  allowBallCall = true;
  magnus = 0.0009;
  readonly state: TrainingState;
  private returnTimer = -1;
  private started = false;
  private ended = false;

  constructor(private sim: HandballSim) {
    const g = sim.goals[1];
    const gw = sim.geo.goalWidth / 2;
    const gh = sim.cfg.rules.goal.height;
    const x = g.x + 0.02;
    this.state = {
      targets: [
        new THREE.Vector3(x, gh - 0.34, -gw + 0.34),
        new THREE.Vector3(x, gh - 0.34, gw - 0.34),
        new THREE.Vector3(x, 0.34, -gw + 0.34),
        new THREE.Vector3(x, 0.34, gw - 0.34),
        new THREE.Vector3(x, gh - 0.34, 0),
      ],
      lit: 0,
      points: 0,
      streak: 0,
      hits: 0,
      timeLeft: 60,
      flash: 0,
    };
    (sim as unknown as { training?: TrainingState }).training = this.state;
  }

  setupTeams() {
    getMatch().patch({ timed: true, clock: 60 });
    this.publish();
  }

  private publish() {
    getMatch().patch({
      modeInfo: { label: "Target practice", value: `${this.state.points} pts${this.state.streak > 1 ? ` · ×${Math.min(4, this.state.streak)}` : ""}` },
    });
  }

  private nextTarget() {
    let n = this.state.lit;
    while (n === this.state.lit) n = Math.floor(Math.random() * this.state.targets.length);
    this.state.lit = n;
  }

  update(dt: number) {
    const s = this.sim;
    const st = this.state;
    if (!this.started) {
      this.started = true;
      const spot = new THREE.Vector3(s.goals[1].x - s.geo.freeThrowRadius - 0.5, 0, 0);
      s.placeAthlete(s.human, spot, -Math.PI / 2);
      s.giveBall(s.human, false);
      this.nextTarget();
      s.setPhase("countdown", 3);
      return;
    }
    st.flash = Math.max(0, st.flash - dt);
    if (s.phase === "countdown") {
      s.phaseTimer -= dt;
      s.tickCountdown();
      if (s.phaseTimer <= 0) {
        AudioManager.whistle("short");
        s.setPhase("live");
      }
      return;
    }
    if (s.phase === "goal") {
      s.phaseTimer -= dt;
      if (s.phaseTimer <= 0) s.setPhase("live");
    }
    if (s.phase === "ended") {
      s.phaseTimer -= dt;
      if (s.phaseTimer <= 0 && !this.ended) {
        this.ended = true;
        finish(
          s,
          `${st.points} points`,
          [
            { label: "Targets hit", value: String(st.hits) },
            { label: "Points", value: String(st.points) },
          ],
          null,
          60,
        );
      }
      return;
    }
    st.timeLeft = Math.max(0, st.timeLeft - dt);
    s.clock = st.timeLeft;
    if (st.timeLeft <= 0) {
      AudioManager.whistle("final");
      s.setPhase("ended", 2);
      getMatch().toast({ kind: "achievement", title: "Time!", subtitle: `${st.points} points` });
      return;
    }
    // Return the ball after each attempt.
    if (s.ball.holder === null) {
      if (this.returnTimer < 0) this.returnTimer = 2.4;
      this.returnTimer -= dt;
      const settled = s.ball.vel.length() < 1.5 || Math.abs(s.ball.pos.x) > s.geo.length / 2;
      if (this.returnTimer <= 0 || (settled && this.returnTimer < 1.6)) {
        this.returnTimer = -1;
        if (s.ball.flight) this.miss();
        s.giveBall(s.human);
      }
    } else this.returnTimer = -1;
  }

  private miss() {
    this.state.streak = 0;
    this.publish();
  }

  onGoal(_team: TeamId, _scorer: Athlete | null, flight: FlightInfo | null) {
    const s = this.sim;
    const st = this.state;
    const p = s.ball.pos;
    const t = st.targets[st.lit];
    const legal = !flight || s.goalAreaDistance(flight.origin, s.goals[1]) > 0;
    if (!legal) {
      getMatch().toast({ kind: "warning", title: "Goal area", subtitle: "Shoot from outside the line" });
      st.streak = 0;
    } else if (Math.hypot(p.z - t.z, p.y - t.y) < 0.36) {
      st.streak++;
      st.hits++;
      const mult = Math.min(4, st.streak);
      st.points += 100 * mult;
      st.flash = 0.6;
      s.human.stats.goals++;
      getMatch().toast({ kind: "streak", title: `Target! +${100 * mult}`, subtitle: st.streak > 1 ? `Streak ×${mult}` : undefined });
      AudioManager.play("chime", 1, undefined, st.streak + 2);
      AudioManager.play("impact", 0.5);
      CameraEffects.impulse(0.15);
      s.emit({ type: "target", index: st.lit, hit: true });
      this.nextTarget();
    } else {
      st.points += 10;
      st.streak = 0;
      getMatch().toast({ kind: "info", title: "+10", subtitle: "Goal — missed the target" });
      AudioManager.play("net", 0.6, p);
    }
    s.ball.flight = null;
    s.setPhase("goal", 0.2);
    this.publish();
  }

  onSave() {}
  onFlightEnded(f: FlightInfo) {
    if (f.kind === "shot") this.miss();
  }
  checkOutOfBounds() {}
}
