"use client";

import { motion } from "motion/react";
import { useApp } from "@/stores/appStore";
import { levelFromXp, useProgress } from "@/stores/progressStore";
import { CharacterRegistry } from "@/game/characters/CharacterRegistry";
import { SportRegistry } from "@/game/sports/registry/sportRegistry";
import { MenuButton, screenMotion } from "../ui/primitives";

export function MainMenu() {
  const go = useApp((s) => s.go);
  const openSettings = useApp((s) => s.openSettings);
  const charId = useApp((s) => s.selectedCharacterId);
  const sportId = useApp((s) => s.setup.sportId);
  const character = CharacterRegistry.get(charId);
  const sport = SportRegistry.get(sportId);

  return (
    <motion.div {...screenMotion} className="pointer-events-auto absolute inset-0 flex bg-gradient-to-r from-ink/90 via-ink/50 to-transparent">
      <div className="flex h-full w-full max-w-md flex-col justify-center gap-10 p-8 pl-[max(2rem,env(safe-area-inset-left))] md:p-14">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <div className="text-xs font-semibold uppercase tracking-[0.3em] text-mist">PE class · Season 1</div>
          <h1 className="mt-2 font-display text-6xl font-bold leading-none tracking-tighter md:text-7xl">
            modulo<span className="text-accent">:</span>
            <br />
            <span className="text-accent">Sport</span>
          </h1>
        </motion.div>
        <nav className="-ml-6 flex flex-col gap-1">
          <MenuButton primary index={0} onClick={() => go("play")} hint={sport?.name}>
            Play
          </MenuButton>
          <MenuButton index={1} onClick={() => go("characters")} hint={character.name}>
            Character Select
          </MenuButton>
          <MenuButton index={2} onClick={() => go("sports")}>
            Sports
          </MenuButton>
          <MenuButton index={3} onClick={() => openSettings("menu")}>
            Settings
          </MenuButton>
          <MenuButton index={4} onClick={() => go("credits")}>
            Credits
          </MenuButton>
        </nav>
        <div className="text-xs text-mist">
          PE class · {CharacterRegistry.all().length} classmates · <PlayerLevel />
        </div>
      </div>
    </motion.div>
  );
}

function PlayerLevel() {
  const xp = useProgress((s) => s.xp);
  const { level, into, need } = levelFromXp(xp);
  return (
    <span className="text-chalk">
      Level {level} <span className="text-mist">({into}/{need} XP)</span>
    </span>
  );
}
