import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { BottomDock } from './components/BottomDock';
import { Cad2DCanvas } from './components/Cad2DCanvas';
import {
  CommandPaletteItem,
  CommandPaletteModal,
} from './components/CommandPaletteModal';
import { ContextMenu, ContextMenuState } from './components/ContextMenu';
import {
  formatSolarTime,
  InspectorDrawer,
  InspectorTab,
} from './components/InspectorDrawer';
import { LeftDockPanel, LeftDockTab } from './components/LeftDockPanel';
import { LeftToolRail } from './components/LeftToolRail';
import { NavCube, NavCubeHandle } from './components/NavCube';
import { ProjectManagerModal } from './components/ProjectManagerModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { StatusBar } from './components/StatusBar';
import { TopBar } from './components/TopBar';
import {
  DraftHudInfo,
  ViewportCanvas,
  ViewportHandle,
} from './components/ViewportCanvas';
import { computeProjectBOQ } from './engine/constructionEngine';
import {
  export2DToDXF,
  export2DToSVG,
  exportBOQToCSV,
  exportProjectJSON,
} from './engine/exporters';
import {
  createDefaultMaterial,
  createDefaultModifiers,
  createObjectTemplate,
  extractCustomMeshPayload,
  getPresetScene,
  nextId,
  subdivideCustomMesh,
} from './engine/geometryBuilder';
import { import3DFile } from './engine/importers';
import {
  deleteFace,
  extrudeFace,
  insetFace,
  smoothCustomMesh,
} from './engine/meshOps';
import {
  clearCrashRecovery,
  CrashRecoveryPayload,
  createDefaultSheetConfig,
  createProjectRecord,
  createSnapshotForProject,
  loadWorkspaceStore,
  loadWorkspaceStoreFromIDB,
  readCrashRecovery,
  saveWorkspaceStore,
  WorkspaceStoreState,
  writeCrashRecovery,
} from './engine/projectStore';
import {
  loadShortcuts,
  matchesShortcut,
  saveShortcuts,
} from './engine/shortcuts';
import { getTerrainHeightAt } from './engine/terrainEngine';
import {
  CadLayer,
  CadSettings,
  CameraPose,
  CameraPreset,
  CustomMeshPayload,
  DraftTool,
  EditSubMode,
  HistoryEntry,
  MeasurementLine,
  ObjectKind,
  PerformanceMode,
  SceneObjectData,
  ScenePresetId,
  SceneStats,
  SculptBrush,
  ShadingMode,
  ShortcutBinding,
  SunSimulationConfig,
  TerrainConfig,
  ThemeMode,
  TransformTool,
  UnitSystem,
  Vec3Tuple,
  ViewportLayoutMode,
  WorkspaceLayoutPreset,
  WorkspaceMode,
} from './types/cad';
import {
  Cad2DBlock,
  Cad2DEntity,
  DrawingSheetConfig,
} from './types/cad2d';

const THEME_KEY = 'formacad_theme_v1';

export default function App() {
  const viewportRef = useRef<ViewportHandle>(null);
  const navCubeRef = useRef<NavCubeHandle>(null);

  const initialBootstrapRef = useRef<{
    store: WorkspaceStoreState;
    recoveredFromCrash: boolean;
  } | null>(null);
  if (!initialBootstrapRef.current) {
    const baseStore = loadWorkspaceStore();
    const rec = readCrashRecovery();
    const activeProj =
      baseStore.projects.find((p) => p.id === baseStore.activeProjectId) ||
      baseStore.projects[0];
    if (
      rec &&
      activeProj &&
      rec.projectId === activeProj.id &&
      rec.savedAt > activeProj.updatedAt + 500
    ) {
      const recoveredStore: WorkspaceStoreState = {
        ...baseStore,
        projects: baseStore.projects.map((p) =>
          p.id === activeProj.id
            ? {
                ...p,
                updatedAt: rec.savedAt,
                objects: rec.objects,
                entities2d: rec.entities2d ?? p.entities2d,
                blocks2d: rec.blocks2d ?? p.blocks2d,
                sheetConfig: rec.sheetConfig ?? p.sheetConfig,
                layers: rec.layers ?? p.layers,
                terrainConfig: rec.terrainConfig ?? p.terrainConfig,
                sunConfig: rec.sunConfig ?? p.sunConfig,
                cadSettings: rec.cadSettings ?? p.cadSettings,
              }
            : p,
        ),
      };
      saveWorkspaceStore(recoveredStore);
      clearCrashRecovery();
      initialBootstrapRef.current = {
        store: recoveredStore,
        recoveredFromCrash: true,
      };
    } else {
      initialBootstrapRef.current = {
        store: baseStore,
        recoveredFromCrash: false,
      };
    }
  }

  const [workspace, setWorkspace] = useState<WorkspaceStoreState>(
    () => initialBootstrapRef.current!.store,
  );
  const activeProject = useMemo(
    () =>
      workspace.projects.find((p) => p.id === workspace.activeProjectId) ||
      workspace.projects[0],
    [workspace],
  );

  const [crashRecoveryBanner, setCrashRecoveryBanner] =
    useState<CrashRecoveryPayload | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const [historyState, setHistoryState] = useState<{
    entries: HistoryEntry[];
    index: number;
  }>(() => ({
    entries: [
      {
        id: nextId('hist'),
        label: 'Opened Project',
        timestamp: Date.now(),
        objects: activeProject.objects,
        entities2d: activeProject.entities2d || [],
        blocks2d: activeProject.blocks2d || [],
      },
    ],
    index: 0,
  }));
  const history = historyState.entries;
  const historyIndex = historyState.index;
  const [layers, setLayers] = useState<CadLayer[]>(activeProject.layers);
  const [sheetConfig, setSheetConfig] = useState<DrawingSheetConfig>(
    () =>
      activeProject.sheetConfig ||
      createDefaultSheetConfig(activeProject.name),
  );

  const currentHistoryEntry = history[historyIndex];
  const objects = currentHistoryEntry?.objects || [];
  const entities2d = currentHistoryEntry?.entities2d ?? [];
  const blocks2d = currentHistoryEntry?.blocks2d ?? [];

  const [selectedId, setSelectedId] = useState<string | null>(() =>
    activeProject.selectedId !== undefined
      ? activeProject.selectedId
      : activeProject.objects[0]?.id || null,
  );
  const [selectedVertexIndex, setSelectedVertexIndex] = useState<number | null>(
    null,
  );
  const [selectedFaceIndex, setSelectedFaceIndex] = useState<number | null>(
    null,
  );

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(
    () => activeProject.workspaceMode || 'object',
  );
  const [layoutPreset, setLayoutPreset] = useState<WorkspaceLayoutPreset>(
    () => activeProject.layoutPreset || 'modeling',
  );
  const [transformTool, setTransformTool] = useState<TransformTool>('translate');
  const [editSubMode, setEditSubMode] = useState<EditSubMode>('vertex');
  const [sculptBrush, setSculptBrush] = useState<SculptBrush>('draw');
  const [sculptRadius, setSculptRadius] = useState(0.55);
  const [sculptStrength, setSculptStrength] = useState(0.65);

  const [draftTool, setDraftTool] = useState<DraftTool>('wall');
  const [shadingMode, setShadingMode] = useState<ShadingMode>(
    () => activeProject.shadingMode || 'pbr',
  );
  const [hudHidden, setHudHidden] = useState(false);

  const [leftDockOpen, setLeftDockOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : false,
  );
  const [leftDockWidth, setLeftDockWidth] = useState(252);
  const [leftDockTab, setLeftDockTab] = useState<LeftDockTab>('assets');

  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [inspectorWidth, setInspectorWidth] = useState(320);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('properties');

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState<ShortcutBinding[]>(() =>
    loadShortcuts(),
  );
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const [cadSettings, setCadSettings] = useState<CadSettings>(
    activeProject.cadSettings,
  );
  const [terrainConfig, setTerrainConfig] = useState<TerrainConfig>(
    activeProject.terrainConfig,
  );
  const [sunConfig, setSunConfig] = useState<SunSimulationConfig>(
    activeProject.sunConfig,
  );

  const [measurements, setMeasurements] = useState<MeasurementLine[]>(
    () => activeProject.measurements || [],
  );
  const [draftHud, setDraftHud] = useState<DraftHudInfo>({
    cursor: null,
    pointsCount: 0,
    segmentLength: null,
    segmentAngleDeg: null,
    osnapActive: false,
  });
  const [stats, setStats] = useState<SceneStats>({
    objects: activeProject.objects.length,
    vertices: 0,
    triangles: 0,
    drawCalls: 0,
    isSoftwareGl: false,
  });
  const [toast, setToast] = useState<string | null>(null);

  const selectedObject = useMemo(
    () => objects.find((o) => o.id === selectedId) || null,
    [objects, selectedId],
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Track Fullscreen API state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setHudHidden((v) => !v);
      showToast('Toggled Zen Viewport Mode');
    }
  }, [showToast]);

  // Fast Debounced Autosave, IndexedDB Hydration & Synchronous Lifecycle Exit Persistence
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const cameraPoseRef = useRef<CameraPose | undefined>(activeProject.cameraPose);
  const hasUserMutatedRef = useRef(false);
  const skipNextAutosaveRef = useRef(true);
  const lastSunSaveRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);

  const latestSceneRef = useRef({
    activeProjectId: activeProject.id,
    projectName: activeProject.name,
    objects,
    entities2d,
    blocks2d,
    sheetConfig,
    layers,
    terrainConfig,
    sunConfig,
    cadSettings,
    measurements,
    shadingMode,
    workspaceMode,
    layoutPreset,
    selectedId,
    cameraPose: cameraPoseRef.current,
  });
  latestSceneRef.current = {
    activeProjectId: activeProject.id,
    projectName: activeProject.name,
    objects,
    entities2d,
    blocks2d,
    sheetConfig,
    layers,
    terrainConfig,
    sunConfig,
    cadSettings,
    measurements,
    shadingMode,
    workspaceMode,
    layoutPreset,
    selectedId,
    cameraPose: cameraPoseRef.current,
  };

  const flushActiveProjectIntoStore = useCallback(
    (baseStore: WorkspaceStoreState): WorkspaceStoreState => {
      const cur = latestSceneRef.current;
      const livePose =
        viewportRef.current?.getCameraPose() ??
        cameraPoseRef.current ??
        cur.cameraPose;
      cameraPoseRef.current = livePose;
      return {
        ...baseStore,
        projects: baseStore.projects.map((p) =>
          p.id === cur.activeProjectId
            ? {
                ...p,
                updatedAt: Date.now(),
                objects: cur.objects,
                entities2d: cur.entities2d,
                blocks2d: cur.blocks2d,
                sheetConfig: cur.sheetConfig,
                layers: cur.layers,
                terrainConfig: cur.terrainConfig,
                sunConfig: cur.sunConfig,
                cadSettings: cur.cadSettings,
                measurements: cur.measurements,
                shadingMode: cur.shadingMode,
                workspaceMode: cur.workspaceMode,
                layoutPreset: cur.layoutPreset,
                selectedId: cur.selectedId,
                cameraPose: livePose,
              }
            : p,
        ),
      };
    },
    [],
  );

  const persistWorkspaceNow = useCallback(
    (updateReactState = true) => {
      const cur = latestSceneRef.current;
      const nextStore = flushActiveProjectIntoStore(workspaceRef.current);
      workspaceRef.current = nextStore;
      if (updateReactState) {
        setWorkspace(nextStore);
      }
      const saved = saveWorkspaceStore(nextStore);
      if (saved) {
        clearCrashRecovery();
      } else {
        writeCrashRecovery({
          projectId: cur.activeProjectId,
          projectName: cur.projectName,
          savedAt: Date.now(),
          objects: cur.objects,
          entities2d: cur.entities2d,
          blocks2d: cur.blocks2d,
          sheetConfig: cur.sheetConfig,
          layers: cur.layers,
          terrainConfig: cur.terrainConfig,
          sunConfig: cur.sunConfig,
          cadSettings: cur.cadSettings,
        });
      }
    },
    [flushActiveProjectIntoStore],
  );

  const scheduleAutosave = useCallback(
    (delayMs = 150) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        persistWorkspaceNow(true);
      }, delayMs);
    },
    [persistWorkspaceNow],
  );

  useEffect(() => {
    if (initialBootstrapRef.current?.recoveredFromCrash) {
      showToast('Restored your latest session edits');
    }
  }, [showToast]);

  // Hydrate newer/larger lossless workspace from IndexedDB on startup if available
  useEffect(() => {
    let cancelled = false;
    loadWorkspaceStoreFromIDB().then((idbStore) => {
      if (cancelled || !idbStore || hasUserMutatedRef.current) return;
      const curStore = workspaceRef.current;
      const curActive =
        curStore.projects.find((p) => p.id === curStore.activeProjectId) ||
        curStore.projects[0];
      const idbActive =
        idbStore.projects.find((p) => p.id === idbStore.activeProjectId) ||
        idbStore.projects[0];
      if (!idbActive) return;

      const curMaxUpdated = Math.max(
        ...curStore.projects.map((p) => p.updatedAt || 0),
      );
      const idbMaxUpdated = Math.max(
        ...idbStore.projects.map((p) => p.updatedAt || 0),
      );
      const needsHydrate =
        idbMaxUpdated > curMaxUpdated + 500 ||
        idbStore.projects.length > curStore.projects.length ||
        (idbActive.id === curActive?.id &&
          idbActive.snapshots.length > (curActive?.snapshots.length || 0) &&
          idbMaxUpdated >= curMaxUpdated);

      if (!needsHydrate) return;

      skipNextAutosaveRef.current = true;
      workspaceRef.current = idbStore;
      setWorkspace(idbStore);
      saveWorkspaceStore(idbStore);
      setLayers(idbActive.layers);
      setSheetConfig(
        idbActive.sheetConfig || createDefaultSheetConfig(idbActive.name),
      );
      setTerrainConfig(idbActive.terrainConfig);
      setSunConfig(idbActive.sunConfig);
      setCadSettings(idbActive.cadSettings);
      setMeasurements(idbActive.measurements || []);
      setShadingMode(idbActive.shadingMode || 'pbr');
      setWorkspaceMode(idbActive.workspaceMode || 'object');
      setLayoutPreset(idbActive.layoutPreset || 'modeling');
      setSelectedId(
        idbActive.selectedId !== undefined
          ? idbActive.selectedId
          : idbActive.objects[0]?.id || null,
      );
      cameraPoseRef.current = idbActive.cameraPose;
      if (idbActive.cameraPose) {
        viewportRef.current?.setCameraPose(idbActive.cameraPose);
      }
      setHistoryState({
        entries: [
          {
            id: nextId('hist'),
            label: `Loaded ${idbActive.name}`,
            timestamp: Date.now(),
            objects: idbActive.objects,
            entities2d: idbActive.entities2d || [],
            blocks2d: idbActive.blocks2d || [],
          },
        ],
        index: 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Structural & session autosave (runs in 150ms even when sun simulation is playing)
  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    hasUserMutatedRef.current = true;
    scheduleAutosave(150);
  }, [
    objects,
    entities2d,
    blocks2d,
    sheetConfig,
    layers,
    terrainConfig,
    cadSettings,
    measurements,
    shadingMode,
    workspaceMode,
    layoutPreset,
    selectedId,
    scheduleAutosave,
  ]);

  // Sun config autosave: immediate when stopped, throttled every 2s during continuous playback
  const sunInitRef = useRef(true);
  useEffect(() => {
    if (sunInitRef.current) {
      sunInitRef.current = false;
      return;
    }
    hasUserMutatedRef.current = true;
    if (!sunConfig.playing) {
      scheduleAutosave(150);
      return;
    }
    const now = Date.now();
    if (now - lastSunSaveRef.current >= 2000) {
      lastSunSaveRef.current = now;
      persistWorkspaceNow(false);
    }
  }, [sunConfig, scheduleAutosave, persistWorkspaceNow]);

  // Synchronous flush on tab close, iframe reload, pagehide, blur, or tab switch
  useEffect(() => {
    const flushOnExit = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      persistWorkspaceNow(false);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushOnExit();
      }
    };
    window.addEventListener('beforeunload', flushOnExit);
    window.addEventListener('pagehide', flushOnExit);
    window.addEventListener('blur', flushOnExit);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      window.removeEventListener('beforeunload', flushOnExit);
      window.removeEventListener('pagehide', flushOnExit);
      window.removeEventListener('blur', flushOnExit);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [persistWorkspaceNow]);

  useEffect(() => {
    if (selectedId && !objects.some((o) => o.id === selectedId)) {
      setSelectedId(objects[0]?.id || null);
      setSelectedVertexIndex(null);
      setSelectedFaceIndex(null);
    }
  }, [objects, selectedId]);

  useEffect(() => {
    if (
      (workspaceMode === 'edit' || workspaceMode === 'sculpt') &&
      (!selectedObject || !selectedObject.customMesh)
    ) {
      setWorkspaceMode('object');
      setSelectedVertexIndex(null);
      setSelectedFaceIndex(null);
    }
  }, [workspaceMode, selectedObject]);

  const commitObjects = useCallback(
    (nextObjects: SceneObjectData[], label = 'Modify Scene') => {
      setHistoryState((prev) => {
        const cur = prev.entries[prev.index];
        const sliced = prev.entries.slice(0, prev.index + 1);
        const entry: HistoryEntry = {
          id: nextId('hist'),
          label,
          timestamp: Date.now(),
          objects: nextObjects,
          entities2d: cur?.entities2d ?? [],
          blocks2d: cur?.blocks2d ?? [],
        };
        const appended = [...sliced, entry].slice(-40);
        return {
          entries: appended,
          index: appended.length - 1,
        };
      });
    },
    [],
  );

  const commit2DEntities = useCallback(
    (nextEntities: Cad2DEntity[], label = '2D CAD Edit') => {
      setHistoryState((prev) => {
        const cur = prev.entries[prev.index];
        const sliced = prev.entries.slice(0, prev.index + 1);
        const entry: HistoryEntry = {
          id: nextId('hist'),
          label,
          timestamp: Date.now(),
          objects: cur?.objects ?? [],
          entities2d: nextEntities,
          blocks2d: cur?.blocks2d ?? [],
        };
        const appended = [...sliced, entry].slice(-40);
        return {
          entries: appended,
          index: appended.length - 1,
        };
      });
    },
    [],
  );

  const commit2DBlocks = useCallback((nextBlocks: Cad2DBlock[]) => {
    setHistoryState((prev) => {
      const cur = prev.entries[prev.index];
      const sliced = prev.entries.slice(0, prev.index + 1);
      const entry: HistoryEntry = {
        id: nextId('hist'),
        label: 'Update 2D Block',
        timestamp: Date.now(),
        objects: cur?.objects ?? [],
        entities2d: cur?.entities2d ?? [],
        blocks2d: nextBlocks,
      };
      const appended = [...sliced, entry].slice(-40);
      return {
        entries: appended,
        index: appended.length - 1,
      };
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryState((prev) => ({
      ...prev,
      index: Math.max(0, prev.index - 1),
    }));
    setSelectedVertexIndex(null);
    setSelectedFaceIndex(null);
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryState((prev) => ({
      ...prev,
      index: Math.min(prev.entries.length - 1, prev.index + 1),
    }));
    setSelectedVertexIndex(null);
    setSelectedFaceIndex(null);
  }, []);

  const handleJumpHistory = useCallback((idx: number) => {
    setHistoryState((prev) => ({
      ...prev,
      index: Math.max(0, Math.min(prev.entries.length - 1, idx)),
    }));
    setSelectedVertexIndex(null);
    setSelectedFaceIndex(null);
  }, []);

  const handleAdvanceSunTime = useCallback((dtHours: number) => {
    setSunConfig((prev) => {
      let next = prev.timeOfDay + dtHours;
      if (next > 21.5) next = 5.5 + (next - 21.5);
      if (next < 5.5) next = 5.5;
      return { ...prev, timeOfDay: next };
    });
  }, []);

  const handleDropObjectsToTerrain = useCallback(() => {
    const next = objects.map((obj) => {
      if (obj.locked) return obj;
      const y = getTerrainHeightAt(
        obj.position.x,
        obj.position.z,
        terrainConfig,
      );
      return {
        ...obj,
        position: { ...obj.position, y: Number(y.toFixed(3)) },
      };
    });
    commitObjects(next, 'Drop Scene to Terrain');
    showToast('Snapped scene objects onto terrain elevation');
  }, [objects, terrainConfig, commitObjects, showToast]);

  const handleChangeMode = useCallback(
    (nextMode: WorkspaceMode, targetObjectId?: string) => {
      const targetObj = targetObjectId
        ? objects.find((o) => o.id === targetObjectId) || null
        : selectedObject;

      if (targetObjectId && targetObj) {
        setSelectedId(targetObj.id);
      }

      if (nextMode === 'edit' || nextMode === 'sculpt') {
        if (!targetObj) {
          showToast(`Select an object first to enter ${nextMode} mode`);
          return;
        }
        if (!targetObj.customMesh) {
          const payload = extractCustomMeshPayload(targetObj);
          const next = objects.map((o) =>
            o.id === targetObj.id
              ? { ...o, kind: 'custom_mesh' as const, customMesh: payload }
              : o,
          );
          commitObjects(next, `Convert ${targetObj.name} to Mesh`);
        }
        if (nextMode === 'edit') {
          setSelectedVertexIndex(editSubMode === 'vertex' ? 0 : null);
          setSelectedFaceIndex(null);
        }
      } else {
        setSelectedVertexIndex(null);
        setSelectedFaceIndex(null);
      }

      if (nextMode === 'draft') {
        viewportRef.current?.cancelDraft();
      }

      setWorkspaceMode(nextMode);
    },
    [selectedObject, objects, commitObjects, editSubMode, showToast],
  );

  const handleUpdateObject = useCallback(
    (
      id: string,
      updater: (obj: SceneObjectData) => SceneObjectData,
      label = 'Update Object',
    ) => {
      const next = objects.map((o) => (o.id === id ? updater(o) : o));
      commitObjects(next, label);
    },
    [objects, commitObjects],
  );

  const handleCommitTransform = useCallback(
    (id: string, pos: Vec3Tuple, rot: Vec3Tuple, scale: Vec3Tuple) => {
      const target = objects.find((o) => o.id === id);
      handleUpdateObject(
        id,
        (o) => ({
          ...o,
          position: pos,
          rotation: rot,
          scale,
        }),
        `Transform ${target?.name || 'Object'}`,
      );
    },
    [objects, handleUpdateObject],
  );

  const handleCommitVertexEdit = useCallback(
    (id: string, customMesh: CustomMeshPayload) => {
      handleUpdateObject(
        id,
        (o) => ({
          ...o,
          kind: 'custom_mesh',
          customMesh,
        }),
        'Edit Mesh Geometry',
      );
    },
    [handleUpdateObject],
  );

  const handleAddObject = useCallback(
    (kind: ObjectKind) => {
      const offset = (objects.length % 5) * 0.4 - 0.8;
      const yBase = terrainConfig.enabled
        ? getTerrainHeightAt(offset, offset, terrainConfig)
        : 0;
      const item = createObjectTemplate(kind, {
        x: offset,
        y: yBase,
        z: offset,
      });
      commitObjects([...objects, item], `Add ${item.name}`);
      setSelectedId(item.id);
      setWorkspaceMode('object');
      setTransformTool('translate');
      showToast(`Added ${item.name}`);
    },
    [objects, terrainConfig, commitObjects, showToast],
  );

  const handleDuplicateObject = useCallback(
    (id: string) => {
      const src = objects.find((o) => o.id === id);
      if (!src) return;
      const copy: SceneObjectData = {
        ...JSON.parse(JSON.stringify(src)),
        id: nextId(src.kind),
        name: `${src.name} Copy`,
        position: {
          x: src.position.x + 1.0,
          y: src.position.y,
          z: src.position.z + 1.0,
        },
      };
      commitObjects([...objects, copy], `Duplicate ${src.name}`);
      setSelectedId(copy.id);
      showToast(`Duplicated ${src.name}`);
    },
    [objects, commitObjects, showToast],
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      const src = objects.find((o) => o.id === id);
      const next = objects.filter((o) => o.id !== id);
      commitObjects(next, `Delete ${src?.name || 'Object'}`);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || null);
        setSelectedVertexIndex(null);
        setSelectedFaceIndex(null);
        if (workspaceMode === 'edit' || workspaceMode === 'sculpt') {
          setWorkspaceMode('object');
        }
      }
    },
    [objects, commitObjects, selectedId, workspaceMode],
  );

  const handleGroundObject = useCallback(
    (id: string) => {
      handleUpdateObject(
        id,
        (o) => ({
          ...o,
          position: {
            ...o.position,
            y: terrainConfig.enabled
              ? getTerrainHeightAt(o.position.x, o.position.z, terrainConfig)
              : 0,
          },
        }),
        'Snap to Ground',
      );
      showToast(
        terrainConfig.enabled
          ? 'Snapped base to terrain height'
          : 'Snapped base to floor (Y = 0)',
      );
    },
    [handleUpdateObject, terrainConfig, showToast],
  );

  const handleSubdivideObject = useCallback(
    (id: string) => {
      const target = objects.find((o) => o.id === id);
      if (!target) return;
      const basePayload =
        target.customMesh || extractCustomMeshPayload(target);
      const subdivided = subdivideCustomMesh(basePayload);
      handleUpdateObject(
        id,
        (o) => ({
          ...o,
          kind: 'custom_mesh',
          customMesh: subdivided,
        }),
        `Subdivide ${target.name}`,
      );
      setSelectedFaceIndex(null);
      showToast('Subdivided mesh (1→4)');
    },
    [objects, handleUpdateObject, showToast],
  );

  const handleSmoothObject = useCallback(
    (id: string) => {
      const target = objects.find((o) => o.id === id);
      if (!target) return;
      const basePayload =
        target.customMesh || extractCustomMeshPayload(target);
      const smoothed = smoothCustomMesh(basePayload, 0.45);
      handleUpdateObject(
        id,
        (o) => ({
          ...o,
          kind: 'custom_mesh',
          customMesh: smoothed,
        }),
        `Smooth ${target.name}`,
      );
      showToast('Applied Laplacian Smooth');
    },
    [objects, handleUpdateObject, showToast],
  );

  const handleExtrudeFace = useCallback(() => {
    if (!selectedObject?.customMesh || selectedFaceIndex === null) return;
    const nextMesh = extrudeFace(
      selectedObject.customMesh,
      selectedFaceIndex,
      0.35,
    );
    handleCommitVertexEdit(selectedObject.id, nextMesh);
    showToast('Extruded face +0.35m');
  }, [selectedObject, selectedFaceIndex, handleCommitVertexEdit, showToast]);

  const handleInsetFace = useCallback(() => {
    if (!selectedObject?.customMesh || selectedFaceIndex === null) return;
    const nextMesh = insetFace(
      selectedObject.customMesh,
      selectedFaceIndex,
      0.35,
    );
    handleCommitVertexEdit(selectedObject.id, nextMesh);
    showToast('Inset face 35%');
  }, [selectedObject, selectedFaceIndex, handleCommitVertexEdit, showToast]);

  const handleDeleteFace = useCallback(() => {
    if (!selectedObject?.customMesh || selectedFaceIndex === null) return;
    const nextMesh = deleteFace(selectedObject.customMesh, selectedFaceIndex);
    handleCommitVertexEdit(selectedObject.id, nextMesh);
    setSelectedFaceIndex(null);
    showToast('Deleted selected face');
  }, [selectedObject, selectedFaceIndex, handleCommitVertexEdit, showToast]);

  const handleCompleteDraftWall = useCallback(
    (start: Vec3Tuple, end: Vec3Tuple, isWindowWall = false) => {
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const len = Math.hypot(dx, dz);
      const angle = -Math.atan2(dz, dx);
      const midX = (start.x + end.x) * 0.5;
      const midZ = (start.z + end.z) * 0.5;

      const wall: SceneObjectData = {
        id: nextId(isWindowWall ? 'glaze' : 'wall'),
        name: `${isWindowWall ? 'Curtain Wall' : 'Wall'} ${len.toFixed(2)}m`,
        kind: isWindowWall ? 'window_wall' : 'wall',
        layer: isWindowWall ? 'A-GLAZ' : 'A-WALL',
        visible: true,
        locked: false,
        position: { x: midX, y: 0, z: midZ },
        rotation: { x: 0, y: angle, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: len, height: 2.8, depth: isWindowWall ? 0.22 : 0.28 },
        material: createDefaultMaterial(isWindowWall ? 'aluminum' : 'plaster'),
        modifiers: createDefaultModifiers(),
      };
      commitObjects([...objects, wall]);
      setSelectedId(wall.id);
      showToast(`Drafted ${wall.name}`);
    },
    [objects, commitObjects, showToast],
  );

  const handleCompleteDraftRect = useCallback(
    (start: Vec3Tuple, end: Vec3Tuple) => {
      const w = Math.abs(end.x - start.x);
      const d = Math.abs(end.z - start.z);
      const cx = (start.x + end.x) * 0.5;
      const cz = (start.z + end.z) * 0.5;

      const slab: SceneObjectData = {
        id: nextId('slab'),
        name: `Slab ${w.toFixed(1)}×${d.toFixed(1)}m`,
        kind: 'box',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: cx, y: 0, z: cz },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: w, height: 0.3, depth: d },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      };
      commitObjects([...objects, slab]);
      setSelectedId(slab.id);
      showToast(`Created ${w.toFixed(2)}×${d.toFixed(2)}m Slab`);
    },
    [objects, commitObjects, showToast],
  );

  const handleCompleteDraftCircle = useCallback(
    (center: Vec3Tuple, radius: number) => {
      const col: SceneObjectData = {
        id: nextId('pad'),
        name: `Cylindrical Pad R${radius.toFixed(2)}m`,
        kind: 'cylinder',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: center.x, y: 0, z: center.z },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { radius, height: 0.4 },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      };
      commitObjects([...objects, col]);
      setSelectedId(col.id);
      showToast(`Created Cylinder R=${radius.toFixed(2)}m`);
    },
    [objects, commitObjects, showToast],
  );

  const handleCompleteDraftArc = useCallback(
    (p0: Vec3Tuple, p1: Vec3Tuple, ctrl: Vec3Tuple) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(p0.x, 0, p0.z),
        new THREE.Vector3(ctrl.x, 0, ctrl.z),
        new THREE.Vector3(p1.x, 0, p1.z),
      );
      const pts = curve.getPoints(10);
      const thickness = 0.14;
      const leftPts: Array<{ x: number; z: number }> = [];
      const rightPts: Array<{ x: number; z: number }> = [];

      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const tx = next.x - prev.x;
        const tz = next.z - prev.z;
        const len = Math.hypot(tx, tz) || 1;
        const nx = -tz / len;
        const nz = tx / len;
        leftPts.push({ x: pts[i].x + nx * thickness, z: pts[i].z + nz * thickness });
        rightPts.unshift({
          x: pts[i].x - nx * thickness,
          z: pts[i].z - nz * thickness,
        });
      }

      const combined = [...leftPts, ...rightPts];
      const cx = combined.reduce((s, p) => s + p.x, 0) / combined.length;
      const cz = combined.reduce((s, p) => s + p.z, 0) / combined.length;

      const arcWall: SceneObjectData = {
        id: nextId('arcwall'),
        name: 'Curved Wall',
        kind: 'extruded_cad',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: cx, y: 0, z: cz },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { height: 2.8 },
        cadPoints: combined.map((p) => ({ x: p.x - cx, z: p.z - cz })),
        material: createDefaultMaterial('plaster'),
        modifiers: createDefaultModifiers(),
      };
      commitObjects([...objects, arcWall]);
      setSelectedId(arcWall.id);
      showToast('Drafted 3-Point Curved Wall');
    },
    [objects, commitObjects, showToast],
  );

  const handleCompleteDraftPolyline = useCallback(
    (points: Array<{ x: number; z: number }>) => {
      const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
      const cz = points.reduce((s, p) => s + p.z, 0) / points.length;
      const localPoints = points.map((p) => ({ x: p.x - cx, z: p.z - cz }));

      const poly: SceneObjectData = {
        id: nextId('extrude'),
        name: `Extruded Volume (${points.length}pts)`,
        kind: 'extruded_cad',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: cx, y: 0, z: cz },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { height: 2.6 },
        cadPoints: localPoints,
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      };
      commitObjects([...objects, poly]);
      setSelectedId(poly.id);
      setWorkspaceMode('object');
      showToast(`Extruded ${points.length}-point CAD profile`);
    },
    [objects, commitObjects, showToast],
  );

  const handleAddMeasurement = useCallback(
    (start: Vec3Tuple, end: Vec3Tuple) => {
      setMeasurements((prev) => [...prev, { id: nextId('dim'), start, end }]);
    },
    [],
  );

  const handleLoadPreset = useCallback(
    (preset: ScenePresetId) => {
      const next = getPresetScene(preset);
      commitObjects(next);
      setSelectedId(next[0]?.id || null);
      setMeasurements([]);
      setWorkspaceMode('object');
      if (preset === 'gears' || preset === 'blank' || preset === 'interior') {
        setTerrainConfig((t) => ({ ...t, enabled: false }));
      } else {
        setTerrainConfig((t) => ({
          ...t,
          enabled: true,
          amplitude: preset === 'empty_land' ? 3.0 : t.amplitude,
          padRadius:
            preset === 'complex' ? 22.5 : preset === 'empty_land' ? 18.0 : 7.5,
        }));
      }
      viewportRef.current?.setCameraPreset('persp');
      const labels: Record<ScenePresetId, string> = {
        complex: 'Loaded Grand 3-Story Atrium Complex',
        empty_land: 'Opened Empty Green Land Site',
        interior: 'Loaded Penthouse Interior Suite',
        pavilion: 'Loaded Courtyard Pavilion',
        tower: 'Loaded Atrium Timber Hall',
        gears: 'Loaded Planetary Gear Rig',
        blank: 'Opened Blank Drafting Sheet',
      };
      showToast(labels[preset]);
    },
    [commitObjects, showToast],
  );

  const handleImportFile = useCallback(
    async (file: File) => {
      try {
        const res = await import3DFile(file);
        if (res.objects && res.objects.length > 0) {
          if (file.name.toLowerCase().endsWith('.json')) {
            commitObjects(res.objects);
            setSelectedId(res.objects[0]?.id || null);
          } else {
            commitObjects([...objects, ...res.objects]);
            setSelectedId(res.objects[0]?.id || null);
          }
          setWorkspaceMode('object');
          showToast(res.message);
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Failed to import 3D file',
        );
      }
    },
    [objects, commitObjects, showToast],
  );

  const handleToggleLayerProp = useCallback(
    (layerId: string, prop: 'visible' | 'locked') => {
      setLayers((prev) =>
        prev.map((l) => (l.id === layerId ? { ...l, [prop]: !l[prop] } : l)),
      );
    },
    [],
  );

  const handleAddLayer = useCallback((name: string) => {
    setLayers((prev) => {
      if (prev.some((l) => l.id === name)) return prev;
      return [
        ...prev,
        { id: name, name, color: '#D4A373', visible: true, locked: false },
      ];
    });
  }, []);

  const handleRunCommand = useCallback(
    (raw: string): string => {
      const parts = raw.trim().toLowerCase().split(/\s+/);
      const cmd = parts[0];
      const nums = parts.slice(1).map((n) => parseFloat(n));

      const addParamObj = (
        kind: ObjectKind,
        params: Record<string, number>,
        msg: string,
      ) => {
        const item = createObjectTemplate(kind);
        item.params = { ...(item.params || {}), ...params };
        commitObjects([...objects, item]);
        setSelectedId(item.id);
        return msg;
      };

      if (cmd === 'box' || cmd === 'cube') {
        const w = nums[0] > 0 ? nums[0] : 1.6;
        const h = nums[1] > 0 ? nums[1] : w;
        const d = nums[2] > 0 ? nums[2] : w;
        return addParamObj(
          'box',
          { width: w, height: h, depth: d },
          `Created box ${w}×${h}×${d}m`,
        );
      }
      if (cmd === 'wall') {
        const len = nums[0] > 0 ? nums[0] : 4.0;
        const thick = nums[1] > 0 ? nums[1] : 0.28;
        const h = nums[2] > 0 ? nums[2] : 2.8;
        return addParamObj(
          'wall',
          { width: len, depth: thick, height: h },
          `Created wall ${len}×${thick}×${h}m`,
        );
      }
      if (cmd === 'col' || cmd === 'column') {
        const r = nums[0] > 0 ? nums[0] : 0.25;
        const h = nums[1] > 0 ? nums[1] : 3.0;
        return addParamObj(
          'column',
          { radius: r, height: h },
          `Created column R${r}m H${h}m`,
        );
      }
      if (cmd === 'arch' || cmd === 'archway') {
        const w = nums[0] > 0 ? nums[0] : 3.2;
        const h = nums[1] > 0 ? nums[1] : 3.0;
        const d = nums[2] > 0 ? nums[2] : 0.45;
        return addParamObj(
          'archway',
          { width: w, height: h, depth: d },
          `Created archway ${w}×${h}m`,
        );
      }
      if (cmd === 'truss') {
        const w = nums[0] > 0 ? nums[0] : 6.0;
        const h = nums[1] > 0 ? nums[1] : 0.85;
        return addParamObj(
          'truss',
          { width: w, height: h, depth: 0.5 },
          `Created space truss ${w}m`,
        );
      }
      if (cmd === 'spiral') {
        const r = nums[0] > 0 ? nums[0] : 1.35;
        const h = nums[1] > 0 ? nums[1] : 3.0;
        const steps = nums[2] >= 6 ? Math.round(nums[2]) : 12;
        return addParamObj(
          'spiral_stair',
          { radius: r, height: h, steps },
          `Created ${steps}-step spiral stair`,
        );
      }
      if (cmd === 'gable') {
        const w = nums[0] > 0 ? nums[0] : 5.2;
        const d = nums[1] > 0 ? nums[1] : 4.4;
        const h = nums[2] > 0 ? nums[2] : 1.6;
        return addParamObj(
          'gable_roof',
          { width: w, depth: d, height: h },
          `Created gable roof ${w}×${d}m`,
        );
      }
      if (cmd === 'gear') {
        const teeth = nums[0] >= 8 ? Math.round(nums[0]) : 16;
        const r = nums[1] > 0 ? nums[1] : 1.1;
        return addParamObj(
          'gear',
          { teeth, radius: r, height: 0.28 },
          `Created ${teeth}-tooth gear R${r}m`,
        );
      }
      if (cmd === 'stair' || cmd === 'stairs') {
        const steps = nums[0] >= 3 ? Math.round(nums[0]) : 8;
        const w = nums[1] > 0 ? nums[1] : 1.4;
        const h = nums[2] > 0 ? nums[2] : 2.4;
        return addParamObj(
          'staircase',
          { steps, width: w, height: h, depth: steps * 0.32 },
          `Created ${steps}-step stair`,
        );
      }
      if (cmd === 'sofa') {
        return addParamObj('sofa', {}, 'Created designer sofa');
      }
      if (cmd === 'table' || cmd === 'dining') {
        return addParamObj('dining_table', {}, 'Created dining table & chairs');
      }
      if (cmd === 'island' || cmd === 'kitchen') {
        return addParamObj('kitchen_island', {}, 'Created kitchen island');
      }
      if (cmd === 'bed') {
        return addParamObj('bed', {}, 'Created platform bed');
      }
      if (cmd === 'shelf' || cmd === 'bookshelf') {
        return addParamObj('bookshelf', {}, 'Created bookcase');
      }
      if (cmd === 'pendant') {
        return addParamObj('pendant_light', {}, 'Created pendant luminaire');
      }
      if (cmd === 'lamp' || cmd === 'light') {
        return addParamObj('floor_lamp', {}, 'Created floor lamp');
      }
      if (cmd === 'rug') {
        return addParamObj('rug', {}, 'Created area rug');
      }
      if (cmd === 'plant') {
        return addParamObj('indoor_plant', {}, 'Created indoor planter');
      }
      if (cmd === 'crane' || cmd === 'towercrane') {
        return addParamObj('tower_crane', {}, 'Placed Tower Crane');
      }
      if (cmd === 'scaffold' || cmd === 'scaffolding') {
        const tiers = nums[0] >= 1 ? Math.round(nums[0]) : 3;
        return addParamObj(
          'scaffolding',
          { steps: tiers, height: tiers * 2.0 },
          `Placed ${tiers}-tier scaffolding bay`,
        );
      }
      if (cmd === 'totalstation' || cmd === 'survey') {
        return addParamObj('total_station', {}, 'Placed Survey Total Station');
      }
      if (cmd === 'laser' || cmd === 'laserlevel') {
        return addParamObj('laser_level', {}, 'Placed Rotary Laser Level');
      }
      if (cmd === 'footing' || cmd === 'rebar') {
        return addParamObj('rebar_footing', {}, 'Placed Rebar Pad Footing');
      }
      if (cmd === 'road' || cmd === 'street') {
        const w = nums[0] > 0 ? nums[0] : 14.0;
        const d = nums[1] > 0 ? nums[1] : 6.2;
        return addParamObj('road_segment', { width: w, depth: d }, `Placed ${w}m asphalt road`);
      }
      if (cmd === 'intersection' || cmd === 'crosswalk') {
        return addParamObj('road_intersection', {}, 'Placed Crosswalk Intersection');
      }
      if (cmd === 'tree') {
        const h = nums[0] > 0 ? nums[0] : 5.4;
        return addParamObj('tree', { height: h }, `Placed ${h}m landscape tree`);
      }
      if (cmd === 'person' || cmd === 'human') {
        return addParamObj('person', {}, 'Placed Architectural Scale Person');
      }
      if (cmd === 'car' || cmd === 'vehicle') {
        return addParamObj('car', {}, 'Placed Urban Sedan EV');
      }
      if (cmd === 'streetlamp' || cmd === 'streetlight') {
        return addParamObj('street_lamp', {}, 'Placed Street Lamp Post');
      }
      if (cmd === 'bench') {
        return addParamObj('park_bench', {}, 'Placed Timber Plaza Bench');
      }
      if (cmd === 'ibeam' || cmd === 'beam') {
        const w = nums[0] > 0 ? nums[0] : 5.0;
        return addParamObj(
          'steel_ibeam',
          { width: w },
          `Placed Steel I-Beam ${w}m`,
        );
      }
      if (cmd === 'duct' || cmd === 'mep' || cmd === 'hvac') {
        const w = nums[0] > 0 ? nums[0] : 4.2;
        return addParamObj('mep_duct', { width: w }, `Placed MEP Duct ${w}m`);
      }
      if (cmd === 'railing' || cmd === 'guardrail') {
        const w = nums[0] > 0 ? nums[0] : 3.0;
        return addParamObj('railing', { width: w }, `Placed Guardrail ${w}m`);
      }
      if (cmd === 'floodlight' || cmd === 'studiolight') {
        return addParamObj('studio_light', {}, 'Placed Site Work Floodlight');
      }
      if (cmd === 'terrain') {
        const on = parts[1] !== 'off';
        setTerrainConfig((p) => ({ ...p, enabled: on }));
        return `Terrain simulation ${on ? 'enabled' : 'disabled'}`;
      }
      if (cmd === 'time' && Number.isFinite(nums[0])) {
        const hr = Math.max(5.5, Math.min(21.5, nums[0]));
        setSunConfig((p) => ({ ...p, timeOfDay: hr }));
        return `Solar time set to ${formatSolarTime(hr)}`;
      }
      if (cmd === 'move' && selectedObject) {
        const x = Number.isFinite(nums[0]) ? nums[0] : 0;
        const y = Number.isFinite(nums[1]) ? nums[1] : 0;
        const z = Number.isFinite(nums[2]) ? nums[2] : 0;
        handleUpdateObject(selectedObject.id, (o) => ({
          ...o,
          position: {
            x: o.position.x + x,
            y: o.position.y + y,
            z: o.position.z + z,
          },
        }));
        return `Moved by (${x}, ${y}, ${z})`;
      }
      if ((cmd === 'rot' || cmd === 'rotate') && selectedObject) {
        const deg = Number.isFinite(nums[0]) ? nums[0] : 45;
        handleUpdateObject(selectedObject.id, (o) => ({
          ...o,
          rotation: {
            ...o.rotation,
            y: o.rotation.y + (deg * Math.PI) / 180,
          },
        }));
        return `Rotated ${deg}° on Y`;
      }
      if (cmd === 'scale' && selectedObject) {
        const s = nums[0] > 0 ? nums[0] : 1.25;
        handleUpdateObject(selectedObject.id, (o) => ({
          ...o,
          scale: { x: o.scale.x * s, y: o.scale.y * s, z: o.scale.z * s },
        }));
        return `Scaled ×${s}`;
      }
      if (cmd === 'ground' && selectedObject) {
        handleGroundObject(selectedObject.id);
        return 'Snapped selected object to ground';
      }
      if (cmd === 'section') {
        const axis = (parts[1] || 'none') as CadSettings['sectionAxis'];
        if (['none', 'x', 'y', 'z'].includes(axis)) {
          const offset = Number.isFinite(nums[1]) ? nums[1] : 4.2;
          setCadSettings((p) => ({
            ...p,
            sectionAxis: axis,
            sectionOffset: offset,
          }));
          return `Section cut: ${axis.toUpperCase()} @ ${offset}m`;
        }
      }
      if (cmd === 'clearmeasure') {
        setMeasurements([]);
        return 'Cleared measurements';
      }
      if (cmd === 'clear') {
        commitObjects([]);
        setSelectedId(null);
        return 'Cleared scene';
      }

      return 'Try: box, wall, arch, sofa, table, island, lamp, pendant, time 17.5, section y 4.2';
    },
    [
      objects,
      selectedObject,
      commitObjects,
      handleUpdateObject,
      handleGroundObject,
    ],
  );

  // Project Management, Snapshots, and Workspace Layout Presets
  const loadProjectIntoEditor = useCallback(
    (projectId: string, storeOverride?: WorkspaceStoreState) => {
      const store = storeOverride || flushActiveProjectIntoStore(workspace);
      const proj = store.projects.find((p) => p.id === projectId);
      if (!proj) return;
      const nextStore = { ...store, activeProjectId: proj.id };
      skipNextAutosaveRef.current = true;
      workspaceRef.current = nextStore;
      setWorkspace(nextStore);
      saveWorkspaceStore(nextStore);
      setLayers(proj.layers);
      setSheetConfig(
        proj.sheetConfig || createDefaultSheetConfig(proj.name),
      );
      setTerrainConfig(proj.terrainConfig);
      setSunConfig(proj.sunConfig);
      setCadSettings(proj.cadSettings);
      setHistoryState({
        entries: [
          {
            id: nextId('hist'),
            label: `Loaded ${proj.name}`,
            timestamp: Date.now(),
            objects: proj.objects,
            entities2d: proj.entities2d || [],
            blocks2d: proj.blocks2d || [],
          },
        ],
        index: 0,
      });
      setSelectedId(
        proj.selectedId !== undefined
          ? proj.selectedId
          : proj.objects[0]?.id || null,
      );
      setSelectedVertexIndex(null);
      setSelectedFaceIndex(null);
      setMeasurements(proj.measurements || []);
      setShadingMode(proj.shadingMode || 'pbr');
      setWorkspaceMode(proj.workspaceMode || 'object');
      setLayoutPreset(proj.layoutPreset || 'modeling');
      cameraPoseRef.current = proj.cameraPose;
      viewportRef.current?.cancelDraft();
      if (proj.cameraPose) {
        viewportRef.current?.setCameraPose(proj.cameraPose);
      } else {
        viewportRef.current?.setCameraPreset('persp');
      }
      showToast(`Opened "${proj.name}"`);
    },
    [workspace, flushActiveProjectIntoStore, showToast],
  );

  const handleCreateProject = useCallback(
    (name: string, folderId: string, preset: ScenePresetId) => {
      const flushed = flushActiveProjectIntoStore(workspace);
      const proj = createProjectRecord(name, folderId, preset);
      const nextStore: WorkspaceStoreState = {
        ...flushed,
        activeProjectId: proj.id,
        projects: [proj, ...flushed.projects],
      };
      loadProjectIntoEditor(proj.id, nextStore);
      setProjectsModalOpen(false);
    },
    [workspace, flushActiveProjectIntoStore, loadProjectIntoEditor],
  );

  const handleNewEmptyLandProject = useCallback(() => {
    const flushed = flushActiveProjectIntoStore(workspace);
    const existingCount = flushed.projects.filter((p) =>
      p.name.startsWith('Empty Land Site'),
    ).length;
    const siteName =
      existingCount === 0
        ? 'Empty Land Site'
        : `Empty Land Site ${existingCount + 1}`;
    const targetFolder =
      flushed.folders.find((f) => f.id === 'folder_arch')?.id ||
      flushed.folders[0]?.id ||
      'folder_arch';
    const proj = createProjectRecord(siteName, targetFolder, 'empty_land');
    const nextStore: WorkspaceStoreState = {
      ...flushed,
      activeProjectId: proj.id,
      projects: [proj, ...flushed.projects],
    };
    loadProjectIntoEditor(proj.id, nextStore);
    setProjectsModalOpen(false);
  }, [workspace, flushActiveProjectIntoStore, loadProjectIntoEditor]);

  const handleDuplicateProject = useCallback(
    (projectId: string) => {
      const flushed = flushActiveProjectIntoStore(workspace);
      const src = flushed.projects.find((p) => p.id === projectId);
      if (!src) return;
      const copy = createProjectRecord(
        `${src.name} Copy`,
        src.folderId,
        'blank',
        JSON.parse(JSON.stringify(src.objects)),
        JSON.parse(JSON.stringify(src.layers)),
      );
      copy.entities2d = JSON.parse(JSON.stringify(src.entities2d || []));
      copy.blocks2d = JSON.parse(JSON.stringify(src.blocks2d || []));
      copy.sheetConfig = { ...src.sheetConfig };
      copy.terrainConfig = { ...src.terrainConfig };
      copy.sunConfig = { ...src.sunConfig };
      copy.cadSettings = { ...src.cadSettings };
      const nextStore: WorkspaceStoreState = {
        ...flushed,
        projects: [copy, ...flushed.projects],
      };
      setWorkspace(nextStore);
      saveWorkspaceStore(nextStore);
      showToast(`Duplicated "${src.name}"`);
    },
    [workspace, flushActiveProjectIntoStore, showToast],
  );

  const handleRenameProject = useCallback(
    (projectId: string, name: string) => {
      const nextStore: WorkspaceStoreState = {
        ...workspace,
        projects: workspace.projects.map((p) =>
          p.id === projectId ? { ...p, name, updatedAt: Date.now() } : p,
        ),
      };
      setWorkspace(nextStore);
      saveWorkspaceStore(nextStore);
    },
    [workspace],
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      if (workspace.projects.length <= 1) return;
      const remaining = workspace.projects.filter((p) => p.id !== projectId);
      const nextActive =
        workspace.activeProjectId === projectId
          ? remaining[0].id
          : workspace.activeProjectId;
      const nextStore: WorkspaceStoreState = {
        ...workspace,
        activeProjectId: nextActive,
        projects: remaining,
      };
      if (workspace.activeProjectId === projectId) {
        loadProjectIntoEditor(nextActive, nextStore);
      } else {
        setWorkspace(nextStore);
        saveWorkspaceStore(nextStore);
      }
      showToast('Deleted project');
    },
    [workspace, loadProjectIntoEditor, showToast],
  );

  const handleCreateFolder = useCallback(
    (name: string) => {
      const nextStore: WorkspaceStoreState = {
        ...workspace,
        folders: [...workspace.folders, { id: nextId('folder'), name }],
      };
      setWorkspace(nextStore);
      saveWorkspaceStore(nextStore);
    },
    [workspace],
  );

  const handleSaveSnapshot = useCallback(
    (label = '') => {
      const livePose =
        viewportRef.current?.getCameraPose() ?? cameraPoseRef.current;
      cameraPoseRef.current = livePose;
      const currentProj = {
        ...activeProject,
        objects,
        entities2d,
        blocks2d,
        sheetConfig,
        layers,
        terrainConfig,
        sunConfig,
        cadSettings,
        measurements,
        shadingMode,
        workspaceMode,
        layoutPreset,
        selectedId,
        cameraPose: livePose,
      };
      const snap = createSnapshotForProject(currentProj, label);
      const nextStore: WorkspaceStoreState = {
        ...workspace,
        projects: workspace.projects.map((p) =>
          p.id === activeProject.id
            ? {
                ...currentProj,
                updatedAt: Date.now(),
                snapshots: [snap, ...p.snapshots].slice(0, 20),
              }
            : p,
        ),
      };
      workspaceRef.current = nextStore;
      setWorkspace(nextStore);
      saveWorkspaceStore(nextStore);
      clearCrashRecovery();
      showToast(`Saved project & snapshot "${snap.label}"`);
    },
    [
      activeProject,
      objects,
      entities2d,
      blocks2d,
      sheetConfig,
      layers,
      terrainConfig,
      sunConfig,
      cadSettings,
      measurements,
      shadingMode,
      workspaceMode,
      layoutPreset,
      selectedId,
      workspace,
      showToast,
    ],
  );

  const handleRestoreSnapshot = useCallback(
    (snapshotId: string) => {
      const snap = activeProject.snapshots.find((s) => s.id === snapshotId);
      if (!snap) return;
      setLayers(snap.layers);
      if (snap.sheetConfig) setSheetConfig(snap.sheetConfig);
      setTerrainConfig(snap.terrainConfig);
      setSunConfig(snap.sunConfig);
      setHistoryState((prev) => {
        const sliced = prev.entries.slice(0, prev.index + 1);
        const entry: HistoryEntry = {
          id: nextId('hist'),
          label: `Restore "${snap.label}"`,
          timestamp: Date.now(),
          objects: snap.objects,
          entities2d: snap.entities2d ?? entities2d,
          blocks2d: snap.blocks2d ?? blocks2d,
        };
        const appended = [...sliced, entry].slice(-40);
        return { entries: appended, index: appended.length - 1 };
      });
      setSelectedId(snap.objects[0]?.id || null);
      showToast(`Restored snapshot "${snap.label}"`);
    },
    [activeProject, entities2d, blocks2d, showToast],
  );

  const handleApplyLayoutPreset = useCallback(
    (preset: WorkspaceLayoutPreset) => {
      setLayoutPreset(preset);
      if (preset === 'modeling') {
        setWorkspaceMode('object');
        setLeftDockOpen(true);
        setLeftDockTab('assets');
        setInspectorOpen(true);
        setInspectorTab('properties');
        setCadSettings((p) => ({
          ...p,
          viewportLayout: 'single',
          quadView: false,
          orthographic: false,
        }));
      } else if (preset === 'drafting') {
        setWorkspaceMode('draft');
        setLeftDockOpen(true);
        setLeftDockTab('tool');
        setInspectorOpen(true);
        setInspectorTab('simulations');
        setCadSettings((p) => ({
          ...p,
          viewportLayout: 'dual',
          quadView: false,
          orthographic: true,
        }));
        viewportRef.current?.setCameraPreset('top');
      } else if (preset === 'bim') {
        setWorkspaceMode('object');
        setLeftDockOpen(true);
        setLeftDockTab('outliner');
        setInspectorOpen(true);
        setInspectorTab('properties');
        setCadSettings((p) => ({
          ...p,
          viewportLayout: 'single',
          quadView: false,
        }));
      } else if (preset === 'rendering') {
        setWorkspaceMode('object');
        setShadingMode('pbr');
        setSunConfig((p) => ({ ...p, skyAtmosphere: true }));
        setLeftDockOpen(false);
        setInspectorOpen(true);
        setInspectorTab('simulations');
        setCadSettings((p) => ({
          ...p,
          viewportLayout: 'single',
          quadView: false,
          orthographic: false,
        }));
      } else if (preset === 'minimal') {
        setLeftDockOpen(false);
        setInspectorOpen(false);
        setCadSettings((p) => ({
          ...p,
          viewportLayout: 'single',
          quadView: false,
        }));
      }
      showToast(`Workspace: ${preset.toUpperCase()}`);
    },
    [showToast],
  );

  const handleCycleViewportLayout = useCallback(() => {
    setCadSettings((prev) => {
      const cur: ViewportLayoutMode =
        prev.viewportLayout || (prev.quadView ? 'quad' : 'single');
      const next: ViewportLayoutMode =
        cur === 'single' ? 'dual' : cur === 'dual' ? 'quad' : 'single';
      return {
        ...prev,
        viewportLayout: next,
        quadView: next === 'quad',
      };
    });
  }, []);

  const handleCycleUnits = useCallback(() => {
    setCadSettings((prev) => {
      const next: Record<UnitSystem, UnitSystem> = {
        m: 'cm',
        cm: 'mm',
        mm: 'm',
      };
      return { ...prev, units: next[prev.units] };
    });
  }, []);

  const commandPaletteItems = useMemo<CommandPaletteItem[]>(() => {
    const shortcutFor = (id: string) =>
      shortcuts.find((s) => s.id === id)?.keyCombo;
    return [
      {
        id: 'cmd-new-empty-land',
        label: 'New File: Empty Green Land Site',
        category: 'Project',
        action: handleNewEmptyLandProject,
      },
      {
        id: 'cmd-save-snap',
        label: 'Save Project Version Snapshot',
        category: 'Project',
        shortcut: shortcutFor('save_project') || 'Ctrl+S',
        action: () => handleSaveSnapshot(),
      },
      {
        id: 'cmd-projects',
        label: 'Open Projects & Version Manager',
        category: 'Project',
        action: () => setProjectsModalOpen(true),
      },
      {
        id: 'cmd-shortcuts',
        label: 'Customize Keyboard Shortcuts',
        category: 'Project',
        action: () => setShortcutsModalOpen(true),
      },
      {
        id: 'cmd-theme',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`,
        category: 'Workspace',
        action: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
      },
      {
        id: 'cmd-fullscreen',
        label: 'Toggle Fullscreen Viewport',
        category: 'Workspace',
        shortcut: shortcutFor('fullscreen') || 'Alt+F',
        action: handleToggleFullscreen,
      },
      {
        id: 'cmd-layout-modeling',
        label: 'Layout: 3D Modeling',
        category: 'Workspace',
        action: () => handleApplyLayoutPreset('modeling'),
      },
      {
        id: 'cmd-layout-drafting',
        label: 'Layout: 2D/3D Drafting Split',
        category: 'Workspace',
        action: () => handleApplyLayoutPreset('drafting'),
      },
      {
        id: 'cmd-layout-bim',
        label: 'Layout: BIM & Outliner',
        category: 'Workspace',
        action: () => handleApplyLayoutPreset('bim'),
      },
      {
        id: 'cmd-layout-render',
        label: 'Layout: Sun & Atmospheric Render',
        category: 'Workspace',
        action: () => handleApplyLayoutPreset('rendering'),
      },
      {
        id: 'cmd-layout-minimal',
        label: 'Layout: Minimal Viewport',
        category: 'Workspace',
        action: () => handleApplyLayoutPreset('minimal'),
      },
      {
        id: 'cmd-viewport-cycle',
        label: 'Cycle Viewport Split (Single / Dual / Quad)',
        category: 'View',
        action: handleCycleViewportLayout,
      },
      {
        id: 'cmd-viewport-dual',
        label: 'Viewport: Dual Plan + 3D Split',
        category: 'View',
        action: () =>
          setCadSettings((p) => ({
            ...p,
            viewportLayout: 'dual',
            quadView: false,
          })),
      },
      {
        id: 'cmd-viewport-quad',
        label: 'Viewport: Quad CAD Split (4 Views)',
        category: 'View',
        action: () =>
          setCadSettings((p) => ({
            ...p,
            viewportLayout: 'quad',
            quadView: true,
          })),
      },
      {
        id: 'cmd-cam-persp',
        label: 'Camera: Perspective Reset',
        category: 'View',
        action: () => viewportRef.current?.setCameraPreset('persp'),
      },
      {
        id: 'cmd-cam-top',
        label: 'Camera: Top Orthographic',
        category: 'View',
        shortcut: shortcutFor('view_top') || '7',
        action: () => viewportRef.current?.setCameraPreset('top'),
      },
      {
        id: 'cmd-cam-bottom',
        label: 'Camera: Bottom Orthographic',
        category: 'View',
        action: () => viewportRef.current?.setCameraPreset('bottom'),
      },
      {
        id: 'cmd-cam-front',
        label: 'Camera: Front Orthographic',
        category: 'View',
        shortcut: shortcutFor('view_front') || '1',
        action: () => viewportRef.current?.setCameraPreset('front'),
      },
      {
        id: 'cmd-cam-back',
        label: 'Camera: Back Orthographic',
        category: 'View',
        action: () => viewportRef.current?.setCameraPreset('back'),
      },
      {
        id: 'cmd-cam-right',
        label: 'Camera: Right Orthographic',
        category: 'View',
        shortcut: shortcutFor('view_right') || '3',
        action: () => viewportRef.current?.setCameraPreset('right'),
      },
      {
        id: 'cmd-cam-left',
        label: 'Camera: Left Orthographic',
        category: 'View',
        action: () => viewportRef.current?.setCameraPreset('left'),
      },
      {
        id: 'cmd-cam-iso',
        label: 'Camera: Isometric 3D',
        category: 'View',
        action: () => viewportRef.current?.setCameraPreset('iso'),
      },
      {
        id: 'cmd-ortho',
        label: 'Toggle Perspective / Orthographic',
        category: 'View',
        shortcut: shortcutFor('toggle_ortho') || 'O',
        action: () =>
          setCadSettings((p) => ({ ...p, orthographic: !p.orthographic })),
      },
      {
        id: 'cmd-shading-pbr',
        label: 'Shading: Rendered PBR',
        category: 'View',
        action: () => setShadingMode('pbr'),
      },
      {
        id: 'cmd-shading-tech',
        label: 'Shading: Technical Blueprint',
        category: 'View',
        action: () => setShadingMode('technical'),
      },
      {
        id: 'cmd-shading-wire',
        label: 'Shading: Wireframe',
        category: 'View',
        action: () => setShadingMode('wireframe'),
      },
      {
        id: 'cmd-undo',
        label: 'Undo Last Operation',
        category: 'Edit',
        shortcut: shortcutFor('undo') || 'Ctrl+Z',
        action: handleUndo,
      },
      {
        id: 'cmd-redo',
        label: 'Redo Operation',
        category: 'Edit',
        shortcut: shortcutFor('redo') || 'Ctrl+Y',
        action: handleRedo,
      },
      {
        id: 'cmd-add-wall',
        label: 'Add Architectural Wall',
        category: 'Add',
        action: () => handleAddObject('wall'),
      },
      {
        id: 'cmd-add-curtain',
        label: 'Add Curtain Glazing Wall',
        category: 'Add',
        action: () => handleAddObject('window_wall'),
      },
      {
        id: 'cmd-add-column',
        label: 'Add Structural Column',
        category: 'Add',
        action: () => handleAddObject('column'),
      },
      {
        id: 'cmd-add-stair',
        label: 'Add Staircase',
        category: 'Add',
        action: () => handleAddObject('staircase'),
      },
      {
        id: 'cmd-add-sofa',
        label: 'Add Lounge Sofa',
        category: 'Add',
        action: () => handleAddObject('sofa'),
      },
      {
        id: 'cmd-add-box',
        label: 'Add Cube Primitive',
        category: 'Add',
        action: () => handleAddObject('box'),
      },
      {
        id: 'cmd-add-gear',
        label: 'Add Mechanical Spur Gear',
        category: 'Add',
        action: () => handleAddObject('gear'),
      },
      {
        id: 'cmd-add-total-station',
        label: 'Add Survey Total Station',
        category: 'Construction',
        action: () => handleAddObject('total_station'),
      },
      {
        id: 'cmd-add-laser-level',
        label: 'Add Rotary Laser Level',
        category: 'Construction',
        action: () => handleAddObject('laser_level'),
      },
      {
        id: 'cmd-add-tower-crane',
        label: 'Add Tower Crane',
        category: 'Construction',
        action: () => handleAddObject('tower_crane'),
      },
      {
        id: 'cmd-add-scaffold',
        label: 'Add Modular Scaffolding Bay',
        category: 'Construction',
        action: () => handleAddObject('scaffolding'),
      },
      {
        id: 'cmd-add-footing',
        label: 'Add Rebar Pad Footing',
        category: 'Construction',
        action: () => handleAddObject('rebar_footing'),
      },
      {
        id: 'cmd-add-ibeam',
        label: 'Add Steel Wide-Flange I-Beam',
        category: 'Construction',
        action: () => handleAddObject('steel_ibeam'),
      },
      {
        id: 'cmd-add-duct',
        label: 'Add MEP HVAC Supply Duct',
        category: 'Construction',
        action: () => handleAddObject('mep_duct'),
      },
      {
        id: 'cmd-add-road',
        label: 'Add Asphalt Road Segment',
        category: 'Site & Urban',
        action: () => handleAddObject('road_segment'),
      },
      {
        id: 'cmd-add-crosswalk',
        label: 'Add Crosswalk Intersection',
        category: 'Site & Urban',
        action: () => handleAddObject('road_intersection'),
      },
      {
        id: 'cmd-add-tree',
        label: 'Add Landscape Tree',
        category: 'Site & Urban',
        action: () => handleAddObject('tree'),
      },
      {
        id: 'cmd-add-person',
        label: 'Add Architectural Scale Person',
        category: 'Site & Urban',
        action: () => handleAddObject('person'),
      },
      {
        id: 'cmd-add-car',
        label: 'Add Urban Sedan EV',
        category: 'Site & Urban',
        action: () => handleAddObject('car'),
      },
      {
        id: 'cmd-add-streetlamp',
        label: 'Add Street Lamp Post',
        category: 'Site & Urban',
        action: () => handleAddObject('street_lamp'),
      },
      {
        id: 'cmd-add-bench',
        label: 'Add Timber Plaza Bench',
        category: 'Site & Urban',
        action: () => handleAddObject('park_bench'),
      },
      {
        id: 'cmd-add-railing',
        label: 'Add Glass Safety Guardrail',
        category: 'Construction',
        action: () => handleAddObject('railing'),
      },
      {
        id: 'cmd-add-floodlight',
        label: 'Add Construction Site Floodlight',
        category: 'Construction',
        action: () => handleAddObject('studio_light'),
      },
      {
        id: 'cmd-mode-cad2d',
        label: 'Open 2D CAD Sheet Workspace',
        category: 'Workspace',
        action: () => handleChangeMode('cad2d'),
      },
      {
        id: 'cmd-tab-boq',
        label: 'Open BIM Quantity Takeoff & Clash Inspector',
        category: 'Workspace',
        action: () => {
          setInspectorOpen(true);
          setInspectorTab('bim');
        },
      },
      {
        id: 'cmd-export-glb',
        label: 'Export Scene (.glb)',
        category: 'Export',
        action: () => viewportRef.current?.exportGLB(),
      },
      {
        id: 'cmd-export-png',
        label: 'Render Image Snapshot (.png)',
        category: 'Export',
        action: () => viewportRef.current?.exportPNG(),
      },
      {
        id: 'cmd-export-dxf',
        label: 'Export 2D CAD Drawing (.dxf)',
        category: 'Export',
        action: () => {
          export2DToDXF(entities2d, blocks2d);
          showToast('Exported 2D CAD (.dxf)');
        },
      },
      {
        id: 'cmd-export-svg',
        label: 'Export Technical Sheet (.svg)',
        category: 'Export',
        action: () => {
          export2DToSVG(entities2d, blocks2d, sheetConfig);
          showToast('Exported 2D Sheet (.svg)');
        },
      },
      {
        id: 'cmd-export-boq',
        label: 'Export Construction BOQ Schedule (.csv)',
        category: 'Export',
        action: () => {
          exportBOQToCSV(computeProjectBOQ(objects), activeProject.name);
          showToast('Exported Quantity BOQ (.csv)');
        },
      },
    ];
  }, [
    theme,
    shortcuts,
    handleNewEmptyLandProject,
    handleSaveSnapshot,
    handleToggleFullscreen,
    handleApplyLayoutPreset,
    handleCycleViewportLayout,
    handleUndo,
    handleRedo,
    handleAddObject,
    handleChangeMode,
    entities2d,
    blocks2d,
    sheetConfig,
    objects,
    activeProject.name,
    showToast,
  ]);

  // Customizable Global Keyboard Shortcuts
  useEffect(() => {
    const getCombo = (id: string) =>
      shortcuts.find((s) => s.id === id)?.keyCombo || '';

    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsModalOpen) return;

      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (matchesShortcut(e, getCombo('command_palette'))) {
        e.preventDefault();
        if (!e.repeat) setCommandPaletteOpen((v) => !v);
        return;
      }
      if (matchesShortcut(e, getCombo('save_project'))) {
        e.preventDefault();
        if (!e.repeat) handleSaveSnapshot();
        return;
      }

      if (isInput || commandPaletteOpen || projectsModalOpen) return;

      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'z'
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (matchesShortcut(e, getCombo('undo'))) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (matchesShortcut(e, getCombo('redo'))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (matchesShortcut(e, getCombo('duplicate')) && selectedId) {
        e.preventDefault();
        if (!e.repeat) handleDuplicateObject(selectedId);
        return;
      }
      if (matchesShortcut(e, getCombo('fullscreen'))) {
        e.preventDefault();
        if (!e.repeat) handleToggleFullscreen();
        return;
      }

      const key = e.key.toLowerCase();
      if (workspaceMode === 'edit') {
        if (key === '1') {
          setEditSubMode('vertex');
          return;
        }
        if (key === '3') {
          setEditSubMode('face');
          return;
        }
        if (key === 'e' && editSubMode === 'face') {
          if (!e.repeat) handleExtrudeFace();
          return;
        }
        if (key === 'i' && editSubMode === 'face') {
          if (!e.repeat) handleInsetFace();
          return;
        }
        if (key === 'x' && editSubMode === 'face') {
          if (!e.repeat) handleDeleteFace();
          return;
        }
      }

      if (matchesShortcut(e, getCombo('select'))) {
        setTransformTool('select');
      } else if (matchesShortcut(e, getCombo('translate'))) {
        setWorkspaceMode('object');
        setTransformTool('translate');
      } else if (matchesShortcut(e, getCombo('rotate'))) {
        setWorkspaceMode('object');
        setTransformTool('rotate');
      } else if (matchesShortcut(e, getCombo('scale'))) {
        setWorkspaceMode('object');
        setTransformTool('scale');
      } else if (matchesShortcut(e, getCombo('toggle_hud'))) {
        if (!e.repeat) setHudHidden((v) => !v);
      } else if (matchesShortcut(e, getCombo('focus'))) {
        viewportRef.current?.focusSelected();
      } else if (matchesShortcut(e, getCombo('toggle_ortho'))) {
        if (!e.repeat) {
          setCadSettings((p) => ({ ...p, orthographic: !p.orthographic }));
        }
      } else if (matchesShortcut(e, getCombo('view_top'))) {
        viewportRef.current?.setCameraPreset('top');
      } else if (matchesShortcut(e, getCombo('view_front'))) {
        viewportRef.current?.setCameraPreset('front');
      } else if (matchesShortcut(e, getCombo('view_right'))) {
        viewportRef.current?.setCameraPreset('right');
      } else if (matchesShortcut(e, getCombo('toggle_edit'))) {
        e.preventDefault();
        if (!e.repeat) {
          handleChangeMode(workspaceMode === 'edit' ? 'object' : 'edit');
        }
      } else if (
        matchesShortcut(e, getCombo('delete')) &&
        selectedId &&
        workspaceMode === 'object'
      ) {
        handleDeleteObject(selectedId);
      } else if (key === 'escape') {
        viewportRef.current?.cancelDraft();
        setContextMenu(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shortcuts,
    shortcutsModalOpen,
    commandPaletteOpen,
    projectsModalOpen,
    handleUndo,
    handleRedo,
    handleDuplicateObject,
    handleDeleteObject,
    handleChangeMode,
    handleExtrudeFace,
    handleInsetFace,
    handleDeleteFace,
    handleSaveSnapshot,
    handleToggleFullscreen,
    selectedId,
    workspaceMode,
    editSubMode,
  ]);

  const formatUnit = (meters: number) => {
    if (cadSettings.units === 'mm') return `${(meters * 1000).toFixed(0)} mm`;
    if (cadSettings.units === 'cm') return `${(meters * 100).toFixed(1)} cm`;
    return `${meters.toFixed(2)} m`;
  };

  const activeLayoutMode: ViewportLayoutMode =
    cadSettings.viewportLayout || (cadSettings.quadView ? 'quad' : 'single');

  // Re-sync NavCube orientation whenever it remounts (e.g. toggling HUD or layout)
  useEffect(() => {
    if (hudHidden) return;
    const raf = window.requestAnimationFrame(() => {
      const q = viewportRef.current?.getCameraQuaternion();
      if (q) navCubeRef.current?.applyCameraQuaternion(q);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [hudHidden, activeLayoutMode]);

  const contextTargetObject = useMemo(
    () =>
      contextMenu?.objectId
        ? objects.find((o) => o.id === contextMenu.objectId) || null
        : null,
    [contextMenu, objects],
  );

  return (
    <div className="w-screen h-screen flex flex-col bg-[var(--cad-bg)] text-[var(--cad-text)] overflow-hidden">
      {!hudHidden && (
        <TopBar
          projectName={activeProject.name}
          workspaceMode={workspaceMode}
          layoutPreset={layoutPreset}
          theme={theme}
          hasSelection={Boolean(selectedObject)}
          leftDockOpen={leftDockOpen}
          inspectorOpen={inspectorOpen}
          isFullscreen={isFullscreen}
          onChangeMode={handleChangeMode}
          onChangeLayoutPreset={handleApplyLayoutPreset}
          onToggleLeftDock={() => setLeftDockOpen((v) => !v)}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          onToggleTheme={() =>
            setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
          }
          onToggleFullscreen={handleToggleFullscreen}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenProjects={() => setProjectsModalOpen(true)}
          onNewEmptyLand={handleNewEmptyLandProject}
          onSaveSnapshot={() => handleSaveSnapshot()}
          onOpenShortcuts={() => setShortcutsModalOpen(true)}
          onLoadPreset={handleLoadPreset}
          onExportOBJ={() => viewportRef.current?.exportOBJ()}
          onExportSTL={() => viewportRef.current?.exportSTL()}
          onExportGLB={() => viewportRef.current?.exportGLB()}
          onExportJSON={() => exportProjectJSON(objects, layers)}
          onExportPNG={() => viewportRef.current?.exportPNG()}
          onExportDXF={() => {
            export2DToDXF(entities2d, blocks2d);
            showToast('Exported 2D CAD Plan (.dxf)');
          }}
          onExportSVG={() => {
            export2DToSVG(entities2d, blocks2d, sheetConfig);
            showToast('Exported Drawing Sheet (.svg)');
          }}
          onExportBOQ={() => {
            exportBOQToCSV(computeProjectBOQ(objects), activeProject.name);
            showToast('Exported Quantity Takeoff (.csv)');
          }}
          onImportFile={handleImportFile}
        />
      )}

      {/* Crash Recovery Banner (if an interrupted unsaved session exists) */}
      {crashRecoveryBanner && (
        <div className="px-3 py-1.5 bg-[var(--cad-surface-alt)] border-b border-[var(--cad-accent)]/60 flex items-center justify-between gap-2 text-xs z-30 shrink-0">
          <span>
            Unsaved session found for &ldquo;{crashRecoveryBanner.projectName}
            &rdquo; ({crashRecoveryBanner.objects.length} objects). Restore
            unsaved work?
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLayers(crashRecoveryBanner.layers);
                if (crashRecoveryBanner.sheetConfig) {
                  setSheetConfig(crashRecoveryBanner.sheetConfig);
                }
                setTerrainConfig(crashRecoveryBanner.terrainConfig);
                setSunConfig(crashRecoveryBanner.sunConfig);
                setCadSettings(crashRecoveryBanner.cadSettings);
                setHistoryState((prev) => {
                  const sliced = prev.entries.slice(0, prev.index + 1);
                  const entry: HistoryEntry = {
                    id: nextId('hist'),
                    label: 'Recovered Unsaved Session',
                    timestamp: Date.now(),
                    objects: crashRecoveryBanner.objects,
                    entities2d: crashRecoveryBanner.entities2d || [],
                    blocks2d: crashRecoveryBanner.blocks2d || [],
                  };
                  const appended = [...sliced, entry].slice(-40);
                  return { entries: appended, index: appended.length - 1 };
                });
                setWorkspace((prev) => {
                  const nextStore: WorkspaceStoreState = {
                    ...prev,
                    projects: prev.projects.map((p) =>
                      p.id === prev.activeProjectId
                        ? {
                            ...p,
                            updatedAt: Date.now(),
                            objects: crashRecoveryBanner.objects,
                            entities2d: crashRecoveryBanner.entities2d || p.entities2d,
                            blocks2d: crashRecoveryBanner.blocks2d || p.blocks2d,
                            sheetConfig: crashRecoveryBanner.sheetConfig || p.sheetConfig,
                            layers: crashRecoveryBanner.layers,
                            terrainConfig: crashRecoveryBanner.terrainConfig,
                            sunConfig: crashRecoveryBanner.sunConfig,
                            cadSettings: crashRecoveryBanner.cadSettings,
                          }
                        : p,
                    ),
                  };
                  saveWorkspaceStore(nextStore);
                  return nextStore;
                });
                clearCrashRecovery();
                setCrashRecoveryBanner(null);
                showToast('Recovered unsaved session');
              }}
              className="px-2.5 py-0.5 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold"
            >
              Restore
            </button>
            <button
              type="button"
              onClick={() => {
                clearCrashRecovery();
                setCrashRecoveryBanner(null);
              }}
              className="px-2 py-0.5 rounded border border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {!hudHidden && (
          <LeftDockPanel
            open={leftDockOpen}
            width={leftDockWidth}
            activeTab={leftDockTab}
            objects={objects}
            layers={layers}
            selectedId={selectedId}
            workspaceMode={workspaceMode}
            transformTool={transformTool}
            editSubMode={editSubMode}
            sculptBrush={sculptBrush}
            sculptRadius={sculptRadius}
            sculptStrength={sculptStrength}
            draftTool={draftTool}
            cadSettings={cadSettings}
            onChangeWidth={setLeftDockWidth}
            onChangeTab={setLeftDockTab}
            onClose={() => setLeftDockOpen(false)}
            onAddObject={handleAddObject}
            onSelectObject={(id) => {
              setSelectedId(id);
              setSelectedVertexIndex(null);
              setSelectedFaceIndex(null);
            }}
            onFocusObject={(id) => {
              setSelectedId(id);
              viewportRef.current?.focusSelected(id);
            }}
            onUpdateObject={handleUpdateObject}
            onDeleteObject={handleDeleteObject}
            onContextMenuObject={(x, y, id) =>
              setContextMenu({ x, y, objectId: id })
            }
            onSelectTransformTool={(t) => {
              setWorkspaceMode('object');
              setTransformTool(t);
            }}
            onUpdateCadSettings={(patch) =>
              setCadSettings((prev) => ({ ...prev, ...patch }))
            }
            onSelectEditSubMode={(sub) => {
              setEditSubMode(sub);
              setSelectedVertexIndex(null);
              setSelectedFaceIndex(null);
            }}
            onSubdivideSelected={() =>
              selectedId && handleSubdivideObject(selectedId)
            }
            onSmoothSelected={() =>
              selectedId && handleSmoothObject(selectedId)
            }
            onUpdateSculpt={(patch) => {
              if (patch.brush) setSculptBrush(patch.brush);
              if (patch.radius !== undefined) setSculptRadius(patch.radius);
              if (patch.strength !== undefined)
                setSculptStrength(patch.strength);
            }}
            onSelectDraftTool={setDraftTool}
          />
        )}

        <main className="relative flex-1 min-w-0 h-full">
          {workspaceMode === 'cad2d' && (
            <div className="absolute inset-0 z-20 bg-[var(--cad-bg)]">
              <Cad2DCanvas
                entities={entities2d}
                blocks={blocks2d}
                sheetConfig={sheetConfig}
                layers={layers}
                objects3d={objects}
                gridSnap={cadSettings.gridSnap}
                theme={theme}
                onChangeEntities={(next, label) =>
                  commit2DEntities(next, label || '2D CAD Edit')
                }
                onChangeBlocks={commit2DBlocks}
                onChangeSheetConfig={(patch) =>
                  setSheetConfig((prev) => ({ ...prev, ...patch }))
                }
                onExtrudeTo3D={(created) => {
                  if (created.length === 0) return;
                  commitObjects(
                    [...objects, ...created],
                    `Extrude ${created.length} 2D Element(s) to 3D`,
                  );
                  setSelectedId(created[0].id);
                  setWorkspaceMode('object');
                  showToast(
                    `Extruded ${created.length} element(s) into 3D scene`,
                  );
                }}
                onToast={showToast}
              />
            </div>
          )}

          {!hudHidden && workspaceMode !== 'cad2d' && (
            <div className="absolute left-2.5 top-2.5 z-20 pointer-events-auto">
              <LeftToolRail
                workspaceMode={workspaceMode}
                transformTool={transformTool}
                transformSpace={cadSettings.transformSpace}
                editSubMode={editSubMode}
                sculptBrush={sculptBrush}
                draftTool={draftTool}
                hasSelection={Boolean(selectedObject)}
                hasSelectedFace={selectedFaceIndex !== null}
                onSelectTransformTool={setTransformTool}
                onToggleTransformSpace={() =>
                  setCadSettings((p) => ({
                    ...p,
                    transformSpace:
                      p.transformSpace === 'world' ? 'local' : 'world',
                  }))
                }
                onSelectEditSubMode={(sub) => {
                  setEditSubMode(sub);
                  setSelectedVertexIndex(null);
                  setSelectedFaceIndex(null);
                }}
                onSelectSculptBrush={setSculptBrush}
                onSelectDraftTool={setDraftTool}
                onAddObject={handleAddObject}
                onDuplicateSelected={() =>
                  selectedId && handleDuplicateObject(selectedId)
                }
                onDeleteSelected={() =>
                  selectedId && handleDeleteObject(selectedId)
                }
                onGroundSelected={() =>
                  selectedId && handleGroundObject(selectedId)
                }
                onSubdivideSelected={() =>
                  selectedId && handleSubdivideObject(selectedId)
                }
                onSmoothSelected={() =>
                  selectedId && handleSmoothObject(selectedId)
                }
                onExtrudeFace={handleExtrudeFace}
                onInsetFace={handleInsetFace}
                onDeleteFace={handleDeleteFace}
              />
            </div>
          )}

          {/* Interactive 3D Navigation Cube */}
          {!hudHidden && workspaceMode !== 'cad2d' && (
            <div className="hidden sm:block absolute top-2.5 right-3 z-20">
              <NavCube
                ref={navCubeRef}
                orthographic={cadSettings.orthographic}
                onSelectPreset={(preset) =>
                  viewportRef.current?.setCameraPreset(preset)
                }
                onToggleOrtho={() =>
                  setCadSettings((p) => ({
                    ...p,
                    orthographic: !p.orthographic,
                  }))
                }
                onOrbitDelta={(dx, dy) =>
                  viewportRef.current?.orbitByDelta(dx, dy)
                }
              />
            </div>
          )}

          <div
            className={
              workspaceMode === 'cad2d' ? 'hidden' : 'w-full h-full'
            }
          >
            <ViewportCanvas
              ref={viewportRef}
              objects={objects}
              entities2d={entities2d}
              blocks2d={blocks2d}
              layers={layers}
              selectedId={selectedId}
              theme={theme}
              hudHidden={hudHidden}
              workspaceMode={workspaceMode}
              transformTool={transformTool}
              editSubMode={editSubMode}
              sculptBrush={sculptBrush}
              sculptRadius={sculptRadius}
              sculptStrength={sculptStrength}
              draftTool={draftTool}
              shadingMode={shadingMode}
              cadSettings={cadSettings}
              terrainConfig={terrainConfig}
              sunConfig={sunConfig}
              measurements={measurements}
              selectedVertexIndex={selectedVertexIndex}
              selectedFaceIndex={selectedFaceIndex}
              onSelectObject={setSelectedId}
              onSelectVertex={setSelectedVertexIndex}
              onSelectFace={setSelectedFaceIndex}
              onCommitTransform={handleCommitTransform}
              onCommitVertexEdit={handleCommitVertexEdit}
              onCompleteDraftWall={handleCompleteDraftWall}
              onCompleteDraftRect={handleCompleteDraftRect}
              onCompleteDraftCircle={handleCompleteDraftCircle}
              onCompleteDraftPolyline={handleCompleteDraftPolyline}
              onCompleteDraftArc={handleCompleteDraftArc}
              onAddMeasurement={handleAddMeasurement}
              onDraftHudUpdate={setDraftHud}
              onStatsUpdate={setStats}
              onAdvanceSunTime={handleAdvanceSunTime}
              initialCameraPose={activeProject.cameraPose}
              onCameraOrientation={(q) =>
                navCubeRef.current?.applyCameraQuaternion(q)
              }
              onCameraIdle={(pose) => {
                cameraPoseRef.current = pose;
                hasUserMutatedRef.current = true;
                scheduleAutosave(300);
              }}
              onContextMenu={(x, y, objectId) =>
                setContextMenu({ x, y, objectId })
              }
            />
          </div>

          {/* Clean Blender-Style Unboxed Viewport Telemetry */}
          {!hudHidden && workspaceMode !== 'cad2d' && (
            <div
              className={`pointer-events-none absolute left-3 md:left-14 z-10 flex flex-col gap-1.5 ${
                activeLayoutMode === 'single' ? 'top-2.5' : 'top-7'
              }`}
            >
              <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[var(--cad-text-muted)]">
                <span>{stats.objects} obj</span>
                <span aria-hidden="true">·</span>
                <span>{stats.vertices.toLocaleString()} verts</span>
                <span aria-hidden="true">·</span>
                <span>{stats.triangles.toLocaleString()} tris</span>
                <span aria-hidden="true">·</span>
                <span>{formatSolarTime(sunConfig.timeOfDay)}</span>
                {cadSettings.sectionAxis !== 'none' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--cad-accent)]">
                      Cut {cadSettings.sectionAxis.toUpperCase()}=
                      {cadSettings.sectionOffset.toFixed(1)}m
                    </span>
                  </>
                )}
              </div>

              {workspaceMode === 'draft' && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded px-2.5 py-1 text-[11px] font-mono-tabular text-[var(--cad-text)] shadow-lg">
                  <span>
                    {draftTool === 'wall' && 'Tap Start & End for Wall'}
                    {draftTool === 'window_wall' &&
                      'Tap Start & End for Curtain Wall'}
                    {draftTool === 'rect' && 'Tap 2 Corners for Slab'}
                    {draftTool === 'circle' && 'Tap Center & Radius'}
                    {draftTool === 'arc' &&
                      `Curved Wall (${draftHud.pointsCount}/3 pts)`}
                    {draftTool === 'polyline' &&
                      `Polyline (${draftHud.pointsCount} pts)`}
                  </span>
                  {draftHud.cursor && (
                    <span className="text-[var(--cad-text-muted)]">
                      X:{draftHud.cursor.x.toFixed(2)} Z:
                      {draftHud.cursor.z.toFixed(2)}
                    </span>
                  )}
                  {draftHud.osnapActive && (
                    <span className="text-[var(--cad-accent)] font-semibold">
                      OSNAP
                    </span>
                  )}
                  {draftHud.segmentLength !== null && (
                    <span className="text-[var(--cad-accent)]">
                      L:{formatUnit(draftHud.segmentLength)} ∠
                      {draftHud.segmentAngleDeg?.toFixed(0)}°
                    </span>
                  )}
                  {draftTool === 'polyline' && draftHud.pointsCount >= 3 && (
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.finishDraftPolyline()}
                      className="px-2 py-0.5 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-sans font-semibold text-[11px]"
                    >
                      Close &amp; Extrude
                    </button>
                  )}
                  {draftHud.pointsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.cancelDraft()}
                      className="px-1.5 py-0.5 rounded bg-[var(--cad-surface-alt)] text-[var(--cad-text)] font-sans text-[11px]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}

              {workspaceMode === 'edit' && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded px-2.5 py-1 text-[11px] text-[var(--cad-text)]">
                  <span>
                    {editSubMode === 'vertex'
                      ? 'Vertex Mode: Tap any vertex handle to drag'
                      : selectedFaceIndex !== null
                        ? `Face #${selectedFaceIndex} selected`
                        : 'Face Mode: Tap any triangle face to Extrude / Inset'}
                  </span>
                  {editSubMode === 'face' && selectedFaceIndex !== null && (
                    <>
                      <button
                        type="button"
                        onClick={handleExtrudeFace}
                        className="px-2 py-0.5 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold"
                      >
                        Extrude (E)
                      </button>
                      <button
                        type="button"
                        onClick={handleInsetFace}
                        className="px-2 py-0.5 rounded bg-[var(--cad-surface-alt)] text-[var(--cad-text)] border border-[var(--cad-border-strong)]"
                      >
                        Inset (I)
                      </button>
                    </>
                  )}
                </div>
              )}

              {workspaceMode === 'sculpt' && (
                <div className="bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded px-2.5 py-1 text-[11px] text-[var(--cad-text)]">
                  Sculpt ({sculptBrush}): Drag across the mesh to{' '}
                  {sculptBrush === 'draw'
                    ? 'inflate'
                    : sculptBrush === 'carve'
                      ? 'carve'
                      : sculptBrush}
                  , drag outside to orbit
                </div>
              )}

              {workspaceMode === 'measure' && (
                <div className="pointer-events-auto flex items-center gap-2 bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded px-2.5 py-1 text-[11px] text-[var(--cad-text)]">
                  <span>Tap 2 points for distance, ΔY &amp; grade slope</span>
                  {measurements.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMeasurements([])}
                      className="px-1.5 py-0.5 rounded bg-[var(--cad-surface-alt)] text-[var(--cad-text)]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {toast && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] text-xs font-medium text-[var(--cad-text)] shadow-xl">
              {toast}
            </div>
          )}

          {workspaceMode !== 'cad2d' && (
            <BottomDock
              hudHidden={hudHidden}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              shadingMode={shadingMode}
              snapEnabled={cadSettings.snapEnabled}
              orthographic={cadSettings.orthographic}
              viewportLayout={activeLayoutMode}
              sunPlaying={sunConfig.playing}
              sunTimeLabel={formatSolarTime(sunConfig.timeOfDay)}
              workspaceMode={workspaceMode}
              transformTool={transformTool}
              editSubMode={editSubMode}
              sculptBrush={sculptBrush}
              draftTool={draftTool}
              hasSelectedFace={selectedFaceIndex !== null}
              onToggleHud={() => setHudHidden((v) => !v)}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onChangeShading={setShadingMode}
              onSelectCameraPreset={(p: CameraPreset) =>
                viewportRef.current?.setCameraPreset(p)
              }
              onToggleSnap={() =>
                setCadSettings((prev) => ({
                  ...prev,
                  snapEnabled: !prev.snapEnabled,
                }))
              }
              onToggleOrtho={() =>
                setCadSettings((prev) => ({
                  ...prev,
                  orthographic: !prev.orthographic,
                }))
              }
              onCycleViewportLayout={handleCycleViewportLayout}
              onToggleSunPlay={() =>
                setSunConfig((prev) => ({ ...prev, playing: !prev.playing }))
              }
              onSelectTransformTool={(t) => {
                setWorkspaceMode('object');
                setTransformTool(t);
              }}
              onSelectEditSubMode={(sub) => {
                setEditSubMode(sub);
                setSelectedVertexIndex(null);
                setSelectedFaceIndex(null);
              }}
              onSelectSculptBrush={setSculptBrush}
              onSelectDraftTool={setDraftTool}
              onExtrudeFace={handleExtrudeFace}
              onSubdivideSelected={() =>
                selectedId && handleSubdivideObject(selectedId)
              }
              onAddObject={handleAddObject}
              onOpenInspector={() => setInspectorOpen(true)}
            />
          )}
        </main>

        {!hudHidden && (
          <InspectorDrawer
            open={inspectorOpen}
            width={inspectorWidth}
            activeTab={inspectorTab}
            objects={objects}
            layers={layers}
            selectedObject={selectedObject}
            workspaceMode={workspaceMode}
            sculptBrush={sculptBrush}
            sculptRadius={sculptRadius}
            sculptStrength={sculptStrength}
            cadSettings={cadSettings}
            terrainConfig={terrainConfig}
            sunConfig={sunConfig}
            measurementCount={measurements.length}
            history={history}
            historyIndex={historyIndex}
            onChangeWidth={setInspectorWidth}
            onChangeTab={setInspectorTab}
            onClose={() => setInspectorOpen(false)}
            onSelectObject={(id) => {
              setSelectedId(id);
              setSelectedVertexIndex(null);
              setSelectedFaceIndex(null);
            }}
            onFocusObject={(id) => {
              setSelectedId(id);
              viewportRef.current?.focusSelected(id);
            }}
            onUpdateObject={handleUpdateObject}
            onDuplicateObject={handleDuplicateObject}
            onDeleteObject={handleDeleteObject}
            onSubdivideObject={handleSubdivideObject}
            onSmoothObject={handleSmoothObject}
            onToggleLayerProp={handleToggleLayerProp}
            onAddLayer={handleAddLayer}
            onUpdateSculpt={(patch) => {
              if (patch.brush) setSculptBrush(patch.brush);
              if (patch.radius !== undefined) setSculptRadius(patch.radius);
              if (patch.strength !== undefined)
                setSculptStrength(patch.strength);
            }}
            onUpdateCadSettings={(patch) =>
              setCadSettings((prev) => ({ ...prev, ...patch }))
            }
            onUpdateTerrainConfig={(patch) =>
              setTerrainConfig((prev) => ({ ...prev, ...patch }))
            }
            onUpdateSunConfig={(patch) =>
              setSunConfig((prev) => ({ ...prev, ...patch }))
            }
            onDropObjectsToTerrain={handleDropObjectsToTerrain}
            onClearMeasurements={() => setMeasurements([])}
            onJumpHistory={handleJumpHistory}
            onRunCommand={handleRunCommand}
            onExportBOQ={() => {
              exportBOQToCSV(computeProjectBOQ(objects), activeProject.name);
              showToast('Exported Quantity Takeoff (.csv)');
            }}
            onContextMenuObject={(x, y, id) =>
              setContextMenu({ x, y, objectId: id })
            }
          />
        )}
      </div>

      {!hudHidden && (
        <StatusBar
          workspaceMode={workspaceMode}
          transformTool={transformTool}
          selectedObject={selectedObject}
          cadSettings={cadSettings}
          stats={stats}
          onCycleUnits={handleCycleUnits}
          onToggleSnap={() =>
            setCadSettings((prev) => ({
              ...prev,
              snapEnabled: !prev.snapEnabled,
            }))
          }
          onToggleOsnap={() =>
            setCadSettings((prev) => ({
              ...prev,
              osnapEnabled: !prev.osnapEnabled,
            }))
          }
          onChangePerformanceMode={(mode: PerformanceMode) => {
            setCadSettings((prev) => ({ ...prev, performanceMode: mode }));
            showToast(`Graphics Performance: ${mode.toUpperCase()}`);
          }}
        />
      )}

      <ContextMenu
        menu={contextMenu}
        targetObject={contextTargetObject}
        onClose={() => setContextMenu(null)}
        onFocusObject={(id) => {
          setSelectedId(id);
          viewportRef.current?.focusSelected(id);
        }}
        onGroundObject={handleGroundObject}
        onDuplicateObject={handleDuplicateObject}
        onEnterEditMode={(id) => handleChangeMode('edit', id)}
        onToggleLock={(id) =>
          handleUpdateObject(
            id,
            (o) => ({ ...o, locked: !o.locked }),
            'Toggle Lock',
          )
        }
        onToggleVisible={(id) =>
          handleUpdateObject(
            id,
            (o) => ({ ...o, visible: !o.visible }),
            'Toggle Visibility',
          )
        }
        onDeleteObject={handleDeleteObject}
        onAddObject={handleAddObject}
        onSelectCamera={(preset) =>
          viewportRef.current?.setCameraPreset(preset)
        }
        onToggleGrid={() =>
          setCadSettings((p) => ({ ...p, showGrid: !p.showGrid }))
        }
        onToggleOrtho={() =>
          setCadSettings((p) => ({ ...p, orthographic: !p.orthographic }))
        }
      />

      <CommandPaletteModal
        open={commandPaletteOpen}
        items={commandPaletteItems}
        onClose={() => setCommandPaletteOpen(false)}
      />

      <ProjectManagerModal
        open={projectsModalOpen}
        folders={workspace.folders}
        projects={workspace.projects}
        activeProjectId={workspace.activeProjectId}
        onSelectProject={(id) => loadProjectIntoEditor(id)}
        onCreateProject={handleCreateProject}
        onDuplicateProject={handleDuplicateProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        onCreateFolder={handleCreateFolder}
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onClose={() => setProjectsModalOpen(false)}
      />

      <ShortcutsModal
        open={shortcutsModalOpen}
        shortcuts={shortcuts}
        onUpdateShortcuts={(next) => {
          setShortcuts(next);
          saveShortcuts(next);
        }}
        onClose={() => setShortcutsModalOpen(false)}
      />
    </div>
  );
}
