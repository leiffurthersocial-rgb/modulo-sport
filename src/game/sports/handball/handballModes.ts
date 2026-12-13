import * as THREE from "three";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { CameraEffects } from "@/game/core/CameraEffects";
import { InputManager } from "@/game/core/InputManager";
import { playerRuntime } from "@/game/player/playerRuntime";
import { getApp } from "@/stores/appStore";
import { getSettings } from "@/stores/settingsStore";
import { getMatch, type MatchResult } from "@/stores/matchStore";
import type { HandballSim } from "./HandballSim";
import type { Athlete, FlightInfo, TeamId } from "./handballTypes";
import { aiShoot } from "./handballAI";
import { AbilityFx } from "@/game/effects/abilityFx";
import { rand, yawTowards } from "./handballMath";

export type HandballModeId = "quick-match" | "free-play" | "training" | "shootout";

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
    case "training":
      return new TrainingMode(sim);
    case "shootout":
      return new ShootoutMode(sim);
    default:
      return new QuickMatchMode(sim);
  }
}

// ---------------------------------------------------------------------------- shared helpers
function goalCelebration(sim: HandballSim, team: TeamId, scorer: Athlete | null, flight: FlightInfo | null) {
  sim.abilities.reward(scorer, 0.3);
  const m = getMatch();
  const humanTeam = sim.human.team;
  const g = sim.targetGoal(team);
  let tag = "";
  let spectacular = false;
  if (flight && scorer) {
    const dist = Math.hypot(flight.origin.x - g.x, flight.origin.z);
    const b = sim.ball.pos;
    const topCorner = b.y > sim.cfg.rules.goal.height - 0.4 && Math.abs(b.z) > sim.geo.goalWidth / 2 - 0.4;
    const SPECIAL_TAGS: Record<string, string> = {
      rocket: "Rocket Arm",
      curve: "Banana Curve",
      skyhook: "Sky Hook",
      hot: "Hot Hand",
      focus: "Focus",
    };
    if (flight.special && SPECIAL_TAGS[flight.special]) {
      tag = SPECIAL_TAGS[flight.special];
      spectacular = true;
    } else if (topCorner) tag = "Top corner";
    else if (flight.speed > 18.5) tag = "Rocket";
    else if (dist > 9.5) tag = "From distance";
    else if (scorer.isHuman && !playerRuntime.grounded) tag = "Jump shot";
    spectacular = spectacular || topCorner || flight.speed > 18.5 || dist > 9.5;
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

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Best player on either team, by goals, assists, saves and steals. */
function playerOfTheMatch(sim: HandballSim): MatchResult["mvp"] {
  let best: (typeof sim.athletes)[number] | null = null;
  let bestScore = 0;
  const score = (a: (typeof sim.athletes)[number]) => {
    const s = a.stats;
    return s.goals * 3 + s.assists * 2 + s.saves * 1.1 + s.steals * 1.2 + s.shotsOnTarget * 0.3 - s.turnovers * 0.5 + (a.isHuman ? 0.01 : 0);
  };
  for (const a of sim.athletes) {
    const v = score(a);
    if (v > bestScore) {
      bestScore = v;
      best = a;
    }
  }
  if (!best) return undefined;
  const s = best.stats;
  const parts: string[] = [];
  if (s.goals) parts.push(plural(s.goals, "goal"));
  if (s.assists) parts.push(plural(s.assists, "assist"));
  if (s.saves) parts.push(plural(s.saves, "save"));
  if (s.steals) parts.push(plural(s.steals, "steal"));
  return {
    name: best.name,
    color: best.team === 0 ? "#c6ff3d" : "#ff7a2f",
    line: parts.slice(0, 3).join(" · ") || "Solid all round",
    isHuman: best.isHuman,
  };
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
    mvp: sim.cfg.modeId === "quick-match" ? playerOfTheMatch(sim) : undefined,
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
  if (!overEnd) return; // side walls are in play
  // Inside the goal (handled by goal detection) — ignore.
  if (overEnd && Math.abs(b.pos.z) < sim.geo.goalWidth / 2 && b.pos.y < sim.cfg.rules.goal.height) return;
  const last = b.lastTouch;
  const lastTeam: TeamId = last ? last.team : 0;
  const other: TeamId = lastTeam === 0 ? 1 : 0;
  const at = b.pos.clone();
  at.x = Math.max(-hx + 0.5, Math.min(hx - 0.5, at.x));
  at.z = Math.max(-hz + 0.5, Math.min(hz - 0.5, at.z));
  AudioManager.whistle("short");
  {
    const endGoal = b.pos.x < 0 ? sim.goals[0] : sim.goals[1];
    const defending = endGoal.team;
    if (last && last.team === defending && last.role === "field") {
      getMatch().toast({ kind: "info", title: "Out", subtitle: `Throw-in ${sim.teamName(other)}` });
      sim.startStoppage(other, "throw-in", at);
    } else {
      getMatch().toast({ kind: "info", title: "Goal throw", subtitle: sim.teamName(defending) });
      sim.startStoppage(defending, "keeper", at);
    }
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
  private goldenIn = rand(45, 75);
  private lastScorer: Athlete | null = null;
  private scorerRun = 0;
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
    // Golden Ball: every minute or so of live play, the next goal counts double.
    if (getSettings().arcadeTwists && s.phase === "live" && !s.goldenBall) {
      this.goldenIn -= dt;
      if (this.goldenIn <= 0) {
        s.goldenBall = true;
        getMatch().toast({ kind: "streak", title: "GOLDEN BALL", subtitle: "The next goal counts double" });
        AudioManager.play("chime", 1, undefined, 6);
        AbilityFx.burst(s.ball.pos, "#ffd23f", 1.2, true);
      }
    }
    // On Fire: every shot is a hot shot until it runs out or the other team scores.
    for (const a of s.athletes) {
      if (a.onFire <= 0) continue;
      if (s.phase === "live") a.onFire = Math.max(0, a.onFire - dt);
      a.hotHand = Math.max(a.hotHand, 0.5);
      if (a.onFire === 0 && a.isHuman) getMatch().toast({ kind: "info", title: "Cooled down" });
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
    if (s.goldenBall) {
      s.score[team]++;
      s.goldenBall = false;
      this.goldenIn = rand(55, 90);
      getMatch().toast({ kind: team === s.human.team ? "streak" : "warning", title: "Double goal!", subtitle: "Golden Ball" });
    }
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
    // Arcade streak: the same player scoring twice in a row catches fire.
    const other = team === 0 ? 1 : 0;
    for (const a of s.athletes) if (a.team === other) a.onFire = 0; // conceding puts the fire out
    if (!getSettings().arcadeTwists) {
      this.lastScorer = null;
      this.scorerRun = 0;
    } else if (scorer && scorer === this.lastScorer) {
      this.scorerRun++;
      if (this.scorerRun === 2 && scorer.role === "field") {
        scorer.onFire = 25;
        const human = scorer.team === s.human.team;
        getMatch().toast({
          kind: human ? "streak" : "warning",
          title: scorer.isHuman ? "YOU'RE ON FIRE!" : `${scorer.name} is on fire!`,
          subtitle: scorer.isHuman ? "Every shot is a hot shot for 25 s" : human ? "Feed the hot hand" : "Shut them down",
        });
        AbilityFx.burst(scorer.pos, "#ff8a1f", 1.4, true);
        AudioManager.applause(0.8);
      }
    } else {
      this.lastScorer = scorer;
      this.scorerRun = scorer ? 1 : 0;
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
    if (this.sim.cfg.rules.outOfBounds === "goal-line") outOfBounds(this.sim);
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

// ---------------------------------------------------------------------------- SHOOTOUT (arcade)
const SHOOTOUT_BEST_KEY = "modulo-sport.shootout.best";

/**
 * Arcade survival duel against the keeper. Easy to start (just shoot), with
 * hidden depth: corners and ability shots score more, the spot moves after
 * every goal, the keeper sharpens and the shot clock shrinks. Three lives;
 * chase your best score.
 */
class ShootoutMode implements ModeController {
  aiEnabled = true;
  fieldAI = false;
  rulesEnforced = false;
  allowBallCall = true;
  magnus = 0.0009;
  private lives = 3;
  private points = 0;
  private streak = 0;
  private bestStreak = 0;
  private goals = 0;
  private shotClock = 7;
  private attemptOpen = false;
  private returnTimer = -1;
  private started = false;
  private ended = false;
  private best = 0;

  constructor(private sim: HandballSim) {
    try {
      this.best = Number(localStorage.getItem(SHOOTOUT_BEST_KEY) ?? 0) || 0;
    } catch {
      this.best = 0;
    }
  }

  setupTeams() {
    this.sim.addAI(1, 0, true);
    getMatch().patch({ timed: false });
    this.tuneKeeper();
    this.publish();
  }

  private get level() {
    return this.goals;
  }

  /** The keeper gets sharper with every goal you score. */
  private tuneKeeper() {
    const lv = this.level;
    const base = this.sim.skill;
    (this.sim as unknown as { skill: typeof base }).skill = {
      ...base,
      keeperSave: Math.min(0.86, 0.42 + lv * 0.035),
      keeperReaction: Math.max(0.12, 0.3 - lv * 0.012),
      keeperReach: Math.min(1.35, 0.98 + lv * 0.03),
    };
  }

  private clockFor() {
    return Math.max(4, 7 - this.level * 0.2);
  }

  private publish() {
    const hearts = "♥".repeat(this.lives) + "♡".repeat(Math.max(0, 3 - this.lives));
    const mult = Math.min(5, Math.max(1, this.streak));
    getMatch().patch({
      modeInfo: {
        label: `Shootout ${hearts}`,
        value: `${this.points} pts${mult > 1 ? ` · ×${mult}` : ""} · ${Math.max(0, this.shotClock).toFixed(1)}s${this.best ? ` · best ${this.best}` : ""}`,
      },
    });
  }

  /** New random spot on an arc outside the free-throw line; wider angles later. */
  private newSpot() {
    const s = this.sim;
    const g = s.goals[1];
    const maxAngle = Math.min(1.05, 0.35 + this.level * 0.07);
    const a = rand(-maxAngle, maxAngle);
    const d = s.geo.freeThrowRadius + rand(-0.2, 1.4);
    const z = THREE.MathUtils.clamp(Math.sin(a) * d, -s.geo.width / 2 + 0.6, s.geo.width / 2 - 0.6);
    const p = new THREE.Vector3(g.x - g.dir * Math.cos(a) * d, 0, z);
    s.placeAthlete(s.human, p, yawTowards(p, new THREE.Vector3(g.x, 0, 0)));
    s.giveBall(s.human, false);
    this.shotClock = this.clockFor();
    this.attemptOpen = true;
    this.returnTimer = -1;
  }

  update(dt: number) {
    const s = this.sim;
    if (!this.started) {
      this.started = true;
      this.newSpot();
      s.setPhase("countdown", 3);
      return;
    }
    if (s.phase === "countdown") {
      s.phaseTimer -= dt;
      s.tickCountdown();
      if (s.phaseTimer <= 0) {
        AudioManager.whistle("short");
        s.setPhase("live");
      }
      return;
    }
    if (s.phase === "ended") {
      s.phaseTimer -= dt;
      if (s.phaseTimer <= 0 && !this.ended) {
        this.ended = true;
        const record = this.points > this.best;
        if (record) {
          try {
            localStorage.setItem(SHOOTOUT_BEST_KEY, String(this.points));
          } catch {
            /* private mode */
          }
        }
        finish(
          s,
          record ? `New best · ${this.points} points` : `${this.points} points`,
          [
            { label: "Goals", value: String(this.goals) },
            { label: "Best streak", value: String(this.bestStreak) },
            { label: "Personal best", value: String(Math.max(this.best, this.points)) },
          ],
          null,
        );
      }
      return;
    }
    if (s.phase === "goal") {
      s.phaseTimer -= dt;
      if (s.phaseTimer <= 0) {
        this.newSpot();
        s.setPhase("live");
      }
      this.publish();
      return;
    }
    // Live: shot clock runs while you hold the ball.
    if (this.attemptOpen && s.ball.holder === s.human) {
      this.shotClock -= dt;
      if (this.shotClock <= 0) {
        this.loseLife("Too slow!", "Shot clock expired");
        return;
      }
    }
    // Ball loose without a resolved attempt (wide, blocked, dropped): count it as a miss.
    if (s.ball.holder !== s.human) {
      if (this.returnTimer < 0) this.returnTimer = 2.6;
      this.returnTimer -= dt;
      const settled = s.ball.vel.length() < 1.5 || Math.abs(s.ball.pos.x) > s.geo.length / 2;
      if (this.returnTimer <= 0 || (settled && this.returnTimer < 1.8)) {
        if (this.attemptOpen) this.loseLife("Missed", "Hit the target, not the wall");
        else if (s.phase === "live") this.newSpot();
      }
    }
    this.publish();
  }

  private loseLife(title: string, subtitle: string) {
    const s = this.sim;
    if (!this.attemptOpen) return;
    this.attemptOpen = false;
    this.lives--;
    this.streak = 0;
    AudioManager.play("post", 0.5);
    CameraEffects.impulse(0.1);
    if (this.lives <= 0) {
      getMatch().toast({ kind: "achievement", title: "Game over", subtitle: `${this.points} points · ${this.goals} goals` });
      AudioManager.whistle("final");
      s.setPhase("ended", 2.2);
    } else {
      getMatch().toast({ kind: "warning", title, subtitle: `${subtitle} · ${this.lives} ${this.lives === 1 ? "life" : "lives"} left` });
      s.setPhase("goal", 1.1);
    }
    this.publish();
  }

  onGoal(team: TeamId, _scorer: Athlete | null, flight: FlightInfo | null) {
    const s = this.sim;
    if (!this.attemptOpen || team !== s.human.team) return;
    const g = s.goals[1];
    const legal = !flight || s.goalAreaDistance(flight.origin, g) > 0;
    if (!legal) {
      this.loseLife("Goal area!", "Shoot from outside the line");
      return;
    }
    this.attemptOpen = false;
    this.goals++;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    s.score[team]++;
    s.human.stats.goals++;
    const p = s.ball.pos;
    const gw = s.geo.goalWidth / 2;
    const gh = s.cfg.rules.goal.height;
    const corner = Math.abs(p.z) > gw - 0.45 && (p.y > gh - 0.55 || p.y < 0.45);
    const special = !!flight?.special;
    const mult = Math.min(5, this.streak);
    let pts = 100 * mult;
    const tags: string[] = [];
    if (corner) {
      pts = Math.round(pts * 1.5);
      tags.push("Top corner");
    }
    if (special) {
      pts = Math.round(pts * 1.3);
      tags.push("Ability shot");
    }
    // Quick release bonus: reward decisive shots.
    if (this.shotClock > this.clockFor() - 2) {
      pts += 50;
      tags.push("Quick release");
    }
    this.points += pts;
    // Every 5 goals: bonus life (max 3).
    if (this.goals % 5 === 0 && this.lives < 3) {
      this.lives++;
      tags.push("+1 life");
    }
    getMatch().toast({ kind: "goal", title: `+${pts}`, subtitle: [mult > 1 ? `Streak ×${mult}` : "Goal!", ...tags].join(" · ") });
    AudioManager.whistle("short");
    AudioManager.applause(Math.min(1, 0.5 + this.streak * 0.1));
    AudioManager.play("chime", 1, undefined, Math.min(8, this.streak + 2));
    CameraEffects.impulse(corner ? 0.26 : 0.18);
    this.tuneKeeper();
    s.ball.flight = null;
    s.setPhase("goal", 1.3);
    this.publish();
  }

  onSave(keeper: Athlete) {
    this.loseLife("Saved!", `${keeper.name} reads it`);
  }

  onFlightEnded(f: FlightInfo) {
    // A shot that ended without a goal or save (post, wide) is a miss.
    if (f.kind === "shot" && this.attemptOpen && this.sim.phase === "live") {
      // Give the ball a moment to roll in off the post before ruling it out.
      this.returnTimer = Math.min(this.returnTimer < 0 ? 1.2 : this.returnTimer, 1.2);
    }
  }

  checkOutOfBounds() {}
}
