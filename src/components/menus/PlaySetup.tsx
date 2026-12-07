"use client";

import { useApp } from "@/stores/appStore";
import { SportRegistry } from "@/game/sports/registry/sportRegistry";
import { Button, ScreenShell, Segmented, click, cx } from "../ui/primitives";

export function PlaySetup() {
  const go = useApp((s) => s.go);
  const setup = useApp((s) => s.setup);
  const update = useApp((s) => s.updateSetup);
  const start = useApp((s) => s.startMatch);
  const sport = SportRegistry.get(setup.sportId) ?? SportRegistry.playable()[0];
  const mode = sport.modes.find((m) => m.id === setup.modeId) ?? sport.modes[0];
  const sizes = Array.from({ length: sport.players.max - sport.players.min + 1 }, (_, i) => sport.players.min + i);

  return (
    <ScreenShell
      kicker={sport.name}
      title="Match Setup"
      onBack={() => go("menu")}
      wide
      actions={
        <Button variant="primary" sound="start" onClick={start} disabled={mode.status !== "playable"}>
          Start ▸
        </Button>
      }
    >
      <div className="scroll-thin grid h-full max-w-5xl gap-6 overflow-y-auto pb-6 md:grid-cols-[1fr_1fr]">
        <div className="flex flex-col gap-2">
          {sport.modes.map((m) => (
            <button
              key={m.id}
              disabled={m.status !== "playable"}
              onClick={() => {
                click("select");
                update({ modeId: m.id });
              }}
              className={cx("glass rounded-2xl p-4 text-left transition", m.id === mode.id ? "border-accent" : "hover:border-white/25", m.status !== "playable" && "opacity-50")}
            >
              <div className="flex items-baseline justify-between">
                <span className="font-display text-xl font-bold">{m.name}</span>
                <span className="text-xs text-accent">{m.tagline}</span>
              </div>
              <p className="mt-1 text-sm text-chalk/65">{m.description}</p>
            </button>
          ))}
        </div>
        <div className="glass h-fit rounded-3xl p-5">
          {mode.options.teamSize && (
            <Segmented label="Team size" value={setup.teamSize} options={sizes.map((n) => ({ value: n, label: `${n}v${n}` }))} onChange={(v) => update({ teamSize: v })} />
          )}
          {mode.options.duration && (
            <Segmented
              label="Duration"
              value={setup.duration}
              options={[60, 180, 300, 600].map((d) => ({ value: d, label: `${d / 60} min` }))}
              onChange={(v) => update({ duration: v })}
            />
          )}
          {mode.options.points && (
            <Segmented
              label="Points to win"
              value={setup.pointsToWin}
              options={[11, 15, 21, 25].map((p) => ({ value: p, label: `${p}` }))}
              onChange={(v) => update({ pointsToWin: v })}
            />
          )}
          {mode.options.difficulty && (
            <Segmented
              label="AI difficulty"
              value={setup.difficulty}
              options={[
                { value: "easy", label: "Easy" },
                { value: "normal", label: "Normal" },
                { value: "hard", label: "Hard" },
              ]}
              onChange={(v) => update({ difficulty: v })}
            />
          )}
          {mode.options.rulesPreset && (
            <Segmented
              label="Rules"
              value={setup.rulesPreset}
              options={[
                { value: "casual", label: "Casual" },
                { value: "school", label: "School" },
              ]}
              onChange={(v) => update({ rulesPreset: v })}
            />
          )}
          <p className="mt-3 text-xs leading-relaxed text-mist">
            {mode.setupNote
              ? mode.setupNote
              : mode.options.rulesPreset
              ? setup.rulesPreset === "casual"
                ? "Casual: the ball is dribbled automatically while you run. Goal-area and out-of-bounds rules apply."
                : "School: max 3 steps / 3 seconds without dribbling (hold R / Dribble), no double dribble, goal-area and out-of-bounds rules."
              : mode.id === "free-play"
                ? "One AI teammate to pass with and an opposing keeper. Press E (Grab) to call the ball back anytime."
                : mode.id === "training"
                  ? "60 seconds. Hit the glowing target in the goal. Consecutive hits multiply your points."
                  : "Five throws each from the 7 m line, then sudden death."}
          </p>
          {sport.id === "handball" && <div className="mt-4 text-xs text-mist">Goalkeepers are AI-controlled and added on top of the team size.</div>}
        </div>
      </div>
    </ScreenShell>
  );
}
