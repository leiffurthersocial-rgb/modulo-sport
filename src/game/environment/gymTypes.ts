/**
 * Gym configuration types.
 *
 * The entire sports hall is described by a single `GymConfig` object
 * (see `src/data/environment/gym.default.ts`). Rendering components read
 * from this config only — nothing about the hall layout is hardcoded in
 * gameplay code. When the real gym photographs arrive, a new config (or
 * GLB overrides listed in `models`) replaces the greybox values.
 *
 * Coordinate system (metres, right-handed, Y up):
 *   x: along the hall length  (west -x  …  east +x)
 *   z: across the hall width  (north -z …  south +z)
 *   y: up, floor at y = 0
 */

export type WallSide = "north" | "south" | "east" | "west";

export type Vec3Tuple = [number, number, number];

/** Material ids are resolved by `materials.ts`; colours / textures live there. */
export type MaterialId =
  | "floor"
  | "wall"
  | "wallLower"
  | "padding"
  | "ceiling"
  | "beam"
  | "steel"
  | "glass"
  | "windowFrame"
  | "door"
  | "doorFrame"
  | "bench"
  | "benchLegs"
  | "mat"
  | "woodLight"
  | "plastic"
  | "lightFixture"
  | "backboard"
  | "rim"
  | "rope"
  | "skirting"
  | "exitSign"
  | "screen";

export interface MaterialSpec {
  color: string;
  roughness: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  /** Optional PBR texture set (paths are relative to /public). */
  textures?: {
    map?: string;
    normalMap?: string;
    roughnessMap?: string;
    /** World-space size (metres) that one texture tile covers. */
    tileSize: number;
    normalScale?: number;
    /** A `_2k` variant of each map exists and is used on high quality. */
    hiRes?: boolean;
  };
  /** Polished lacquer coat (high quality: MeshPhysicalMaterial clearcoat reflecting the hall lights). */
  clearcoat?: number;
}

export interface WindowSpec {
  wall: WallSide;
  /** Centre offset along the wall (metres from wall centre). */
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  /** Frosted glass is typical for sports halls and hides the exterior. */
  frosted?: boolean;
  /** Mullion divisions across the width. */
  divisions?: number;
}

export interface DoorSpec {
  id: string;
  wall: WallSide;
  offset: number;
  width: number;
  height: number;
  kind: "single" | "double" | "storage";
  label?: string;
  /** Green emergency-exit sign above the door. */
  exitSign?: boolean;
}

export interface BenchSpec {
  position: Vec3Tuple;
  /** Rotation around Y in radians. */
  rotation: number;
  length: number;
}

export interface WallBarsSpec {
  wall: WallSide;
  /** Centre offset along the wall. */
  offset: number;
  /** Number of side-by-side wall-bar units. */
  units: number;
  unitWidth: number;
  height: number;
  rungSpacing: number;
}

export interface HoopSpec {
  /** Wall the hoop is mounted on. */
  wall: WallSide;
  offset: number;
  rimHeight: number;
  /** Distance from the wall to the backboard face. */
  projection: number;
}

export interface PropSpec {
  kind: "matStack" | "vaultBox" | "ballCart" | "cones" | "scoreboard" | "clock" | "rings";
  position: Vec3Tuple;
  rotation?: number;
  /** Optional size override, meaning depends on kind. */
  size?: Vec3Tuple;
}

export interface CeilingLightSpec {
  rows: number;
  cols: number;
  /** Size of each fixture (x, z) in metres. */
  size: [number, number];
  /** Inset from the walls (x, z). */
  inset: [number, number];
}

export interface LightingSpec {
  /** Overall exposure multiplier for the renderer. */
  exposure: number;
  hemisphere: { sky: string; ground: string; intensity: number };
  ambient: { color: string; intensity: number };
  /** Main shadow-casting key light (simulates the overhead fixtures). */
  key: { color: string; intensity: number; position: Vec3Tuple };
  /** Window fill light (soft daylight from the window side). */
  fill: { color: string; intensity: number; position: Vec3Tuple };
  /** Intensity of the image-based light built from ceiling light formers. */
  environmentIntensity: number;
  /** Fog colour/density to soften the far end of the hall slightly. */
  fog?: { color: string; near: number; far: number };
}

/** A painted court layer on the floor. Geometry comes from the sport module. */
export interface FloorMarkingLayer {
  sportId: string;
  color: string;
  /** Rendered order, higher on top. */
  order: number;
  lineWidth: number;
  visible: boolean;
  /** Optional painted court surface inside this sport's boundary lines. */
  fill?: { color: string; opacity: number };
}

/** GLB overrides that replace greybox parts once real models exist. */
export interface ModelOverride {
  part: "structure" | "equipment" | "decorations" | "goals";
  url: string;
  position?: Vec3Tuple;
  rotation?: Vec3Tuple;
  scale?: number;
  /** If true, the matching greybox part is hidden. */
  replacesGreybox: boolean;
}

export interface GymConfig {
  id: string;
  name: string;
  description: string;
  /** Interior dimensions of the hall in metres. */
  dimensions: {
    length: number;
    width: number;
    height: number;
    wallThickness: number;
  };
  walls: {
    /** Height of the lower (often darker / tiled) wall band. */
    lowerBandHeight: number;
    skirtingHeight: number;
  };
  padding: {
    enabled: boolean;
    height: number;
    thickness: number;
    panelWidth: number;
    /** Walls covered by padding. */
    walls: WallSide[];
    /** Which walls stop padding around doors. */
    gap: number;
  };
  ceiling: {
    beamCount: number;
    beamDepth: number;
    beamWidth: number;
    lights: CeilingLightSpec;
  };
  windows: WindowSpec[];
  doors: DoorSpec[];
  benches: BenchSpec[];
  wallBars: WallBarsSpec[];
  hoops: HoopSpec[];
  props: PropSpec[];
  materials: Record<MaterialId, MaterialSpec>;
  lighting: LightingSpec;
  markings: FloorMarkingLayer[];
  models: ModelOverride[];
}
