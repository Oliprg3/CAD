import {
  Cad2DBlock,
  Cad2DEntity,
  DrawingSheetConfig,
} from './cad2d';

export type WorkspaceMode =
  | 'object'
  | 'edit'
  | 'sculpt'
  | 'draft'
  | 'measure'
  | 'cad2d';

export type TransformTool = 'select' | 'translate' | 'rotate' | 'scale';

export type TransformSpace = 'world' | 'local';

export type EditSubMode = 'vertex' | 'face';

export type SculptBrush = 'draw' | 'carve' | 'smooth' | 'grab';

export type DraftTool =
  | 'wall'
  | 'window_wall'
  | 'polyline'
  | 'rect'
  | 'circle'
  | 'arc';

export type ShadingMode = 'pbr' | 'solid' | 'wireframe' | 'technical';

export type CameraPreset =
  | 'persp'
  | 'top'
  | 'bottom'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'iso';

export type ViewportLayoutMode = 'single' | 'dual' | 'quad';

export type ThemeMode = 'dark' | 'light';

export type PerformanceMode = 'auto' | 'balanced' | 'low';

export type WorkspaceLayoutPreset =
  | 'modeling'
  | 'drafting'
  | 'bim'
  | 'rendering'
  | 'minimal';

export type UnitSystem = 'm' | 'cm' | 'mm';

export type SectionAxis = 'none' | 'y' | 'x' | 'z';

export type MaterialPresetId =
  | 'concrete'
  | 'oak'
  | 'aluminum'
  | 'brick'
  | 'plaster'
  | 'glass'
  | 'clay'
  | 'steel'
  | 'fabric'
  | 'marble';

export type ObjectKind =
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'plane'
  | 'wall'
  | 'column'
  | 'staircase'
  | 'spiral_stair'
  | 'window_wall'
  | 'door_wall'
  | 'pavilion_roof'
  | 'gable_roof'
  | 'archway'
  | 'truss'
  | 'gear'
  | 'sofa'
  | 'dining_table'
  | 'kitchen_island'
  | 'bed'
  | 'bookshelf'
  | 'pendant_light'
  | 'floor_lamp'
  | 'rug'
  | 'indoor_plant'
  | 'total_station'
  | 'laser_level'
  | 'tower_crane'
  | 'scaffolding'
  | 'rebar_footing'
  | 'steel_ibeam'
  | 'mep_duct'
  | 'railing'
  | 'studio_light'
  | 'road_segment'
  | 'road_intersection'
  | 'tree'
  | 'person'
  | 'car'
  | 'street_lamp'
  | 'park_bench'
  | 'extruded_cad'
  | 'custom_mesh';

export interface BuildingLevel {
  id: string;
  name: string;
  elevation: number; // meters
  height: number; // floor-to-floor meters
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export interface CustomMeshPayload {
  positions: number[];
  normals?: number[];
  uvs?: number[];
  indices?: number[];
}

export interface MaterialConfig {
  preset: MaterialPresetId;
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
}

export interface ModifierConfig {
  mirrorX: boolean;
  mirrorZ: boolean;
  arrayCount: number;
  arrayOffsetX: number;
  arrayOffsetZ: number;
  flatShading: boolean;
}

export interface CadLayer {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  locked: boolean;
}

export interface SceneObjectData {
  id: string;
  name: string;
  kind: ObjectKind;
  layer: string;
  visible: boolean;
  locked: boolean;
  position: Vec3Tuple;
  rotation: Vec3Tuple; // radians
  scale: Vec3Tuple;
  material: MaterialConfig;
  modifiers: ModifierConfig;
  params?: Record<string, number>;
  cadPoints?: Array<{ x: number; z: number }>;
  customMesh?: CustomMeshPayload;
}

export interface MeasurementLine {
  id: string;
  start: Vec3Tuple;
  end: Vec3Tuple;
}

export interface SceneStats {
  objects: number;
  vertices: number;
  triangles: number;
  drawCalls: number;
  isSoftwareGl: boolean;
}

export interface TerrainConfig {
  enabled: boolean;
  amplitude: number; // meters
  frequency: number; // 0.02 - 0.15
  padRadius: number; // flat building site pad radius in meters
  terraces: number; // 0 = smooth, >0 = stepped contour terraces
  contoursEnabled: boolean;
  waterEnabled: boolean;
  waterLevel: number; // meters
  seed: number;
}

export interface SunSimulationConfig {
  timeOfDay: number; // hours 5.5 to 21.5
  latitude: number; // -60 to 60 degrees
  dayOfYear: number; // 1 to 365
  northOffsetDeg: number; // 0 to 360
  skyAtmosphere: boolean;
  showSunGizmo: boolean; // visible 3D sun orb + solar arc path
  playing: boolean;
  speed: number; // hours per real second
  sunIntensity: number; // multiplier 0 - 2.5
  ambientIntensity: number; // multiplier 0.1 - 2.2
  envIntensity: number; // IBL reflection intensity 0 - 2.0
  exposure: number; // ACES tone mapping exposure 0.5 - 2.0
  shadowSoftness: number; // PCF shadow radius 1 - 6
  shadowsEnabled: boolean;
  interiorLightIntensity: number; // practical indoor lamps multiplier 0 - 2.5
}

export interface CadSettings {
  units: UnitSystem;
  snapEnabled: boolean;
  osnapEnabled: boolean;
  gridSnap: number;
  angleSnapDeg: number;
  orthographic: boolean;
  quadView: boolean;
  viewportLayout: ViewportLayoutMode;
  performanceMode: PerformanceMode;
  showGrid: boolean;
  showAxes: boolean;
  show2dUnderlay: boolean;
  transformSpace: TransformSpace;
  sectionAxis: SectionAxis;
  sectionOffset: number;
}

export type ScenePresetId =
  | 'complex'
  | 'empty_land'
  | 'interior'
  | 'tower'
  | 'pavilion'
  | 'gears'
  | 'blank';

export interface HistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  objects: SceneObjectData[];
  entities2d?: Cad2DEntity[];
  blocks2d?: Cad2DBlock[];
}

export interface ProjectVersionSnapshot {
  id: string;
  label: string;
  createdAt: number;
  objects: SceneObjectData[];
  entities2d?: Cad2DEntity[];
  blocks2d?: Cad2DBlock[];
  layers: CadLayer[];
  terrainConfig: TerrainConfig;
  sunConfig: SunSimulationConfig;
  sheetConfig?: DrawingSheetConfig;
}

export interface ProjectFolder {
  id: string;
  name: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  folderId: string;
  createdAt: number;
  updatedAt: number;
  objects: SceneObjectData[];
  entities2d: Cad2DEntity[];
  blocks2d: Cad2DBlock[];
  sheetConfig: DrawingSheetConfig;
  layers: CadLayer[];
  terrainConfig: TerrainConfig;
  sunConfig: SunSimulationConfig;
  cadSettings: CadSettings;
  measurements?: MeasurementLine[];
  shadingMode?: ShadingMode;
  workspaceMode?: WorkspaceMode;
  layoutPreset?: WorkspaceLayoutPreset;
  selectedId?: string | null;
  cameraPose?: CameraPose;
  snapshots: ProjectVersionSnapshot[];
}

export interface ShortcutBinding {
  id: string;
  label: string;
  category: 'Transform' | 'View' | 'Edit' | 'Project';
  keyCombo: string;
  defaultCombo: string;
}

