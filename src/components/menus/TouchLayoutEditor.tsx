"use client";

import { useRef, useState } from "react";
import { useSettings } from "@/stores/settingsStore";
import { DEFAULT_TOUCH_LAYOUT, TOUCH_BUTTONS, clampPlacement, type TouchButtonId } from "@/game/core/touchLayout";
import { Button, cx } from "../ui/primitives";

/**
 * Full-screen editor for the touch buttons: drag a button to move it, tap it
 * to select and resize it with the slider. Changes save immediately.
 */
export function TouchLayoutEditor({ onClose }: { onClose: () => void }) {
  const layout = useSettings((s) => s.touchLayout);
  const global = useSettings((s) => s.touchButtonScale);
  const set = useSettings((s) => s.set);
  const [sel, setSel] = useState<TouchButtonId>("primary");
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: TouchButtonId; pointer: number; dx: number; dy: number } | null>(null);

  const update = (id: TouchButtonId, patch: Partial<(typeof layout)[TouchButtonId]>) => {
    const cur = useSettings.getState().touchLayout;
    set("touchLayout", { ...cur, [id]: clampPlacement({ ...cur[id], ...patch }) });
  };

  const onDown = (id: TouchButtonId) => (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    const p = layout[id];
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setSel(id);
    drag.current = { id, pointer: e.pointerId, dx: e.clientX - (r.left + p.x * r.width), dy: e.clientY - (r.top + p.y * r.height) };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const r = area.current!.getBoundingClientRect();
    update(d.id, { x: (e.clientX - d.dx - r.left) / r.width, y: (e.clientY - d.dy - r.top) / r.height });
  };
  const onUp = () => {
    drag.current = null;
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 bg-ink" style={{ touchAction: "none" }}>
      <div ref={area} className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#2a3a33_0%,#101214_75%)]" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        {/* Movement stick zone for reference. */}
        <div className="pointer-events-none absolute bottom-0 left-0 top-20 grid w-[42%] place-items-center border-r border-dashed border-white/10 text-xs uppercase tracking-[0.2em] text-white/25">
          Movement stick area
        </div>
        {(Object.keys(TOUCH_BUTTONS) as TouchButtonId[]).map((id) => {
          const info = TOUCH_BUTTONS[id];
          const p = layout[id];
          const size = info.size;
          return (
            <div
              key={id}
              onPointerDown={onDown(id)}
              className={cx(
                "absolute grid cursor-grab place-items-center text-center text-xs font-semibold text-chalk backdrop-blur-md",
                info.shape === "round" ? "rounded-full" : "rounded-full px-5",
                sel === id ? "border-2 border-accent bg-accent/25" : "border border-white/20 bg-white/12",
              )}
              style={{
                left: `${p.x * 100}%`,
                top: `${p.y * 100}%`,
                width: info.shape === "round" ? size : undefined,
                height: size,
                transform: `translate(-50%, -50%) scale(${p.scale * global})`,
                touchAction: "none",
              }}
            >
              {info.label}
            </div>
          );
        })}
      </div>

      <div className="glass absolute left-1/2 top-[max(1rem,env(safe-area-inset-top))] flex w-[min(44rem,92vw)] -translate-x-1/2 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-sm">
        <span className="font-semibold text-chalk">{TOUCH_BUTTONS[sel].label}</span>
        <label className="flex flex-1 items-center gap-3">
          <span className="text-mist">Size</span>
          <input
            type="range"
            min={0.6}
            max={1.8}
            step={0.05}
            value={layout[sel].scale}
            onChange={(e) => update(sel, { scale: Number(e.target.value) })}
            className="h-6 min-w-32 flex-1"
            style={{ ["--fill" as string]: `${((layout[sel].scale - 0.6) / 1.2) * 100}%` }}
          />
          <span className="tabular w-10 text-right">{Math.round(layout[sel].scale * 100)}%</span>
        </label>
        <Button variant="outline" onClick={() => update(sel, DEFAULT_TOUCH_LAYOUT[sel])}>
          Reset button
        </Button>
        <Button variant="outline" onClick={() => set("touchLayout", DEFAULT_TOUCH_LAYOUT)}>
          Reset all
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
        <p className="w-full text-xs text-mist">Drag buttons to move them. Tap one to select it and change its size.</p>
      </div>
    </div>
  );
}
