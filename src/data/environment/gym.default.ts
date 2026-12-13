import type { GymConfig } from "@/game/environment/gymTypes";

/**
 * GREYBOX placeholder school sports hall.
 *
 * Dimensions follow a large school hall (≈ 36 × 20 m, 8 m clear height),
 * big enough for a 34 × 18 m handball court with full 6 m goal areas. These are NOT the final values — replace them once the real gym
 * has been measured / photographed. Every visual and collision element of
 * the hall is generated from this object.
 */
export const defaultGym: GymConfig = {
  id: "greybox-hall-v2",
  name: "Greybox Hall",
  description: "Configurable placeholder sports hall. To be matched to the real gym from photographs.",
  dimensions: { length: 36, width: 20, height: 8, wallThickness: 0.35 },
  walls: { lowerBandHeight: 2.0, skirtingHeight: 0.1 },
  padding: {
    enabled: true,
    height: 2.0,
    thickness: 0.06,
    panelWidth: 1.2,
    walls: ["east", "west"],
    gap: 0.02,
  },
  ceiling: {
    beamCount: 9,
    beamDepth: 0.7,
    beamWidth: 0.25,
    lights: { rows: 4, cols: 8, size: [1.4, 0.5], inset: [3.2, 2.6] },
  },
  windows: [
    // High frosted window band along the north wall.
    ...[-14, -10, -6, -2, 2, 6, 10, 14].map((offset) => ({
      wall: "north" as const,
      offset,
      width: 3.4,
      height: 2.1,
      sillHeight: 5.1,
      frosted: true,
      divisions: 3,
    })),
    // Smaller high windows on the south wall above the changing room doors.
    ...[-10.5, 10.5].map((offset) => ({
      wall: "south" as const,
      offset,
      width: 4,
      height: 1.3,
      sillHeight: 5.9,
      frosted: true,
      divisions: 4,
    })),
  ],
  doors: [
    { id: "changing-a", wall: "south", offset: -13.5, width: 1.1, height: 2.2, kind: "single", label: "Changing Room A", exitSign: true },
    { id: "changing-b", wall: "south", offset: 13.5, width: 1.1, height: 2.2, kind: "single", label: "Changing Room B", exitSign: true },
    { id: "storage-1", wall: "south", offset: -4.2, width: 4.0, height: 2.8, kind: "storage", label: "Equipment Storage" },
    { id: "storage-2", wall: "south", offset: 4.2, width: 4.0, height: 2.8, kind: "storage", label: "Equipment Storage" },
    { id: "exit-west", wall: "west", offset: 6.8, width: 1.8, height: 2.3, kind: "double", label: "Emergency Exit", exitSign: true },
  ],
  // Sidelines are kept clear for play; add benches here if the real hall has them.
  benches: [],
  wallBars: [{ wall: "north", offset: 0, units: 10, unitWidth: 0.9, height: 2.6, rungSpacing: 0.14 }],
  hoops: [
    { wall: "west", offset: 0, rimHeight: 3.05, projection: 1.2 },
    { wall: "east", offset: 0, rimHeight: 3.05, projection: 1.2 },
  ],
  props: [
    { kind: "scoreboard", position: [17.92, 5.9, 0], rotation: -Math.PI / 2 },
    { kind: "clock", position: [-17.95, 5.95, 0], rotation: Math.PI / 2 },
  ],
  materials: {
    floor: {
      color: "#fff4e6",
      roughness: 0.34,
      clearcoat: 0.55,
      textures: {
        map: "/assets/textures/floor/maple_diff.jpg",
        normalMap: "/assets/textures/floor/maple_nor.jpg",
        roughnessMap: "/assets/textures/floor/maple_rough.jpg",
        tileSize: 2.6,
        normalScale: 0.3,
        hiRes: true,
      },
    },
    wall: {
      color: "#f4f1ea",
      roughness: 0.9,
      textures: {
        map: "/assets/textures/wall/plaster2_diff.jpg",
        normalMap: "/assets/textures/wall/plaster2_nor.jpg",
        tileSize: 4,
        normalScale: 0.6,
      },
    },
    wallLower: {
      color: "#3f7ddb",
      roughness: 0.8,
      textures: {
        map: "/assets/textures/wall/block_diff.jpg",
        normalMap: "/assets/textures/wall/block_nor.jpg",
        roughnessMap: "/assets/textures/wall/block_rough.jpg",
        tileSize: 2.6,
        normalScale: 1,
      },
    },
    padding: {
      color: "#2a5fbf",
      roughness: 0.7,
      textures: {
        map: "/assets/textures/pad/pad_diff.jpg",
        normalMap: "/assets/textures/pad/pad_nor.jpg",
        roughnessMap: "/assets/textures/pad/pad_rough.jpg",
        tileSize: 1.2,
        normalScale: 0.8,
      },
    },
    ceiling: {
      color: "#eceeef",
      roughness: 0.95,
      textures: { normalMap: "/assets/textures/wall/plaster2_nor.jpg", tileSize: 3, normalScale: 0.4 },
    },
    beam: { color: "#e3e7ea", roughness: 0.55, metalness: 0.3 },
    steel: { color: "#a3a9ae", roughness: 0.35, metalness: 0.75 },
    glass: { color: "#e9f1f6", roughness: 0.3, emissive: "#eef5fa", emissiveIntensity: 1.35, opacity: 0.95 },
    windowFrame: { color: "#263241", roughness: 0.5, metalness: 0.4 },
    door: {
      color: "#e8743b",
      roughness: 0.5,
      metalness: 0.15,
      textures: {
        normalMap: "/assets/textures/metal/plate_nor.jpg",
        roughnessMap: "/assets/textures/metal/plate_rough.jpg",
        tileSize: 1.6,
        normalScale: 0.6,
      },
    },
    doorFrame: { color: "#263241", roughness: 0.45, metalness: 0.4 },
    bench: { color: "#c99a5d", roughness: 0.55 },
    benchLegs: { color: "#6e757a", roughness: 0.4, metalness: 0.6 },
    mat: { color: "#33598f", roughness: 0.85 },
    woodLight: {
      color: "#fff0d8",
      roughness: 0.55,
      textures: { map: "/assets/textures/wood/wood_diff.jpg", normalMap: "/assets/textures/wood/wood_nor.jpg", tileSize: 0.8, normalScale: 0.5 },
    },
    plastic: { color: "#e6e7e8", roughness: 0.5 },
    lightFixture: { color: "#ffffff", roughness: 0.2, emissive: "#fffaf0", emissiveIntensity: 6 },
    backboard: { color: "#f3f5f6", roughness: 0.25, opacity: 0.9 },
    rim: { color: "#e25a1c", roughness: 0.4, metalness: 0.5 },
    rope: { color: "#c9b48e", roughness: 0.9 },
    skirting: { color: "#16253a", roughness: 0.6 },
    exitSign: { color: "#1f9d55", roughness: 0.4, emissive: "#2bd46f", emissiveIntensity: 1.6 },
    screen: { color: "#111315", roughness: 0.6 },
  },
  lighting: {
    exposure: 1.0,
    hemisphere: { sky: "#f6f8fb", ground: "#b98a5a", intensity: 0.5 },
    ambient: { color: "#ffffff", intensity: 0.12 },
    key: { color: "#fff4e4", intensity: 2.1, position: [8, 18, 5] },
    fill: { color: "#dfeaff", intensity: 0.45, position: [-5, 7, -18] },
    environmentIntensity: 0.45,
    fog: { color: "#d9dcde", near: 38, far: 90 },
  },
  markings: [
    { sportId: "handball", color: "#f7f7f2", order: 3, lineWidth: 0.05, visible: true, fill: { color: "#23866a", opacity: 0.78 } },
    { sportId: "volleyball", color: "#ffffff", order: 2, lineWidth: 0.05, visible: true, fill: { color: "#d9481f", opacity: 0.82 } },
    { sportId: "basketball", color: "#e2463c", order: 1, lineWidth: 0.05, visible: true },
  ],
  models: [],
};
