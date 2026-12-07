export function BootScreen({ label = "Loading" }: { label?: string }) {
  return (
    <div className="fixed inset-0 grid place-items-center bg-ink">
      <div className="text-center">
        <div className="font-display text-4xl font-bold tracking-tight">
          modulo<span className="text-accent">:</span> <span className="text-accent">Sport</span>
        </div>
        <div className="mx-auto mt-6 h-1 w-40 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 animate-[boot_1.1s_ease-in-out_infinite] rounded-full bg-accent" />
        </div>
        <div className="mt-3 text-xs uppercase tracking-[0.25em] text-mist">{label}</div>
      </div>
      <style>{`@keyframes boot{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}`}</style>
    </div>
  );
}
