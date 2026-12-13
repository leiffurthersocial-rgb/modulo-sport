"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/stores/appStore";
import { useSettings, type BindableAction } from "@/stores/settingsStore";
import { TouchLayoutEditor } from "./TouchLayoutEditor";
import { Button, ScreenShell, SectionTitle, Segmented, Slider, Toggle, click, cx } from "../ui/primitives";

const ACTION_LABELS: Partial<Record<BindableAction, string>> = {
  forward: "Move forward",
  back: "Move back",
  left: "Move left",
  right: "Move right",
  sprint: "Sprint",
  jump: "Jump / block",
  interact: "Grab / steal / call ball",
  shoot: "Shoot (hold to charge)",
  ability: "Character ability",
  pass: "Pass",
  pause: "Pause",
};

const keyName = (code: string) =>
  code.replace(/^Key/, "").replace(/^Digit/, "").replace("ShiftLeft", "Shift").replace("ControlLeft", "Ctrl").replace("Space", "Space").replace("Escape", "Esc");

export function SettingsMenu({ overlay }: { overlay?: boolean }) {
  const back = useApp((s) => s.settingsReturn);
  const go = useApp((s) => s.go);
  const setPaused = useApp((s) => s.setPaused);
  const s = useSettings();
  const [tab, setTab] = useState<"gameplay" | "controls" | "graphics" | "audio" | "accessibility">("controls");
  const [rebinding, setRebinding] = useState<BindableAction | null>(null);
  const [editingLayout, setEditingLayout] = useState(false);

  useEffect(() => {
    if (!rebinding) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== "Escape" || rebinding === "pause") s.setBinding(rebinding, e.code);
      setRebinding(null);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [rebinding, s]);

  const onBack = () => {
    if (back === "game") {
      setPaused(true);
      useApp.setState({ screen: "game" });
    } else go(back);
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  if (editingLayout) return <TouchLayoutEditor onClose={() => setEditingLayout(false)} />;

  return (
    <ScreenShell kicker={overlay ? "Paused" : "Options"} title="Settings" onBack={onBack} wide actions={<Button variant="outline" onClick={() => s.resetAll()}>Reset all</Button>}>
      <div className="flex h-full max-w-4xl flex-col gap-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "gameplay", label: "Gameplay" },
            { value: "controls", label: "Controls" },
            { value: "graphics", label: "Graphics" },
            { value: "audio", label: "Audio" },
            { value: "accessibility", label: "Comfort" },
          ]}
        />
        <div className="glass scroll-thin min-h-0 flex-1 overflow-y-auto rounded-3xl p-5">
          {tab === "gameplay" && (
            <>
              <SectionTitle>Abilities</SectionTitle>
              <Toggle
                label="Bot abilities"
                note="Classmates on both teams use their abilities too. Starts with the next match or restart."
                value={s.botAbilities}
                onChange={(v) => s.set("botAbilities", v)}
              />
              <SectionTitle>Arcade</SectionTitle>
              <Toggle
                label="Arcade twists"
                note="On Fire: score twice in a row and your shots catch fire. Golden Ball (handball): now and then the next goal counts double."
                value={s.arcadeTwists}
                onChange={(v) => s.set("arcadeTwists", v)}
              />
            </>
          )}
          {tab === "controls" && (
            <>
              <SectionTitle>Camera</SectionTitle>
              <Slider label="Mouse sensitivity" value={s.mouseSensitivity} min={0.1} max={3} onChange={(v) => s.set("mouseSensitivity", v)} format={(v) => v.toFixed(2)} />
              <Slider label="Touch sensitivity" value={s.touchSensitivity} min={0.3} max={3} onChange={(v) => s.set("touchSensitivity", v)} format={(v) => v.toFixed(2)} />
              <Slider label="Camera sensitivity" value={s.cameraSensitivity} min={0.5} max={2} onChange={(v) => s.set("cameraSensitivity", v)} format={(v) => v.toFixed(2)} />
              <Slider label="Field of view" value={s.fov} min={60} max={120} step={1} onChange={(v) => s.set("fov", v)} format={(v) => `${v}°`} />
              <Toggle label="Invert Y axis" value={s.invertY} onChange={(v) => s.set("invertY", v)} />
              <SectionTitle>Touch controls</SectionTitle>
              <Slider label="Button size" value={s.touchButtonScale} min={0.6} max={1.6} step={0.05} onChange={(v) => s.set("touchButtonScale", v)} format={pct} />
              <Slider label="Movement stick size" value={s.stickScale} min={0.6} max={1.6} step={0.05} onChange={(v) => s.set("stickScale", v)} format={pct} />
              <div className="flex flex-wrap items-center gap-3 py-2">
                <Button onClick={() => setEditingLayout(true)}>Edit button layout</Button>
                <span className="text-xs text-mist">Drag each button where your thumbs want it and resize them one by one.</span>
              </div>
              <SectionTitle>Keyboard</SectionTitle>
              <div className="grid gap-1 sm:grid-cols-2">
                {(Object.keys(ACTION_LABELS) as BindableAction[]).map((a) => (
                  <button
                    key={a}
                    onClick={() => {
                      click("select");
                      setRebinding(a);
                    }}
                    className="flex items-center justify-between rounded-xl px-3 py-2 text-sm hover:bg-white/6"
                  >
                    <span className="text-chalk/80">{ACTION_LABELS[a]}</span>
                    <span className={cx("min-w-16 rounded-lg px-2 py-1 text-center font-mono text-xs", rebinding === a ? "bg-accent text-ink" : "bg-white/10")}>
                      {rebinding === a ? "press key" : keyName(s.bindings[a])}
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-mist">Mouse: left = shoot (hold to charge), right = pass. Holding the shoot key instead frees the mouse/trackpad for aiming. Arrow keys always move.</p>
              <div className="mt-3">
                <Button variant="outline" onClick={() => s.resetBindings()}>
                  Reset keys
                </Button>
              </div>
            </>
          )}
          {tab === "graphics" && (
            <>
              <Toggle
                label="Battery saver"
                note="30 fps (15 in menus), lower resolution, no shadows, reflections or anti-aliasing"
                value={s.batterySaver}
                onChange={(v) => s.set("batterySaver", v)}
              />
              <Segmented
                label="Graphics quality"
                value={s.quality}
                options={[
                  { value: "low", label: "Low" },
                  { value: "medium", label: "Medium" },
                  { value: "high", label: "High" },
                ]}
                onChange={(v) => s.set("quality", v)}
              />
              <Segmented
                label="Shadows"
                value={s.shadows}
                options={[
                  { value: "off", label: "Off" },
                  { value: "low", label: "Low" },
                  { value: "high", label: "High" },
                ]}
                onChange={(v) => s.set("shadows", v)}
              />
              <Toggle label="Show FPS counter" value={s.showFps} onChange={(v) => s.set("showFps", v)} />
              <Toggle label="Debug mode (test panel, ` key in game)" value={s.debugMode} onChange={(v) => s.set("debugMode", v)} />
              <p className="mt-2 text-xs text-mist">Low disables textures, environment reflections and anti-aliasing — use it on older iPads. Battery saver overrides shadows and resolution while it is on.</p>
            </>
          )}
          {tab === "audio" && (
            <>
              <Slider label="Master volume" value={s.masterVolume} min={0} max={1} onChange={(v) => s.set("masterVolume", v)} format={pct} />
              <Slider label="Sound effects" value={s.sfxVolume} min={0} max={1} onChange={(v) => s.set("sfxVolume", v)} format={pct} />
              <Slider label="Music" value={s.musicVolume} min={0} max={1} onChange={(v) => s.set("musicVolume", v)} format={pct} />
              <Slider label="Gym ambience" value={s.ambienceVolume} min={0} max={1} onChange={(v) => s.set("ambienceVolume", v)} format={pct} />
            </>
          )}
          {tab === "accessibility" && (
            <>
              <Toggle label="Camera bobbing" note="Subtle head movement while running" value={s.headBob} onChange={(v) => s.set("headBob", v)} />
              <Toggle label="Name tags" note="Classmates' names above their heads" value={s.nameTags} onChange={(v) => s.set("nameTags", v)} />
              <Toggle label="First-person hands" note="See your own arms and hands" value={s.showHands} onChange={(v) => s.set("showHands", v)} />
              <Toggle label="Reduced motion" note="Disables shake, FOV kicks, slow motion and bobbing" value={s.reducedMotion} onChange={(v) => s.set("reducedMotion", v)} />
              <Toggle label="Slow motion on great goals" value={s.slowMotionGoals} onChange={(v) => s.set("slowMotionGoals", v)} />
            </>
          )}
        </div>
      </div>
    </ScreenShell>
  );
}
