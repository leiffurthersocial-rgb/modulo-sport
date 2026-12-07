"use client";

import { useEffect, useReducer, useState } from "react";
import { useDebug } from "@/stores/debugStore";
import { DebugRegistry } from "@/game/core/debug/DebugRegistry";
import { InputManager } from "@/game/core/InputManager";
import { cx } from "../ui/primitives";

/**
 * In-game test panel. Toggle with ` (Backquote) when Debug mode is on.
 * Opening it releases the mouse so buttons can be clicked; the game keeps
 * running (use the time-scale buttons to slow or freeze it).
 */
export function DebugPanel({ touch }: { touch: boolean }) {
  const d = useDebug();
  const [, force] = useReducer((x: number) => x + 1, 0);
  const [info, setInfo] = useState<Array<[string, string]>>([]);

  useEffect(() => DebugRegistry.subscribe(force), []);
  useEffect(() => {
    if (!d.open) return;
    const id = window.setInterval(() => {
      setInfo(DebugRegistry.info?.() ?? []);
      force();
    }, 250);
    return () => window.clearInterval(id);
  }, [d.open]);

  if (!d.open) {
    return (
      <button
        onClick={() => {
          d.set({ open: true });
          InputManager.exitPointerLock();
        }}
        className="glass pointer-events-auto absolute left-1/2 top-[4.5rem] -translate-x-1/2 rounded-full px-3 py-1 font-mono text-[11px] text-mist"
      >
        DEBUG {touch ? "· tap to open" : "· ` to open"}
      </button>
    );
  }

  const groups = new Map<string, typeof DebugRegistry.commands>();
  for (const c of DebugRegistry.commands) {
    if (!groups.has(c.group)) groups.set(c.group, []);
    groups.get(c.group)!.push(c);
  }

  return (
    <div className="scroll-thin pointer-events-auto absolute right-3 top-3 max-h-[calc(100%-1.5rem)] w-80 overflow-y-auto rounded-2xl border border-white/10 bg-ink/90 p-3 font-mono text-[11px] text-chalk shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold tracking-widest text-accent">DEBUG</span>
        <button
          className="rounded-md bg-white/10 px-2 py-0.5 hover:bg-white/20"
          onClick={() => {
            d.set({ open: false });
            if (!touch) InputManager.requestPointerLock();
          }}
        >
          close (`)
        </button>
      </div>

      {info.length > 0 && (
        <div className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-lg bg-white/5 p-2">
          {info.map(([k, v]) => (
            <div key={k} className="contents">
              <span className="text-mist">{k}</span>
              <span className="truncate text-right">{v}</span>
            </div>
          ))}
        </div>
      )}

      <Section title="Time">
        {[0, 0.25, 0.5, 1, 2].map((t) => (
          <Btn key={t} active={d.timeScale === t} onClick={() => d.set({ timeScale: t })}>
            {t === 0 ? "freeze" : `${t}×`}
          </Btn>
        ))}
      </Section>
      <Section title="Cheats">
        <Btn active={d.aiFrozen} onClick={() => d.set({ aiFrozen: !d.aiFrozen })}>
          freeze AI
        </Btn>
        <Btn active={d.infiniteStamina} onClick={() => d.set({ infiniteStamina: !d.infiniteStamina })}>
          ∞ stamina
        </Btn>
        <Btn active={d.autoCharge} onClick={() => d.set({ autoCharge: !d.autoCharge })}>
          ∞ ability
        </Btn>
        <Btn active={d.physicsDebug} onClick={() => d.set({ physicsDebug: !d.physicsDebug })}>
          colliders
        </Btn>
      </Section>
      {[...groups.entries()].map(([g, cmds]) => (
        <Section key={g} title={g}>
          {cmds.map((c) => (
            <Btn key={c.label} active={c.active?.()} onClick={c.run}>
              {c.label}
            </Btn>
          ))}
        </Section>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-2">
      <div className="mb-1 text-[10px] uppercase tracking-widest text-mist">{title}</div>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

function Btn({ children, onClick, active }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className={cx("rounded-md px-2 py-1 transition", active ? "bg-accent text-ink" : "bg-white/10 hover:bg-white/20")}>
      {children}
    </button>
  );
}
