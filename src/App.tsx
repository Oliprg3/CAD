import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { BottomDock } from './components/BottomDock';
import {
  formatSolarTime,
  InspectorDrawer,
} from './components/InspectorDrawer';
import { LeftToolRail } from './components/LeftToolRail';
import { TopBar } from './components/TopBar';
import {
  DraftHudInfo,
  ViewportCanvas,
  ViewportHandle,
} from './components/ViewportCanvas';
import { exportProjectJSON } from './engine/exporters';
import {
  createDefaultMaterial,
  createDefaultModifiers,
  createObjectTemplate,
  DEFAULT_CAD_LAYERS,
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
import { getTerrainHeightAt } from './engine/terrainEngine';
import {
  CadLayer,
  CadSettings,
  CameraPreset,
  CustomMeshPayload,
  DraftTool,
  EditSubMode,
  MeasurementLine,
  ObjectKind,
  SceneObjectData,
  ScenePresetId,
  SceneStats,
  SculptBrush,
  ShadingMode,
  SunSimulationConfig,
  TerrainConfig,
  TransformTool,
  Vec3Tuple,
  WorkspaceMode,
} from './types/cad';

const AUTOSAVE_KEY = 'formacad_scene_v4';

function loadInitialScene(): {
  objects: SceneObjectData[];
  layers: CadLayer[];
} {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.objects) && parsed.objects.length > 0) {
        return {
          objects: parsed.objects,
          layers:
            Array.isArray(parsed.layers) && parsed.layers.length > 0
              ? parsed.layers
              : DEFAULT_CAD_LAYERS,
        };
      }
    }
  } catch {
    // Fallback to default scene
  }
  return {
    objects: getPresetScene('complex'),
    layers: DEFAULT_CAD_LAYERS,
  };
}

export default function App() {
  const viewportRef = useRef<ViewportHandle>(null);

  const [initialData] = useState(() => loadInitialScene());
  const [history, setHistory] = useState<SceneObjectData[][]>([
    initialData.objects,
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [layers, setLayers] = useState<CadLayer[]>(initialData.layers);

  const objects = history[historyIndex] || [];

  const [selectedId, setSelectedId] = useState<string | null>(
    initialData.objects[0]?.id || null,
  );
  const [selectedVertexIndex, setSelectedVertexIndex] = useState<number | null>(
    null,
  );
  const [selectedFaceIndex, setSelectedFaceIndex] = useState<number | null>(
    null,
  );

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('object');
  const [transformTool, setTransformTool] = useState<TransformTool>('translate');
  const [editSubMode, setEditSubMode] = useState<EditSubMode>('vertex');
  const [sculptBrush, setSculptBrush] = useState<SculptBrush>('draw');
  const [sculptRadius, setSculptRadius] = useState(0.55);
  const [sculptStrength, setSculptStrength] = useState(0.65);

  const [draftTool, setDraftTool] = useState<DraftTool>('wall');
  const [shadingMode, setShadingMode] = useState<ShadingMode>('pbr');
  const [hudHidden, setHudHidden] = useState(false);

  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  const [cadSettings, setCadSettings] = useState<CadSettings>({
    units: 'm',
    snapEnabled: true,
    osnapEnabled: true,
    gridSnap: 0.25,
    angleSnapDeg: 15,
    orthographic: false,
    quadView: false,
    showGrid: true,
    showAxes: true,
    transformSpace: 'world',
    sectionAxis: 'none',
    sectionOffset: 4.2,
  });

  const [terrainConfig, setTerrainConfig] = useState<TerrainConfig>({
    enabled: true,
    amplitude: 3.4,
    frequency: 0.05,
    padRadius: 12.0,
    terraces: 0,
    contoursEnabled: true,
    waterEnabled: false,
    waterLevel: -0.6,
    seed: 42,
  });

  const [sunConfig, setSunConfig] = useState<SunSimulationConfig>({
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
  });

  const [measurements, setMeasurements] = useState<MeasurementLine[]>([]);
  const [draftHud, setDraftHud] = useState<DraftHudInfo>({
    cursor: null,
    pointsCount: 0,
    segmentLength: null,
    segmentAngleDeg: null,
    osnapActive: false,
  });
  const [stats, setStats] = useState<SceneStats>({
    objects: initialData.objects.length,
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

  useEffect(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ objects, layers }));
    } catch {
      // Ignore quota errors
    }
  }, [objects, layers]);

  const commitObjects = useCallback(
    (nextObjects: SceneObjectData[]) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        const appended = [...sliced, nextObjects].slice(-40);
        setHistoryIndex(appended.length - 1);
        return appended;
      });
    },
    [historyIndex],
  );

  const handleUndo = useCallback(() => {
    setHistoryIndex((i) => Math.max(0, i - 1));
    setSelectedVertexIndex(null);
    setSelectedFaceIndex(null);
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryIndex((i) => Math.min(history.length - 1, i + 1));
    setSelectedVertexIndex(null);
    setSelectedFaceIndex(null);
  }, [history.length]);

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
    commitObjects(next);
    showToast('Snapped scene objects onto terrain elevation');
  }, [objects, terrainConfig, commitObjects, showToast]);

  const handleChangeMode = useCallback(
    (nextMode: WorkspaceMode) => {
      if (nextMode === 'edit' || nextMode === 'sculpt') {
        if (!selectedObject) {
          showToast(`Select an object first to enter ${nextMode} mode`);
          return;
        }
        if (!selectedObject.customMesh) {
          const payload = extractCustomMeshPayload(selectedObject);
          const next = objects.map((o) =>
            o.id === selectedObject.id
              ? { ...o, kind: 'custom_mesh' as const, customMesh: payload }
              : o,
          );
          commitObjects(next);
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
    (id: string, updater: (obj: SceneObjectData) => SceneObjectData) => {
      const next = objects.map((o) => (o.id === id ? updater(o) : o));
      commitObjects(next);
    },
    [objects, commitObjects],
  );

  const handleCommitTransform = useCallback(
    (id: string, pos: Vec3Tuple, rot: Vec3Tuple, scale: Vec3Tuple) => {
      handleUpdateObject(id, (o) => ({
        ...o,
        position: pos,
        rotation: rot,
        scale,
      }));
    },
    [handleUpdateObject],
  );

  const handleCommitVertexEdit = useCallback(
    (id: string, customMesh: CustomMeshPayload) => {
      handleUpdateObject(id, (o) => ({
        ...o,
        kind: 'custom_mesh',
        customMesh,
      }));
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
      commitObjects([...objects, item]);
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
      commitObjects([...objects, copy]);
      setSelectedId(copy.id);
      showToast(`Duplicated ${src.name}`);
    },
    [objects, commitObjects, showToast],
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      const next = objects.filter((o) => o.id !== id);
      commitObjects(next);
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
      handleUpdateObject(id, (o) => ({
        ...o,
        position: {
          ...o.position,
          y: terrainConfig.enabled
            ? getTerrainHeightAt(o.position.x, o.position.z, terrainConfig)
            : 0,
        },
      }));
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
      handleUpdateObject(id, (o) => ({
        ...o,
        kind: 'custom_mesh',
        customMesh: subdivided,
      }));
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
      handleUpdateObject(id, (o) => ({
        ...o,
        kind: 'custom_mesh',
        customMesh: smoothed,
      }));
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
          padRadius: preset === 'complex' ? 12.0 : 7.5,
        }));
      }
      viewportRef.current?.setCameraPreset('persp');
      const labels: Record<ScenePresetId, string> = {
        complex: 'Loaded Grand 3-Story Atrium Complex',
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

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.shiftKey && e.key.toLowerCase() === 'd' && selectedId) {
        e.preventDefault();
        handleDuplicateObject(selectedId);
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
          handleExtrudeFace();
          return;
        }
        if (key === 'i' && editSubMode === 'face') {
          handleInsetFace();
          return;
        }
        if (key === 'x' && editSubMode === 'face') {
          handleDeleteFace();
          return;
        }
      }

      switch (key) {
        case 'q':
          setTransformTool('select');
          break;
        case 'g':
          setWorkspaceMode('object');
          setTransformTool('translate');
          break;
        case 'r':
          setWorkspaceMode('object');
          setTransformTool('rotate');
          break;
        case 's':
          setWorkspaceMode('object');
          setTransformTool('scale');
          break;
        case 'h':
          setHudHidden((v) => !v);
          break;
        case 'f':
          viewportRef.current?.focusSelected();
          break;
        case 'tab':
          e.preventDefault();
          handleChangeMode(workspaceMode === 'edit' ? 'object' : 'edit');
          break;
        case 'delete':
        case 'backspace':
          if (selectedId && workspaceMode === 'object') {
            handleDeleteObject(selectedId);
          }
          break;
        case 'escape':
          viewportRef.current?.cancelDraft();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDuplicateObject,
    handleDeleteObject,
    handleChangeMode,
    handleExtrudeFace,
    handleInsetFace,
    handleDeleteFace,
    selectedId,
    workspaceMode,
    editSubMode,
  ]);

  const formatUnit = (meters: number) => {
    if (cadSettings.units === 'mm') return `${(meters * 1000).toFixed(0)} mm`;
    if (cadSettings.units === 'cm') return `${(meters * 100).toFixed(1)} cm`;
    return `${meters.toFixed(2)} m`;
  };

  return (
    <div className="w-screen h-screen flex flex-col bg-[#1D1D1D] text-[#E5E5E5] overflow-hidden">
      {!hudHidden && (
        <TopBar
          workspaceMode={workspaceMode}
          hasSelection={Boolean(selectedObject)}
          inspectorOpen={inspectorOpen}
          onChangeMode={handleChangeMode}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          onLoadPreset={handleLoadPreset}
          onExportOBJ={() => viewportRef.current?.exportOBJ()}
          onExportSTL={() => viewportRef.current?.exportSTL()}
          onExportGLB={() => viewportRef.current?.exportGLB()}
          onExportJSON={() => exportProjectJSON(objects, layers)}
          onExportPNG={() => viewportRef.current?.exportPNG()}
          onImportFile={handleImportFile}
        />
      )}

      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {!hudHidden && (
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

        <main className="relative flex-1 min-w-0 h-full">
          <ViewportCanvas
            ref={viewportRef}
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
          />

          {/* Clean Blender-Style Unboxed Viewport Telemetry */}
          {!hudHidden && !cadSettings.quadView && (
            <div className="pointer-events-none absolute top-2.5 left-3 md:left-14 z-10 flex flex-col gap-1.5">
              <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#9A9A9A]">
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
                    <span className="text-[#E87D24]">
                      Cut {cadSettings.sectionAxis.toUpperCase()}=
                      {cadSettings.sectionOffset.toFixed(1)}m
                    </span>
                  </>
                )}
              </div>

              {workspaceMode === 'draft' && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-[#242424] border border-[#3E3E3E] rounded px-2.5 py-1 text-[11px] font-mono-tabular text-[#E5E5E5] shadow-lg">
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
                    <span className="text-[#B8B8B8]">
                      X:{draftHud.cursor.x.toFixed(2)} Z:
                      {draftHud.cursor.z.toFixed(2)}
                    </span>
                  )}
                  {draftHud.osnapActive && (
                    <span className="text-[#E87D24] font-semibold">OSNAP</span>
                  )}
                  {draftHud.segmentLength !== null && (
                    <span className="text-[#E87D24]">
                      L:{formatUnit(draftHud.segmentLength)} ∠
                      {draftHud.segmentAngleDeg?.toFixed(0)}°
                    </span>
                  )}
                  {draftTool === 'polyline' && draftHud.pointsCount >= 3 && (
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.finishDraftPolyline()}
                      className="px-2 py-0.5 rounded bg-[#E87D24] text-[#141414] font-sans font-semibold text-[11px]"
                    >
                      Close &amp; Extrude
                    </button>
                  )}
                  {draftHud.pointsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => viewportRef.current?.cancelDraft()}
                      className="px-1.5 py-0.5 rounded bg-[#353535] text-[#E5E5E5] font-sans text-[11px]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}

              {workspaceMode === 'edit' && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-[#242424] border border-[#3E3E3E] rounded px-2.5 py-1 text-[11px] text-[#E5E5E5]">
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
                        className="px-2 py-0.5 rounded bg-[#E87D24] text-[#141414] font-semibold"
                      >
                        Extrude (E)
                      </button>
                      <button
                        type="button"
                        onClick={handleInsetFace}
                        className="px-2 py-0.5 rounded bg-[#353535] text-[#E5E5E5] border border-[#4A4A4A]"
                      >
                        Inset (I)
                      </button>
                    </>
                  )}
                </div>
              )}

              {workspaceMode === 'sculpt' && (
                <div className="bg-[#242424] border border-[#3E3E3E] rounded px-2.5 py-1 text-[11px] text-[#E5E5E5]">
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
                <div className="pointer-events-auto flex items-center gap-2 bg-[#242424] border border-[#3E3E3E] rounded px-2.5 py-1 text-[11px] text-[#E5E5E5]">
                  <span>Tap 2 points to measure distance</span>
                  {measurements.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMeasurements([])}
                      className="px-1.5 py-0.5 rounded bg-[#353535] text-[#E5E5E5]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {toast && (
            <div className="pointer-events-none fixed top-12 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded bg-[#262626] border border-[#424242] text-xs font-medium text-[#E5E5E5] shadow-xl">
              {toast}
            </div>
          )}
        </main>

        {!hudHidden && (
          <InspectorDrawer
            open={inspectorOpen}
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
            onClose={() => setInspectorOpen(false)}
            onSelectObject={(id) => {
              setSelectedId(id);
              setSelectedVertexIndex(null);
              setSelectedFaceIndex(null);
            }}
            onFocusObject={(id) => {
              setSelectedId(id);
              window.setTimeout(() => viewportRef.current?.focusSelected(), 20);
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
            onRunCommand={handleRunCommand}
          />
        )}
      </div>

      <BottomDock
        hudHidden={hudHidden}
        canUndo={historyIndex > 0}
        canRedo={historyIndex < history.length - 1}
        shadingMode={shadingMode}
        snapEnabled={cadSettings.snapEnabled}
        orthographic={cadSettings.orthographic}
        quadView={cadSettings.quadView}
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
        onToggleQuadView={() =>
          setCadSettings((prev) => ({ ...prev, quadView: !prev.quadView }))
        }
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
    </div>
  );
}
