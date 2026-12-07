import type { GymConfig } from "@/game/environment/gymTypes";

/**
 * GREYBOX placeholder school sports hall.
 *
 * Dimensions follow a typical single school hall (≈ 28 × 16 m, 7 m clear
 * height). These are NOT the final values — replace them once the real gym
 * has been measured / photographed. Every visual and collision element of
 * the hall is generated from this object.
 */
export const defaultGym: GymConfig = {
  id: "greybox-hall-v1",
  name: "Greybox Hall",
  description: "Configurable placeholder sports hall. To be matched to the real gym from photographs.",
  dimensions: { length: 28, width: 16, height: 7, wallThickness: 0.35 },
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
    beamCount: 7,
    beamDepth: 0.7,
    beamWidth: 0.25,
    lights: { rows: 3, cols: 6, size: [1.4, 0.5], inset: [3, 3] },
  },
  windows: [
    // High frosted window band along the north wall.
    ...[-10.5, -6.3, -2.1, 2.1, 6.3, 10.5].map((offset) => ({
      wall: "north" as const,
      offset,
      width: 3.4,
      height: 1.9,
      sillHeight: 4.3,
      frosted: true,
      divisions: 3,
    })),
    // Smaller high windows on the south wall above the changing room doors.
    ...[-8, 8].map((offset) => ({
      wall: "south" as const,
      offset,
      width: 4,
      height: 1.2,
      sillHeight: 5.0,
      frosted: true,
      divisions: 4,
    })),
  ],
  doors: [
    { id: "changing-a", wall: "south", offset: -10.5, width: 1.1, height: 2.2, kind: "single", label: "Changing Room A", exitSign: true },
    { id: "changing-b", wall: "south", offset: 10.5, width: 1.1, height: 2.2, kind: "single", label: "Changing Room B", exitSign: true },
    { id: "storage-1", wall: "south", offset: -3.2, width: 4.0, height: 2.8, kind: "storage", label: "Equipment Storage" },
    { id: "storage-2", wall: "south", offset: 3.2, width: 4.0, height: 2.8, kind: "storage", label: "Equipment Storage" },
    { id: "exit-west", wall: "west", offset: 5.6, width: 1.8, height: 2.3, kind: "double", label: "Emergency Exit", exitSign: true },
  ],
  benches: [
    { position: [-8.5, 0, 7.55], rotation: 0, length: 4 },
    { position: [8.5, 0, 7.55], rotation: 0, length: 4 },
    { position: [-11.5, 0, -7.55], rotation: 0, length: 4 },
    { position: [11.5, 0, -7.55], rotation: 0, length: 4 },
  ],
  wallBars: [{ wall: "north", offset: 0, units: 8, unitWidth: 0.9, height: 2.6, rungSpacing: 0.14 }],
  hoops: [
    { wall: "west", offset: 0, rimHeight: 3.05, projection: 1.2 },
    { wall: "east", offset: 0, rimHeight: 3.05, projection: 1.2 },
  ],
  props: [
    { kind: "scoreboard", position: [13.92, 5.25, 0], rotation: -Math.PI / 2 },
    { kind: "clock", position: [-13.95, 5.3, 0], rotation: Math.PI / 2 },
    { kind: "matStack", position: [12.4, 0, 6.6], rotation: 0.05 },
    { kind: "vaultBox", position: [-0.3, 0, 7.25], rotation: Math.PI / 2 },
    { kind: "ballCart", position: [-12.6, 0, 6.9], rotation: 0.3 },
    { kind: "cones", position: [12.9, 0, -6.6] },
    { kind: "rings", position: [-5, 6.2, 0] },
    { kind: "rings", position: [5, 6.2, 0] },
  ],
  materials: {
    floor: {
      color: "#ffffff",
      roughness: 0.42,
      textures: {
        map: "/assets/textures/floor/gym_floor_diff.jpg",
        normalMap: "/assets/textures/floor/gym_floor_nor.jpg",
        roughnessMap: "/assets/textures/floor/gym_floor_rough.jpg",
        tileSize: 3.4,
        normalScale: 0.35,
      },
    },
    wall: {
      color: "#dfe1df",
      roughness: 0.92,
      textures: {
        map: "/assets/textures/wall/plaster_diff.jpg",
        normalMap: "/assets/textures/wall/plaster_nor.jpg",
        tileSize: 3,
        normalScale: 0.5,
      },
    },
    wallLower: { color: "#9aa1a6", roughness: 0.8 },
    padding: { color: "#3b4148", roughness: 0.7 },
    ceiling: { color: "#e9ebec", roughness: 0.95 },
    beam: { color: "#c3c8cc", roughness: 0.55, metalness: 0.35 },
    steel: { color: "#a3a9ae", roughness: 0.35, metalness: 0.75 },
    glass: { color: "#e9f1f6", roughness: 0.3, emissive: "#eef5fa", emissiveIntensity: 1.35, opacity: 0.95 },
    windowFrame: { color: "#565b60", roughness: 0.5, metalness: 0.4 },
    door: { color: "#8d99a3", roughness: 0.55, metalness: 0.15 },
    doorFrame: { color: "#4a4f54", roughness: 0.45, metalness: 0.5 },
    bench: { color: "#c99a5d", roughness: 0.55 },
    benchLegs: { color: "#6e757a", roughness: 0.4, metalness: 0.6 },
    mat: { color: "#33598f", roughness: 0.85 },
    woodLight: { color: "#d8b47e", roughness: 0.6 },
    plastic: { color: "#e6e7e8", roughness: 0.5 },
    lightFixture: { color: "#ffffff", roughness: 0.2, emissive: "#fffaf0", emissiveIntensity: 3.2 },
    backboard: { color: "#f3f5f6", roughness: 0.25, opacity: 0.9 },
    rim: { color: "#e25a1c", roughness: 0.4, metalness: 0.5 },
    rope: { color: "#c9b48e", roughness: 0.9 },
    skirting: { color: "#2a2d30", roughness: 0.6 },
    exitSign: { color: "#1f9d55", roughness: 0.4, emissive: "#2bd46f", emissiveIntensity: 1.6 },
    screen: { color: "#111315", roughness: 0.6 },
  },
  lighting: {
    exposure: 1.0,
    hemisphere: { sky: "#f4f6f8", ground: "#a07c55", intensity: 0.65 },
    ambient: { color: "#ffffff", intensity: 0.12 },
    key: { color: "#fff8ee", intensity: 1.6, position: [6, 14, 4] },
    fill: { color: "#dfeaff", intensity: 0.45, position: [-4, 6, -14] },
    environmentIntensity: 0.55,
    fog: { color: "#d9dcde", near: 30, far: 70 },
  },
  markings: [
    { sportId: "handball", color: "#f4f4ef", order: 3, lineWidth: 0.05, visible: true },
    { sportId: "volleyball", color: "#d8ae3c", order: 2, lineWidth: 0.05, visible: true },
    { sportId: "basketball", color: "#2c2e31", order: 1, lineWidth: 0.05, visible: true },
  ],
  models: [],
};
