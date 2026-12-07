"use client";

import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { GameCanvas } from "@/game/GameCanvas";
import { useApp } from "@/stores/appStore";
import { useSettings } from "@/stores/settingsStore";
import { InputManager } from "@/game/core/InputManager";
import { AudioManager } from "@/game/core/audio/AudioManager";
import { detectQuality, isTouchDevice } from "@/game/core/quality";
import { MainMenu } from "./menus/MainMenu";
import { PlaySetup } from "./menus/PlaySetup";
import { CharacterSelect } from "./menus/CharacterSelect";
import { SportsSelect } from "./menus/SportsSelect";
import { SettingsMenu } from "./menus/SettingsMenu";
import { Credits } from "./menus/Credits";
import { LoadingScreen } from "./menus/LoadingScreen";
import { PauseMenu } from "./menus/PauseMenu";
import { ResultsScreen } from "./menus/ResultsScreen";
import { DebugPanel } from "./hud/DebugPanel";
import { getDebug } from "@/stores/debugStore";
import { Hud } from "./hud/Hud";
import { TouchControls } from "./hud/TouchControls";

/**
 * Top-level app: one persistent 3D canvas plus the DOM UI layer.
 * UI never reaches into the simulation; it reads Zustand stores only.
 */
export function App() {
  const screen = useApp((s) => s.screen);
  const paused = useApp((s) => s.paused);
  const settingsReturn = useApp((s) => s.settingsReturn);
  const [touch, setTouch] = useState(false);

  // First-run quality detection.
  useEffect(() => {
    setTouch(isTouchDevice());
    const s = useSettings.getState();
    if (!s.qualityDetected) {
      const d = detectQuality();
      s.set("quality", d.quality);
      s.set("shadows", d.shadows);
      s.set("qualityDetected", true);
    }
  }, []);

  // Audio unlock on the first gesture (autoplay policy).
  useEffect(() => {
    const unlock = () => {
      AudioManager.unlock();
      useApp.getState().setInteracted();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Menu music only outside matches.
  const inMatch = screen === "game" || screen === "loading" || screen === "results" || (screen === "settings" && settingsReturn === "game");
  useEffect(() => {
    AudioManager.setMusic(!inMatch);
  }, [inMatch]);

  useEffect(() => {
    AudioManager.setDucked(paused);
    if (paused) {
      InputManager.reset();
      InputManager.exitPointerLock();
    }
  }, [paused]);

  // Pause when pointer lock is lost (Esc) or the pause key / tab switch happens.
  useEffect(() => {
    const off = InputManager.onPointerLockChange((locked) => {
      const app = useApp.getState();
      if (!locked && app.screen === "game" && !app.paused && !InputManager.touchMode && !getDebug().open) app.setPaused(true);
    });
    const onKey = (e: KeyboardEvent) => {
      const app = useApp.getState();
      if (app.screen !== "game") return;
      if (e.code === "Backquote" && debugEnabled()) {
        const d = getDebug();
        d.set({ open: !d.open });
        if (!d.open) InputManager.exitPointerLock();
        else if (!InputManager.touchMode) InputManager.requestPointerLock();
        return;
      }
      const isEsc = e.code === "Escape";
      if (isEsc && getDebug().open) {
        getDebug().set({ open: false });
        return;
      }
      if (e.code === useSettings.getState().bindings.pause || e.code === "KeyP" || isEsc) {
        if (app.paused) {
          if (isEsc) return; // Esc also releases pointer lock; never resume on it

          InputManager.requestPointerLock();
          app.setPaused(false);
        } else app.setPaused(true);
      }
    };
    const onVis = () => {
      const app = useApp.getState();
      if (document.hidden && app.screen === "game") app.setPaused(true);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      off();
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const playing = screen === "game";
  const debugSetting = useSettings((st) => st.debugMode);
  const debugOn = debugSetting || urlDebug();

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink font-sans text-chalk">
      <GameCanvas />
      {playing && !paused && !touch && (
        <div className="absolute inset-0" onClick={() => InputManager.requestPointerLock()} />
      )}
      <div className="pointer-events-none absolute inset-0">
        {(playing || (screen === "settings" && settingsReturn === "game")) && <Hud touch={touch} />}
        {playing && !paused && touch && <TouchControls />}
        {playing && !paused && debugOn && <DebugPanel touch={touch} />}
        <AnimatePresence mode="wait">
          {screen === "menu" && <MainMenu key="menu" />}
          {screen === "play" && <PlaySetup key="play" />}
          {screen === "characters" && <CharacterSelect key="characters" />}
          {screen === "sports" && <SportsSelect key="sports" />}
          {screen === "settings" && <SettingsMenu key="settings" overlay={settingsReturn === "game"} />}
          {screen === "credits" && <Credits key="credits" />}
          {screen === "loading" && <LoadingScreen key="loading" />}
          {screen === "results" && <ResultsScreen key="results" />}
          {playing && paused && <PauseMenu key="pause" />}
        </AnimatePresence>
      </div>
    </main>
  );
}

function urlDebug() {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug");
}

function debugEnabled() {
  return useSettings.getState().debugMode || urlDebug();
}
