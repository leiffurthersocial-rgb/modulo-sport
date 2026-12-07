# modulo: Sport

First-person 3D PE-class sports game for the browser. Handball and volleyball are playable; basketball and football are prepared as locked modules.

Built with Next.js, TypeScript, React Three Fiber / Three.js, Rapier physics, Zustand, Tailwind and Motion. Targets iPad Safari (landscape, touch) and desktop Safari / Chrome.

## Run locally

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open http://localhost:3000. To test on an iPad in the same Wi-Fi, run `npm run dev -- -H 0.0.0.0` and open `http://<your-computer-ip>:3000`.

Production build:

```bash
npm run build
npm run start
```

`npm run typecheck` runs the TypeScript checker on its own.

## Deploy to Vercel

1. Push the repository to GitHub.
2. On vercel.com → **Add New… → Project**, import the repository. The framework is detected as Next.js; keep the defaults (build `next build`, no environment variables needed).
3. Deploy. Every push to the production branch redeploys; other branches get preview URLs.

Or from the terminal: `npx vercel` (preview) and `npx vercel --prod`.

## Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move | WASD | Left joystick |
| Look | Mouse | Swipe on the right half |
| Sprint | Shift | Sprint button |
| Shoot (hold to charge, keep aiming) | Left click or F | Shoot button (drag to aim while holding) |
| Pass / call for ball | Right click or Q (ring shows who receives) | Pass button |
| Character ability | C | Ability button (glows when charged) |
| Jump / jump shot | Space | Jump button |
| Pause | Esc or P | Pause button |

Key bindings and sensitivities can be changed in Settings.

**Battery saver** (Settings → Graphics): caps the game at 30 fps (15 fps in menus / paused), renders at a lower resolution, and turns off shadows, reflections and anti-aliasing — for long sessions on iPad or a laptop on battery.

**Volleyball:** hold Shoot to serve (longer = harder). In a rally, hold Shoot (hit) or Pass while the ball comes in and release to play it: more charge = harder spike / drive or a higher pass; a quick tap on a spike is a tip. Keep holding and you play it automatically at the best moment. A spinning marker shows where your shot will land (red = into the net). Pass goes to the teammate you look at, or to the floor spot you aim at; in 1v1 you set yourself and may play all three touches. Tap Pass away from the ball to call for a set. Jumping at the net blocks automatically. The ring on the floor shows where the ball lands — lime means it's yours.

**Debug mode:** turn it on in Settings → Graphics, then open it from the pause menu (Pause → Debug) or press `` ` `` in game. Time scale, freeze AI, infinite stamina, auto-charge abilities, collider view, greybox (no textures), plus per-sport commands (give ball, set to me, spike at me, pick any ability, teleports, score). Add `?debug` to the URL to expose `window.__sim` for tinkering.

## Character abilities (handball)

Every character has one signature ability (set per slot in `roster.ts` → `abilities.handball`). Abilities charge over time and faster with good plays (completed passes, steals, interceptions, goals). Only the player uses abilities for now (`AI_USES_ABILITIES` turns them on for AI players too).

| Ability | Effect |
| --- | --- |
| Rocket Arm | Next shot ~45% faster with a fire trail; keepers rarely save it |
| Banana Curve | Next shot or pass curls hard; strafe while throwing to choose the side |
| Bulldozer | 5 s: faster, unstealable, no step limit, knocks defenders aside |
| Blink | Instant 4–5 m dash; adjacent defenders stumble |
| Sky Hook | Huge floaty jump with slow motion while holding the ball — fly over the 6 m line |
| Magnet Hands | 6 s: loose balls and passes bend to you, catches never fail, steals almost always work |
| Playmaker | 7 s: laser passes; the receiver gets a Hot Hand (deadly next shot) |
| Focus | 4 s bullet time: the world slows to a third, you don't |

Tuning lives in `src/game/sports/handball/handballAbilities.ts`.

## Character abilities (volleyball)

Set per slot in `roster.ts` → `abilities.volleyball`. Kills, aces, blocks and digs charge them faster; tuning in `src/game/sports/volleyball/volleyballAbilities.ts` and `VolleyballSim.ts`.

| Ability | Effect |
| --- | --- |
| Thunder Spike | Next serve or spike ~35% faster, can't be blocked, often shanked |
| Knuckle Float | Next serve / hit wobbles in the air — the AI misreads it |
| The Wall | 8 s: huge block reach at the net, even without jumping; blocked balls drop straight down |
| Pancake Dive | Dash to where the ball will land, with extra reach |
| Sky Spike | Huge floaty jump with slow motion; that spike can't be blocked |
| Magnet Dig | Double reach, balls bend to your hands, perfect passes |
| Perfect Set | Perfect sets; the hitter (you or a teammate) gets a Hot Hand spike |
| Focus | Bullet time: the world slows to a third, you don't |

## Project layout

```
src/
  app/                  Next.js entry (the game itself is client-only)
  components/           React UI: menus, HUD, touch controls
  stores/               Zustand stores (app flow, settings, match HUD state)
  data/
    environment/        gym.default.ts — the whole gym as config
    characters/         roster.ts — character slots
    assets/             manifest.ts — every third-party asset and its licence
  game/
    core/               input, audio, camera effects, quality presets, physics groups
    environment/        gym builder (merged geometry + colliders), markings, features
    player/             first-person controller
    characters/         character registry, avatars (GLB + kit shader, or fallback mannequin)
    sports/
      registry/         sport registry; each sport is a self-contained module
      handball/         rules, simulation, AI, modes, ball, goals
      volleyball/                 VolleyballSim (custom ball physics + AI), scene, abilities
      basketball|football/        locked "coming soon" definitions
assets-src/             untouched source files (not served)
public/assets/          optimised runtime assets
```

Game logic (simulation, AI, rules) lives in plain TypeScript classes outside React; React components only render and forward input.

## Customising

- **Gym:** edit `src/data/environment/gym.default.ts` (dimensions, walls, doors, windows, equipment, materials, lighting, court-line layers). Add `models` entries to replace any greybox part with your own GLB.
- **Characters:** edit `src/data/characters/roster.ts`. Each slot has a name, description, colours, height, build, hair (`Hair_SimpleParted`, `Hair_Buzzed`, `Hair_Beard`, combinable), hair colour, skin tone, shoe colour and attributes (50 = neutral). All slots share one neutral athlete body (Quaternius Universal Base Characters, CC0) wearing a team-coloured kit, animated with Universal Animation Library 1 + 2 clips. Give a slot its own `model` (GLB in `public/assets/models/characters/`) and map its clip names to replace it.

### Rebuilding the athlete assets

`tools/build-athletes.mjs` turns the sources in `assets-src/quaternius-ubc`, `quaternius-ual` and `quaternius-ual2` into `athlete_m.glb` (body + hair variants), `athlete_m_kit.png` (the kit mask, generated from the body's rest pose) and `athlete_anims.glb` (the selected clips). Edit the clip list in the script to add animations.

```bash
npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
```

```bash
node tools/build-athletes.mjs
```
- **Sports:** a new sport is a folder in `src/game/sports/` exporting a `SportDefinition`, registered in `registry/sportRegistry.ts`.

### Optimising a new GLB

```bash
npx @gltf-transform/cli resample in.glb tmp.glb
npx @gltf-transform/cli meshopt tmp.glb out.glb
```

Meshopt-compressed files load without any extra decoder setup.

## Assets & licences

All third-party assets are listed with source, author and licence in `src/data/assets/manifest.ts`, and shown in-game under **Credits**. Assets requiring attribution (CC-BY) are credited there.
