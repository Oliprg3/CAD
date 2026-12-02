import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { sampleEntitySegments } from '../engine/cad2dKernel';
import {
  exportPngSnapshot,
  exportSceneToGLB,
  exportSceneToOBJ,
  exportSceneToSTL,
} from '../engine/exporters';
import { buildSceneObject } from '../engine/geometryBuilder';
import { applySculptStrokeOnGeometry } from '../engine/meshOps';
import {
  buildTerrainGroup,
  computeSolarState,
  createSkyDomeMesh,
  createSunGizmoGroup,
  updateSkyDome,
  updateSunGizmo,
  updateWaterWaves,
} from '../engine/terrainEngine';
import {
  CadLayer,
  CadSettings,
  CameraPose,
  CameraPreset,
  CustomMeshPayload,
  DraftTool,
  EditSubMode,
  MeasurementLine,
  SceneObjectData,
  SceneStats,
  SculptBrush,
  ShadingMode,
  SunSimulationConfig,
  TerrainConfig,
  ThemeMode,
  TransformTool,
  Vec3Tuple,
  WorkspaceMode,
} from '../types/cad';
import { Cad2DBlock, Cad2DEntity } from '../types/cad2d';

export interface ViewportHandle {
  exportOBJ: () => void;
  exportSTL: () => void;
  exportGLB: () => Promise<void>;
  exportPNG: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  getCameraPose: () => CameraPose | null;
  setCameraPose: (pose: CameraPose) => void;
  orbitByDelta: (dx: number, dy: number) => void;
  getCameraQuaternion: () => [number, number, number, number];
  focusSelected: (targetId?: string) => void;
  finishDraftPolyline: () => void;
  cancelDraft: () => void;
}

export interface DraftHudInfo {
  cursor: Vec3Tuple | null;
  pointsCount: number;
  segmentLength: number | null;
  segmentAngleDeg: number | null;
  osnapActive: boolean;
}

export interface ProjectedMeasurement {
  id: string;
  x: number;
  y: number;
  visible: boolean;
  distance: number;
  dx: number;
  dy: number;
  dz: number;
}

interface ViewportCanvasProps {
  objects: SceneObjectData[];
  entities2d?: Cad2DEntity[];
  blocks2d?: Cad2DBlock[];
  layers: CadLayer[];
  selectedId: string | null;
  theme: ThemeMode;
  hudHidden?: boolean;
  workspaceMode: WorkspaceMode;
  transformTool: TransformTool;
  editSubMode: EditSubMode;
  sculptBrush: SculptBrush;
  sculptRadius: number;
  sculptStrength: number;
  draftTool: DraftTool;
  shadingMode: ShadingMode;
  cadSettings: CadSettings;
  terrainConfig: TerrainConfig;
  sunConfig: SunSimulationConfig;
  measurements: MeasurementLine[];
  selectedVertexIndex: number | null;
  selectedFaceIndex: number | null;
  onSelectObject: (id: string | null) => void;
  onSelectVertex: (index: number | null) => void;
  onSelectFace: (faceIndex: number | null) => void;
  onCommitTransform: (
    id: string,
    pos: Vec3Tuple,
    rot: Vec3Tuple,
    scale: Vec3Tuple,
  ) => void;
  onCommitVertexEdit: (id: string, customMesh: CustomMeshPayload) => void;
  onCompleteDraftWall: (
    start: Vec3Tuple,
    end: Vec3Tuple,
    isWindowWall?: boolean,
  ) => void;
  onCompleteDraftRect: (start: Vec3Tuple, end: Vec3Tuple) => void;
  onCompleteDraftCircle: (center: Vec3Tuple, radius: number) => void;
  onCompleteDraftPolyline: (points: Array<{ x: number; z: number }>) => void;
  onCompleteDraftArc: (p0: Vec3Tuple, p1: Vec3Tuple, p2: Vec3Tuple) => void;
  onAddMeasurement: (start: Vec3Tuple, end: Vec3Tuple) => void;
  onDraftHudUpdate: (info: DraftHudInfo) => void;
  onStatsUpdate: (stats: SceneStats) => void;
  onAdvanceSunTime: (dtHours: number) => void;
  initialCameraPose?: CameraPose;
  onCameraOrientation?: (q: [number, number, number, number]) => void;
  onCameraIdle?: (pose: CameraPose) => void;
  onContextMenu?: (
    clientX: number,
    clientY: number,
    objectId: string | null,
  ) => void;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function disposeObjectTree(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => {
          if (m && !m.userData?.sharedMaterial) m.dispose();
        });
      } else if (!mesh.material.userData?.sharedMaterial) {
        mesh.material.dispose();
      }
    }
  });
}

export const ViewportCanvas = forwardRef<ViewportHandle, ViewportCanvasProps>(
  function ViewportCanvas(props, ref) {
    const mountRef = useRef<HTMLDivElement>(null);
    const [contextLost, setContextLost] = useState(false);
    const [projectedMeasures, setProjectedMeasures] = useState<
      ProjectedMeasurement[]
    >([]);

    const propsRef = useRef(props);
    propsRef.current = props;

    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      perspCam: THREE.PerspectiveCamera;
      orthoCam: THREE.OrthographicCamera;
      activeCam: THREE.PerspectiveCamera | THREE.OrthographicCamera;
      quadTopCam: THREE.OrthographicCamera;
      quadFrontCam: THREE.OrthographicCamera;
      quadRightCam: THREE.OrthographicCamera;
      keyLight: THREE.DirectionalLight;
      hemiLight: THREE.HemisphereLight;
      skyDome: THREE.Mesh;
      sunGizmo: ReturnType<typeof createSunGizmoGroup>;
      interiorLightsGroup: THREE.Group;
      controls: OrbitControls;
      transformControls: TransformControls;
      sceneContentGroup: THREE.Group;
      terrainContainer: THREE.Group;
      waterMesh: THREE.Mesh | null;
      gridGroup: THREE.Group;
      axesGroup: THREE.Group;
      draftPreviewGroup: THREE.Group;
      measureGroup: THREE.Group;
      editHandlesGroup: THREE.Group;
      sectionHelperGroup: THREE.Group;
      underlay2dGroup: THREE.Group;
      sculptRing: THREE.Mesh;
      vertexGizmoAnchor: THREE.Object3D;
      objectMap: Map<string, THREE.Group>;
      osnapPoints: THREE.Vector3[];
      isSoftwareGl: boolean;
      maxAnisotropy: number;
      requestRender: () => void;
      startSimLoopIfNeeded: () => void;
      rebuildObjects: () => void;
      updateSelectionAndGizmo: () => void;
      updateSectionHelper: () => void;
      rebuildTerrain: () => void;
      rebuildEditHandles: () => void;
      rebuildMeasurements: () => void;
      rebuild2dUnderlay: () => void;
      updateEnvironmentAndSection: () => void;
      applyThemeAndPerformance: () => void;
      syncTransformViewport: () => void;
      animateCameraTo: (pos: THREE.Vector3, target: THREE.Vector3) => void;
      orbitByDelta: (dx: number, dy: number) => void;
      draftPoints: THREE.Vector3[];
      measureStart: THREE.Vector3 | null;
      hoverPoint: THREE.Vector3 | null;
      osnapHit: THREE.Vector3 | null;
      rebuildDraftPreview: () => void;
      clearDraft: () => void;
      finishPolyline: () => void;
    } | null>(null);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.localClippingEnabled =
        propsRef.current.cadSettings.sectionAxis !== 'none';
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
      );
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;

      const maxAnisotropy = Math.min(
        8,
        renderer.capabilities.getMaxAnisotropy(),
      );

      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener(
        'webglcontextlost',
        handleContextLost,
      );
      renderer.domElement.addEventListener(
        'webglcontextrestored',
        handleContextRestored,
      );

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x1d1d1d);
      const sceneFog = new THREE.FogExp2(0x1d1d1d, 0.0048);
      scene.fog = sceneFog;

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTex = pmremGenerator.fromScene(
        new RoomEnvironment(),
        0.04,
      ).texture;
      scene.environment = envTex;
      pmremGenerator.dispose();

      const hemiLight = new THREE.HemisphereLight(0xd6d2ca, 0x34322e, 0.78);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.3);
      keyLight.position.set(16, 28, 15);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.width = isSoftwareGl ? 1024 : 2048;
      keyLight.shadow.mapSize.height = isSoftwareGl ? 1024 : 2048;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 130;
      const d = 32;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.00035;
      keyLight.shadow.normalBias = 0.024;
      keyLight.shadow.radius = 2.5;
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xa4c8ee, 0.45);
      rimLight.position.set(-18, 14, -18);
      scene.add(rimLight);

      const skyDome = createSkyDomeMesh();
      scene.add(skyDome);

      const sunGizmo = createSunGizmoGroup();
      scene.add(sunGizmo.group);

      const interiorLightsGroup = new THREE.Group();
      scene.add(interiorLightsGroup);

      const shadowGround = new THREE.Mesh(
        new THREE.PlaneGeometry(110, 110),
        new THREE.ShadowMaterial({ opacity: 0.36 }),
      );
      shadowGround.rotation.x = -Math.PI / 2;
      shadowGround.position.y = -0.004;
      shadowGround.receiveShadow = true;
      shadowGround.visible = !propsRef.current.terrainConfig.enabled;
      scene.add(shadowGround);

      // Blender-style neutral grid (updated dynamically for dark/light themes)
      const gridGroup = new THREE.Group();
      let majorGrid = new THREE.GridHelper(64, 64, 0x3d3d3d, 0x2a2a2a);
      let minorGrid = new THREE.GridHelper(28, 112, 0x303030, 0x242424);
      minorGrid.position.y = -0.002;
      const configureGridOffsets = (g: THREE.GridHelper) => {
        const mats = Array.isArray(g.material) ? g.material : [g.material];
        mats.forEach((m) => {
          m.polygonOffset = true;
          m.polygonOffsetFactor = 1;
          m.polygonOffsetUnits = 1;
        });
      };
      configureGridOffsets(majorGrid);
      configureGridOffsets(minorGrid);
      gridGroup.add(minorGrid);
      gridGroup.add(majorGrid);
      scene.add(gridGroup);

      // Clean muted X (red), Y (green), Z (warm stone) axis lines
      const axesGroup = new THREE.Group();
      let zAxisLine: THREE.Line | null = null;
      const makeAxisLine = (
        from: [number, number, number],
        to: [number, number, number],
        color: number,
      ) => {
        const geo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...from),
          new THREE.Vector3(...to),
        ]);
        return new THREE.Line(
          geo,
          new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: 0.78,
          }),
        );
      };
      axesGroup.add(makeAxisLine([-32, 0.005, 0], [32, 0.005, 0], 0xd9534f));
      zAxisLine = makeAxisLine([0, 0.005, -32], [0, 0.005, 32], 0xa3a3a3);
      axesGroup.add(zAxisLine);
      axesGroup.add(makeAxisLine([0, 0, 0], [0, 6, 0], 0x5cb85c));
      scene.add(axesGroup);

      const terrainContainer = new THREE.Group();
      scene.add(terrainContainer);

      const sceneContentGroup = new THREE.Group();
      scene.add(sceneContentGroup);

      const draftPreviewGroup = new THREE.Group();
      scene.add(draftPreviewGroup);

      const measureGroup = new THREE.Group();
      scene.add(measureGroup);

      const editHandlesGroup = new THREE.Group();
      scene.add(editHandlesGroup);

      const sectionHelperGroup = new THREE.Group();
      scene.add(sectionHelperGroup);

      const underlay2dGroup = new THREE.Group();
      scene.add(underlay2dGroup);

      const sculptRing = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1.0, 28),
        new THREE.MeshBasicMaterial({
          color: 0xe87d24,
          side: THREE.DoubleSide,
          depthTest: false,
        }),
      );
      sculptRing.visible = false;
      sculptRing.renderOrder = 10;
      scene.add(sculptRing);

      const vertexGizmoAnchor = new THREE.Object3D();
      scene.add(vertexGizmoAnchor);

      const aspect = width / height;
      const perspCam = new THREE.PerspectiveCamera(45, aspect, 0.15, 360);
      perspCam.position.set(22, 13.5, 24);

      const frustum = 18;
      const orthoCam = new THREE.OrthographicCamera(
        (-frustum * aspect) / 2,
        (frustum * aspect) / 2,
        frustum / 2,
        -frustum / 2,
        0.1,
        360,
      );
      orthoCam.position.copy(perspCam.position);

      const quadFrustum = 20;
      const quadTopCam = new THREE.OrthographicCamera(
        (-quadFrustum * aspect) / 2,
        (quadFrustum * aspect) / 2,
        quadFrustum / 2,
        -quadFrustum / 2,
        0.1,
        360,
      );
      quadTopCam.position.set(0, 32, 0.01);
      quadTopCam.lookAt(0, 0, 0);

      const quadFrontCam = new THREE.OrthographicCamera(
        (-quadFrustum * aspect) / 2,
        (quadFrustum * aspect) / 2,
        quadFrustum / 2,
        -quadFrustum / 2,
        0.1,
        360,
      );
      quadFrontCam.position.set(0, 4.5, 30);
      quadFrontCam.lookAt(0, 4.0, 0);

      const quadRightCam = new THREE.OrthographicCamera(
        (-quadFrustum * aspect) / 2,
        (quadFrustum * aspect) / 2,
        quadFrustum / 2,
        -quadFrustum / 2,
        0.1,
        360,
      );
      quadRightCam.position.set(30, 4.5, 0);
      quadRightCam.lookAt(0, 4.0, 0);

      let activeCam: THREE.PerspectiveCamera | THREE.OrthographicCamera =
        propsRef.current.cadSettings.orthographic ? orthoCam : perspCam;

      const controls = new OrbitControls(activeCam, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.maxDistance = 140;
      controls.minDistance = 1.2;
      controls.maxPolarAngle = Math.PI * 0.96;
      controls.target.set(0, 3.2, 0);
      const initPose = propsRef.current.initialCameraPose;
      if (
        initPose &&
        Number.isFinite(initPose.position.x) &&
        Number.isFinite(initPose.position.y) &&
        Number.isFinite(initPose.position.z) &&
        Number.isFinite(initPose.target.x) &&
        Number.isFinite(initPose.target.y) &&
        Number.isFinite(initPose.target.z)
      ) {
        perspCam.position.set(
          initPose.position.x,
          initPose.position.y,
          initPose.position.z,
        );
        orthoCam.position.copy(perspCam.position);
        controls.target.set(
          initPose.target.x,
          initPose.target.y,
          initPose.target.z,
        );
        controls.update();
      }
      controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };

      const transformControls = new TransformControls(
        activeCam,
        renderer.domElement,
      );
      transformControls.setSize(0.85);
      const gizmoHelper = transformControls.getHelper();
      scene.add(gizmoHelper);

      let frameId = 0;
      let simFrameId = 0;
      let simLoopRunning = false;
      let renderBusy = false;
      let renderDirty = false;
      let lastTime = performance.now();
      let simElapsed = 0;
      let simLastTick = performance.now();
      let simHour = propsRef.current.sunConfig.timeOfDay;
      let pendingUiHourDelta = 0;
      let lastUiSyncTime = performance.now();
      let lastShadowHour = simHour;
      let lastShadowTick = 0;
      let lastWaterTick = 0;
      let cloudDrift = 0;

      let camAnimActive = false;
      const camTargetPos = new THREE.Vector3();
      const camTargetLook = new THREE.Vector3();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        gl.flush();
        const poll = () => {
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const getLayoutMode = () => {
        const { viewportLayout, quadView } = propsRef.current.cadSettings;
        return viewportLayout || (quadView ? 'quad' : 'single');
      };

      const syncOrthoFrustumForAspect = (
        cam: THREE.OrthographicCamera,
        asp: number,
      ) => {
        const dist = Math.max(2, cam.position.distanceTo(controls.target));
        const fSize = Math.max(
          4,
          2 * dist * Math.tan(THREE.MathUtils.degToRad(perspCam.fov * 0.5)),
        );
        cam.left = (-fSize * asp) / 2;
        cam.right = (fSize * asp) / 2;
        cam.top = fSize / 2;
        cam.bottom = -fSize / 2;
        cam.updateProjectionMatrix();
      };

      const getUserPaneCssRect = (cw: number, ch: number) => {
        const layout = getLayoutMode();
        const hw = Math.floor(cw / 2);
        const hh = Math.floor(ch / 2);
        if (layout === 'dual') {
          return { left: hw, top: 0, w: cw - hw, h: ch };
        }
        if (layout === 'quad') {
          return { left: hw, top: 0, w: cw - hw, h: ch - hh };
        }
        return { left: 0, top: 0, w: cw, h: ch };
      };

      const syncTransformViewport = () => {
        const cw = container.clientWidth || width;
        const ch = container.clientHeight || height;
        const layout = getLayoutMode();
        const hw = Math.floor(cw / 2);
        const hh = Math.floor(ch / 2);
        if (layout === 'dual') {
          transformControls.viewport = new THREE.Vector4(hw, 0, cw - hw, ch);
        } else if (layout === 'quad') {
          transformControls.viewport = new THREE.Vector4(
            hw,
            hh,
            cw - hw,
            ch - hh,
          );
        } else {
          transformControls.viewport = null;
        }
      };

      const resolvePaneAtClientPos = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        const cw = rect.width || container.clientWidth || width;
        const ch = rect.height || container.clientHeight || height;
        const relX = clientX - rect.left;
        const relY = clientY - rect.top;
        const layout = getLayoutMode();
        const hw = Math.floor(cw / 2);
        const hh = Math.floor(ch / 2);

        let paneLeft = 0;
        let paneTop = 0;
        let paneW = cw;
        let paneH = ch;
        let paneCam: THREE.Camera = activeCam;

        if (layout === 'dual') {
          if (relX < hw) {
            paneLeft = 0;
            paneTop = 0;
            paneW = hw;
            paneH = ch;
            paneCam = quadTopCam;
          } else {
            paneLeft = hw;
            paneTop = 0;
            paneW = cw - hw;
            paneH = ch;
            paneCam = activeCam;
          }
        } else if (layout === 'quad') {
          const topPaneH = ch - hh;
          if (relX < hw && relY < topPaneH) {
            paneLeft = 0;
            paneTop = 0;
            paneW = hw;
            paneH = topPaneH;
            paneCam = quadTopCam;
          } else if (relX < hw && relY >= topPaneH) {
            paneLeft = 0;
            paneTop = topPaneH;
            paneW = hw;
            paneH = hh;
            paneCam = quadFrontCam;
          } else if (relX >= hw && relY >= topPaneH) {
            paneLeft = hw;
            paneTop = topPaneH;
            paneW = cw - hw;
            paneH = hh;
            paneCam = quadRightCam;
          } else {
            paneLeft = hw;
            paneTop = 0;
            paneW = cw - hw;
            paneH = topPaneH;
            paneCam = activeCam;
          }
        }

        const paneAsp = paneW / Math.max(1, paneH);
        if (paneCam === activeCam && layout !== 'single') {
          if (paneCam instanceof THREE.PerspectiveCamera) {
            paneCam.aspect = paneAsp;
            paneCam.updateProjectionMatrix();
          } else if (paneCam instanceof THREE.OrthographicCamera) {
            syncOrthoFrustumForAspect(paneCam, paneAsp);
          }
        } else if (paneCam instanceof THREE.OrthographicCamera && paneCam !== activeCam) {
          paneCam.left = (-quadFrustum * paneAsp) / 2;
          paneCam.right = (quadFrustum * paneAsp) / 2;
          paneCam.top = quadFrustum / 2;
          paneCam.bottom = -quadFrustum / 2;
          paneCam.updateProjectionMatrix();
        }

        _pointer.x = ((relX - paneLeft) / Math.max(1, paneW)) * 2 - 1;
        _pointer.y = -((relY - paneTop) / Math.max(1, paneH)) * 2 + 1;
        return paneCam;
      };

      const updateProjectedMeasurements = () => {
        const { measurements } = propsRef.current;
        if (measurements.length === 0) {
          setProjectedMeasures((prev) => (prev.length === 0 ? prev : []));
          return;
        }
        const cw = container.clientWidth || width;
        const ch = container.clientHeight || height;
        const pane = getUserPaneCssRect(cw, ch);
        const paneAsp = pane.w / Math.max(1, pane.h);
        const fullAsp = cw / Math.max(1, ch);
        if (pane.w !== cw || pane.h !== ch) {
          if (activeCam instanceof THREE.PerspectiveCamera) {
            activeCam.aspect = paneAsp;
            activeCam.updateProjectionMatrix();
          } else if (activeCam instanceof THREE.OrthographicCamera) {
            syncOrthoFrustumForAspect(activeCam, paneAsp);
          }
        }

        const next: ProjectedMeasurement[] = measurements.map((m) => {
          _vec3A.set(
            (m.start.x + m.end.x) * 0.5,
            (m.start.y + m.end.y) * 0.5 + 0.18,
            (m.start.z + m.end.z) * 0.5,
          );
          _vec3A.project(activeCam);
          const visible =
            _vec3A.z < 1 &&
            _vec3A.z > -1 &&
            _vec3A.x >= -1 &&
            _vec3A.x <= 1 &&
            _vec3A.y >= -1 &&
            _vec3A.y <= 1;
          const x = pane.left + ((_vec3A.x + 1) / 2) * pane.w;
          const y = pane.top + ((-_vec3A.y + 1) / 2) * pane.h;
          const dx = Math.abs(m.end.x - m.start.x);
          const dy = Math.abs(m.end.y - m.start.y);
          const dz = Math.abs(m.end.z - m.start.z);
          const distance = Math.hypot(dx, dy, dz);
          return { id: m.id, x, y, visible, distance, dx, dy, dz };
        });

        if (pane.w !== cw || pane.h !== ch) {
          if (activeCam instanceof THREE.PerspectiveCamera) {
            activeCam.aspect = fullAsp;
            activeCam.updateProjectionMatrix();
          } else if (activeCam instanceof THREE.OrthographicCamera) {
            syncOrthoFrustumForAspect(activeCam, fullAsp);
          }
        }
        setProjectedMeasures(next);
      };

      const lastQuat: [number, number, number, number] = [0, 0, 0, 1];
      const syncNavCubeOrientation = (force = false) => {
        const cb = propsRef.current.onCameraOrientation;
        if (!cb) return;
        const q = activeCam.quaternion;
        if (
          force ||
          Math.abs(q.x - lastQuat[0]) > 0.0005 ||
          Math.abs(q.y - lastQuat[1]) > 0.0005 ||
          Math.abs(q.z - lastQuat[2]) > 0.0005 ||
          Math.abs(q.w - lastQuat[3]) > 0.0005
        ) {
          lastQuat[0] = q.x;
          lastQuat[1] = q.y;
          lastQuat[2] = q.z;
          lastQuat[3] = q.w;
          cb([q.x, q.y, q.z, q.w]);
        }
      };

      const renderScene = () => {
        const cw = container.clientWidth || width;
        const ch = container.clientHeight || height;
        const layout = getLayoutMode();

        if (sunGizmo.group.visible) {
          sunGizmo.orbGroup.lookAt(activeCam.position);
        }

        syncNavCubeOrientation();

        if (layout === 'single') {
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, cw, ch);
          renderer.render(scene, activeCam);
          return;
        }

        const hw = Math.floor(cw / 2);
        const hh = Math.floor(ch / 2);
        const fullAsp = cw / Math.max(1, ch);
        const wasGizmoVisible = gizmoHelper.visible;
        renderer.setScissorTest(true);

        if (layout === 'dual') {
          const paneAspLeft = hw / Math.max(1, ch);
          const paneAspRight = (cw - hw) / Math.max(1, ch);

          quadTopCam.left = (-quadFrustum * paneAspLeft) / 2;
          quadTopCam.right = (quadFrustum * paneAspLeft) / 2;
          quadTopCam.top = quadFrustum / 2;
          quadTopCam.bottom = -quadFrustum / 2;
          quadTopCam.updateProjectionMatrix();

          gizmoHelper.visible = false;
          renderer.setViewport(0, 0, hw, ch);
          renderer.setScissor(0, 0, hw, ch);
          renderer.render(scene, quadTopCam);

          gizmoHelper.visible = wasGizmoVisible;
          if (activeCam instanceof THREE.PerspectiveCamera) {
            activeCam.aspect = paneAspRight;
            activeCam.updateProjectionMatrix();
          } else if (activeCam instanceof THREE.OrthographicCamera) {
            syncOrthoFrustumForAspect(activeCam, paneAspRight);
          }
          renderer.setViewport(hw, 0, cw - hw, ch);
          renderer.setScissor(hw, 0, cw - hw, ch);
          renderer.render(scene, activeCam);

          if (activeCam instanceof THREE.PerspectiveCamera) {
            activeCam.aspect = fullAsp;
            activeCam.updateProjectionMatrix();
          } else if (activeCam instanceof THREE.OrthographicCamera) {
            syncOrthoFrustumForAspect(activeCam, fullAsp);
          }
          renderer.setScissorTest(false);
          return;
        }

        const updateQuadCamAspect = (
          qc: THREE.OrthographicCamera,
          pw: number,
          ph: number,
        ) => {
          const asp = pw / Math.max(1, ph);
          qc.left = (-quadFrustum * asp) / 2;
          qc.right = (quadFrustum * asp) / 2;
          qc.top = quadFrustum / 2;
          qc.bottom = -quadFrustum / 2;
          qc.updateProjectionMatrix();
        };

        gizmoHelper.visible = false;
        updateQuadCamAspect(quadTopCam, hw, ch - hh);
        renderer.setViewport(0, hh, hw, ch - hh);
        renderer.setScissor(0, hh, hw, ch - hh);
        renderer.render(scene, quadTopCam);

        updateQuadCamAspect(quadFrontCam, hw, hh);
        renderer.setViewport(0, 0, hw, hh);
        renderer.setScissor(0, 0, hw, hh);
        renderer.render(scene, quadFrontCam);

        updateQuadCamAspect(quadRightCam, cw - hw, hh);
        renderer.setViewport(hw, 0, cw - hw, hh);
        renderer.setScissor(hw, 0, cw - hw, hh);
        renderer.render(scene, quadRightCam);

        gizmoHelper.visible = wasGizmoVisible;
        const userAsp = (cw - hw) / Math.max(1, ch - hh);
        if (activeCam instanceof THREE.PerspectiveCamera) {
          activeCam.aspect = userAsp;
          activeCam.updateProjectionMatrix();
        } else if (activeCam instanceof THREE.OrthographicCamera) {
          syncOrthoFrustumForAspect(activeCam, userAsp);
        }
        renderer.setViewport(hw, hh, cw - hw, ch - hh);
        renderer.setScissor(hw, hh, cw - hw, ch - hh);
        renderer.render(scene, activeCam);

        if (activeCam instanceof THREE.PerspectiveCamera) {
          activeCam.aspect = fullAsp;
          activeCam.updateProjectionMatrix();
        } else if (activeCam instanceof THREE.OrthographicCamera) {
          syncOrthoFrustumForAspect(activeCam, fullAsp);
        }

        renderer.setScissorTest(false);
      };

      let pendingDrawCallSync = false;
      let lastStatsSummary = { objects: 0, vertices: 0, triangles: 0 };

      const requestRender = () => {
        if (simLoopRunning) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          renderDirty = false;
          const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          let keepAnimating = false;
          if (camAnimActive) {
            const lambda = isSoftwareGl ? 24 : 9;
            activeCam.position.x = THREE.MathUtils.damp(
              activeCam.position.x,
              camTargetPos.x,
              lambda,
              dt,
            );
            activeCam.position.y = THREE.MathUtils.damp(
              activeCam.position.y,
              camTargetPos.y,
              lambda,
              dt,
            );
            activeCam.position.z = THREE.MathUtils.damp(
              activeCam.position.z,
              camTargetPos.z,
              lambda,
              dt,
            );
            controls.target.x = THREE.MathUtils.damp(
              controls.target.x,
              camTargetLook.x,
              lambda,
              dt,
            );
            controls.target.y = THREE.MathUtils.damp(
              controls.target.y,
              camTargetLook.y,
              lambda,
              dt,
            );
            controls.target.z = THREE.MathUtils.damp(
              controls.target.z,
              camTargetLook.z,
              lambda,
              dt,
            );
            if (activeCam instanceof THREE.OrthographicCamera) {
              const cw = container.clientWidth || width;
              const ch = container.clientHeight || height;
              activeCam.zoom = 1;
              syncOrthoFrustumForAspect(activeCam, cw / Math.max(1, ch));
            }
            if (
              activeCam.position.distanceTo(camTargetPos) < 0.02 &&
              controls.target.distanceTo(camTargetLook) < 0.02
            ) {
              activeCam.position.copy(camTargetPos);
              controls.target.copy(camTargetLook);
              camAnimActive = false;
              if (activeCam instanceof THREE.OrthographicCamera) {
                const cw = container.clientWidth || width;
                const ch = container.clientHeight || height;
                syncOrthoFrustumForAspect(activeCam, cw / Math.max(1, ch));
              }
            } else {
              keepAnimating = true;
            }
          }

          const controlsMoved = controls.update();
          if (controlsMoved && !isSoftwareGl) {
            keepAnimating = true;
          }

          renderScene();
          if (pendingDrawCallSync) {
            pendingDrawCallSync = false;
            propsRef.current.onStatsUpdate({
              ...lastStatsSummary,
              drawCalls: renderer.info.render.calls,
              isSoftwareGl,
            });
          }
          if (propsRef.current.measurements.length > 0) {
            updateProjectedMeasurements();
          }

          const done = () => {
            renderBusy = false;
            if (renderDirty || keepAnimating) {
              requestRender();
            }
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      let waterMeshRef: THREE.Mesh | null = null;

      const simTick = () => {
        const { sunConfig, terrainConfig, cadSettings, onAdvanceSunTime } =
          propsRef.current;
        const needSim =
          sunConfig.playing ||
          (terrainConfig.enabled && terrainConfig.waterEnabled);

        if (!needSim) {
          if (pendingUiHourDelta > 0.001) {
            onAdvanceSunTime(pendingUiHourDelta);
            pendingUiHourDelta = 0;
          }
          simLoopRunning = false;
          requestRender();
          return;
        }

        const now = performance.now();
        const dt = Math.min(0.12, Math.max(0.001, (now - simLastTick) / 1000));
        simLastTick = now;
        simElapsed += dt;
        const perf = cadSettings.performanceMode || 'auto';

        if (sunConfig.playing) {
          const stepHours = dt * sunConfig.speed;
          simHour += stepHours;
          if (simHour > 21.5) simHour = 5.5 + (simHour - 21.5);
          if (simHour < 5.5) simHour = 5.5;
          cloudDrift = (cloudDrift + dt * 0.012 * Math.max(0.4, sunConfig.speed)) % 100;

          const allowShadowRefresh =
            !isSoftwareGl &&
            perf !== 'low' &&
            sunConfig.shadowsEnabled &&
            (Math.abs(simHour - lastShadowHour) >= 0.04 ||
              now - lastShadowTick >= 33);

          applySolarRig(
            { ...sunConfig, timeOfDay: simHour },
            allowShadowRefresh,
          );
          if (allowShadowRefresh) {
            lastShadowHour = simHour;
            lastShadowTick = now;
          }

          pendingUiHourDelta += stepHours;
          if (now - lastUiSyncTime >= 150) {
            onAdvanceSunTime(pendingUiHourDelta);
            pendingUiHourDelta = 0;
            lastUiSyncTime = now;
          }
        }

        if (waterMeshRef && terrainConfig.enabled && terrainConfig.waterEnabled) {
          const waterInterval = isSoftwareGl || perf === 'low' ? 65 : 16;
          if (now - lastWaterTick >= waterInterval) {
            updateWaterWaves(waterMeshRef, simElapsed);
            lastWaterTick = now;
          }
        }

        controls.update();
        renderScene();
        if (propsRef.current.measurements.length > 0) {
          updateProjectedMeasurements();
        }

        if (isSoftwareGl) {
          const gl = renderer.getContext() as WebGL2RenderingContext;
          const sync = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (sync) {
            gl.flush();
            const poll = () => {
              const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
              if (state === gl.UNSIGNALED) {
                simFrameId = window.setTimeout(poll, 5);
              } else {
                gl.deleteSync(sync);
                simFrameId = window.setTimeout(simTick, 70);
              }
            };
            simFrameId = window.setTimeout(poll, 5);
          } else {
            simFrameId = window.setTimeout(simTick, 70);
          }
        } else {
          simFrameId = requestAnimationFrame(simTick);
        }
      };

      const startSimLoopIfNeeded = () => {
        const { sunConfig, terrainConfig } = propsRef.current;
        const needSim =
          sunConfig.playing ||
          (terrainConfig.enabled && terrainConfig.waterEnabled);
        if (needSim && !simLoopRunning) {
          simLoopRunning = true;
          simHour = sunConfig.timeOfDay;
          pendingUiHourDelta = 0;
          simLastTick = performance.now();
          lastUiSyncTime = simLastTick;
          if (isSoftwareGl) {
            simFrameId = window.setTimeout(simTick, 40);
          } else {
            simFrameId = requestAnimationFrame(simTick);
          }
        } else if (!needSim && simLoopRunning) {
          simLoopRunning = false;
          cancelAnimationFrame(simFrameId);
          clearTimeout(simFrameId);
          if (pendingUiHourDelta > 0.001) {
            propsRef.current.onAdvanceSunTime(pendingUiHourDelta);
            pendingUiHourDelta = 0;
          }
        }
      };

      const animateCameraTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
        camTargetPos.copy(pos);
        camTargetLook.copy(target);
        camAnimActive = true;
        requestRender();
      };

      const orbitByDelta = (dx: number, dy: number) => {
        camAnimActive = false;
        const offset = activeCam.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta -= dx * 0.0085;
        spherical.phi = THREE.MathUtils.clamp(
          spherical.phi - dy * 0.0085,
          0.08,
          Math.PI * 0.94,
        );
        offset.setFromSpherical(spherical);
        activeCam.position.copy(controls.target).add(offset);
        activeCam.lookAt(controls.target);
        controls.update();
        syncNavCubeOrientation(true);
        requestRender();
      };

      let camIdleTimer: number | null = null;
      controls.addEventListener('start', () => {
        camAnimActive = false;
      });
      controls.addEventListener('change', () => {
        requestRender();
        if (camIdleTimer !== null) window.clearTimeout(camIdleTimer);
        camIdleTimer = window.setTimeout(() => {
          camIdleTimer = null;
          propsRef.current.onCameraIdle?.({
            position: {
              x: Number(activeCam.position.x.toFixed(3)),
              y: Number(activeCam.position.y.toFixed(3)),
              z: Number(activeCam.position.z.toFixed(3)),
            },
            target: {
              x: Number(controls.target.x.toFixed(3)),
              y: Number(controls.target.y.toFixed(3)),
              z: Number(controls.target.z.toFixed(3)),
            },
          });
        }, 350);
      });

      const objectMap = new Map<string, THREE.Group>();
      const objectSignatures = new Map<string, string>();
      const objectCustomMeshRefs = new Map<
        string,
        CustomMeshPayload | undefined
      >();
      const osnapPoints: THREE.Vector3[] = [];
      let isDraggingGizmo = false;

      transformControls.addEventListener('dragging-changed', (event) => {
        const dragging = Boolean(event.value);
        isDraggingGizmo = dragging;
        controls.enabled = !dragging;

        if (!dragging) {
          const {
            workspaceMode,
            editSubMode,
            selectedId,
            selectedVertexIndex,
            objects,
            onCommitTransform,
            onCommitVertexEdit,
          } = propsRef.current;

          if (workspaceMode === 'object' && selectedId) {
            const grp = objectMap.get(selectedId);
            if (grp) {
              onCommitTransform(
                selectedId,
                { x: grp.position.x, y: grp.position.y, z: grp.position.z },
                { x: grp.rotation.x, y: grp.rotation.y, z: grp.rotation.z },
                { x: grp.scale.x, y: grp.scale.y, z: grp.scale.z },
              );
            }
          } else if (
            workspaceMode === 'edit' &&
            editSubMode === 'vertex' &&
            selectedId &&
            selectedVertexIndex !== null
          ) {
            const objData = objects.find((o) => o.id === selectedId);
            const grp = objectMap.get(selectedId);
            if (objData?.customMesh && grp) {
              let targetMesh: THREE.Mesh | null = null;
              grp.traverse((ch) => {
                if (!targetMesh && (ch as THREE.Mesh).isMesh) {
                  targetMesh = ch as THREE.Mesh;
                }
              });
              if (targetMesh) {
                const posAttr = (
                  targetMesh as THREE.Mesh
                ).geometry.getAttribute('position');
                const normAttr = (
                  targetMesh as THREE.Mesh
                ).geometry.getAttribute('normal');
                onCommitVertexEdit(selectedId, {
                  ...objData.customMesh,
                  positions: Array.from(posAttr.array as Float32Array),
                  normals: normAttr
                    ? Array.from(normAttr.array as Float32Array)
                    : undefined,
                });
              }
            }
          }
        }
      });

      transformControls.addEventListener('change', () => {
        const { workspaceMode, editSubMode, selectedId, selectedVertexIndex } =
          propsRef.current;
        if (
          isDraggingGizmo &&
          workspaceMode === 'edit' &&
          editSubMode === 'vertex' &&
          selectedId &&
          selectedVertexIndex !== null
        ) {
          const grp = objectMap.get(selectedId);
          if (grp) {
            let targetMesh: THREE.Mesh | null = null;
            grp.traverse((ch) => {
              if (!targetMesh && (ch as THREE.Mesh).isMesh) {
                targetMesh = ch as THREE.Mesh;
              }
            });
            if (targetMesh) {
              grp.updateMatrixWorld(true);
              _vec3A.copy(vertexGizmoAnchor.position);
              grp.worldToLocal(_vec3A);
              const posAttr = (
                targetMesh as THREE.Mesh
              ).geometry.getAttribute('position');
              posAttr.setXYZ(
                selectedVertexIndex,
                _vec3A.x,
                _vec3A.y,
                _vec3A.z,
              );
              posAttr.needsUpdate = true;
              (targetMesh as THREE.Mesh).geometry.computeVertexNormals();
              (targetMesh as THREE.Mesh).geometry.computeBoundingSphere();
              const handle = editHandlesGroup.children[selectedVertexIndex];
              if (handle) {
                handle.position.copy(vertexGizmoAnchor.position);
              }
            }
          }
        }
        if (isDraggingGizmo) {
          renderer.shadowMap.needsUpdate = true;
        }
        requestRender();
      });

      const getActiveClippingPlanes = (): THREE.Plane[] => {
        const { sectionAxis, sectionOffset } = propsRef.current.cadSettings;
        if (sectionAxis === 'none') return [];
        if (sectionAxis === 'y')
          return [new THREE.Plane(new THREE.Vector3(0, -1, 0), sectionOffset)];
        if (sectionAxis === 'x')
          return [new THREE.Plane(new THREE.Vector3(-1, 0, 0), sectionOffset)];
        return [new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionOffset)];
      };

      const materialPool = new Map<string, THREE.Material>();
      let activeSelectionEdges: Array<{
        parent: THREE.Object3D;
        lines: THREE.LineSegments;
      }> = [];

      let lastThemeGrid: ThemeMode | null = null;

      const applyThemeAndPerformance = () => {
        const { theme, cadSettings, sunConfig } = propsRef.current;
        const perf = cadSettings.performanceMode || 'auto';
        const dpr =
          isSoftwareGl || perf === 'low'
            ? 1
            : perf === 'balanced'
              ? Math.min(window.devicePixelRatio || 1, 1.25)
              : Math.min(window.devicePixelRatio || 1, 1.5);
        renderer.setPixelRatio(dpr);
        const allowShadows =
          !isSoftwareGl && perf !== 'low' && sunConfig.shadowsEnabled;
        renderer.shadowMap.enabled = allowShadows;
        keyLight.castShadow = allowShadows;

        const targetShadowRes = perf === 'auto' && !isSoftwareGl ? 2048 : 1024;
        if (keyLight.shadow.mapSize.width !== targetShadowRes) {
          keyLight.shadow.mapSize.set(targetShadowRes, targetShadowRes);
          if (keyLight.shadow.map) {
            keyLight.shadow.map.dispose();
            keyLight.shadow.map = null;
          }
        }

        controls.enableDamping = !isSoftwareGl && perf !== 'low';
        renderer.shadowMap.needsUpdate = true;

        if (lastThemeGrid !== theme) {
          lastThemeGrid = theme;
          if (zAxisLine) {
            (zAxisLine.material as THREE.LineBasicMaterial).color.setHex(
              theme === 'light' ? 0x6b7280 : 0xa3a3a3,
            );
          }
          gridGroup.remove(minorGrid);
          gridGroup.remove(majorGrid);
          disposeObjectTree(minorGrid);
          disposeObjectTree(majorGrid);
          majorGrid = new THREE.GridHelper(
            64,
            64,
            theme === 'light' ? 0xb4b4b0 : 0x3d3d3d,
            theme === 'light' ? 0xcfcfcb : 0x2a2a2a,
          );
          minorGrid = new THREE.GridHelper(
            28,
            112,
            theme === 'light' ? 0xc8c8c4 : 0x303030,
            theme === 'light' ? 0xdadad6 : 0x242424,
          );
          minorGrid.position.y = -0.002;
          configureGridOffsets(majorGrid);
          configureGridOffsets(minorGrid);
          gridGroup.add(minorGrid);
          gridGroup.add(majorGrid);
        }
      };

      const applySolarRig = (
        sunCfg: typeof propsRef.current.sunConfig,
        refreshShadows = true,
      ) => {
        const { theme, cadSettings } = propsRef.current;
        const solar = computeSolarState(sunCfg);
        const perf = cadSettings.performanceMode || 'auto';
        const allowShadows =
          !isSoftwareGl && perf !== 'low' && sunCfg.shadowsEnabled;

        renderer.toneMappingExposure = sunCfg.exposure;
        scene.environmentIntensity = sunCfg.envIntensity * solar.envScale;

        keyLight.position.copy(solar.position);
        keyLight.color.copy(solar.sunColor);
        keyLight.intensity = solar.sunIntensity;
        keyLight.castShadow = allowShadows;
        keyLight.shadow.radius = sunCfg.shadowSoftness;

        // Dynamic sky counter-fill opposing the key direction
        rimLight.position.set(
          -solar.sunDirection.x * 26,
          14,
          -solar.sunDirection.z * 26,
        );
        rimLight.color.copy(solar.rimColor);
        rimLight.intensity = solar.rimIntensity;

        hemiLight.color.copy(solar.skyColor);
        hemiLight.groundColor.copy(solar.groundBounceColor);
        hemiLight.intensity = solar.hemiIntensity;

        const bgColor = sunCfg.skyAtmosphere
          ? solar.backgroundColor
          : new THREE.Color(theme === 'light' ? 0xe7e7e5 : 0x1d1d1d);
        scene.background = bgColor;
        sceneFog.color.copy(sunCfg.skyAtmosphere ? solar.horizonColor : bgColor);
        sceneFog.density =
          sunCfg.skyAtmosphere ? solar.fogDensity : theme === 'light' ? 0.0012 : 0.002;

        updateSkyDome(skyDome, solar, sunCfg.skyAtmosphere, cloudDrift);
        updateSunGizmo(sunGizmo, sunCfg, solar, activeCam.position);

        const duskBoost = THREE.MathUtils.lerp(1.65, 0.55, solar.dayFactor);
        const practicalIntensity =
          6.5 * sunCfg.interiorLightIntensity * duskBoost;
        for (const light of interiorLightsGroup.children) {
          if ((light as THREE.PointLight).isPointLight) {
            (light as THREE.PointLight).intensity = practicalIntensity;
          }
        }

        if (refreshShadows && allowShadows) {
          renderer.shadowMap.needsUpdate = true;
        }
      };

      const updateEnvironmentAndSection = () => {
        const { sunConfig } = propsRef.current;
        // Sync local simHour only when user scrubbed/clicked a preset or paused
        if (
          !sunConfig.playing ||
          Math.abs(sunConfig.timeOfDay - simHour) > 0.45
        ) {
          simHour = sunConfig.timeOfDay;
        }
        applySolarRig(
          sunConfig.playing ? { ...sunConfig, timeOfDay: simHour } : sunConfig,
          !sunConfig.playing,
        );
        if (!sunConfig.playing) {
          requestRender();
        }
      };

      const updateSectionHelper = () => {
        const { cadSettings } = propsRef.current;
        renderer.localClippingEnabled = cadSettings.sectionAxis !== 'none';

        while (sectionHelperGroup.children.length > 0) {
          const ch = sectionHelperGroup.children[0];
          sectionHelperGroup.remove(ch);
          disposeObjectTree(ch);
        }

        if (cadSettings.sectionAxis !== 'none') {
          const planeGeo = new THREE.PlaneGeometry(22, 22);
          const edges = new THREE.EdgesGeometry(planeGeo);
          const outline = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({ color: 0xe87d24 }),
          );
          const fill = new THREE.Mesh(
            planeGeo,
            new THREE.MeshBasicMaterial({
              color: 0xe87d24,
              transparent: true,
              opacity: 0.05,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          const grp = new THREE.Group();
          grp.add(fill);
          grp.add(outline);
          if (cadSettings.sectionAxis === 'y') {
            grp.rotation.x = -Math.PI / 2;
            grp.position.y = cadSettings.sectionOffset;
          } else if (cadSettings.sectionAxis === 'x') {
            grp.rotation.y = Math.PI / 2;
            grp.position.x = cadSettings.sectionOffset;
            grp.position.y = 4;
          } else {
            grp.position.z = cadSettings.sectionOffset;
            grp.position.y = 4;
          }
          sectionHelperGroup.add(grp);
        }
        requestRender();
      };

      const rebuildTerrain = () => {
        while (terrainContainer.children.length > 0) {
          const ch = terrainContainer.children[0];
          terrainContainer.remove(ch);
          disposeObjectTree(ch);
        }
        waterMeshRef = null;

        // Avoid double-shadow overlap & z-fighting when 3D terrain mesh is active
        shadowGround.visible = !propsRef.current.terrainConfig.enabled;

        const clippingPlanes = getActiveClippingPlanes();
        const { group, waterMesh } = buildTerrainGroup(
          propsRef.current.terrainConfig,
          clippingPlanes,
          isSoftwareGl,
        );
        terrainContainer.add(group);
        waterMeshRef = waterMesh;
        if (engineRef.current) {
          engineRef.current.waterMesh = waterMesh;
        }
        renderer.shadowMap.needsUpdate = true;
        requestRender();
      };

      const clearSelectionEdges = () => {
        for (const item of activeSelectionEdges) {
          item.parent.remove(item.lines);
          item.lines.geometry.dispose();
          (item.lines.material as THREE.Material).dispose();
        }
        activeSelectionEdges = [];
      };

      const updateSelectionAndGizmo = () => {
        const {
          objects,
          layers,
          selectedId,
          shadingMode,
          workspaceMode,
          transformTool,
        } = propsRef.current;

        clearSelectionEdges();
        transformControls.detach();

        if (!selectedId) {
          requestRender();
          return;
        }

        const objData = objects.find((o) => o.id === selectedId);
        const grp = objectMap.get(selectedId);
        if (!objData || !grp) {
          requestRender();
          return;
        }

        const layerInfo = layers.find((l) => l.id === objData.layer);
        const layerVisible = layerInfo ? layerInfo.visible : true;
        const layerLocked = layerInfo ? layerInfo.locked : false;

        if (shadingMode !== 'technical' && shadingMode !== 'wireframe') {
          const edgeMat = new THREE.LineBasicMaterial({
            color: 0xe87d24,
            transparent: true,
            opacity: 0.92,
          });
          const pending: Array<{
            parent: THREE.Object3D;
            lines: THREE.LineSegments;
          }> = [];
          grp.traverse((child) => {
            if (
              (child as THREE.Mesh).isMesh &&
              !child.userData?.isEdgeOverlay
            ) {
              const m = child as THREE.Mesh;
              const edges = new THREE.EdgesGeometry(m.geometry, 24);
              const lines = new THREE.LineSegments(edges, edgeMat);
              lines.position.copy(m.position);
              lines.rotation.copy(m.rotation);
              lines.scale.copy(m.scale);
              lines.userData.isEdgeOverlay = true;
              if (m.parent) pending.push({ parent: m.parent, lines });
            }
          });
          for (const item of pending) {
            item.parent.add(item.lines);
          }
          activeSelectionEdges = pending;
          if (pending.length === 0) edgeMat.dispose();
        }

        if (
          !objData.locked &&
          !layerLocked &&
          objData.visible &&
          layerVisible &&
          workspaceMode === 'object' &&
          transformTool !== 'select'
        ) {
          transformControls.setMode(transformTool);
          transformControls.attach(grp);
        }

        requestRender();
      };

      const rebuildObjects = () => {
        const { objects, layers, shadingMode, cadSettings } = propsRef.current;

        const layerMap = new Map(layers.map((l) => [l.id, l]));
        const clippingPlanes = getActiveClippingPlanes();
        const sectionKey = `${cadSettings.sectionAxis}:${cadSettings.sectionOffset}`;
        const activeIds = new Set(objects.map((o) => o.id));

        clearSelectionEdges();
        transformControls.detach();

        // Remove deleted objects cleanly
        Array.from(objectMap.keys()).forEach((existingId) => {
          if (!activeIds.has(existingId)) {
            const oldGrp = objectMap.get(existingId);
            if (oldGrp) {
              sceneContentGroup.remove(oldGrp);
              disposeObjectTree(oldGrp);
            }
            objectMap.delete(existingId);
            objectSignatures.delete(existingId);
            objectCustomMeshRefs.delete(existingId);
          }
        });

        osnapPoints.length = 0;
        let totalVertices = 0;
        let totalTriangles = 0;
        let anyGeometryChanged = false;

        for (const objData of objects) {
          const layerInfo = layerMap.get(objData.layer);
          const layerVisible = layerInfo ? layerInfo.visible : true;

          const geomSignature = JSON.stringify({
            kind: objData.kind,
            shadingMode,
            sectionKey,
            material: objData.material,
            modifiers: objData.modifiers,
            params: objData.params,
            cadPoints: objData.cadPoints,
          });

          const existingGrp = objectMap.get(objData.id);
          const prevSig = objectSignatures.get(objData.id);
          const prevMeshRef = objectCustomMeshRefs.get(objData.id);

          let grp: THREE.Group;
          if (
            existingGrp &&
            prevSig === geomSignature &&
            prevMeshRef === objData.customMesh
          ) {
            // Fast path: update transform & visibility in O(1) without rebuilding geometry
            grp = existingGrp;
            grp.position.set(
              objData.position.x,
              objData.position.y,
              objData.position.z,
            );
            grp.rotation.set(
              objData.rotation.x,
              objData.rotation.y,
              objData.rotation.z,
            );
            grp.scale.set(objData.scale.x, objData.scale.y, objData.scale.z);
            grp.visible = objData.visible && layerVisible;
            grp.userData.locked = objData.locked;
          } else {
            anyGeometryChanged = true;
            if (existingGrp) {
              sceneContentGroup.remove(existingGrp);
              disposeObjectTree(existingGrp);
            }
            grp = buildSceneObject(
              objData,
              shadingMode,
              false,
              maxAnisotropy,
              isSoftwareGl,
              clippingPlanes,
              layerVisible,
              materialPool,
            );

            if (shadingMode === 'technical') {
              const techEdgeMat = new THREE.LineBasicMaterial({
                color: 0xa8a8a8,
                transparent: true,
                opacity: 0.65,
              });
              const edgeGroups: Array<{
                parent: THREE.Object3D;
                lines: THREE.LineSegments;
              }> = [];
              grp.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                  const m = child as THREE.Mesh;
                  const edges = new THREE.EdgesGeometry(m.geometry, 20);
                  const lines = new THREE.LineSegments(edges, techEdgeMat);
                  lines.position.copy(m.position);
                  lines.rotation.copy(m.rotation);
                  lines.scale.copy(m.scale);
                  lines.userData.isEdgeOverlay = true;
                  if (m.parent) edgeGroups.push({ parent: m.parent, lines });
                }
              });
              edgeGroups.forEach(({ parent, lines }) => parent.add(lines));
            }

            sceneContentGroup.add(grp);
            objectMap.set(objData.id, grp);
            objectSignatures.set(objData.id, geomSignature);
            objectCustomMeshRefs.set(objData.id, objData.customMesh);
          }

          grp.traverse((child) => {
            if (
              (child as THREE.Mesh).isMesh &&
              !child.userData?.isEdgeOverlay
            ) {
              const g = (child as THREE.Mesh).geometry;
              const posAttr = g.getAttribute('position');
              if (posAttr) totalVertices += posAttr.count;
              if (g.index) totalTriangles += g.index.count / 3;
              else if (posAttr) totalTriangles += posAttr.count / 3;
            }
          });

          if (grp.visible) {
            grp.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(grp);
            if (!box.isEmpty()) {
              const min = box.min;
              const max = box.max;
              const midX = (min.x + max.x) * 0.5;
              const midZ = (min.z + max.z) * 0.5;
              osnapPoints.push(
                new THREE.Vector3(min.x, min.y, min.z),
                new THREE.Vector3(max.x, min.y, min.z),
                new THREE.Vector3(max.x, min.y, max.z),
                new THREE.Vector3(min.x, min.y, max.z),
                new THREE.Vector3(midX, min.y, min.z),
                new THREE.Vector3(midX, min.y, max.z),
                new THREE.Vector3(min.x, min.y, midZ),
                new THREE.Vector3(max.x, min.y, midZ),
                new THREE.Vector3(midX, min.y, midZ),
              );
            }
          }
        }

        // Rebuild shadowless practical interior PointLights (capped at 4 for peak FPS)
        while (interiorLightsGroup.children.length > 0) {
          const l = interiorLightsGroup.children[0];
          interiorLightsGroup.remove(l);
        }
        const solar = computeSolarState(propsRef.current.sunConfig);
        const duskBoost = THREE.MathUtils.lerp(1.65, 0.55, solar.dayFactor);
        const practicalIntensity =
          6.5 * propsRef.current.sunConfig.interiorLightIntensity * duskBoost;

        sceneContentGroup.updateMatrixWorld(true);
        let lightCount = 0;
        sceneContentGroup.traverse((child) => {
          if (lightCount >= 6) return;
          if (child.userData?.practicalLightAnchor && child.visible) {
            let vis = true;
            let p: THREE.Object3D | null = child;
            while (p) {
              if (!p.visible) {
                vis = false;
                break;
              }
              p = p.parent;
            }
            if (!vis) return;
            child.getWorldPosition(_vec3A);
            const ptLight = new THREE.PointLight(
              0xffcb88,
              practicalIntensity,
              (child.userData.practicalRange as number) || 14,
              1.6,
            );
            ptLight.position.copy(_vec3A);
            ptLight.castShadow = false;
            interiorLightsGroup.add(ptLight);
            lightCount += 1;
          }
        });

        lastStatsSummary = {
          objects: objects.length,
          vertices: Math.round(totalVertices),
          triangles: Math.round(totalTriangles),
        };
        pendingDrawCallSync = true;
        if (anyGeometryChanged || objects.length > 0) {
          renderer.shadowMap.needsUpdate = true;
        }

        updateSelectionAndGizmo();
      };

      const rebuildEditHandles = () => {
        while (editHandlesGroup.children.length > 0) {
          const ch = editHandlesGroup.children[0];
          editHandlesGroup.remove(ch);
          disposeObjectTree(ch);
        }

        const {
          workspaceMode,
          editSubMode,
          selectedId,
          selectedVertexIndex,
          selectedFaceIndex,
          objects,
        } = propsRef.current;

        if (workspaceMode !== 'edit' || !selectedId) return;
        const objData = objects.find((o) => o.id === selectedId);
        const grp = objectMap.get(selectedId);
        if (!objData?.customMesh || !grp) return;

        grp.updateMatrixWorld(true);
        const positions = objData.customMesh.positions;
        const indices = objData.customMesh.indices;

        if (editSubMode === 'vertex') {
          const vertCount = Math.min(800, Math.floor(positions.length / 3));
          const handleGeo = new THREE.SphereGeometry(0.055, 8, 8);
          for (let i = 0; i < vertCount; i++) {
            _vec3A.set(
              positions[i * 3],
              positions[i * 3 + 1],
              positions[i * 3 + 2],
            );
            _vec3A.applyMatrix4(grp.matrixWorld);
            const isVertSelected = i === selectedVertexIndex;
            const handleMat = new THREE.MeshBasicMaterial({
              color: isVertSelected ? 0xe87d24 : 0xd4d4d4,
            });
            const handleMesh = new THREE.Mesh(handleGeo.clone(), handleMat);
            handleMesh.position.copy(_vec3A);
            handleMesh.userData.vertexIndex = i;
            editHandlesGroup.add(handleMesh);

            if (isVertSelected) {
              vertexGizmoAnchor.position.copy(_vec3A);
              transformControls.setMode('translate');
              transformControls.attach(vertexGizmoAnchor);
            }
          }
          handleGeo.dispose();
        } else if (editSubMode === 'face' && selectedFaceIndex !== null) {
          const triStart = selectedFaceIndex * 3;
          const getV = (vi: number) =>
            new THREE.Vector3(
              positions[vi * 3],
              positions[vi * 3 + 1],
              positions[vi * 3 + 2],
            ).applyMatrix4(grp.matrixWorld);

          const i0 = indices ? indices[triStart] : triStart;
          const i1 = indices ? indices[triStart + 1] : triStart + 1;
          const i2 = indices ? indices[triStart + 2] : triStart + 2;

          if (
            i0 !== undefined &&
            i1 !== undefined &&
            i2 !== undefined &&
            i2 * 3 + 2 < positions.length
          ) {
            const p0 = getV(i0);
            const p1 = getV(i1);
            const p2 = getV(i2);
            const faceGeo = new THREE.BufferGeometry().setFromPoints([
              p0,
              p1,
              p2,
            ]);
            faceGeo.computeVertexNormals();
            const faceHighlight = new THREE.Mesh(
              faceGeo,
              new THREE.MeshBasicMaterial({
                color: 0xe87d24,
                transparent: true,
                opacity: 0.55,
                side: THREE.DoubleSide,
                depthTest: false,
              }),
            );
            faceHighlight.renderOrder = 8;
            editHandlesGroup.add(faceHighlight);
          }
        }
        requestRender();
      };

      const rebuildMeasurements = () => {
        while (measureGroup.children.length > 0) {
          const ch = measureGroup.children[0];
          measureGroup.remove(ch);
          disposeObjectTree(ch);
        }

        const { measurements } = propsRef.current;
        for (const m of measurements) {
          const p1 = new THREE.Vector3(m.start.x, m.start.y + 0.02, m.start.z);
          const p2 = new THREE.Vector3(m.end.x, m.end.y + 0.02, m.end.z);
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([p1, p2]),
            new THREE.LineBasicMaterial({ color: 0xe87d24 }),
          );
          measureGroup.add(line);

          for (const pt of [p1, p2]) {
            const tick = new THREE.Mesh(
              new THREE.SphereGeometry(0.06, 10, 10),
              new THREE.MeshBasicMaterial({ color: 0xe87d24 }),
            );
            tick.position.copy(pt);
            measureGroup.add(tick);
          }
        }
        requestRender();
      };

      const rebuild2dUnderlay = () => {
        while (underlay2dGroup.children.length > 0) {
          const ch = underlay2dGroup.children[0];
          underlay2dGroup.remove(ch);
          disposeObjectTree(ch);
        }
        const {
          entities2d,
          blocks2d,
          cadSettings: cs,
          layers: layerList,
        } = propsRef.current;
        if (!cs.show2dUnderlay || !entities2d || entities2d.length === 0) {
          requestRender();
          return;
        }
        const hiddenLayers = new Set(
          layerList.filter((l) => !l.visible).map((l) => l.id),
        );
        const verts: number[] = [];
        const blks = blocks2d || [];
        for (const ent of entities2d) {
          if (hiddenLayers.has(ent.layer)) continue;
          const segs = sampleEntitySegments(ent, blks, 20);
          for (const [a, b] of segs) {
            verts.push(a.x, 0.025, a.y, b.x, 0.025, b.y);
          }
        }
        if (verts.length >= 6) {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(verts, 3),
          );
          const lines = new THREE.LineSegments(
            geo,
            new THREE.LineBasicMaterial({
              color: 0xe87d24,
              transparent: true,
              opacity: 0.72,
            }),
          );
          underlay2dGroup.add(lines);
        }
        requestRender();
      };

      const draftPoints: THREE.Vector3[] = [];
      let measureStart: THREE.Vector3 | null = null;
      let hoverPoint: THREE.Vector3 | null = null;
      let osnapHit: THREE.Vector3 | null = null;

      const rebuildDraftPreview = () => {
        while (draftPreviewGroup.children.length > 0) {
          const ch = draftPreviewGroup.children[0];
          draftPreviewGroup.remove(ch);
          disposeObjectTree(ch);
        }

        const { workspaceMode, draftTool } = propsRef.current;

        if (
          osnapHit &&
          (workspaceMode === 'draft' || workspaceMode === 'measure')
        ) {
          const snapBox = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.14, 0.14),
            new THREE.MeshBasicMaterial({
              color: 0x4ade80,
              wireframe: true,
            }),
          );
          snapBox.position.copy(osnapHit).setY(osnapHit.y + 0.07);
          draftPreviewGroup.add(snapBox);
        }

        if (workspaceMode === 'measure' && measureStart) {
          const tick = new THREE.Mesh(
            new THREE.SphereGeometry(0.07, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0xe87d24 }),
          );
          tick.position.copy(measureStart).setY(measureStart.y + 0.02);
          draftPreviewGroup.add(tick);

          if (hoverPoint) {
            const p2 = hoverPoint.clone().setY(hoverPoint.y + 0.02);
            const line = new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([
                tick.position.clone(),
                p2,
              ]),
              new THREE.LineBasicMaterial({ color: 0xe87d24 }),
            );
            draftPreviewGroup.add(line);
          }
          requestRender();
          return;
        }

        if (workspaceMode !== 'draft') {
          requestRender();
          return;
        }

        if (hoverPoint) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.08, 0.13, 20),
            new THREE.MeshBasicMaterial({
              color: osnapHit ? 0x4ade80 : 0xe87d24,
              side: THREE.DoubleSide,
            }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(hoverPoint.x, 0.02, hoverPoint.z);
          draftPreviewGroup.add(ring);
        }

        if (draftPoints.length > 0) {
          const pts = draftPoints.map(
            (pt) => new THREE.Vector3(pt.x, 0.03, pt.z),
          );
          if (hoverPoint) {
            if (draftTool === 'rect' && draftPoints.length === 1) {
              const p0 = draftPoints[0];
              const p1 = hoverPoint;
              pts.length = 0;
              pts.push(
                new THREE.Vector3(p0.x, 0.03, p0.z),
                new THREE.Vector3(p1.x, 0.03, p0.z),
                new THREE.Vector3(p1.x, 0.03, p1.z),
                new THREE.Vector3(p0.x, 0.03, p1.z),
                new THREE.Vector3(p0.x, 0.03, p0.z),
              );
            } else if (draftTool === 'circle' && draftPoints.length === 1) {
              const r = Math.max(
                0.15,
                Math.hypot(
                  hoverPoint.x - draftPoints[0].x,
                  hoverPoint.z - draftPoints[0].z,
                ),
              );
              pts.length = 0;
              for (let i = 0; i <= 32; i++) {
                const a = (i / 32) * Math.PI * 2;
                pts.push(
                  new THREE.Vector3(
                    draftPoints[0].x + Math.cos(a) * r,
                    0.03,
                    draftPoints[0].z + Math.sin(a) * r,
                  ),
                );
              }
            } else if (draftTool === 'arc' && draftPoints.length === 2) {
              const curve = new THREE.QuadraticBezierCurve3(
                new THREE.Vector3(draftPoints[0].x, 0.03, draftPoints[0].z),
                new THREE.Vector3(hoverPoint.x, 0.03, hoverPoint.z),
                new THREE.Vector3(draftPoints[1].x, 0.03, draftPoints[1].z),
              );
              pts.length = 0;
              pts.push(...curve.getPoints(16));
            } else {
              pts.push(new THREE.Vector3(hoverPoint.x, 0.03, hoverPoint.z));
            }
          }

          if (pts.length >= 2) {
            const previewLine = new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(pts),
              new THREE.LineBasicMaterial({ color: 0xe5e5e5 }),
            );
            draftPreviewGroup.add(previewLine);
          }

          for (const p of draftPoints) {
            const dot = new THREE.Mesh(
              new THREE.SphereGeometry(0.065, 10, 10),
              new THREE.MeshBasicMaterial({ color: 0xe87d24 }),
            );
            dot.position.set(p.x, 0.03, p.z);
            draftPreviewGroup.add(dot);
          }
        }

        requestRender();
      };

      const clearDraft = () => {
        draftPoints.length = 0;
        measureStart = null;
        osnapHit = null;
        rebuildDraftPreview();
        propsRef.current.onDraftHudUpdate({
          cursor: hoverPoint
            ? { x: hoverPoint.x, y: 0, z: hoverPoint.z }
            : null,
          pointsCount: 0,
          segmentLength: null,
          segmentAngleDeg: null,
          osnapActive: false,
        });
      };

      const finishPolyline = () => {
        if (draftPoints.length >= 3) {
          propsRef.current.onCompleteDraftPolyline(
            draftPoints.map((p) => ({ x: p.x, z: p.z })),
          );
        }
        clearDraft();
      };

      const raycaster = new THREE.Raycaster();
      let downPos = { x: 0, y: 0 };
      let isSculpting = false;
      let sculptDirty = false;
      let lastSculptWorldPoint: THREE.Vector3 | null = null;

      const getPointerNdc = (clientX: number, clientY: number) => {
        const rect = renderer.domElement.getBoundingClientRect();
        _pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      };

      const snapValue = (v: number) => {
        const { snapEnabled, gridSnap } = propsRef.current.cadSettings;
        if (!snapEnabled || gridSnap <= 0) return Number(v.toFixed(3));
        return Number((Math.round(v / gridSnap) * gridSnap).toFixed(3));
      };

      const applyOsnapOrGrid = (pt: THREE.Vector3): THREE.Vector3 => {
        osnapHit = null;
        if (propsRef.current.cadSettings.osnapEnabled) {
          let bestDist = 0.45;
          let best: THREE.Vector3 | null = null;
          for (const candidate of osnapPoints) {
            const dist = Math.hypot(candidate.x - pt.x, candidate.z - pt.z);
            if (dist < bestDist) {
              bestDist = dist;
              best = candidate;
            }
          }
          if (best) {
            osnapHit = best.clone();
            return best.clone();
          }
        }
        return new THREE.Vector3(
          snapValue(pt.x),
          snapValue(pt.y),
          snapValue(pt.z),
        );
      };

      const getGroundHit = (
        clientX: number,
        clientY: number,
      ): THREE.Vector3 | null => {
        const paneCam = resolvePaneAtClientPos(clientX, clientY);
        raycaster.setFromCamera(_pointer, paneCam);
        const hit = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(_groundPlane, hit)) {
          hit.y = 0;
          return applyOsnapOrGrid(hit);
        }
        return null;
      };

      const getSceneOrGroundHit = (
        clientX: number,
        clientY: number,
      ): THREE.Vector3 | null => {
        const paneCam = resolvePaneAtClientPos(clientX, clientY);
        raycaster.setFromCamera(_pointer, paneCam);
        const hits = raycaster.intersectObjects(
          sceneContentGroup.children,
          true,
        );
        const valid = hits.find(
          (h) => !(h.object as THREE.Line).userData?.isEdgeOverlay,
        );
        if (valid) {
          return applyOsnapOrGrid(valid.point.clone());
        }
        return getGroundHit(clientX, clientY);
      };

      const getSelectedSculptMesh = (): {
        grp: THREE.Group;
        mesh: THREE.Mesh;
      } | null => {
        const { selectedId } = propsRef.current;
        if (!selectedId) return null;
        const grp = objectMap.get(selectedId);
        if (!grp) return null;
        let mesh: THREE.Mesh | null = null;
        grp.traverse((ch) => {
          if (!mesh && (ch as THREE.Mesh).isMesh) mesh = ch as THREE.Mesh;
        });
        return mesh ? { grp, mesh } : null;
      };

      let lastMoveRaycast = 0;
      const onPointerMove = (e: PointerEvent) => {
        const {
          workspaceMode,
          sculptBrush,
          sculptRadius,
          sculptStrength,
        } = propsRef.current;

        if (workspaceMode === 'sculpt') {
          const target = getSelectedSculptMesh();
          if (!target) {
            sculptRing.visible = false;
            return;
          }
          const paneCam = resolvePaneAtClientPos(e.clientX, e.clientY);
          raycaster.setFromCamera(_pointer, paneCam);
          const hits = raycaster.intersectObject(target.mesh, false);
          const hit = hits[0];
          const face = hit?.face;
          if (hit && face) {
            const worldNorm = face.normal
              .clone()
              .transformDirection(target.mesh.matrixWorld)
              .normalize();
            sculptRing.visible = true;
            sculptRing.position.copy(hit.point).addScaledVector(worldNorm, 0.015);
            sculptRing.lookAt(sculptRing.position.clone().add(worldNorm));
            sculptRing.scale.setScalar(sculptRadius);

            if (isSculpting) {
              target.grp.updateMatrixWorld(true);
              const invMat = target.mesh.matrixWorld.clone().invert();
              _vec3A.copy(hit.point).applyMatrix4(invMat);
              _vec3B.copy(face.normal).normalize();
              _vec3C.set(0, 0, 0);
              if (lastSculptWorldPoint) {
                const worldDelta = hit.point.clone().sub(lastSculptWorldPoint);
                _vec3C
                  .copy(worldDelta)
                  .transformDirection(invMat)
                  .multiplyScalar(worldDelta.length() * 2.2);
              }
              lastSculptWorldPoint = hit.point.clone();

              const didModify = applySculptStrokeOnGeometry(
                target.mesh.geometry,
                _vec3A,
                _vec3B,
                _vec3C,
                sculptBrush,
                sculptRadius / Math.max(0.1, target.grp.scale.x),
                sculptStrength,
              );
              if (didModify) sculptDirty = true;
            }
          } else {
            sculptRing.visible = false;
          }
          requestRender();
          return;
        }

        sculptRing.visible = false;

        if (workspaceMode !== 'draft' && workspaceMode !== 'measure') return;
        const now = performance.now();
        if (now - lastMoveRaycast < 30) return;
        lastMoveRaycast = now;

        const pt =
          workspaceMode === 'measure'
            ? getSceneOrGroundHit(e.clientX, e.clientY)
            : getGroundHit(e.clientX, e.clientY);
        if (!pt) return;
        hoverPoint = pt;

        let segmentLength: number | null = null;
        let segmentAngleDeg: number | null = null;
        const refPt =
          workspaceMode === 'measure'
            ? measureStart
            : draftPoints[draftPoints.length - 1];

        if (refPt) {
          const dx = pt.x - refPt.x;
          const dz = pt.z - refPt.z;
          const dy = pt.y - refPt.y;
          segmentLength = Math.hypot(dx, dy, dz);
          segmentAngleDeg = (Math.atan2(dz, dx) * 180) / Math.PI;
        }

        propsRef.current.onDraftHudUpdate({
          cursor: { x: pt.x, y: pt.y, z: pt.z },
          pointsCount: draftPoints.length,
          segmentLength,
          segmentAngleDeg,
          osnapActive: Boolean(osnapHit),
        });
        rebuildDraftPreview();
      };

      const onPointerDown = (e: PointerEvent) => {
        downPos = { x: e.clientX, y: e.clientY };

        if (propsRef.current.workspaceMode === 'sculpt') {
          const target = getSelectedSculptMesh();
          if (target) {
            const paneCam = resolvePaneAtClientPos(e.clientX, e.clientY);
            raycaster.setFromCamera(_pointer, paneCam);
            const hits = raycaster.intersectObject(target.mesh, false);
            if (hits.length > 0) {
              isSculpting = true;
              sculptDirty = false;
              lastSculptWorldPoint = hits[0].point.clone();
              controls.enabled = false;
            }
          }
        }
      };

      const onPointerUp = (e: PointerEvent) => {
        if (isSculpting) {
          isSculpting = false;
          controls.enabled = true;
          lastSculptWorldPoint = null;
          if (sculptDirty) {
            const target = getSelectedSculptMesh();
            const { selectedId, objects, onCommitVertexEdit } =
              propsRef.current;
            const objData = objects.find((o) => o.id === selectedId);
            if (target && objData && selectedId) {
              const posAttr = target.mesh.geometry.getAttribute('position');
              const normAttr = target.mesh.geometry.getAttribute('normal');
              const idxAttr = target.mesh.geometry.getIndex();
              onCommitVertexEdit(selectedId, {
                positions: Array.from(posAttr.array as Float32Array),
                normals: normAttr
                  ? Array.from(normAttr.array as Float32Array)
                  : undefined,
                indices: idxAttr
                  ? Array.from(idxAttr.array as Uint16Array | Uint32Array)
                  : objData.customMesh?.indices,
              });
            }
          }
          return;
        }

        if (isDraggingGizmo) return;
        const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
        if (dist > 6) return;

        const {
          workspaceMode,
          editSubMode,
          draftTool,
          selectedId,
          onSelectObject,
          onSelectVertex,
          onSelectFace,
          onCompleteDraftWall,
          onCompleteDraftRect,
          onCompleteDraftCircle,
          onCompleteDraftArc,
          onAddMeasurement,
        } = propsRef.current;

        if (workspaceMode === 'object') {
          const paneCam = resolvePaneAtClientPos(e.clientX, e.clientY);
          raycaster.setFromCamera(_pointer, paneCam);
          const hits = raycaster.intersectObjects(
            sceneContentGroup.children,
            true,
          );
          const meshHit = hits.find((h) => (h.object as THREE.Mesh).isMesh);
          if (meshHit) {
            let curr: THREE.Object3D | null = meshHit.object;
            let foundId: string | null = null;
            while (curr) {
              if (curr.userData.cadObjectId) {
                foundId = curr.userData.cadObjectId;
                break;
              }
              curr = curr.parent;
            }
            onSelectObject(foundId);
          } else {
            onSelectObject(null);
          }
          return;
        }

        if (workspaceMode === 'edit') {
          const paneCam = resolvePaneAtClientPos(e.clientX, e.clientY);
          raycaster.setFromCamera(_pointer, paneCam);

          if (editSubMode === 'vertex') {
            const hits = raycaster.intersectObjects(
              editHandlesGroup.children,
              false,
            );
            if (hits.length > 0) {
              const idx = hits[0].object.userData.vertexIndex;
              if (typeof idx === 'number') onSelectVertex(idx);
            } else {
              onSelectVertex(null);
            }
          } else if (editSubMode === 'face' && selectedId) {
            const grp = objectMap.get(selectedId);
            if (grp) {
              const hits = raycaster.intersectObjects(grp.children, true);
              const meshHit = hits.find(
                (h) =>
                  (h.object as THREE.Mesh).isMesh && h.faceIndex !== undefined,
              );
              if (meshHit && typeof meshHit.faceIndex === 'number') {
                onSelectFace(meshHit.faceIndex);
              } else {
                onSelectFace(null);
              }
            }
          }
          return;
        }

        if (workspaceMode === 'draft') {
          const pt = getGroundHit(e.clientX, e.clientY);
          if (!pt) return;

          if (draftTool === 'wall' || draftTool === 'window_wall') {
            if (draftPoints.length === 0) {
              draftPoints.push(pt);
            } else {
              const start = draftPoints[0];
              if (start.distanceTo(pt) > 0.15) {
                onCompleteDraftWall(
                  { x: start.x, y: 0, z: start.z },
                  { x: pt.x, y: 0, z: pt.z },
                  draftTool === 'window_wall',
                );
              }
              draftPoints.length = 0;
            }
          } else if (draftTool === 'rect') {
            if (draftPoints.length === 0) {
              draftPoints.push(pt);
            } else {
              const start = draftPoints[0];
              if (
                Math.abs(pt.x - start.x) > 0.15 &&
                Math.abs(pt.z - start.z) > 0.15
              ) {
                onCompleteDraftRect(
                  { x: start.x, y: 0, z: start.z },
                  { x: pt.x, y: 0, z: pt.z },
                );
              }
              draftPoints.length = 0;
            }
          } else if (draftTool === 'circle') {
            if (draftPoints.length === 0) {
              draftPoints.push(pt);
            } else {
              const center = draftPoints[0];
              const radius = Math.hypot(pt.x - center.x, pt.z - center.z);
              if (radius > 0.15) {
                onCompleteDraftCircle(
                  { x: center.x, y: 0, z: center.z },
                  radius,
                );
              }
              draftPoints.length = 0;
            }
          } else if (draftTool === 'arc') {
            draftPoints.push(pt);
            if (draftPoints.length === 3) {
              onCompleteDraftArc(
                { x: draftPoints[0].x, y: 0, z: draftPoints[0].z },
                { x: draftPoints[2].x, y: 0, z: draftPoints[2].z },
                { x: draftPoints[1].x, y: 0, z: draftPoints[1].z },
              );
              draftPoints.length = 0;
            }
          } else if (draftTool === 'polyline') {
            if (
              draftPoints.length >= 3 &&
              draftPoints[0].distanceTo(pt) < 0.35
            ) {
              finishPolyline();
              return;
            }
            draftPoints.push(pt);
          }

          propsRef.current.onDraftHudUpdate({
            cursor: { x: pt.x, y: 0, z: pt.z },
            pointsCount: draftPoints.length,
            segmentLength: null,
            segmentAngleDeg: null,
            osnapActive: Boolean(osnapHit),
          });
          rebuildDraftPreview();
          return;
        }

        if (workspaceMode === 'measure') {
          const pt = getSceneOrGroundHit(e.clientX, e.clientY);
          if (!pt) return;
          if (!measureStart) {
            measureStart = pt;
          } else {
            onAddMeasurement(
              { x: measureStart.x, y: measureStart.y, z: measureStart.z },
              { x: pt.x, y: pt.y, z: pt.z },
            );
            measureStart = null;
          }
          rebuildDraftPreview();
        }
      };

      const onContextMenuEvent = (e: MouseEvent) => {
        e.preventDefault();
        const paneCam = resolvePaneAtClientPos(e.clientX, e.clientY);
        raycaster.setFromCamera(_pointer, paneCam);
        const hits = raycaster.intersectObjects(
          sceneContentGroup.children,
          true,
        );
        const meshHit = hits.find((h) => (h.object as THREE.Mesh).isMesh);
        let foundId: string | null = null;
        if (meshHit) {
          let curr: THREE.Object3D | null = meshHit.object;
          while (curr) {
            if (curr.userData.cadObjectId) {
              foundId = curr.userData.cadObjectId;
              break;
            }
            curr = curr.parent;
          }
        }
        if (foundId) {
          propsRef.current.onSelectObject(foundId);
        }
        propsRef.current.onContextMenu?.(e.clientX, e.clientY, foundId);
      };

      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      renderer.domElement.addEventListener('contextmenu', onContextMenuEvent);

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        const asp = w / Math.max(1, h);

        perspCam.aspect = asp;
        perspCam.updateProjectionMatrix();

        syncOrthoFrustumForAspect(orthoCam, asp);

        [quadTopCam, quadFrontCam, quadRightCam].forEach((qc) => {
          qc.left = (-quadFrustum * asp) / 2;
          qc.right = (quadFrustum * asp) / 2;
          qc.top = quadFrustum / 2;
          qc.bottom = -quadFrustum / 2;
          qc.updateProjectionMatrix();
        });

        syncTransformViewport();
        renderer.setSize(w, h);
        requestRender();
      };

      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
      window.addEventListener('resize', handleResize);

      engineRef.current = {
        renderer,
        scene,
        perspCam,
        orthoCam,
        activeCam,
        quadTopCam,
        quadFrontCam,
        quadRightCam,
        keyLight,
        hemiLight,
        skyDome,
        sunGizmo,
        interiorLightsGroup,
        controls,
        transformControls,
        sceneContentGroup,
        terrainContainer,
        waterMesh: null,
        gridGroup,
        axesGroup,
        draftPreviewGroup,
        measureGroup,
        editHandlesGroup,
        sectionHelperGroup,
        underlay2dGroup,
        sculptRing,
        vertexGizmoAnchor,
        objectMap,
        osnapPoints,
        isSoftwareGl,
        maxAnisotropy,
        requestRender,
        startSimLoopIfNeeded,
        rebuildObjects,
        updateSelectionAndGizmo,
        updateSectionHelper,
        rebuildTerrain,
        rebuildEditHandles,
        rebuildMeasurements,
        rebuild2dUnderlay,
        updateEnvironmentAndSection,
        applyThemeAndPerformance,
        syncTransformViewport,
        animateCameraTo,
        orbitByDelta,
        draftPoints,
        measureStart,
        hoverPoint,
        osnapHit,
        rebuildDraftPreview,
        clearDraft,
        finishPolyline,
      };

      applyThemeAndPerformance();
      syncTransformViewport();
      updateEnvironmentAndSection();
      updateSectionHelper();
      rebuildTerrain();
      rebuildObjects();
      rebuildMeasurements();
      rebuild2dUnderlay();
      startSimLoopIfNeeded();
      syncNavCubeOrientation(true);

      if (!isSoftwareGl) {
        renderer.compile(scene, activeCam);
      }
      requestRender();

      return () => {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        cancelAnimationFrame(simFrameId);
        clearTimeout(simFrameId);
        if (camIdleTimer !== null) window.clearTimeout(camIdleTimer);
        simLoopRunning = false;
        resizeObserver.disconnect();
        window.removeEventListener('resize', handleResize);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener(
          'contextmenu',
          onContextMenuEvent,
        );
        renderer.domElement.removeEventListener(
          'webglcontextlost',
          handleContextLost,
        );
        renderer.domElement.removeEventListener(
          'webglcontextrestored',
          handleContextRestored,
        );

        controls.dispose();
        transformControls.dispose();
        disposeObjectTree(scene);
        materialPool.forEach((m) => m.dispose());
        materialPool.clear();
        envTex.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        engineRef.current = null;
      };
    }, []);

    // Rebuild 3D meshes ONLY when scene objects, layer visibility, shading mode, or section cut changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.rebuildObjects();
    }, [
      props.objects,
      props.layers,
      props.shadingMode,
      props.cadSettings.sectionAxis,
      props.cadSettings.sectionOffset,
    ]);

    // O(1) Selection highlight & TransformGizmo update (zero geometry rebuild)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.updateSelectionAndGizmo();
      eng.rebuildEditHandles();
    }, [
      props.selectedId,
      props.selectedVertexIndex,
      props.selectedFaceIndex,
      props.workspaceMode,
      props.editSubMode,
      props.transformTool,
      props.shadingMode,
      props.objects,
      props.layers,
    ]);

    // Lightweight CAD Tool / Grid / Snap / Ortho sync (zero geometry rebuild)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      eng.transformControls.setSpace(props.cadSettings.transformSpace);

      if (props.cadSettings.snapEnabled) {
        eng.transformControls.setTranslationSnap(props.cadSettings.gridSnap);
        eng.transformControls.setRotationSnap(
          THREE.MathUtils.degToRad(props.cadSettings.angleSnapDeg),
        );
        eng.transformControls.setScaleSnap(0.1);
      } else {
        eng.transformControls.setTranslationSnap(null);
        eng.transformControls.setRotationSnap(null);
        eng.transformControls.setScaleSnap(null);
      }

      eng.gridGroup.visible = props.cadSettings.showGrid;
      eng.axesGroup.visible = props.cadSettings.showAxes;
      if (props.workspaceMode !== 'sculpt') {
        eng.sculptRing.visible = false;
      }

      const wantOrtho = props.cadSettings.orthographic;
      const currentlyOrtho =
        eng.activeCam instanceof THREE.OrthographicCamera;
      if (wantOrtho !== currentlyOrtho) {
        const oldCam = eng.activeCam;
        const newCam = wantOrtho ? eng.orthoCam : eng.perspCam;
        newCam.position.copy(oldCam.position);
        newCam.quaternion.copy(oldCam.quaternion);
        if (newCam instanceof THREE.OrthographicCamera) {
          const container = mountRef.current;
          const w = container?.clientWidth || window.innerWidth;
          const h = container?.clientHeight || window.innerHeight;
          const asp = w / Math.max(1, h);
          const dist = Math.max(2, newCam.position.distanceTo(eng.controls.target));
          const fSize = Math.max(
            4,
            2 *
              dist *
              Math.tan(THREE.MathUtils.degToRad(eng.perspCam.fov * 0.5)),
          );
          newCam.zoom = 1;
          newCam.left = (-fSize * asp) / 2;
          newCam.right = (fSize * asp) / 2;
          newCam.top = fSize / 2;
          newCam.bottom = -fSize / 2;
          newCam.updateProjectionMatrix();
        }
        eng.activeCam = newCam;
        eng.controls.object = newCam;
        eng.transformControls.camera = newCam;
        eng.controls.update();
      }

      eng.syncTransformViewport();
      eng.rebuildDraftPreview();
      eng.requestRender();
    }, [
      props.workspaceMode,
      props.draftTool,
      props.cadSettings,
    ]);

    // Sync Section Plane visual helper ONLY when section cut changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.updateSectionHelper();
    }, [props.cadSettings.sectionAxis, props.cadSettings.sectionOffset]);

    // Sync Terrain when terrainConfig or section cut changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.rebuildTerrain();
      eng.startSimLoopIfNeeded();
    }, [
      props.terrainConfig,
      props.cadSettings.sectionAxis,
      props.cadSettings.sectionOffset,
    ]);

    // Sync Theme & Hardware Performance Profile cleanly (avoids running every solar tick)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.applyThemeAndPerformance();
      eng.requestRender();
    }, [
      props.theme,
      props.cadSettings.performanceMode,
      props.sunConfig.shadowsEnabled,
    ]);

    // Sync Sun & Lighting Rig
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.updateEnvironmentAndSection();
      eng.startSimLoopIfNeeded();
    }, [props.sunConfig, props.theme]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.rebuildMeasurements();
    }, [props.measurements]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.rebuild2dUnderlay();
    }, [
      props.entities2d,
      props.blocks2d,
      props.cadSettings.show2dUnderlay,
      props.layers,
    ]);

    useImperativeHandle(ref, () => ({
      exportOBJ: () => {
        const eng = engineRef.current;
        if (eng) exportSceneToOBJ(eng.sceneContentGroup);
      },
      exportSTL: () => {
        const eng = engineRef.current;
        if (eng) exportSceneToSTL(eng.sceneContentGroup);
      },
      exportGLB: async () => {
        const eng = engineRef.current;
        if (eng) await exportSceneToGLB(eng.sceneContentGroup);
      },
      exportPNG: () => {
        const eng = engineRef.current;
        if (eng) exportPngSnapshot(eng.renderer, eng.scene, eng.activeCam);
      },
      setCameraPreset: (preset: CameraPreset) => {
        const eng = engineRef.current;
        if (!eng) return;
        const target = new THREE.Vector3(0, 3.2, 0);
        if (preset === 'persp') {
          eng.animateCameraTo(new THREE.Vector3(22, 13.5, 24), target);
        } else if (preset === 'top') {
          eng.animateCameraTo(
            new THREE.Vector3(0, 34, 0.01),
            new THREE.Vector3(0, 0, 0),
          );
        } else if (preset === 'bottom') {
          eng.animateCameraTo(
            new THREE.Vector3(0, -28, 0.01),
            new THREE.Vector3(0, 0, 0),
          );
        } else if (preset === 'front') {
          eng.animateCameraTo(new THREE.Vector3(0, 4.8, 28), target);
        } else if (preset === 'back') {
          eng.animateCameraTo(new THREE.Vector3(0, 4.8, -28), target);
        } else if (preset === 'left') {
          eng.animateCameraTo(new THREE.Vector3(-28, 4.8, 0), target);
        } else if (preset === 'right') {
          eng.animateCameraTo(new THREE.Vector3(28, 4.8, 0), target);
        } else if (preset === 'iso') {
          eng.animateCameraTo(new THREE.Vector3(22, 19, 22), target);
        }
      },
      getCameraPose: () => {
        const eng = engineRef.current;
        if (!eng) return null;
        return {
          position: {
            x: Number(eng.activeCam.position.x.toFixed(3)),
            y: Number(eng.activeCam.position.y.toFixed(3)),
            z: Number(eng.activeCam.position.z.toFixed(3)),
          },
          target: {
            x: Number(eng.controls.target.x.toFixed(3)),
            y: Number(eng.controls.target.y.toFixed(3)),
            z: Number(eng.controls.target.z.toFixed(3)),
          },
        };
      },
      setCameraPose: (pose: CameraPose) => {
        const eng = engineRef.current;
        if (!eng) return;
        eng.perspCam.position.set(
          pose.position.x,
          pose.position.y,
          pose.position.z,
        );
        eng.orthoCam.position.copy(eng.perspCam.position);
        eng.controls.target.set(pose.target.x, pose.target.y, pose.target.z);
        eng.controls.update();
        eng.requestRender();
      },
      orbitByDelta: (dx: number, dy: number) => {
        engineRef.current?.orbitByDelta(dx, dy);
      },
      getCameraQuaternion: () => {
        const q = engineRef.current?.activeCam.quaternion;
        return q ? [q.x, q.y, q.z, q.w] : [0, 0, 0, 1];
      },
      focusSelected: (targetId?: string) => {
        const eng = engineRef.current;
        const focusId = targetId ?? propsRef.current.selectedId;
        if (!eng || !focusId) return;
        const grp = eng.objectMap.get(focusId);
        if (!grp) return;
        const box = new THREE.Box3().setFromObject(grp);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const maxDim = Math.max(2, size.length());
        const offset = eng.activeCam.position
          .clone()
          .sub(eng.controls.target)
          .normalize()
          .multiplyScalar(maxDim * 1.6);
        if (offset.y < 1.2) offset.y = maxDim * 0.8;
        eng.animateCameraTo(center.clone().add(offset), center);
      },
      finishDraftPolyline: () => {
        engineRef.current?.finishPolyline();
      },
      cancelDraft: () => {
        engineRef.current?.clearDraft();
      },
    }));

    const activeLayout =
      props.cadSettings.viewportLayout ||
      (props.cadSettings.quadView ? 'quad' : 'single');

    return (
      <div className="relative w-full h-full overflow-hidden bg-[var(--cad-bg)]">
        <div ref={mountRef} className="w-full h-full cad-canvas-container" />

        {/* Dual View Split Divider & Labels */}
        {activeLayout === 'dual' && (
          <div className="pointer-events-none absolute inset-0 z-10">
            <div className="absolute inset-y-0 left-1/2 w-px bg-black/25 dark:bg-white/15" />
            <span
              className={`absolute top-2 ${
                props.hudHidden ? 'left-3' : 'left-3 md:left-14'
              } text-[10px] font-mono text-[var(--cad-text-muted)]`}
            >
              Top Orthographic Plan
            </span>
            <span className="absolute top-2 left-[calc(50%+8px)] text-[10px] font-mono text-[var(--cad-accent)]">
              User 3D Perspective
            </span>
          </div>
        )}

        {/* Quad View Split Dividers & Minimalist Labels */}
        {activeLayout === 'quad' && (
          <div className="pointer-events-none absolute inset-0 z-10">
            <div className="absolute inset-y-0 left-1/2 w-px bg-black/25 dark:bg-white/15" />
            <div className="absolute inset-x-0 top-1/2 h-px bg-black/25 dark:bg-white/15" />
            <span
              className={`absolute top-2 ${
                props.hudHidden ? 'left-3' : 'left-3 md:left-14'
              } text-[10px] font-mono text-[var(--cad-text-muted)]`}
            >
              Top Orthographic
            </span>
            <span className="absolute top-2 left-[calc(50%+8px)] text-[10px] font-mono text-[var(--cad-accent)]">
              User Perspective
            </span>
            <span className="absolute top-[calc(50%+8px)] left-3 text-[10px] font-mono text-[var(--cad-text-muted)]">
              Front Orthographic
            </span>
            <span className="absolute top-[calc(50%+8px)] left-[calc(50%+8px)] text-[10px] font-mono text-[var(--cad-text-muted)]">
              Right Orthographic
            </span>
          </div>
        )}

        {/* Projected 3D CAD & Laser Survey Measurement Callouts (unboxed, zero pills) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
          {projectedMeasures.map((m) => {
            if (!m.visible) return null;
            const fmtLen =
              props.cadSettings.units === 'mm'
                ? `${(m.distance * 1000).toFixed(0)} mm`
                : props.cadSettings.units === 'cm'
                  ? `${(m.distance * 100).toFixed(1)} cm`
                  : `${m.distance.toFixed(2)} m`;
            const horiz = Math.hypot(m.dx, m.dz);
            const hasSlope = Math.abs(m.dy) > 0.02;
            const slopePct = horiz > 0.02 ? (m.dy / horiz) * 100 : 0;
            const gradeDeg = (Math.atan2(m.dy, Math.max(0.001, horiz)) * 180) / Math.PI;
            return (
              <div
                key={m.id}
                style={{
                  transform: `translate(-50%, -50%) translate(${m.x}px, ${m.y}px)`,
                }}
                className="absolute left-0 top-0 px-1.5 py-0.5 rounded bg-[var(--cad-bg)]/95 border border-[var(--cad-accent)]/60 text-[11px] font-mono-tabular text-[var(--cad-text)] whitespace-nowrap"
              >
                <span>{fmtLen}</span>
                {hasSlope && (
                  <span className="ml-1.5 text-[10px] text-[var(--cad-accent)]">
                    ΔY:{m.dy >= 0 ? '+' : ''}
                    {m.dy.toFixed(2)}m · {slopePct.toFixed(1)}% ({gradeDeg.toFixed(1)}°)
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {contextLost && (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[var(--cad-bg)] text-[var(--cad-text)] p-6 text-center">
            <p className="text-sm font-semibold">
              WebGL Graphics Context Paused
            </p>
            <p className="mt-1 text-xs text-[var(--cad-text-muted)] max-w-sm">
              Your browser reclaimed GPU memory. Reload or return to this tab to
              restore the 3D viewport.
            </p>
          </div>
        )}
      </div>
    );
  },
);
