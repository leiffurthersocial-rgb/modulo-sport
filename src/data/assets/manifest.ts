/**
 * Asset manifest — every third-party file shipped with the game, with its
 * source and licence. All assets are stored locally under /public/assets;
 * nothing is loaded from external URLs at runtime.
 *
 * Keep this list in sync with ASSETS.md. The Credits screen renders it.
 */

export type License = "CC0-1.0" | "CC-BY-3.0" | "CC-BY-4.0" | "OFL-1.1" | "Original";

export interface AssetRecord {
  id: string;
  kind: "texture" | "audio" | "model" | "font";
  name: string;
  files: string[];
  source: string;
  author: string;
  license: License;
  attributionRequired: boolean;
  notes?: string;
}

export const ASSETS: AssetRecord[] = [
  {
    id: "model-ual-mannequin",
    kind: "model",
    name: "Universal Animation Library — Standard mannequin (Quaternius)",
    files: ["/assets/models/characters/ual_mannequin.glb"],
    source: "https://quaternius.itch.io/universal-animation-library",
    author: "Quaternius",
    license: "CC0-1.0",
    attributionRequired: false,
    notes:
      "Rigged neutral mannequin + 43 clips. Resampled and meshopt-compressed (7.6 MB → 2.3 MB); untouched originals live in assets-src/quaternius-ual/.",
  },
  {
    id: "tex-floor",
    kind: "texture",
    name: "Laminate Floor 02 (Poly Haven)",
    files: [
      "/assets/textures/floor/gym_floor_diff.jpg",
      "/assets/textures/floor/gym_floor_nor.jpg",
      "/assets/textures/floor/gym_floor_rough.jpg",
    ],
    source: "https://polyhaven.com/a/laminate_floor_02",
    author: "Dario Barresi, Charlotte Baglioni",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "1k JPG, brightened/desaturated to read as a sports-hall floor.",
  },
  {
    id: "tex-wall",
    kind: "texture",
    name: "Painted Plaster Wall (Poly Haven)",
    files: ["/assets/textures/wall/plaster2_diff.jpg", "/assets/textures/wall/plaster2_nor.jpg"],
    source: "https://polyhaven.com/a/painted_plaster_wall",
    author: "Amal Kumar",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "1k; diffuse converted to greyscale so the wall colour comes from the config. Also used for the ceiling normal.",
  },
  {
    id: "tex-block",
    kind: "texture",
    name: "Concrete Block Wall (Poly Haven)",
    files: ["/assets/textures/wall/block_diff.jpg", "/assets/textures/wall/block_nor.jpg", "/assets/textures/wall/block_rough.jpg"],
    source: "https://polyhaven.com/a/concrete_block_wall",
    author: "Charlotte Baglioni",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "1k; greyscale + levelled diffuse, tinted blue in the config for the painted lower wall.",
  },
  {
    id: "tex-pad",
    kind: "texture",
    name: "Fabric Leather 01 (Poly Haven)",
    files: ["/assets/textures/pad/pad_diff.jpg", "/assets/textures/pad/pad_nor.jpg", "/assets/textures/pad/pad_rough.jpg"],
    source: "https://polyhaven.com/a/fabric_leather_01",
    author: "Rob Tuytel",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "512 px; greyscale diffuse, tinted for the wall pads.",
  },
  {
    id: "tex-ball",
    kind: "texture",
    name: "Leather White (Poly Haven)",
    files: ["/assets/textures/ball/leather_nor.jpg", "/assets/textures/ball/leather_rough.jpg"],
    source: "https://polyhaven.com/a/leather_white",
    author: "Rob Tuytel",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "512 px normal + roughness for ball grain.",
  },
  {
    id: "tex-wood",
    kind: "texture",
    name: "Fine Grained Wood (Poly Haven)",
    files: ["/assets/textures/wood/wood_diff.jpg", "/assets/textures/wood/wood_nor.jpg"],
    source: "https://polyhaven.com/a/fine_grained_wood",
    author: "Rob Tuytel",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "512 px, brightened for the wall bars.",
  },
  {
    id: "tex-metal",
    kind: "texture",
    name: "Blue Metal Plate (Poly Haven)",
    files: ["/assets/textures/metal/plate_nor.jpg", "/assets/textures/metal/plate_rough.jpg"],
    source: "https://polyhaven.com/a/blue_metal_plate",
    author: "Rob Tuytel",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "512 px normal + roughness for the doors.",
  },
  {
    id: "sfx-ui",
    kind: "audio",
    name: "Interface Sounds (Kenney)",
    files: ["/assets/audio/ui/*.mp3"],
    source: "https://opengameart.org/content/interface-sounds (kenney.nl)",
    author: "Kenney",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "Converted from OGG to MP3 for Safari.",
  },
  {
    id: "sfx-footsteps",
    kind: "audio",
    name: "Footsteps on different surfaces — wood",
    files: ["/assets/audio/footsteps/wood_0-8.mp3"],
    source: "https://opengameart.org/content/footsteps-on-different-surfaces",
    author: "congusbongus (derived from 'footstep-wood.wav' by swuing, freesound.org/s/38876)",
    license: "CC-BY-3.0",
    attributionRequired: true,
  },
  {
    id: "sfx-applause",
    kind: "audio",
    name: "Applause in a large hall or church",
    files: ["/assets/audio/crowd/applause_hall.mp3"],
    source: "https://opengameart.org/content/applause-in-a-large-hall-or-church",
    author: "eXpl0it3r",
    license: "CC0-1.0",
    attributionRequired: false,
    notes: "Trimmed to 7 s with fades.",
  },
  {
    id: "sfx-procedural",
    kind: "audio",
    name: "Procedural ball, whistle, net, ambience and music synthesis",
    files: ["src/game/core/audio/synth.ts"],
    source: "This project",
    author: "modulo: Sport",
    license: "Original",
    attributionRequired: false,
  },
  {
    id: "font-inter",
    kind: "font",
    name: "Inter (variable)",
    files: ["@fontsource-variable/inter"],
    source: "https://rsms.me/inter/",
    author: "Rasmus Andersson",
    license: "OFL-1.1",
    attributionRequired: false,
    notes: "Bundled locally via Fontsource.",
  },
  {
    id: "font-space-grotesk",
    kind: "font",
    name: "Space Grotesk (variable)",
    files: ["@fontsource-variable/space-grotesk"],
    source: "https://github.com/floriankarsten/space-grotesk",
    author: "Florian Karsten",
    license: "OFL-1.1",
    attributionRequired: false,
    notes: "Bundled locally via Fontsource.",
  },
];

/** Sample files used by the AudioManager. */
export const AUDIO_SAMPLES = {
  "ui.click": "/assets/audio/ui/click_002.mp3",
  "ui.tick": "/assets/audio/ui/tick_002.mp3",
  "ui.confirm": "/assets/audio/ui/confirmation_002.mp3",
  "ui.back": "/assets/audio/ui/back_001.mp3",
  "ui.toggle": "/assets/audio/ui/toggle_001.mp3",
  "ui.switch": "/assets/audio/ui/switch_002.mp3",
  "ui.start": "/assets/audio/ui/maximize_006.mp3",
  "ui.select": "/assets/audio/ui/select_002.mp3",
  "crowd.applause": "/assets/audio/crowd/applause_hall.mp3",
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [`step.wood.${i}`, `/assets/audio/footsteps/wood_${i}.mp3`]),
  ),
} as Record<string, string>;
