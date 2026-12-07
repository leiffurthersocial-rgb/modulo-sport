# modulo: Sport

First-person 3D PE-class sports game for the browser. Handball is playable; volleyball, basketball and football are prepared as locked modules.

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
| Jump / jump shot | Space | Jump button |
| Pause | Esc or P | Pause button |

Key bindings and sensitivities can be changed in Settings.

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
    characters/         character registry and avatars (GLB or fallback mannequin)
    sports/
      registry/         sport registry; each sport is a self-contained module
      handball/         rules, simulation, AI, modes, ball, goals
      volleyball|basketball|football/   locked "coming soon" definitions
assets-src/             untouched source files (not served)
public/assets/          optimised runtime assets
```

Game logic (simulation, AI, rules) lives in plain TypeScript classes outside React; React components only render and forward input.

## Customising

- **Gym:** edit `src/data/environment/gym.default.ts` (dimensions, walls, doors, windows, equipment, materials, lighting, court-line layers). Add `models` entries to replace any greybox part with your own GLB.
- **Characters:** edit `src/data/characters/roster.ts`. Each slot has a name, description, colours, height, build and attributes (50 = neutral). Give a slot its own `model` (GLB in `public/assets/models/characters/`) and map its animation clip names to switch from the shared mannequin.
- **Sports:** a new sport is a folder in `src/game/sports/` exporting a `SportDefinition`, registered in `registry/sportRegistry.ts`.

### Optimising a new GLB

```bash
npx @gltf-transform/cli resample in.glb tmp.glb
npx @gltf-transform/cli meshopt tmp.glb out.glb
```

Meshopt-compressed files load without any extra decoder setup.

## Assets & licences

All third-party assets are listed with source, author and licence in `src/data/assets/manifest.ts`, and shown in-game under **Credits**. Assets requiring attribution (CC-BY) are credited there.
