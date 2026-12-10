import * as THREE from "three";
import { errorScale } from "@/game/characters/CharacterRegistry";
import { CameraEffects } from "@/game/core/CameraEffects";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { getMatch } from "@/stores/matchStore";
import type { HandballSim } from "./HandballSim";
import type { Athlete, GoalPlacement } from "./handballTypes";
import { angleDiff, ballisticVelocity, clamp, crossingAtPlane, rand, yawTowards } from "./handballMath";

/**
 * Simple, readable state-based AI. Each field player is in one of:
 *   attack (has ball) · support (teammate has ball) · defend/press
 *   (opponent has ball) · chase/receive (loose ball / incoming pass)
 * Decisions are re-evaluated at difficulty-dependent intervals with a random
 * jitter and per-player personality, so players don't move in lockstep and
 * make human-like mistakes (aim/pass error, failed catches, late reactions).
 */

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();

/** Test hook: a team listed here plays with the old, simpler AI (balancing sims only). */
export const aiTuning = { legacyTeam: -1 };

/** How much game sense the AI uses (reading passes, finding space, shot choice): 0…1. */
function iq(sim: HandballSim, a: Athlete) {
  if (a.team === aiTuning.legacyTeam) return 0;
  return sim.cfg.difficulty === "hard" ? 1 : sim.cfg.difficulty === "easy" ? 0.5 : 0.9;
}

/** Ground position of a free ball `t` seconds ahead (straight-line read, slowed by bounces). */
function ballAt(sim: HandballSim, t: number, out: THREE.Vector3) {
  const b = sim.ball;
  const slow = b.pos.y < 0.3 ? 0.55 : 1;
  return out.set(b.pos.x + b.vel.x * t * slow, 0, b.pos.z + b.vel.z * t * slow);
}

/** Earliest point on the free ball's path this player can get to first, or null. */
function interceptPoint(sim: HandballSim, a: Athlete, out: THREE.Vector3, maxT = 2, catchable = false) {
  const b = sim.ball;
  const speed = 6.3 * sim.skill.speedFactor * a.factors.speed;
  for (let t = 0.1; t <= maxT; t += 0.1) {
    ballAt(sim, t, out);
    if (catchable) {
      const y = b.pos.y + b.vel.y * t - 4.9 * t * t;
      if (y > 2.2 || y < 0.1) continue;
    }
    const d = Math.hypot(out.x - a.pos.x, out.z - a.pos.z);
    if (d <= speed * t * 0.85 + 0.5) return t;
  }
  return null;
}

/** Opening angle of the goal from a point (radians): small from tight wing angles. */
function shotAngle(sim: HandballSim, g: GoalPlacement, x: number, z: number) {
  const gw = sim.geo.goalWidth / 2;
  const dx = Math.abs(g.x - x);
  return Math.abs(Math.atan2(gw - z, dx) - Math.atan2(-gw - z, dx));
}

export function updateAI(sim: HandballSim, dt: number) {
  const live = sim.phase === "live";
  for (const a of sim.athletes) {
    if (a.isHuman) continue;
    if (a.role === "keeper") keeperAI(sim, a, dt, live);
    else if (live && sim.mode.fieldAI) fieldAI(sim, a, dt);
    else idleAI(sim, a);
    move(sim, a, dt);
  }
}

// ---------------------------------------------------------------------------- field players
function fieldAI(sim: HandballSim, a: Athlete, dt: number) {
  const ball = sim.ball;
  const holder = ball.holder;
  a.ai.decisionTimer -= dt;
  a.ai.stealCooldown = Math.max(0, a.ai.stealCooldown - dt);
  const decide = a.ai.decisionTimer <= 0;
  if (decide) a.ai.decisionTimer = sim.skill.decisionInterval * rand(0.7, 1.35);

  if (holder === a) return attackWithBall(sim, a, dt, decide);

  const flight = ball.flight;
  if (!holder) {
    if (flight && flight.receiver === a && flight.kind === "pass") {
      a.ai.state = "receive";
      // Step towards the predicted ball path at chest height.
      _a.copy(ball.pos).addScaledVector(ball.vel, 0.15);
      a.ai.target.set(_a.x, 0, _a.z);
      return;
    }
    const smart = iq(sim, a);
    // Read an opponent's pass: the best-placed defender jumps the lane.
    if (smart > 0 && flight && flight.kind === "pass" && flight.thrower && flight.thrower.team !== a.team && passReader(sim, a) === a) {
      const t = interceptPoint(sim, a, _p, 1.4, true);
      if (t !== null && Math.random() < 0.35 + smart * 0.6) {
        a.ai.state = "chase";
        a.ai.target.copy(_p);
        return;
      }
    }
    // Closest field player per team chases the loose ball.
    const mates = sim.athletes.filter((o) => o.team === a.team && o.role === "field");
    let closest = mates[0];
    for (const m of mates) if (m.pos.distanceToSquared(ball.pos) < closest.pos.distanceToSquared(ball.pos)) closest = m;
    if (closest === a || (a.ai.personality.aggression > 0.85 && a.pos.distanceTo(ball.pos) < 5)) {
      a.ai.state = "chase";
      // Run to where the ball will be, not where it is.
      if (smart > 0 && interceptPoint(sim, a, _p) !== null) a.ai.target.copy(_p);
      else a.ai.target.set(ball.pos.x + ball.vel.x * 0.3, 0, ball.pos.z + ball.vel.z * 0.3);
      return;
    }
    // Second-closest covers the space behind the chaser instead of standing still.
    if (smart > 0 && !flight?.receiver && mates.length > 2) {
      const sorted = [...mates].sort((p, q) => p.pos.distanceToSquared(ball.pos) - q.pos.distanceToSquared(ball.pos));
      if (sorted[1] === a) {
        a.ai.state = "chase";
        const og = sim.ownGoal(a.team);
        ballAt(sim, 0.6, _p);
        a.ai.target.copy(_p).lerp(_b.set(og.x, 0, 0), 0.3);
        keepOutOfGoalArea(sim, a.ai.target, 0.35);
        return;
      }
    }
    a.ai.state = "idle";
    sim.formationSpot(a, ball.lastTouch?.team === a.team, a.ai.target);
    return;
  }

  if (holder.team === a.team) {
    a.ai.state = "support";
    supportSpot(sim, a, holder, a.ai.target);
    const smart = iq(sim, a);
    if (smart > 0) {
      if (a.ai.cutUntil > sim.time) cutToGoal(sim, a, a.ai.target);
      else findSpace(sim, a, holder, a.ai.target, smart);
    }
    return;
  }

  // Defending
  const attacker = markAssignment(sim, a);
  const og = sim.ownGoal(a.team);
  if (attacker === holder) {
    a.ai.state = "press";
    _a.set(og.x, 0, 0).sub(holder.pos).setY(0).normalize();
    a.ai.target.copy(holder.pos).addScaledVector(_a, 0.85).setY(0);
    const d = Math.hypot(holder.pos.x - a.pos.x, holder.pos.z - a.pos.z);
    if (d < 1.2 && a.ai.stealCooldown === 0) {
      a.ai.stealCooldown = rand(1.0, 1.8) / (0.5 + a.ai.personality.aggression);
      let p = sim.skill.stealChance * a.factors.agility * sim.abilities.stealFactor(a);
      if (holder.isHuman) p *= holder.dribbling ? 0.65 : 0.8;
      if (sim.abilities.stealImmune(holder)) p = 0;
      if (holder.role === "keeper") p = 0;
      if (Math.random() < p) {
        holder.stats.turnovers++;
        a.stats.steals++;
        sim.abilities.reward(a, 0.2);
        if (holder.isHuman) {
          sim.passStreak = 0;
          getMatch().toast({ kind: "warning", title: "Ball stolen", subtitle: a.name });
          CameraEffects.impulse(0.18);
        }
        sim.giveBall(a);
      }
    }
  } else if (attacker) {
    a.ai.state = "defend";
    _a.set(og.x, 0, 0).sub(attacker.pos).setY(0);
    const toGoal = _a.length();
    _a.normalize();
    const gap = Math.min(toGoal * 0.5, 1.4 + a.ai.personality.laziness * 1.5);
    a.ai.target.copy(attacker.pos).addScaledVector(_a, gap).setY(0);
    // Shade towards the ball a little (help defence).
    a.ai.target.lerp(_b.copy(holder.pos).setY(0), 0.15);
    // Smarter defenders sit in the passing lane between the ball and their man.
    const smart = iq(sim, a);
    if (smart > 0) {
      _b.copy(holder.pos).lerp(attacker.pos, 0.72).setY(0);
      a.ai.target.lerp(_b, 0.25 + smart * 0.2);
      // Near our goal: collapse toward the 6 m line (zone shape).
      const near = Math.abs(holder.pos.x - og.x) < sim.geo.goalAreaRadius + 5;
      if (near) a.ai.target.lerp(_c.set(og.x - og.dir * (sim.geo.goalAreaRadius + 1.2), 0, attacker.pos.z * 0.8), 0.3 * smart);
    }
  } else {
    a.ai.state = "defend";
    sim.formationSpot(a, false, a.ai.target);
  }
  keepOutOfGoalArea(sim, a.ai.target, 0.35);
}

function attackWithBall(sim: HandballSim, a: Athlete, dt: number, decide: boolean) {
  a.ai.state = "attack";
  a.holdTime += dt;
  const g = sim.targetGoal(a.team);
  const distGoal = Math.hypot(g.x - a.pos.x, a.pos.z);
  const hot = a.hotHand > 0;
  const range = (sim.cfg.difficulty === "hard" ? 10.5 : sim.cfg.difficulty === "easy" ? 8.5 : 9.5) + (hot ? 2 : 0);

  const humanMate = sim.human.team === a.team && sim.human.role !== "keeper" ? sim.human : null;
  // A human teammate asked for the ball: react quickly, not on the next decision tick.
  if (humanMate && sim.callForPassUntil > sim.time && a.holdTime > 0.2 && laneOpen(sim, a, humanMate, 0.55)) {
    sim.callForPassUntil = 0;
    sim.passTo(a, humanMate, sim.skill.passError * 0.5 * errorScale(a.factors.passing));
    return;
  }
  // Under pressure: decide now instead of waiting for the next tick, and
  // get rid of the ball sooner (a tight defender is about to strip it).
  const presser = nearestOpponent(sim, a);
  const pressed = !!presser && presser.role !== "keeper" && presser.pos.distanceTo(a.pos) < 1.8;
  if (pressed && a.holdTime > 0.3 && !a.ai.pressReacted) {
    a.ai.pressReacted = true;
    decide = true;
  }
  if (hot && a.holdTime > 0.35 && !a.ai.pressReacted) {
    // Hot Hand: look for the shot right away.
    a.ai.pressReacted = true;
    decide = true;
  }
  if (decide || a.holdTime > 3.2) {
    const feedHuman = humanMate ? humanAppeal(sim, a, humanMate) : 0;
    if (distGoal < range + (pressed ? 1.5 : 0) && a.holdTime > 0.35) {
      let p = 0.3 + ((range - distGoal) / range) * 0.6 + a.holdTime * 0.08 + (pressed ? 0.25 : 0) + (hot ? 0.45 : 0);
      if (shotBlocked(sim, a, g)) p *= 0.45;
      // Tight angle from the wing: work it back out instead of forcing the shot.
      const smart = iq(sim, a);
      if (smart > 0) {
        p *= THREE.MathUtils.lerp(1, clamp(shotAngle(sim, g, a.pos.x, a.pos.z) / 0.3, 0.45, 1), smart);
        // Wide open with a decent look: take the shot.
        if (nearestOpponentDistance(sim, a) > 3 && distGoal < range + 1.5 && !shotBlocked(sim, a, g)) p += 0.3 * smart;
      }
      // Share the ball: an open human teammate makes AI mates shoot less.
      p *= 1 - Math.min(0.6, feedHuman * 0.35);
      if ((a.holdTime > 3.2 && distGoal < range + 2.5) || Math.random() < p) {
        aiShoot(sim, a, false);
        return;
      }
    }
    // Feed the human early when they're open and have been waiting.
    if (humanMate && feedHuman > 0.9 && a.holdTime > 0.45 && Math.random() < Math.min(0.85, feedHuman * 0.5)) {
      sim.passTo(a, humanMate, sim.skill.passError * 0.7 * errorScale(a.factors.passing));
      return;
    }
    // Fast break: a teammate behind the defence gets the ball straight away.
    const runner = iq(sim, a) > 0 ? breakawayMate(sim, a) : null;
    if (runner && a.holdTime > 0.15) {
      sim.passTo(a, runner, sim.skill.passError * 0.8 * errorScale(a.factors.passing));
      runner.ai.state = "receive";
      return;
    }
    if (a.holdTime > (pressed ? 0.35 : rand(0.8, 2.2)) || a.holdTime > 3.2) {
      const mate = bestPassTarget(sim, a);
      if (mate) {
        sim.passTo(a, mate, (mate.isHuman ? sim.skill.passError * 0.7 : sim.skill.passError) * errorScale(a.factors.passing));
        mate.ai.state = "receive";
        // Give-and-go: after passing, cut toward goal for the return ball.
        const smart = iq(sim, a);
        if (smart > 0 && Math.random() < 0.3 + smart * 0.4) a.ai.cutUntil = sim.time + 1.6;
        return;
      }
      // Out of options: shoot only from a sensible range, otherwise keep driving.
      if (a.holdTime > 3.2 && distGoal < range + 2.5) {
        aiShoot(sim, a, false);
        return;
      }
    }
  }
  // Drive towards the goal, around the nearest defender.
  const dir = sim.attackDir(a.team);
  const r = sim.geo.goalAreaRadius + 1.0 + a.ai.personality.depth * 0.6;
  let laneZ = clamp(a.pos.z * 0.7 + Math.sin(sim.time * 0.6 + a.ai.personality.phase) * 1.5, -sim.geo.width / 2 + 1, sim.geo.width / 2 - 1);
  const smart = iq(sim, a);
  if (smart > 0) {
    if (decide || a.ai.laneZ === null) a.ai.laneZ = openLane(sim, a, g, dir);
    laneZ = THREE.MathUtils.lerp(laneZ, a.ai.laneZ ?? laneZ, smart);
  }
  a.ai.target.set(g.x - dir * r, 0, laneZ);
  const def = nearestOpponent(sim, a);
  if (def) {
    const d = def.pos.distanceTo(a.pos);
    if (d < 2.2) {
      const side = Math.sign(a.pos.z - def.pos.z) || 1;
      a.ai.target.z += side * 2.2;
    }
  }
  keepOutOfGoalArea(sim, a.ai.target, 0.6);
  a.dribbling = a.vel.length() > 1;
}

/** Shoots at the goal attacked by `a` with difficulty-based accuracy. */
export function aiShoot(sim: HandballSim, a: Athlete, penalty: boolean) {
  const g = sim.targetGoal(a.team);
  const gw = sim.geo.goalWidth / 2;
  const gh = sim.cfg.rules.goal.height;
  const keeper = sim.keeperOf(g.team);
  const smart = iq(sim, a);
  let side = Math.random() < 0.5 ? -1 : 1;
  if (keeper && Math.random() < 0.7 + smart * 0.25) side = keeper.pos.z > 0.05 ? -1 : keeper.pos.z < -0.05 ? 1 : side;
  const release = sim.holdPoint(a, new THREE.Vector3());
  release.y += 0.4;
  // Smart shooters pick the far post and go low or high, away from the keeper's hands.
  const height = smart > 0 && Math.random() < smart * 0.7 ? (Math.random() < 0.6 ? rand(0.3, 0.6) : rand(gh - 0.6, gh - 0.35)) : rand(0.35, gh - 0.4);
  const width = smart > 0 ? rand(0.5 + smart * 0.15, 0.82) : rand(0.3, 0.78);
  const target = new THREE.Vector3(g.x + g.dir * 0.3, height, side * width * (gw - 0.12));
  const dist = release.distanceTo(target);
  const err = sim.skill.aimError * dist * (penalty ? 0.8 : 1) * sim.abilities.aiAimFactor(a) * errorScale(a.factors.shooting);
  target.y += rand(-err, err);
  target.z += rand(-err, err);
  const speed = (penalty ? rand(14, 19) : rand(12.5, 18.5)) * a.factors.shooting;
  const vel = ballisticVelocity(release, target, speed);
  a.yaw = yawTowards(a.pos, target);
  sim.throwBall(a, release, vel, "shot");
}

function supportSpot(sim: HandballSim, a: Athlete, holder: Athlete, out: THREE.Vector3) {
  const dir = sim.attackDir(a.team);
  const g = sim.targetGoal(a.team);
  const mates = sim.athletes.filter((o) => o.team === a.team && o.role === "field" && o !== holder);
  const i = mates.indexOf(a);
  const n = Math.max(1, mates.length);
  const hz = sim.geo.width / 2 - 1.2;
  const p = a.ai.personality;
  let z = (-hz + ((i + 0.5) * hz * 2) / n) * p.width;
  // Don't stand in the same lane as the ball carrier.
  if (Math.abs(z - holder.pos.z) < 2) z += Math.sign(z - holder.pos.z || 1) * 2;
  const x = holder.pos.x + dir * (2.2 + p.depth * 1.2) + Math.sin(sim.time * 0.8 + p.phase) * 1.0;
  const maxX = g.x - dir * (sim.geo.goalAreaRadius + 0.8);
  out.set(dir > 0 ? Math.min(x, maxX) : Math.max(x, maxX), 0, clamp(z + Math.cos(sim.time * 0.5 + p.phase) * 0.8, -hz, hz));
  keepOutOfGoalArea(sim, out, 0.5);
}

/** Space near the support spot: furthest from defenders, with an open passing lane. */
function findSpace(sim: HandballSim, a: Athlete, holder: Athlete, out: THREE.Vector3, smart: number) {
  const base = _c.copy(out);
  let bestX = base.x;
  let bestZ = base.z;
  let bestScore = -Infinity;
  const hz = sim.geo.width / 2 - 1;
  for (const [ox, oz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.8], [0, -1.8], [1.2, 1.4], [1.2, -1.4]]) {
    const x = base.x + ox * sim.attackDir(a.team);
    const z = clamp(base.z + oz, -hz, hz);
    let nearest = 9;
    for (const o of sim.opponents(a)) {
      if (o.role === "keeper") continue;
      nearest = Math.min(nearest, Math.hypot(o.pos.x - x, o.pos.z - z));
    }
    _p.set(x, 0, z);
    const lane = laneClear(sim, holder.pos, _p, a.team, 0.8) ? 1.5 : 0;
    const score = Math.min(nearest, 5) + lane - Math.hypot(ox, oz) * 0.15;
    if (score > bestScore) {
      bestScore = score;
      bestX = x;
      bestZ = z;
    }
  }
  out.set(THREE.MathUtils.lerp(base.x, bestX, smart), 0, THREE.MathUtils.lerp(base.z, bestZ, smart));
  keepOutOfGoalArea(sim, out, 0.5);
}

/** Give-and-go run: toward the 7 m area, away from the nearest defender. */
function cutToGoal(sim: HandballSim, a: Athlete, out: THREE.Vector3) {
  const g = sim.targetGoal(a.team);
  const def = nearestOpponent(sim, a);
  const away = def ? Math.sign(a.pos.z - def.pos.z) || 1 : 1;
  out.set(g.x - sim.attackDir(a.team) * (sim.geo.goalAreaRadius + 1.3), 0, clamp(a.pos.z * 0.5 + away * 1.5, -5, 5));
  keepOutOfGoalArea(sim, out, 0.6);
}

/** The lane (z) toward goal with the most room between defenders. */
function openLane(sim: HandballSim, a: Athlete, g: GoalPlacement, dir: number) {
  const hz = (sim.geo.width / 2 - 1.5) * 0.65; // stay inside the posts' shooting angles
  const x = g.x - dir * (sim.geo.goalAreaRadius + 2.5);
  let best = a.pos.z;
  let bestScore = -Infinity;
  for (let z = -hz; z <= hz + 1e-6; z += 1.5) {
    let room = 6;
    for (const o of sim.opponents(a)) {
      if (o.role === "keeper") continue;
      // Defenders between us and that point matter most.
      const between = (o.pos.x - a.pos.x) * dir > -0.5;
      if (!between) continue;
      room = Math.min(room, Math.hypot(o.pos.x - x, o.pos.z - z) * 0.6 + Math.abs(o.pos.z - z) * 0.4);
    }
    const angle = shotAngle(sim, g, x, z);
    const score = room + angle * 9 - Math.abs(z - a.pos.z) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = z;
    }
  }
  return best;
}

/** A teammate clear behind the defence with an open lane (counter-attack), if any. */
function breakawayMate(sim: HandballSim, a: Athlete): Athlete | null {
  const dir = sim.attackDir(a.team);
  const g = sim.targetGoal(a.team);
  let best: Athlete | null = null;
  let bestGap = 2.5;
  for (const m of sim.teammates(a)) {
    if (m.role === "keeper") continue;
    const d = m.pos.distanceTo(a.pos);
    if (d < 6 || d > 24) continue;
    if ((m.pos.x - a.pos.x) * dir < 4) continue;
    let deepest = -Infinity; // the last defender's distance in front of the runner
    for (const o of sim.opponents(a)) {
      if (o.role === "keeper") continue;
      deepest = Math.max(deepest, (o.pos.x - m.pos.x) * dir);
    }
    const gap = -deepest; // > 0: runner is behind every field defender
    if (gap > bestGap && Math.abs(g.x - m.pos.x) > sim.geo.goalAreaRadius && laneOpen(sim, a, m, 1)) {
      bestGap = gap;
      best = m;
    }
  }
  return best;
}

/** Which defender reads the current pass: the one who can reach its path soonest. */
function passReader(sim: HandballSim, a: Athlete): Athlete | null {
  let best: Athlete | null = null;
  let bestT = Infinity;
  for (const o of sim.athletes) {
    if (o.team !== a.team || o.role !== "field" || o.isHuman) continue;
    const t = interceptPoint(sim, o, _b, 1.4, true);
    if (t !== null && t < bestT) {
      bestT = t;
      best = o;
    }
  }
  return best;
}

function laneClear(sim: HandballSim, from: THREE.Vector3, to: THREE.Vector3, team: number, clearance: number) {
  _a.copy(to).sub(from).setY(0);
  const len = _a.length();
  if (len < 0.5) return true;
  _a.normalize();
  for (const o of sim.athletes) {
    if (o.team === team || o.role === "keeper") continue;
    _b.copy(o.pos).sub(from).setY(0);
    const t = _b.dot(_a);
    if (t < 0.5 || t > len - 0.5) continue;
    if (_b.addScaledVector(_a, -t).length() < clearance) return false;
  }
  return true;
}

function markAssignment(sim: HandballSim, a: Athlete): Athlete | null {
  const defenders = sim.athletes.filter((o) => o.team === a.team && o.role === "field").sort((p, q) => p.pos.z - q.pos.z);
  const attackers = sim.athletes.filter((o) => o.team !== a.team && o.role === "field").sort((p, q) => p.pos.z - q.pos.z);
  if (!attackers.length) return null;
  const holder = sim.ball.holder;
  // Closest defender to the ball carrier always presses.
  if (holder && holder.team !== a.team) {
    let presser = defenders[0];
    for (const d of defenders) if (d.pos.distanceToSquared(holder.pos) < presser.pos.distanceToSquared(holder.pos)) presser = d;
    if (presser === a) return holder;
    const rest = attackers.filter((x) => x !== holder);
    const restDef = defenders.filter((x) => x !== presser);
    const i = restDef.indexOf(a);
    return rest.length ? rest[Math.min(rest.length - 1, Math.floor((i * rest.length) / Math.max(1, restDef.length)))] : holder;
  }
  const i = defenders.indexOf(a);
  return attackers[Math.min(attackers.length - 1, Math.floor((i * attackers.length) / Math.max(1, defenders.length)))];
}

function bestPassTarget(sim: HandballSim, a: Athlete): Athlete | null {
  const dir = sim.attackDir(a.team);
  let best: Athlete | null = null;
  let bestScore = 0.5;
  for (const m of sim.teammates(a)) {
    if (m.role === "keeper") continue;
    const d = m.pos.distanceTo(a.pos);
    if (d < 2 || d > (m.isHuman ? 18 : 14)) continue;
    const open = Math.min(4, nearestOpponentDistance(sim, m));
    const progress = (m.pos.x - a.pos.x) * dir;
    let score = open * 0.8 + progress * 0.25 - d * 0.05 + (m.isHuman ? 1.4 + humanAppeal(sim, a, m) : 0);
    if (!laneOpen(sim, a, m)) score -= 2;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/**
 * How much an AI teammate "wants" to feed the human (0 … ~2.5): grows with
 * time since the human last touched the ball and how open they are.
 */
function humanAppeal(sim: HandballSim, from: Athlete, human: Athlete) {
  const d = human.pos.distanceTo(from.pos);
  if (d < 2 || d > 18) return 0;
  const waiting = Math.min(1.5, (sim.time - sim.humanLastBall) / 6);
  const open = Math.min(1, nearestOpponentDistance(sim, human) / 3);
  const lane = laneOpen(sim, from, human) ? 1 : 0.25;
  return (0.5 + waiting) * open * lane;
}

function laneOpen(sim: HandballSim, from: Athlete, to: Athlete, clearance = 0.8) {
  _a.copy(to.pos).sub(from.pos).setY(0);
  const len = _a.length();
  _a.normalize();
  for (const o of sim.opponents(from)) {
    _b.copy(o.pos).sub(from.pos).setY(0);
    const t = _b.dot(_a);
    if (t < 0.5 || t > len - 0.5) continue;
    const perp = _c.copy(_a).multiplyScalar(t).sub(_b).length();
    if (perp < clearance) return false;
  }
  return true;
}

function shotBlocked(sim: HandballSim, a: Athlete, g: GoalPlacement) {
  _a.set(g.x - a.pos.x, 0, -a.pos.z);
  const len = _a.length();
  _a.normalize();
  for (const o of sim.opponents(a)) {
    if (o.role === "keeper") continue;
    _b.copy(o.pos).sub(a.pos).setY(0);
    const t = _b.dot(_a);
    if (t < 0.3 || t > len) continue;
    if (_c.copy(_a).multiplyScalar(t).sub(_b).length() < 0.9) return true;
  }
  return false;
}

function nearestOpponent(sim: HandballSim, a: Athlete) {
  let best: Athlete | null = null;
  let bd = Infinity;
  for (const o of sim.opponents(a)) {
    if (o.role === "keeper") continue;
    const d = o.pos.distanceToSquared(a.pos);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best;
}

function nearestOpponentDistance(sim: HandballSim, a: Athlete) {
  const o = nearestOpponent(sim, a);
  return o ? o.pos.distanceTo(a.pos) : 10;
}

/** Pushes a target point out of both goal areas. */
function keepOutOfGoalArea(sim: HandballSim, p: THREE.Vector3, margin: number) {
  for (const g of sim.goals) {
    const d = sim.goalAreaDistance(p, g);
    if (d < margin) {
      const gw = sim.geo.goalWidth / 2;
      const cz = clamp(p.z, -gw, gw);
      _a.set(p.x - g.x, 0, p.z - cz);
      if (_a.lengthSq() < 1e-4 || _a.x * -g.dir < 0) _a.set(-g.dir, 0, 0);
      _a.normalize();
      p.set(g.x, 0, cz).addScaledVector(_a, sim.geo.goalAreaRadius + margin);
    }
  }
}

function idleAI(sim: HandballSim, a: Athlete) {
  a.ai.target.copy(a.pos).setY(0);
  if (sim.phase === "goal" && a.ai.state === "celebrate") {
    a.ai.target.set(a.pos.x * 0.98, 0, a.pos.z * 0.98);
  }
}

// ---------------------------------------------------------------------------- goalkeepers
function keeperAI(sim: HandballSim, k: Athlete, dt: number, live: boolean) {
  const g = sim.ownGoal(k.team);
  const ball = sim.ball;
  const gw = sim.geo.goalWidth / 2;
  const inward = -g.dir;

  if (ball.holder === k) {
    k.holdTime += dt;
    k.ai.target.set(g.x + inward * 1.2, 0, 0);
    if (live && k.holdTime > rand(1.0, 1.6)) {
      const mates = sim.teammates(k).filter((m) => m.role === "field");
      if (mates.length) {
        let best = mates[0];
        let bs = -Infinity;
        for (const m of mates) {
          const s = Math.min(4, nearestOpponentDistance(sim, m)) + (m.isHuman ? 1 : 0) - m.pos.distanceTo(k.pos) * 0.03;
          if (s > bs) {
            bs = s;
            best = m;
          }
        }
        sim.passTo(k, best, sim.skill.passError * errorScale(k.factors.passing));
      } else {
        // Nobody to pass to (free play): roll it back out.
        const from = sim.holdPoint(k, new THREE.Vector3());
        const to = new THREE.Vector3(g.x + inward * 8, 0.2, rand(-3, 3));
        sim.throwBall(k, from, ballisticVelocity(from, to, 8), "loose");
      }
    }
    k.pose.action = "idle";
    return;
  }

  // Base positioning: on the line between ball and goal centre.
  _a.set(ball.pos.x - g.x, 0, ball.pos.z).normalize();
  const ballDist = Math.hypot(ball.pos.x - g.x, ball.pos.z);
  const out = clamp(1.6 - ballDist * 0.05, 0.55, 1.3);
  k.ai.target.set(g.x + _a.x * out, 0, clamp(_a.z * out * 1.6, -gw - 0.15, gw + 0.15));
  if (_a.x * inward < 0) k.ai.target.set(g.x + inward * 0.6, 0, 0);
  k.ai.diving = false;
  k.pose.lean = 0;

  // Incoming shot: react after a delay, move to the predicted crossing point.
  const f = ball.flight;
  if (live && f && !ball.holder && ball.vel.x * g.dir > 3) {
    if (k.ai.slot !== f.id) {
      k.ai.slot = f.id;
      k.ai.reactTimer = sim.skill.keeperReaction * rand(0.8, 1.3);
    }
    k.ai.reactTimer -= dt;
    if (k.ai.reactTimer <= 0) {
      const c = crossingAtPlane(ball.pos, ball.vel, k.pos.x);
      if (c) {
        const dz = c.z - k.pos.z;
        k.ai.target.set(k.pos.x, 0, clamp(c.z, -gw - 0.3, gw + 0.3));
        k.ai.diving = Math.abs(dz) > 0.45 || c.y > 1.5 || c.y < 0.5;
        k.pose.lean = clamp(dz / 1.2, -1, 1) * (g.dir > 0 ? 1 : -1);
      }
    }
  }
  k.pose.action = ballDist < 12 ? "keeper" : "idle";
}

// ---------------------------------------------------------------------------- locomotion
function move(sim: HandballSim, a: Athlete, dt: number) {
  // Knocked off balance / mid-dash: momentum only, no steering.
  if (a.stun > 0 || a.burst > 0) {
    a.burst = Math.max(0, a.burst - dt);
    if (a.stun > 0) a.vel.multiplyScalar(Math.max(0, 1 - dt * 3.5));
    a.pos.x += a.vel.x * dt;
    a.pos.z += a.vel.z * dt;
    const hx = sim.cfg.hall.length / 2 - 0.45;
    const hz = sim.cfg.hall.width / 2 - 0.45;
    a.pos.x = clamp(a.pos.x, -hx, hx);
    a.pos.z = clamp(a.pos.z, -hz, hz);
    if (a.role !== "keeper" && sim.phase === "live" && sim.cfg.rules.goalAreaRule) keepOutOfGoalArea(sim, a.pos, 0.02);
    a.pose.speed = Math.hypot(a.vel.x, a.vel.z);
    a.body?.setNextKinematicTranslation({ x: a.pos.x, y: a.pos.y, z: a.pos.z });
    return;
  }
  _a.copy(a.ai.target).sub(a.pos).setY(0);
  const dist = _a.length();
  const keeper = a.role === "keeper";
  const holding = sim.ball.holder === a;
  let maxSpeed: number;
  if (keeper) maxSpeed = (a.ai.diving ? 6.5 : 3.5) * sim.skill.speedFactor;
  else maxSpeed = (dist > 3.5 ? 6.3 : dist > 1.2 ? 4.4 : dist * 3.2) * sim.skill.speedFactor * a.factors.speed * (1 - a.ai.personality.laziness * 0.15);
  if (holding) maxSpeed *= 0.85;
  maxSpeed *= sim.abilities.speedFactor(a);
  if (sim.phase !== "live" && sim.phase !== "goal") maxSpeed = Math.min(maxSpeed, dist * 2);
  if (sim.phase === "countdown") maxSpeed = 0;
  if (dist < 0.08) maxSpeed = 0;
  if (dist > 1e-4) _a.multiplyScalar(maxSpeed / dist);
  else _a.set(0, 0, 0);

  // Separation from other players
  for (const o of sim.athletes) {
    if (o === a) continue;
    const dx = a.pos.x - o.pos.x;
    const dz = a.pos.z - o.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 0.8 && d2 > 1e-5) {
      const d = Math.sqrt(d2);
      const push = ((0.9 - d) / 0.9) * 4;
      _a.x += (dx / d) * push;
      _a.z += (dz / d) * push;
    }
  }

  const accel = (keeper ? 30 : 16) * a.factors.agility * dt;
  _b.set(_a.x - a.vel.x, 0, _a.z - a.vel.z);
  const l = _b.length();
  if (l > accel) _b.multiplyScalar(accel / l);
  a.vel.x += _b.x;
  a.vel.z += _b.z;
  a.pos.x += a.vel.x * dt;
  a.pos.z += a.vel.z * dt;
  const hx = sim.cfg.hall.length / 2 - 0.45;
  const hz = sim.cfg.hall.width / 2 - 0.45;
  a.pos.x = clamp(a.pos.x, -hx, hx);
  a.pos.z = clamp(a.pos.z, -hz, hz);
  if (!keeper && sim.phase === "live" && sim.cfg.rules.goalAreaRule) keepOutOfGoalArea(sim, a.pos, 0.02);
  if (keeper) {
    // Keepers stay in their own goal area.
    const g = sim.ownGoal(a.team);
    const d = sim.goalAreaDistance(a.pos, g);
    if (d > -0.3) {
      const gw = sim.geo.goalWidth / 2;
      const cz = clamp(a.pos.z, -gw, gw);
      _c.set(a.pos.x - g.x, 0, a.pos.z - cz).normalize();
      a.pos.set(g.x, 0, cz).addScaledVector(_c, sim.geo.goalAreaRadius - 0.3);
    }
    if ((a.pos.x - g.x) * -g.dir < 0.35) a.pos.x = g.x - g.dir * 0.35;
  }

  // Facing: movement direction when running, otherwise the ball.
  const speed = Math.hypot(a.vel.x, a.vel.z);
  const faceYaw = speed > 1.0 && !keeper ? Math.atan2(-a.vel.x, -a.vel.z) : yawTowards(a.pos, sim.ball.pos);
  a.yaw += angleDiff(faceYaw, a.yaw) * Math.min(1, dt * 10);

  a.pose.speed = speed;
  if (a.pose.action === "run" || (a.pose.action === "idle" && !keeper)) a.pose.action = "idle";
  if (sim.phase === "goal" && a.ai.state === "celebrate" && a.pose.action !== "celebrate") {
    a.pose.action = "celebrate";
    a.pose.actionTime = 0;
  }
  if (sim.phase !== "goal" && a.ai.state === "celebrate") a.ai.state = "idle";

  // Footsteps for nearby AI players (cheap: distance-gated)
  if (speed > 2 && Math.random() < dt * speed * 0.9 && a.pos.distanceToSquared(sim.human.pos) < 120) {
    AudioManager.footstep(a.pos, 0.18);
  }
  a.body?.setNextKinematicTranslation({ x: a.pos.x, y: a.pos.y, z: a.pos.z });
}
