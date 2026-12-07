"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { useApp } from "@/stores/appStore";
import { SportRegistry } from "@/game/sports/registry/sportRegistry";
import { isTouchDevice } from "@/game/core/quality";
import { Button } from "../ui/primitives";
import { InputManager } from "@/game/core/InputManager";

/** Short briefing while the match scene mounts; click/tap to enter (needed for pointer lock). */
export function LoadingScreen() {
  const setup = useApp((s) => s.setup);
  const go = useApp((s) => s.go);
  const [ready, setReady] = useState(false);
  const sport = SportRegistry.get(setup.sportId)!;
  const mode = sport.modes.find((m) => m.id === setup.modeId) ?? sport.modes[0];
  const touch = isTouchDevice();

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 700);
    return () => clearTimeout(t);
  }, []);

  const enter = () => {
    InputManager.requestPointerLock();
    go("game");
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-auto absolute inset-0 grid place-items-center bg-ink/75 backdrop-blur-md">
      <div className="w-full max-w-xl p-8 text-center">
        <div className="text-xs font-semibold uppercase tracking-[0.3em] text-accent">{sport.name}</div>
        <h1 className="mt-2 font-display text-5xl font-bold tracking-tight">{mode.name}</h1>
        <p className="mt-3 text-chalk/70">{mode.description}</p>
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-1.5 text-left text-sm">
          {sport.controls.map((c) => (
            <div key={c.action} className="flex justify-between gap-3 border-b border-white/5 py-1">
              <span className="text-mist">{c.action}</span>
              <span className="font-semibold">{touch ? c.touch : c.keyboard}</span>
            </div>
          ))}
        </div>
        <div className="mt-8">
          <Button variant="primary" sound="start" onClick={enter} disabled={!ready} className="px-10 py-4 text-lg">
            {ready ? (touch ? "Tap to play" : "Click to play") : "Loading…"}
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
