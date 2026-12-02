import {
  CadLayer,
  CadSettings,
  ProjectFolder,
  ProjectRecord,
  ProjectVersionSnapshot,
  SceneObjectData,
  ScenePresetId,
  SunSimulationConfig,
  TerrainConfig,
} from '../types/cad';
import {
  Cad2DBlock,
  Cad2DEntity,
  DrawingSheetConfig,
} from '../types/cad2d';
import {
  DEFAULT_CAD_LAYERS,
  getPresetScene,
  nextId,
} from './geometryBuilder';

const PROJECTS_KEY = 'formacad_workspace_v1';
const LEGACY_AUTOSAVE_KEY = 'formacad_scene_v4';
const CRASH_RECOVERY_KEY = 'formacad_crash_recovery_v1';

export interface WorkspaceStoreState {
  activeProjectId: string;
  folders: ProjectFolder[];
  projects: ProjectRecord[];
}

export interface CrashRecoveryPayload {
  projectId: string;
  projectName: string;
  savedAt: number;
  objects: SceneObjectData[];
  entities2d?: Cad2DEntity[];
  blocks2d?: Cad2DBlock[];
  sheetConfig?: DrawingSheetConfig;
  layers: CadLayer[];
  terrainConfig: TerrainConfig;
  sunConfig: SunSimulationConfig;
  cadSettings: CadSettings;
}

export function createDefaultTerrainConfig(
  preset: ScenePresetId = 'complex',
): TerrainConfig {
  const enabled = preset !== 'gears' && preset !== 'blank' && preset !== 'interior';
  return {
    enabled,
    amplitude: 3.4,
    frequency: 0.05,
    padRadius: preset === 'complex' ? 12.0 : 7.5,
    terraces: 0,
    contoursEnabled: true,
    waterEnabled: false,
    waterLevel: -0.6,
    seed: 42,
  };
}

export function createDefaultSunConfig(): SunSimulationConfig {
  return {
    timeOfDay: 10.5,
    latitude: 38,
    dayOfYear: 172,
    northOffsetDeg: 25,
    skyAtmosphere: true,
    showSunGizmo: true,
    playing: false,
    speed: 1.2,
    sunIntensity: 1.15,
    ambientIntensity: 1.0,
    envIntensity: 1.0,
    exposure: 1.08,
    shadowSoftness: 2.5,
    shadowsEnabled: true,
    interiorLightIntensity: 1.25,
  };
}

export function createDefaultSheetConfig(
  title = 'Ground Floor & Site Plan',
): DrawingSheetConfig {
  return {
    enabled: false,
    paperSize: 'A3',
    orientation: 'landscape',
    scaleDenominator: 100,
    title,
    projectNo: 'FC-2026-01',
    sheetNo: 'A-101',
    drawnBy: 'Studio Architect',
    checkedBy: 'Principal Eng.',
    date: new Date().toISOString().slice(0, 10),
    show3dUnderlay: true,
  };
}

export function createStarter2DEntities(preset: ScenePresetId): Cad2DEntity[] {
  if (preset === 'blank' || preset === 'gears') return [];
  return [
    {
      id: nextId('c2d'),
      kind: 'xline',
      layer: 'A-GRID',
      lineWeight: 0.13,
      lineType: 'center',
      visible: true,
      locked: false,
      x1: -14,
      y1: 0,
      x2: 14,
      y2: 0,
    },
    {
      id: nextId('c2d'),
      kind: 'xline',
      layer: 'A-GRID',
      lineWeight: 0.13,
      lineType: 'center',
      visible: true,
      locked: false,
      x1: 0,
      y1: -12,
      x2: 0,
      y2: 12,
    },
    {
      id: nextId('c2d'),
      kind: 'dimension',
      layer: 'A-ANNO',
      lineWeight: 0.13,
      lineType: 'solid',
      visible: true,
      locked: false,
      x1: -8,
      y1: -6,
      x2: 8,
      y2: -6,
      offset: -1.4,
      dimKind: 'linear',
    },
    {
      id: nextId('c2d'),
      kind: 'text',
      layer: 'A-ANNO',
      lineWeight: 0.25,
      lineType: 'solid',
      visible: true,
      locked: false,
      x: -7.8,
      y: -7.9,
      text: 'BUILDING STRUCTURAL AXIS — 16.00m BAY',
      height: 0.36,
      rotation: 0,
    },
  ];
}

export function createDefaultCadSettings(): CadSettings {
  return {
    units: 'm',
    snapEnabled: true,
    osnapEnabled: true,
    gridSnap: 0.25,
    angleSnapDeg: 15,
    orthographic: false,
    quadView: false,
    viewportLayout: 'single',
    performanceMode: 'auto',
    showGrid: true,
    showAxes: true,
    show2dUnderlay: true,
    transformSpace: 'world',
    sectionAxis: 'none',
    sectionOffset: 4.2,
  };
}

export function createProjectRecord(
  name: string,
  folderId: string,
  preset: ScenePresetId = 'complex',
  customObjects?: SceneObjectData[],
  customLayers?: CadLayer[],
): ProjectRecord {
  const now = Date.now();
  return {
    id: nextId('proj'),
    name,
    folderId,
    createdAt: now,
    updatedAt: now,
    objects: customObjects ?? getPresetScene(preset),
    entities2d: createStarter2DEntities(preset),
    blocks2d: [],
    sheetConfig: createDefaultSheetConfig(name),
    layers: customLayers ?? DEFAULT_CAD_LAYERS.map((l) => ({ ...l })),
    terrainConfig: createDefaultTerrainConfig(preset),
    sunConfig: createDefaultSunConfig(),
    cadSettings: createDefaultCadSettings(),
    snapshots: [],
  };
}

export function loadWorkspaceStore(): WorkspaceStoreState {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceStoreState;
      if (
        parsed &&
        Array.isArray(parsed.projects) &&
        parsed.projects.length > 0 &&
        Array.isArray(parsed.folders)
      ) {
        const defaultCad = createDefaultCadSettings();
        const defaultSun = createDefaultSunConfig();
        return {
          ...parsed,
          projects: parsed.projects.map((p) => ({
            ...p,
            entities2d: Array.isArray(p.entities2d) ? p.entities2d : [],
            blocks2d: Array.isArray(p.blocks2d) ? p.blocks2d : [],
            sheetConfig: {
              ...createDefaultSheetConfig(p.name),
              ...(p.sheetConfig || {}),
            },
            cadSettings: { ...defaultCad, ...(p.cadSettings || {}) },
            sunConfig: { ...defaultSun, ...(p.sunConfig || {}) },
            snapshots: Array.isArray(p.snapshots) ? p.snapshots : [],
          })),
        };
      }
    }
  } catch {
    // Fall back to legacy/default initialization
  }

  let initialObjects: SceneObjectData[] | undefined;
  let initialLayers: CadLayer[] | undefined;
  try {
    const legacy = localStorage.getItem(LEGACY_AUTOSAVE_KEY);
    if (legacy) {
      const parsedLegacy = JSON.parse(legacy);
      if (Array.isArray(parsedLegacy?.objects) && parsedLegacy.objects.length > 0) {
        initialObjects = parsedLegacy.objects;
        if (Array.isArray(parsedLegacy.layers) && parsedLegacy.layers.length > 0) {
          initialLayers = parsedLegacy.layers;
        }
      }
    }
  } catch {
    // Ignore legacy parse errors
  }

  const folders: ProjectFolder[] = [
    { id: 'folder_arch', name: 'Architecture & BIM' },
    { id: 'folder_mech', name: 'Mechanical & CAD' },
    { id: 'folder_int', name: 'Interior Studies' },
  ];

  const mainProject = createProjectRecord(
    'Grand 3-Story Atrium Complex',
    'folder_arch',
    'complex',
    initialObjects,
    initialLayers,
  );
  const store: WorkspaceStoreState = {
    activeProjectId: mainProject.id,
    folders,
    projects: [mainProject],
  };
  saveWorkspaceStore(store);
  return store;
}

export function saveWorkspaceStore(store: WorkspaceStoreState): boolean {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

export function writeCrashRecovery(payload: CrashRecoveryPayload): void {
  try {
    localStorage.setItem(CRASH_RECOVERY_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function readCrashRecovery(): CrashRecoveryPayload | null {
  try {
    const raw = localStorage.getItem(CRASH_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CrashRecoveryPayload;
    if (!parsed || !Array.isArray(parsed.objects)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearCrashRecovery(): void {
  try {
    localStorage.removeItem(CRASH_RECOVERY_KEY);
  } catch {
    // Ignore
  }
}

export function createSnapshotForProject(
  project: ProjectRecord,
  label: string,
): ProjectVersionSnapshot {
  return {
    id: nextId('snap'),
    label: label.trim() || `Snapshot ${project.snapshots.length + 1}`,
    createdAt: Date.now(),
    objects: JSON.parse(JSON.stringify(project.objects)),
    entities2d: JSON.parse(JSON.stringify(project.entities2d || [])),
    blocks2d: JSON.parse(JSON.stringify(project.blocks2d || [])),
    layers: JSON.parse(JSON.stringify(project.layers)),
    terrainConfig: { ...project.terrainConfig },
    sunConfig: { ...project.sunConfig },
    sheetConfig: { ...project.sheetConfig },
  };
}
