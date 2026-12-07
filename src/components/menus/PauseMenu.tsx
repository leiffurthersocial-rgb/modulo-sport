"use client";

import { motion } from "motion/react";
import { useApp } from "@/stores/appStore";
import { InputManager } from "@/game/core/InputManager";
import { MenuButton } from "../ui/primitives";
import { useSettings } from "@/stores/settingsStore";
import { useDebug } from "@/stores/debugStore";

export function PauseMenu() {
  const setPaused = useApp((s) => s.setPaused);
  const restart = useApp((s) => s.restartMatch);
  const openSettings = useApp((s) => s.openSettings);
  const quit = useApp((s) => s.quitToMenu);
  const debugOn = useSettings((s) => s.debugMode) || (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug"));
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-auto absolute inset-0 grid place-items-center bg-ink/60 backdrop-blur-md">
      <div className="w-full max-w-sm p-6">
        <div className="mb-4 px-6 font-display text-4xl font-bold">Paused</div>
        <MenuButton
          primary
          index={0}
          onClick={() => {
            InputManager.requestPointerLock();
            setPaused(false);
          }}
        >
          Resume
        </MenuButton>
        <MenuButton index={1} onClick={() => { InputManager.requestPointerLock(); restart(); }}>
          Restart
        </MenuButton>
        <MenuButton index={2} onClick={() => openSettings("game")}>
          Settings
        </MenuButton>
        {debugOn && (
          <MenuButton
            index={3}
            onClick={() => {
              // Unpause and open the debug panel; the mouse stays free to click it.
              useDebug.getState().set({ open: true });
              setPaused(false);
            }}
          >
            Debug
          </MenuButton>
        )}
        <MenuButton index={debugOn ? 4 : 3} onClick={quit}>
          Return to menu
        </MenuButton>
      </div>
    </motion.div>
  );
}
