"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { AudioManager } from "@/game/core/audio/AudioManager";

export const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

export const screenMotion = {
  initial: { opacity: 0, y: 14, filter: "blur(6px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -10, filter: "blur(6px)" },
  transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
};

export function click(kind: "click" | "back" | "confirm" | "toggle" | "start" | "select" = "click") {
  AudioManager.unlock();
  AudioManager.ui_(kind);
}

export function MenuButton({
  children,
  onClick,
  primary,
  disabled,
  hint,
  index = 0,
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  hint?: string;
  index?: number;
}) {
  return (
    <motion.button
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: 0.05 + index * 0.05, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileHover={disabled ? undefined : { x: 6 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      disabled={disabled}
      onClick={() => {
        click(primary ? "start" : "click");
        onClick?.();
      }}
      className={cx(
        "group flex w-full items-center justify-between rounded-2xl px-6 py-4 text-left font-display text-2xl font-semibold tracking-tight transition-colors md:text-3xl",
        primary ? "bg-accent text-ink hover:bg-white" : "text-chalk hover:bg-white/8",
        disabled && "cursor-not-allowed opacity-40",
      )}
    >
      <span>{children}</span>
      {hint && <span className={cx("text-sm font-medium", primary ? "text-ink/60" : "text-mist")}>{hint}</span>}
    </motion.button>
  );
}

export function Button({
  children,
  onClick,
  variant = "ghost",
  className,
  disabled,
  sound = "click",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "outline";
  className?: string;
  disabled?: boolean;
  sound?: "click" | "back" | "confirm" | "start";
}) {
  return (
    <motion.button
      whileTap={disabled ? undefined : { scale: 0.97 }}
      disabled={disabled}
      onClick={() => {
        click(sound);
        onClick?.();
      }}
      className={cx(
        "rounded-full px-6 py-3 text-base font-semibold transition-colors",
        variant === "primary" && "bg-accent text-ink hover:bg-white",
        variant === "ghost" && "bg-white/8 text-chalk hover:bg-white/14",
        variant === "outline" && "border border-white/15 text-chalk hover:bg-white/8",
        disabled && "cursor-not-allowed opacity-40",
        className,
      )}
    >
      {children}
    </motion.button>
  );
}

export function ScreenShell({
  title,
  kicker,
  onBack,
  children,
  actions,
  wide,
}: {
  title: string;
  kicker?: string;
  onBack: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}) {
  return (
    <motion.div {...screenMotion} className="pointer-events-auto absolute inset-0 flex flex-col bg-gradient-to-r from-ink/85 via-ink/55 to-ink/20 p-6 pt-[max(1.5rem,env(safe-area-inset-top))] md:p-10">
      <header className="flex items-center gap-4">
        <button
          onClick={() => {
            click("back");
            onBack();
          }}
          className="grid h-12 w-12 place-items-center rounded-full bg-white/8 text-xl hover:bg-white/15"
          aria-label="Back"
        >
          ←
        </button>
        <div>
          {kicker && <div className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">{kicker}</div>}
          <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
        </div>
        <div className="ml-auto flex gap-3">{actions}</div>
      </header>
      <div className={cx("mt-6 min-h-0 flex-1", wide ? "w-full" : "w-full max-w-3xl")}>{children}</div>
    </motion.div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <label className="flex items-center gap-4 py-2.5">
      <span className="w-44 shrink-0 text-sm text-chalk/80">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-8 flex-1"
        style={{ ["--fill" as string]: `${fill}%` }}
      />
      <span className="tabular w-14 text-right text-sm text-mist">{format ? format(value) : value.toFixed(2)}</span>
    </label>
  );
}

export function Toggle({ label, value, onChange, note }: { label: string; value: boolean; onChange: (v: boolean) => void; note?: string }) {
  return (
    <button
      onClick={() => {
        click("toggle");
        onChange(!value);
      }}
      className="flex w-full items-center gap-4 py-2.5 text-left"
    >
      <span className="flex-1">
        <span className="block text-sm text-chalk/80">{label}</span>
        {note && <span className="block text-xs text-mist">{note}</span>}
      </span>
      <span className={cx("relative h-7 w-12 rounded-full transition-colors", value ? "bg-accent" : "bg-white/15")}>
        <motion.span layout className={cx("absolute top-1 h-5 w-5 rounded-full", value ? "right-1 bg-ink" : "left-1 bg-chalk")} />
      </span>
    </button>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: Array<{ value: T; label: string; disabled?: boolean }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4 py-2.5">
      {label && <span className="w-44 shrink-0 text-sm text-chalk/80">{label}</span>}
      <div className="flex flex-1 flex-wrap gap-1 rounded-full bg-white/6 p-1">
        {options.map((o) => (
          <button
            key={String(o.value)}
            disabled={o.disabled}
            onClick={() => {
              click("toggle");
              onChange(o.value);
            }}
            className={cx(
              "min-w-14 flex-1 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              o.value === value ? "bg-chalk text-ink" : "text-chalk/70 hover:text-chalk",
              o.disabled && "opacity-30",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-1 mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-mist first:mt-0">{children}</h2>;
}
