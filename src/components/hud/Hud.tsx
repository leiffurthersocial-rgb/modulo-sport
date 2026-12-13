"use client";

import { AbilityScreenFx } from "./AbilityScreenFx";
import { AnimatePresence, motion } from "motion/react";
import { useMatch, type Toast } from "@/stores/matchStore";
import { useApp } from "@/stores/appStore";
import { useSettings } from "@/stores/settingsStore";
import { cx } from "../ui/primitives";

const fmt = (t: number) => {
  const s = Math.max(0, Math.ceil(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Hud({ touch }: { touch: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      <Scoreboard />
      <Countdown />
      <Toasts />
      <Crosshair />
      <BottomLeft />
      <AbilityScreenFx />
      {!touch && <AbilityWidget />}
      {!touch && <ActionHints />}
    </div>
  );
}

function Scoreboard() {
  const score = useMatch((s) => s.score);
  const clock = useMatch((s) => s.clock);
  const timed = useMatch((s) => s.timed);
  const names = useMatch((s) => s.teamNames);
  const colors = useMatch((s) => s.teamColors);
  const possession = useMatch((s) => s.possession);
  const info = useMatch((s) => s.modeInfo);
  const modeId = useApp((s) => s.setup.modeId);
  const showScore = modeId !== "training" && modeId !== "shootout";
  return (
    <div className="absolute left-1/2 top-[max(1rem,env(safe-area-inset-top))] flex -translate-x-1/2 flex-col items-center gap-2">
      <div className={cx("glass flex items-center gap-1 rounded-2xl p-1.5 font-display", !showScore && !timed && "hidden")}>
        {showScore && (
          <>
            <TeamChip
              name={names[0]}
              color={colors[0]}
              active={possession === 0}
            />
            <AnimatedScore value={score[0]} />
          </>
        )}
        <div
          className={cx(
            "tabular rounded-xl bg-white/8 px-3 py-1.5 text-lg font-bold",
            timed && clock <= 10 && clock > 0 && "text-away",
          )}
        >
          {timed ? (
            fmt(clock)
          ) : (
            <span className="text-sm uppercase tracking-widest text-mist">
              vs
            </span>
          )}
        </div>
        {showScore && (
          <>
            <AnimatedScore value={score[1]} />
            <TeamChip
              name={names[1]}
              color={colors[1]}
              active={possession === 1}
              right
            />
          </>
        )}
      </div>
      {(info.label || info.value) && (
        <div className="glass flex items-center gap-3 rounded-full px-4 py-1 text-xs">
          {info.label && (
            <span className="font-semibold text-chalk">{info.label}</span>
          )}
          {info.value && <span className="text-mist">{info.value}</span>}
        </div>
      )}
    </div>
  );
}

function TeamChip({
  name,
  color,
  active,
  right,
}: {
  name: string;
  color: string;
  active: boolean;
  right?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex items-center gap-2 px-3 text-sm font-semibold",
        right && "flex-row-reverse",
      )}
    >
      <span
        className="relative h-2.5 w-2.5 rounded-full"
        style={{ background: color }}
      >
        {active && (
          <span
            className="absolute -inset-1 animate-ping rounded-full opacity-60"
            style={{ background: color }}
          />
        )}
      </span>
      <span className="hidden sm:inline">{name}</span>
    </div>
  );
}

function AnimatedScore({ value }: { value: number }) {
  return (
    <div className="relative grid h-9 w-9 place-items-center overflow-hidden text-2xl font-bold">
      <AnimatePresence mode="popLayout">
        <motion.span
          key={value}
          initial={{ y: 24, opacity: 0, scale: 1.6 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: -24, opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 22 }}
          className="tabular"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function Countdown() {
  const phase = useMatch((s) => s.phase);
  const n = useMatch((s) => s.countdown);
  const lineups = useMatch((s) => s.lineups);
  const names = useMatch((s) => s.teamNames);
  const colors = useMatch((s) => s.teamColors);
  const score = useMatch((s) => s.score);
  const opening =
    phase === "countdown" && !!lineups && score[0] + score[1] === 0;
  return (
    <>
      <AnimatePresence>
        {opening && (
          <motion.div
            key="lineup"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="absolute inset-x-0 bottom-[18%] flex justify-center px-4"
          >
            <div className="glass flex items-start gap-6 rounded-3xl px-6 py-4 font-display">
              {[0, 1].map((t) => (
                <div
                  key={t}
                  className={cx(
                    "flex min-w-28 flex-col gap-0.5",
                    t === 0 ? "items-end text-right" : "items-start",
                  )}
                >
                  <span
                    className="mb-1 text-sm font-bold uppercase tracking-widest"
                    style={{ color: colors[t] }}
                  >
                    {names[t]}
                  </span>
                  {lineups![t].map((p, i) => (
                    <motion.span
                      key={p}
                      initial={{ opacity: 0, x: t === 0 ? -10 : 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.15 + i * 0.07 }}
                      className={cx(
                        "text-base font-semibold",
                        t === 0 && i === 0 ? "text-chalk" : "text-chalk/75",
                      )}
                    >
                      {t === 0 && i === 0 ? `${p} (you)` : p}
                    </motion.span>
                  ))}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {phase === "countdown" && n > 0 && n <= 3 && (
          <motion.div
            key={n}
            initial={{ scale: 1.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0 grid place-items-center"
          >
            <span className="font-display text-9xl font-bold text-chalk/90 drop-shadow-2xl">
              {n}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Toasts() {
  const toasts = useMatch((s) => s.toasts);
  return (
    <div className="absolute inset-x-0 top-[28%] flex flex-col items-center gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <ToastView key={t.id} t={t} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastView({ t }: { t: Toast }) {
  const goal = t.kind === "goal";
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: goal ? 0.6 : 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 380, damping: 26 }}
      className="text-center"
    >
      <div
        className={cx(
          "font-display font-bold tracking-tight drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)]",
          goal ? "text-7xl text-accent md:text-8xl" : "text-3xl",
          t.kind === "warning" && "text-away",
          t.kind === "streak" && "text-accent",
          t.kind === "achievement" && "text-chalk",
        )}
      >
        {t.title}
      </div>
      {t.subtitle && (
        <div className="mt-1 text-sm font-semibold text-chalk/80 drop-shadow">
          {t.subtitle}
        </div>
      )}
    </motion.div>
  );
}

/** Volleyball approach cue: a ring closes in on the crosshair; jump when it meets it. */
function JumpCue() {
  const cue = useMatch((s) => s.jumpCue);
  if (cue === -1) return null;
  const now = cue <= 0.06;
  const r = 14 + Math.max(0, cue) * 40;
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]"
        style={{
          width: r * 2,
          height: r * 2,
          borderColor: now ? "#ffffff" : "rgba(198,255,61,0.85)",
          boxShadow: now ? "0 0 24px #c6ff3d" : undefined,
        }}
      />
      {now && (
        <div className="absolute left-1/2 top-8 -translate-x-1/2 text-lg font-black tracking-widest text-white drop-shadow-[0_0_8px_#c6ff3d]">
          JUMP
        </div>
      )}
    </div>
  );
}

function Crosshair() {
  const charge = useMatch((s) => s.charge);
  const hasBall = useMatch((s) => s.hasBall);
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
      <JumpCue />
      <div
        className={cx(
          "h-1.5 w-1.5 rounded-full",
          hasBall ? "bg-accent" : "bg-white/70",
        )}
      />
      {charge > 0 && (
        <svg
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          width="60"
          height="60"
          viewBox="0 0 60 60"
        >
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.15)"
            strokeWidth="4"
          />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={charge > 0.95 ? "#ffffff" : "#c6ff3d"}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={`${c * charge} ${c}`}
            transform="rotate(-90 30 30)"
          />
        </svg>
      )}
    </div>
  );
}

function BottomLeft() {
  const stamina = useMatch((s) => s.stamina);
  const hasBall = useMatch((s) => s.hasBall);
  const streak = useMatch((s) => s.streak);
  return (
    <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 flex -translate-x-1/2 flex-col items-center gap-2">
      {streak >= 2 && (
        <div className="text-xs font-semibold text-accent">
          Pass streak ×{streak}
        </div>
      )}
      <div className="h-1.5 w-44 overflow-hidden rounded-full bg-white/10">
        <div
          className={cx(
            "h-full rounded-full transition-[width] duration-150",
            stamina < 0.25 ? "bg-away" : "bg-chalk/80",
          )}
          style={{ width: `${stamina * 100}%` }}
        />
      </div>
    </div>
  );
}

function ActionHints() {
  const hasBall = useMatch((s) => s.hasBall);
  const near = useMatch((s) => s.nearBall);
  const steal = useMatch((s) => s.canSteal);
  const carry = useMatch((s) => s.carryRule);
  const b = useSettings((s) => s.bindings);
  const k = (c: string) => c.replace(/^Key/, "").replace("ShiftLeft", "Shift");
  const custom = useMatch((s) => s.customHints);
  const hints: Array<[string, string]> = custom
    ? custom
    : hasBall
      ? [
          [`LMB / ${k(b.shoot)}`, "Shoot (hold)"],
          [`RMB / ${k(b.pass)}`, "Pass"],
          [k(b.jump), "Jump shot"],
        ]
      : steal
        ? [
            [k(b.interact), "Steal"],
            [k(b.jump), "Block"],
          ]
        : near
          ? [[k(b.interact), "Pick up"]]
          : [
              [`RMB / ${k(b.pass)}`, "Call for ball"],
              [k(b.sprint), "Sprint"],
            ];
  return (
    <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-6 flex flex-col items-end gap-1.5">
      {hints.map(([key, label]) => (
        <div key={label} className="flex items-center gap-2 text-xs">
          <span className="text-chalk/70">{label}</span>
          <span className="glass rounded-md px-2 py-0.5 font-mono font-semibold">
            {key}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Tinted screen edges while the human's ability is active / armed. */
/** Desktop ability indicator: glyph in a charge ring, name and key. */
function AbilityWidget() {
  const name = useMatch((s) => s.abilityName);
  const glyph = useMatch((s) => s.abilityGlyph);
  const color = useMatch((s) => s.abilityColor);
  const desc = useMatch((s) => s.abilityDescription);
  const charge = useMatch((s) => s.abilityCharge);
  const left = useMatch((s) => s.abilityLeft);
  const armedHint = useMatch((s) => s.abilityArmedHint);
  const armed = useMatch((s) => s.abilityArmed);
  const key = useSettings((s) => s.bindings.ability)
    .replace(/^Key/, "")
    .replace(/^Digit/, "");
  if (!name) return null;
  const ready = charge >= 1 && left === 0 && !armed;
  const active = left > 0 || armed;
  const r = 26;
  const c = 2 * Math.PI * r;
  const fill = active ? (armed && left === 0 ? 1 : left) : charge;
  return (
    <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-6 flex items-center gap-3">
      <div
        className={cx(
          "relative grid h-16 w-16 place-items-center",
          ready && "animate-pulse",
        )}
      >
        <svg
          width="64"
          height="64"
          viewBox="0 0 64 64"
          className="absolute inset-0"
        >
          <circle
            cx="32"
            cy="32"
            r={r}
            fill="rgba(15,17,20,0.55)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="5"
          />
          <circle
            cx="32"
            cy="32"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${c * fill} ${c}`}
            transform="rotate(-90 32 32)"
            style={{
              filter:
                ready || active ? `drop-shadow(0 0 6px ${color})` : undefined,
              opacity: ready || active ? 1 : 0.6,
            }}
          />
        </svg>
        <span
          className="relative font-display text-lg font-bold"
          style={{ color: ready || active ? color : "rgba(255,255,255,0.6)" }}
        >
          {glyph}
        </span>
      </div>
      <div className="flex flex-col">
        <span className="text-sm font-semibold text-chalk">{name}</span>
        <span className="text-xs text-mist">
          {active
            ? armed && left === 0
              ? armedHint || "Armed — shoot!"
              : "Active"
            : ready
              ? desc
              : `Charging ${Math.round(charge * 100)}%`}
        </span>
      </div>
      <span
        className={cx(
          "glass rounded-md px-2 py-0.5 font-mono text-xs font-semibold",
          ready && "text-ink",
        )}
        style={ready ? { background: color } : undefined}
      >
        {key}
      </span>
    </div>
  );
}
