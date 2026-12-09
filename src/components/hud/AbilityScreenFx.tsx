"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMatch } from "@/stores/matchStore";
import { useSettings } from "@/stores/settingsStore";
import { abilityFxStyle } from "@/game/effects/abilityFx";

const KEYFRAMES = `
@keyframes afx-pulse { 0%,100% { opacity: .75 } 50% { opacity: 1 } }
@keyframes afx-spin { from { transform: translate(-50%,-50%) rotate(0deg) } to { transform: translate(-50%,-50%) rotate(360deg) } }
@keyframes afx-flicker { 0% { opacity: .55; transform: translate(-50%,-50%) rotate(0deg) scale(1) } 50% { opacity: .9; transform: translate(-50%,-50%) rotate(4deg) scale(1.04) } 100% { opacity: .55; transform: translate(-50%,-50%) rotate(0deg) scale(1) } }
@keyframes afx-rise { from { background-position: 0 0 } to { background-position: 0 -240px } }
@keyframes afx-ripple { from { transform: translate(-50%,-50%) scale(.2); opacity: .7 } to { transform: translate(-50%,-50%) scale(1.6); opacity: 0 } }
`;

/**
 * Full-screen ability effects: an activation splash + flash, and a look per
 * ability family while it runs (speed lines, sky streaks, bullet-time grade,
 * force field, power edge).
 */
export function AbilityScreenFx() {
  const color = useMatch((s) => s.abilityColor);
  const left = useMatch((s) => s.abilityLeft);
  const armed = useMatch((s) => s.abilityArmed);
  const id = useMatch((s) => s.abilityId);
  const flying = useMatch((s) => s.abilityFlying);
  const fx = useMatch((s) => s.abilityFx);
  const reduced = useSettings((s) => s.reducedMotion);
  const style = abilityFxStyle(id);
  const active = left > 0 && !armed;
  const on = active || armed || flying;

  // Show each splash once, for ~1.2 s.
  const [splash, setSplash] = useState<typeof fx>(null);
  useEffect(() => {
    if (!fx) return;
    setSplash(fx);
    const t = setTimeout(() => setSplash(null), 1150);
    return () => clearTimeout(t);
  }, [fx]);

  const anim = (a: string) => (reduced ? undefined : a);

  return (
    <div className="absolute inset-0 overflow-hidden">
      <style>{KEYFRAMES}</style>

      {/* Power edge: armed = a steady glow, active = pulsing and stronger */}
      {on && (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at center, transparent ${armed && !flying ? 62 : 52}%, ${color}38 78%, ${color}a0 100%)`,
            boxShadow: `inset 0 0 ${armed && !flying ? 40 : 80}px ${color}${armed && !flying ? "70" : "b0"}`,
            animation: anim(
              active || flying
                ? "afx-pulse .6s ease-in-out infinite"
                : "afx-pulse 1.6s ease-in-out infinite",
            ),
          }}
        />
      )}

      {/* Speed: radial streaks rushing past */}
      {active && style === "speed" && (
        <div
          className="absolute left-1/2 top-1/2 h-[200vmax] w-[200vmax]"
          style={{
            background: `repeating-conic-gradient(from 0deg, transparent 0deg 4deg, ${color}55 4deg 4.6deg, transparent 4.6deg 9deg, #ffffff30 9deg 9.3deg)`,
            WebkitMaskImage:
              "radial-gradient(circle, transparent 18%, #000 42%)",
            maskImage: "radial-gradient(circle, transparent 18%, #000 42%)",
            animation: anim("afx-flicker .12s linear infinite"),
            transform: "translate(-50%,-50%)",
          }}
        />
      )}

      {/* Air: streaks rising past the edges while flying */}
      {flying && (
        <div
          className="absolute inset-0"
          style={{
            background: `repeating-linear-gradient(90deg, transparent 0 46px, ${color}50 46px 48px, transparent 48px 97px, #ffffff38 97px 98px)`,
            backgroundSize: "100% 240px",
            WebkitMaskImage:
              "linear-gradient(90deg, #000 0%, transparent 28%, transparent 72%, #000 100%)",
            maskImage:
              "linear-gradient(90deg, #000 0%, transparent 28%, transparent 72%, #000 100%)",
            animation: anim("afx-rise .35s linear infinite"),
            opacity: 0.85,
          }}
        />
      )}

      {/* Time: bullet-time grade + slow ripples */}
      {active && style === "time" && (
        <>
          <div
            className="absolute inset-0"
            style={{
              backdropFilter: "saturate(0.3) contrast(1.15) brightness(1.05)",
              WebkitBackdropFilter:
                "saturate(0.3) contrast(1.15) brightness(1.05)",
              background: `${color}14`,
            }}
          />
          {!reduced &&
            [0, 0.6, 1.2].map((d) => (
              <div
                key={d}
                className="absolute left-1/2 top-1/2 h-[90vmin] w-[90vmin] rounded-full border-2"
                style={{
                  borderColor: `${color}66`,
                  animation: `afx-ripple 1.8s ease-out ${d}s infinite`,
                  transform: "translate(-50%,-50%) scale(.2)",
                }}
              />
            ))}
        </>
      )}

      {/* Field: a slowly turning ring of light around the crosshair */}
      {active && style === "field" && (
        <div
          className="absolute left-1/2 top-1/2 h-[46vmin] w-[46vmin] rounded-full"
          style={{
            background: `conic-gradient(from 0deg, transparent, ${color}90, transparent 30%, ${color}70, transparent 60%, ${color}90, transparent)`,
            WebkitMaskImage:
              "radial-gradient(circle, transparent 64%, #000 66%, #000 70%, transparent 72%)",
            maskImage:
              "radial-gradient(circle, transparent 64%, #000 66%, #000 70%, transparent 72%)",
            animation: anim("afx-spin 2.4s linear infinite"),
            transform: "translate(-50%,-50%)",
          }}
        />
      )}

      {/* Activation: flash + name splash */}
      <AnimatePresence>
        {splash && (
          <motion.div
            key={splash.seq}
            className="absolute inset-0"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
          >
            <motion.div
              className="absolute inset-0"
              style={{
                background: `radial-gradient(circle at center, #ffffff 0%, ${splash.color} 35%, transparent 75%)`,
              }}
              initial={{ opacity: reduced ? 0.25 : 0.7 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            />
            <motion.div
              className="absolute left-0 right-0 top-[30%] h-24"
              style={{
                background: `linear-gradient(90deg, transparent, ${splash.color}cc 20%, ${splash.color}cc 80%, transparent)`,
                skewY: -4,
              }}
              initial={{ scaleX: 0, opacity: 0.9 }}
              animate={{ scaleX: 1, opacity: [0.9, 0.9, 0] }}
              transition={{
                duration: 1.1,
                times: [0, 0.7, 1],
                ease: "easeOut",
              }}
            />
            <motion.div
              className="absolute left-1/2 top-[30%] flex h-24 -translate-x-1/2 flex-col items-center justify-center whitespace-nowrap"
              initial={{ scale: reduced ? 1 : 1.8, opacity: 0, x: "-50%" }}
              animate={{ scale: 1, opacity: [0, 1, 1, 0], x: "-50%" }}
              transition={{
                duration: 1.1,
                times: [0, 0.12, 0.75, 1],
                ease: "easeOut",
              }}
            >
              <div
                className="font-display text-5xl font-black uppercase italic tracking-wider text-white md:text-6xl"
                style={{
                  textShadow: `0 0 18px ${splash.color}, 0 0 42px ${splash.color}, 0 3px 0 #0008`,
                }}
              >
                {splash.name}
              </div>
              <div className="mt-1 text-sm font-semibold uppercase tracking-[0.3em] text-white/90">
                {splash.tagline}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
