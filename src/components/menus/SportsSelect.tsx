"use client";

import { useApp } from "@/stores/appStore";
import { SportRegistry } from "@/game/sports/registry/sportRegistry";
import { ScreenShell, click, cx } from "../ui/primitives";

export function SportsSelect() {
  const go = useApp((s) => s.go);
  const setup = useApp((s) => s.setup);
  const update = useApp((s) => s.updateSetup);
  return (
    <ScreenShell kicker="Choose your sport" title="Sports" onBack={() => go("menu")} wide>
      <div className="grid max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2">
        {SportRegistry.all().map((s) => {
          const playable = s.status === "playable";
          const active = setup.sportId === s.id;
          return (
            <button
              key={s.id}
              disabled={!playable}
              onClick={() => {
                click("confirm");
                update({ sportId: s.id, modeId: s.modes[0].id });
                go("play");
              }}
              className={cx(
                "glass relative overflow-hidden rounded-3xl p-6 text-left transition",
                playable ? "hover:border-accent/60" : "cursor-not-allowed opacity-55",
                active && "border-accent/70",
              )}
            >
              <div className="flex items-start justify-between">
                <span className="font-display text-5xl font-bold text-white/10">{s.short}</span>
                <span className={cx("rounded-full px-3 py-1 text-xs font-semibold", playable ? "bg-accent text-ink" : "bg-white/10 text-mist")}>
                  {playable ? "Playable" : "Coming soon"}
                </span>
              </div>
              <div className="mt-2 font-display text-2xl font-bold">{s.name}</div>
              <div className="text-sm text-accent">{s.tagline}</div>
              <p className="mt-2 text-sm text-chalk/70">{s.description}</p>
              <div className="mt-3 text-xs text-mist">
                {s.players.min}–{s.players.max} per team · {s.modes.length} mode{s.modes.length > 1 ? "s" : ""}
              </div>
            </button>
          );
        })}
      </div>
    </ScreenShell>
  );
}
