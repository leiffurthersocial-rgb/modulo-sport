"use client";

import { useApp } from "@/stores/appStore";
import { CharacterRegistry } from "@/game/characters/CharacterRegistry";
import type { CharacterAttributes } from "@/game/characters/characterTypes";
import { Button, ScreenShell, click, cx } from "../ui/primitives";
import { abilityForSport } from "@/game/sports/abilityLookup";
import { passiveDef } from "@/game/characters/passives";
import { SportRegistry } from "@/game/sports/registry/sportRegistry";

const ATTRS: Array<keyof CharacterAttributes> = ["speed", "shooting", "passing", "jumping", "stamina", "agility"];

export function CharacterSelect() {
  const go = useApp((s) => s.go);
  const id = useApp((s) => s.selectedCharacterId);
  const select = useApp((s) => s.selectCharacter);
  const c = CharacterRegistry.get(id);
  const sportId = useApp((s) => s.setup.sportId);
  return (
    <ScreenShell
      kicker="Who are you today?"
      title="Character Select"
      onBack={() => go("menu")}
      wide
      actions={
        <Button variant="primary" sound="confirm" onClick={() => go("menu")}>
          Confirm
        </Button>
      }
    >
      <div className="flex h-full flex-col justify-between gap-4 md:flex-row">
        <div className="scroll-thin grid max-h-full grid-cols-4 content-start gap-2 overflow-y-auto md:w-80 md:grid-cols-2">
          {CharacterRegistry.all().map((ch) => (
            <button
              key={ch.id}
              onClick={() => {
                click("select");
                select(ch.id);
              }}
              className={cx("glass flex items-center gap-3 rounded-2xl p-3 text-left transition", ch.id === id && "border-accent")}
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl font-display font-bold text-ink" style={{ background: ch.appearance.primaryColor }}>
                {ch.jerseyNumber}
              </span>
              <span className="hidden min-w-0 flex-col sm:flex">
                <span className="truncate text-sm font-semibold">{ch.name}</span>
                {abilityForSport(ch, sportId) && (
                  <span className="truncate text-[11px]" style={{ color: abilityForSport(ch, sportId)!.color }}>
                    {abilityForSport(ch, sportId)!.name}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
        <div className="glass scroll-thin max-h-full w-full self-end overflow-y-auto rounded-3xl p-5 md:w-80">
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full" style={{ background: c.appearance.primaryColor }} />
            <span className="font-display text-2xl font-bold">{c.name}</span>
            <span className="ml-auto font-display text-2xl text-mist">#{c.jerseyNumber}</span>
          </div>
          <p className="mt-2 text-sm text-chalk/70">{c.description}</p>
          {(() => {
            const ab = abilityForSport(c, sportId);
            if (!ab) return null;
            return (
              <div className="mt-3 rounded-2xl border p-3" style={{ borderColor: `${ab.color}66`, background: `${ab.color}14` }}>
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-full font-display text-xs font-bold text-ink" style={{ background: ab.color }}>
                    {ab.glyph}
                  </span>
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-mist">{SportRegistry.get(sportId)?.name ?? "Sport"} ability</div>
                    <div className="font-display text-base font-bold" style={{ color: ab.color }}>
                      {ab.name}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-chalk/75">{ab.description}</p>
              </div>
            );
          })()}
          {(() => {
            const pv = passiveDef(c);
            if (!pv) return null;
            return (
              <div className="mt-2 flex items-start gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-mist">Passive</span>
                <div>
                  <div className="text-sm font-bold text-chalk">{pv.name}</div>
                  <p className="text-xs leading-relaxed text-chalk/75">{pv.description}</p>
                </div>
              </div>
            );
          })()}
          <div className="mt-3 space-y-1.5">
            {ATTRS.map((a) => (
              <div key={a} className="flex items-center gap-3 text-xs">
                <span className="w-16 capitalize text-mist">{a}</span>
                <div className="h-1.5 flex-1 rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${c.attributes[a]}%` }} />
                </div>
                <span className="tabular w-6 text-right">{c.attributes[a]}</span>
              </div>
            ))}
          </div>
          {c.placeholder && <div className="mt-3 text-[11px] text-mist">Placeholder slot — name, look, attributes and ability will be set from your real classmates.</div>}
        </div>
      </div>
    </ScreenShell>
  );
}
