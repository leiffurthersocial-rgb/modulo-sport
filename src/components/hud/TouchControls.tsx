"use client";

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";

/**
 * Failsafe: runs `cb` when no finger is left on the screen. iPadOS sometimes
 * ends a touch (system swipe, notification, palm rejection) without sending
 * pointerup / pointercancel to the element that captured it; without this a
 * stick or button could stay "held" forever.
 */
/** Pointer capture can throw if the touch already ended; never let that abort a handler. */
function capture(e: RPointerEvent) {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    /* pointer already gone */
  }
}

function useAllFingersUp(cb: () => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    const check = (e: TouchEvent) => {
      if (e.touches.length === 0) ref.current();
    };
    window.addEventListener("touchend", check, { passive: true });
    window.addEventListener("touchcancel", check, { passive: true });
    return () => {
      window.removeEventListener("touchend", check);
      window.removeEventListener("touchcancel", check);
    };
  }, []);
}
import { InputManager, type GameAction } from "@/game/core/InputManager";
import { useMatch } from "@/stores/matchStore";
import { useApp } from "@/stores/appStore";
import { cx } from "../ui/primitives";
import { useSettings } from "@/stores/settingsStore";
import type { TouchButtonId } from "@/game/core/touchLayout";

/**
 * Landscape iPad controls: floating left joystick (spawns where the thumb
 * lands), right-side swipe-to-look, and large context-sensitive buttons.
 */
export function TouchControls() {
  const hasBall = useMatch((s) => s.hasBall);
  const carry = useMatch((s) => s.carryRule);
  const charge = useMatch((s) => s.charge);
  const labels = useMatch((s) => s.actionLabels);
  const setPaused = useApp((s) => s.setPaused);
  return (
    <div className="pointer-events-none absolute inset-0 select-none" style={{ touchAction: "none" }}>
      <Joystick />
      <LookArea />
      <Placed id="ability">
        <AbilityButton />
      </Placed>
      <Placed id="pass">
        {labels ? (
          <ActionButton action="pass" size="md" label={labels.pass} />
        ) : hasBall ? (
          <ActionButton action="pass" size="md" label="Pass" />
        ) : (
          <ActionButton action="interact" size="md" label="Grab" />
        )}
      </Placed>
      <Placed id="jump">
        <ActionButton action="jump" size="sm" label={labels?.jump ?? "Jump"} />
      </Placed>
      <Placed id="primary">
        <ActionButton action="primary" size="lg" label={labels ? labels.primary : hasBall ? "Shoot" : "Steal"} accent charge={charge} />
      </Placed>
      <button
        onPointerDown={() => setPaused(true)}
        className="glass pointer-events-auto absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] grid h-12 w-12 place-items-center rounded-full text-lg"
        aria-label="Pause"
      >
        ❚❚
      </button>
      <Placed id="sprint">
        <ActionButtonSprint />
      </Placed>
    </div>
  );
}

/** Positions a touch button where the player put it (Settings → Controls → Touch). */
function Placed({ id, children }: { id: TouchButtonId; children: ReactNode }) {
  const p = useSettings((s) => s.touchLayout[id]);
  const g = useSettings((s) => s.touchButtonScale);
  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(-50%, -50%) scale(${p.scale * g})` }}
    >
      {children}
    </div>
  );
}

function ActionButton({ action, label, size, accent, charge = 0 }: { action: GameAction; label: string; size: "sm" | "md" | "lg"; accent?: boolean; charge?: number }) {
  const [down, setDown] = useState(false);
  // While a button is held, dragging the same finger keeps steering the camera
  // (aim a charged shot without letting go).
  const last = useRef<{ id: number; x: number; y: number } | null>(null);
  const dim = size === "lg" ? "h-28 w-28 text-base" : size === "md" ? "h-20 w-20 text-sm" : "h-16 w-16 text-xs";
  const press = (e: RPointerEvent) => {
    capture(e);
    last.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setDown(true);
    InputManager.setVirtual(action, true);
  };
  const move = (e: RPointerEvent) => {
    const l = last.current;
    if (!l || l.id !== e.pointerId) return;
    InputManager.addTouchLook(e.clientX - l.x, e.clientY - l.y);
    l.x = e.clientX;
    l.y = e.clientY;
  };
  const release = () => {
    last.current = null;
    setDown(false);
    InputManager.setVirtual(action, false);
  };
  useAllFingersUp(() => {
    if (last.current) release();
  });
  // Unmounted while held (pause, label swap): don't leave the action down.
  useEffect(() => () => InputManager.setVirtual(action, false), [action]);
  return (
    <button
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      className={cx(
        "pointer-events-auto relative grid place-items-center rounded-full font-semibold backdrop-blur-md transition-transform",
        dim,
        accent ? "bg-accent/85 text-ink" : "border border-white/15 bg-white/12 text-chalk",
        down && "scale-90",
      )}
      style={{ touchAction: "none" }}
    >
      {charge > 0 && (
        <span className="absolute inset-0 rounded-full border-4 border-white" style={{ clipPath: `inset(${(1 - charge) * 100}% 0 0 0)` }} />
      )}
      {label}
    </button>
  );
}

function ActionButtonSprint() {
  const [on, setOn] = useState(false);
  return (
    <button
      onPointerDown={() => {
        const next = !on;
        setOn(next);
        InputManager.setVirtual("sprint", next);
      }}
      className={cx(
        "pointer-events-auto h-12 whitespace-nowrap rounded-full px-5 text-xs font-semibold backdrop-blur-md",
        on ? "bg-chalk text-ink" : "border border-white/15 bg-white/10",
      )}
      style={{ touchAction: "none" }}
    >
      Sprint {on ? "on" : "off"}
    </button>
  );
}

function Joystick() {
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const id = useRef<number | null>(null);
  const stickScale = useSettings((s) => s.stickScale);
  const R = 64 * stickScale;
  const onDown = (e: RPointerEvent) => {
    // A new thumb always takes over. (Refusing it while an old pointer was
    // still registered meant a missed pointerup locked the stick in one
    // direction until the match ended.)
    id.current = e.pointerId;
    InputManager.setTouchMove(0, 0);
    capture(e);
    setOrigin({ x: e.clientX, y: e.clientY });
    setKnob({ x: 0, y: 0 });
  };
  const onMove = (e: RPointerEvent) => {
    if (e.pointerId !== id.current || !origin) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > R) {
      dx = (dx / len) * R;
      dy = (dy / len) * R;
    }
    setKnob({ x: dx, y: dy });
    InputManager.setTouchMove(dx / R, -dy / R);
  };
  const end = () => {
    id.current = null;
    setOrigin(null);
    setKnob({ x: 0, y: 0 });
    InputManager.setTouchMove(0, 0);
  };
  const onUp = (e: RPointerEvent) => {
    if (e.pointerId !== id.current) return;
    end();
  };
  useAllFingersUp(() => {
    if (id.current !== null) end();
  });
  useEffect(() => () => InputManager.setTouchMove(0, 0), []);
  return (
    <div
      className="pointer-events-auto absolute bottom-0 left-0 top-20 w-[42%]"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      style={{ touchAction: "none" }}
    >
      {!origin && <Hint className="bottom-10 left-10">Move</Hint>}
      {origin && (
        <div className="absolute" style={{ left: origin.x, top: origin.y - 80 }}>
          <div className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-white/8 backdrop-blur-sm" style={{ width: R * 2.2, height: R * 2.2 }} />
          <div className="absolute rounded-full bg-chalk/80" style={{ width: 64 * stickScale, height: 64 * stickScale, transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }} />
        </div>
      )}
    </div>
  );
}

function LookArea() {
  const last = useRef<Map<number, { x: number; y: number }>>(new Map());
  return (
    <div
      className="pointer-events-auto absolute bottom-0 right-0 top-20 w-[58%]"
      onPointerDown={(e) => {
        capture(e);
        last.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        const p = last.current.get(e.pointerId);
        if (!p) return;
        InputManager.addTouchLook(e.clientX - p.x, e.clientY - p.y);
        last.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }}
      onPointerUp={(e) => last.current.delete(e.pointerId)}
      onPointerCancel={(e) => last.current.delete(e.pointerId)}
      onLostPointerCapture={(e) => last.current.delete(e.pointerId)}
      style={{ touchAction: "none" }}
    >
      <Hint className="right-[45%] top-1/3">Drag to look</Hint>
    </div>
  );
}

function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("pointer-events-none absolute text-xs font-semibold uppercase tracking-[0.2em] text-white/25", className)}>{children}</div>;
}

/** Ability button: glyph inside a charge ring, glows when ready. */
function AbilityButton() {
  const glyph = useMatch((s) => s.abilityGlyph);
  const color = useMatch((s) => s.abilityColor);
  const charge = useMatch((s) => s.abilityCharge);
  const left = useMatch((s) => s.abilityLeft);
  const armed = useMatch((s) => s.abilityArmed);
  if (!glyph) return null;
  const ready = charge >= 1 && left === 0 && !armed;
  const active = left > 0 || armed;
  const fill = active ? (armed && left === 0 ? 1 : left) : charge;
  return (
    <button
      onPointerDown={(e) => {
        capture(e);
        InputManager.setVirtual("ability", true);
      }}
      onPointerUp={() => InputManager.setVirtual("ability", false)}
      onPointerCancel={() => InputManager.setVirtual("ability", false)}
      onLostPointerCapture={() => InputManager.setVirtual("ability", false)}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto relative grid h-16 w-16 place-items-center rounded-full font-display text-base font-bold backdrop-blur-md"
      style={{
        touchAction: "none",
        background: ready ? color : "rgba(255,255,255,0.1)",
        color: ready ? "#0e1013" : active ? color : "rgba(255,255,255,0.7)",
        boxShadow: ready || active ? `0 0 18px ${color}` : undefined,
      }}
      aria-label="Ability"
    >
      <span
        className="absolute inset-0 rounded-full"
        style={{ background: `conic-gradient(${color} ${fill * 360}deg, transparent 0)`, mask: "radial-gradient(circle, transparent 62%, #000 64%)", WebkitMask: "radial-gradient(circle, transparent 62%, #000 64%)" }}
      />
      {glyph}
    </button>
  );
}
