"use client";

import { useApp } from "@/stores/appStore";
import { ASSETS } from "@/data/assets/manifest";
import { ScreenShell } from "../ui/primitives";

export function Credits() {
  const go = useApp((s) => s.go);
  return (
    <ScreenShell kicker="Thank you" title="Credits" onBack={() => go("menu")}>
      <div className="glass scroll-thin h-full overflow-y-auto rounded-3xl p-6">
        <p className="text-sm text-chalk/80">
          <b className="text-chalk">modulo: Sport</b> — a game about our PE class. Built with Next.js, React Three Fiber, Three.js, Rapier, Zustand, Tailwind CSS and Motion.
        </p>
        <h2 className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-mist">Third-party assets</h2>
        <ul className="mt-2 divide-y divide-white/5">
          {ASSETS.map((a) => (
            <li key={a.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{a.name}</span>
                <span className="rounded-full bg-white/8 px-2 py-0.5 text-xs">{a.license}</span>
              </div>
              <div className="text-xs text-mist">
                {a.author} · {a.source}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </ScreenShell>
  );
}
