"use client";

import { useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { InputManager, type GameAction } from "@/game/core/InputManager";
import { useMatch } from "@/stores/matchStore";
import { useApp } from "@/stores/appStore";
import { cx } from "../ui/primitives";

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
      <div className="pointer-events-none absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-[max(1.5rem,env(safe-area-inset-right))] grid grid-cols-[auto_auto] items-end gap-3">
        <div className="flex flex-col gap-3">
          <AbilityButton />
          {hasBall && carry === "school" && <ActionButton action="dribble" size="sm" label="Dribble" />}
          {labels ? (
            <ActionButton action="pass" size="md" label={labels.pass} />
          ) : hasBall ? (
            <ActionButton action="pass" size="md" label="Pass" />
          ) : (
            <ActionButton action="interact" size="md" label="Grab" />
          )}
          <ActionButton action="jump" size="sm" label="Jump" />
        </div>
        <ActionButton action="primary" size="lg" label={labels ? labels.primary : hasBall ? "Shoot" : "Steal"} accent charge={charge} />
      </div>
      <button
        onPointerDown={() => setPaused(true)}
        className="glass pointer-events-auto absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] grid h-12 w-12 place-items-center rounded-full text-lg"
        aria-label="Pause"
      >
        ❚❚
      </button>
      <ActionButtonSprint />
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
    e.currentTarget.setPointerCapture(e.pointerId);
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
  return (
    <button
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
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
        "pointer-events-auto absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-1/2 h-12 -translate-x-1/2 rounded-full px-5 text-xs font-semibold backdrop-blur-md",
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
  const R = 64;
  const onDown = (e: RPointerEvent) => {
    if (id.current !== null) return;
    id.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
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
  const onUp = (e: RPointerEvent) => {
    if (e.pointerId !== id.current) return;
    id.current = null;
    setOrigin(null);
    InputManager.setTouchMove(0, 0);
  };
  return (
    <div
      className="pointer-events-auto absolute bottom-0 left-0 top-20 w-[42%]"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      style={{ touchAction: "none" }}
    >
      {!origin && <Hint className="bottom-10 left-10">Move</Hint>}
      {origin && (
        <div className="absolute" style={{ left: origin.x, top: origin.y - 80 }}>
          <div className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-white/8 backdrop-blur-sm" style={{ width: R * 2.2, height: R * 2.2 }} />
          <div className="absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full bg-chalk/80" style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }} />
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
        e.currentTarget.setPointerCapture(e.pointerId);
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
        e.currentTarget.setPointerCapture(e.pointerId);
        InputManager.setVirtual("ability", true);
      }}
      onPointerUp={() => InputManager.setVirtual("ability", false)}
      onPointerCancel={() => InputManager.setVirtual("ability", false)}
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
