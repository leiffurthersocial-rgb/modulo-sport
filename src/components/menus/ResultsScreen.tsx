"use client";

import { motion } from "motion/react";
import { useApp } from "@/stores/appStore";
import { useMatch } from "@/stores/matchStore";
import { InputManager } from "@/game/core/InputManager";
import { Button } from "../ui/primitives";

export function ResultsScreen() {
  const r = useMatch((s) => s.result);
  const names = useMatch((s) => s.teamNames);
  const colors = useMatch((s) => s.teamColors);
  const restart = useApp((s) => s.restartMatch);
  const quit = useApp((s) => s.quitToMenu);
  const go = useApp((s) => s.go);
  if (!r) return null;
  const s = r.stats;
  const acc = s.shots ? Math.round((s.shotsOnTarget / s.shots) * 100) : 0;
  const rows: Array<[string, string | number]> = r.rows ?? [
    ["Goals", s.goals],
    ["Assists", s.assists],
    ["Shots", s.shots],
    ["Accuracy", `${acc}%`],
    ["Passes", `${s.passesCompleted}/${s.passes}`],
    ["Steals", s.steals],
    ["Turnovers", s.turnovers],
    ["Best pass streak", s.bestStreak],
    ...((r.extra ?? []).map((e) => [e.label, e.value]) as Array<[string, string]>),
  ];
  const showScore = r.modeId !== "training" && r.modeId !== "shootout";
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pointer-events-auto absolute inset-0 grid place-items-center overflow-y-auto bg-ink/80 p-6 backdrop-blur-lg">
      <div className="w-full max-w-3xl">
        <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="text-center">
          <div className="text-xs font-semibold uppercase tracking-[0.3em] text-mist">Final</div>
          <h1 className="font-display text-6xl font-bold tracking-tight text-accent">{r.headline}</h1>
          {showScore && (
            <div className="mt-4 flex items-center justify-center gap-6 font-display">
              <span className="text-lg font-semibold" style={{ color: colors[0] }}>{names[0]}</span>
              <span className="tabular text-6xl font-bold">
                {r.score[0]} <span className="text-mist">–</span> {r.score[1]}
              </span>
              <span className="text-lg font-semibold" style={{ color: colors[1] }}>{names[1]}</span>
            </div>
          )}
          {r.mvp && (
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.25, type: "spring" }} className="glass mx-auto mt-5 inline-flex items-center gap-3 rounded-full py-2 pl-2 pr-5">
              <span className="grid h-8 w-8 place-items-center rounded-full text-sm font-bold text-ink" style={{ background: r.mvp.color }}>
                ★
              </span>
              <span className="text-xs font-semibold uppercase tracking-widest text-mist">Player of the match</span>
              <span className="font-display text-lg font-bold">{r.mvp.isHuman ? `${r.mvp.name} (you)` : r.mvp.name}</span>
              <span className="text-sm text-chalk/70">{r.mvp.line}</span>
            </motion.div>
          )}
        </motion.div>
        <div className="mt-8 grid gap-4 md:grid-cols-[200px_1fr]">
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.3, type: "spring" }} className="glass grid place-items-center rounded-3xl p-6">
            <div className="text-xs uppercase tracking-[0.2em] text-mist">Match rating</div>
            <div className="font-display text-7xl font-bold text-accent">{r.rating.toFixed(1)}</div>
          </motion.div>
          <div className="glass grid grid-cols-2 gap-x-6 rounded-3xl p-5 sm:grid-cols-3">
            {rows.map(([k, v], i) => (
              <motion.div key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 + i * 0.04 }} className="py-2">
                <div className="text-xs text-mist">{k}</div>
                <div className="tabular font-display text-2xl font-bold">{v}</div>
              </motion.div>
            ))}
          </div>
        </div>
        <div className="mt-8 flex justify-center gap-3">
          <Button variant="primary" sound="start" onClick={() => { InputManager.requestPointerLock(); restart(); }}>
            Play again
          </Button>
          <Button onClick={() => go("play")}>Change setup</Button>
          <Button variant="outline" onClick={quit}>
            Main menu
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
