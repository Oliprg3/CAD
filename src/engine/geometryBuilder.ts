import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CadLayer,
  CustomMeshPayload,
  MaterialConfig,
  ObjectKind,
  SceneObjectData,
  ScenePresetId,
  ShadingMode,
} from '../types/cad';
import { getProceduralTexture, MATERIAL_PRESETS } from './proceduralTextures';

let uidCounter = 100;
export function nextId(prefix = 'obj'): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

export const DEFAULT_CAD_LAYERS: CadLayer[] = [
  { id: '0 - Default', name: '0 - Default', color: '#A3A3A3', visible: true, locked: false },
  { id: 'A-WALL', name: 'A-WALL', color: '#E5E5E5', visible: true, locked: false },
  { id: 'A-GLAZ', name: 'A-GLAZ', color: '#C8D0C8', visible: true, locked: false },
  { id: 'A-STRUC', name: 'A-STRUC', color: '#E87D24', visible: true, locked: false },
  { id: 'A-ROOF', name: 'A-ROOF', color: '#B8936A', visible: true, locked: false },
  { id: 'A-INT', name: 'A-INT', color: '#D4B896', visible: true, locked: false },
  { id: 'A-LITE', name: 'A-LITE', color: '#F0C060', visible: true, locked: false },
  { id: 'A-SITE', name: 'A-SITE', color: '#E09F3E', visible: true, locked: false },
  { id: 'A-MEP', name: 'A-MEP', color: '#8F9EA8', visible: true, locked: false },
  { id: 'M-MECH', name: 'M-MECH', color: '#8CA08A', visible: true, locked: false },
];

export function createDefaultMaterial(
  preset: SceneObjectData['material']['preset'] = 'concrete',
): MaterialConfig {
  const meta = MATERIAL_PRESETS[preset];
  return {
    preset,
    color: meta.defaultColor,
    roughness: meta.roughness,
    metalness: meta.metalness,
    opacity: meta.opacity,
  };
}

export function createDefaultModifiers(): SceneObjectData['modifiers'] {
  return {
    mirrorX: false,
    mirrorZ: false,
    arrayCount: 1,
    arrayOffsetX: 2.2,
    arrayOffsetZ: 0,
    flatShading: false,
  };
}

export function buildMaterialFromConfig(
  config: MaterialConfig,
  shadingMode: ShadingMode,
  isSelected: boolean,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  roughnessDelta = 0,
  metalnessDelta = 0,
  clippingPlanes: THREE.Plane[] = [],
  materialPool?: Map<string, THREE.Material>,
  flatShading = false,
  doubleSide = false,
): THREE.Material {
  const isGlass = config.preset === 'glass' || config.opacity < 0.95;
  const roughness = THREE.MathUtils.clamp(
    config.roughness + roughnessDelta,
    0.04,
    0.98,
  );
  const metalness = THREE.MathUtils.clamp(
    config.metalness + metalnessDelta,
    0,
    1,
  );
  const wantDoubleSide = doubleSide || clippingPlanes.length > 0;
  const clipKey = clippingPlanes.length > 0 ? 'clip' : 'noclip';
  const poolKey = `${shadingMode}|${config.preset}|${config.color}|${roughness.toFixed(2)}|${metalness.toFixed(2)}|${config.opacity.toFixed(2)}|${flatShading ? 1 : 0}|${isSelected ? 1 : 0}|${wantDoubleSide ? 1 : 0}|${isSoftwareGl ? 1 : 0}|${clipKey}`;

  if (materialPool && materialPool.has(poolKey)) {
    return materialPool.get(poolKey)!;
  }

  let mat: THREE.Material;

  if (shadingMode === 'wireframe') {
    mat = new THREE.MeshBasicMaterial({
      color: isSelected ? 0xe87d24 : 0x949a9e,
      wireframe: true,
      clippingPlanes,
    });
  } else if (shadingMode === 'technical') {
    mat = new THREE.MeshStandardMaterial({
      color: isSelected ? 0xe87d24 : 0x353535,
      roughness: 0.78,
      metalness: 0.05,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      clippingPlanes,
    });
  } else if (shadingMode === 'solid') {
    mat = new THREE.MeshStandardMaterial({
      color: isSelected ? 0xd9c7ad : 0xb8b2a8,
      roughness: THREE.MathUtils.clamp(0.72 + roughnessDelta, 0.08, 0.98),
      metalness: 0.05,
      flatShading,
      clippingPlanes,
      side: wantDoubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  } else if (isGlass) {
    // Architectural reflective glazing without expensive second-pass transmission render target
    mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.color),
      roughness: Math.min(0.14, roughness),
      metalness: Math.max(0.12, metalness),
      transparent: true,
      opacity: Math.min(0.42, Math.max(0.24, config.opacity)),
      ior: 1.52,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
      clippingPlanes,
      side: wantDoubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  } else {
    const tex = getProceduralTexture(config.preset, maxAnisotropy);
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.color),
      map: tex,
      roughness,
      metalness,
      flatShading,
      emissive: isSelected ? new THREE.Color(0x2d1b04) : new THREE.Color(0x000000),
      emissiveIntensity: isSelected ? 0.48 : 0,
      clippingPlanes,
      side: wantDoubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  }

  if (materialPool) {
    mat.userData.sharedMaterial = true;
    materialPool.set(poolKey, mat);
  }
  return mat;
}

function makeGearShape(
  teeth: number,
  outerR: number,
  innerR: number,
  holeR: number,
): THREE.Shape {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.78;
    const p0 = [Math.cos(a0) * innerR, Math.sin(a0) * innerR];
    const p1 = [Math.cos(a1) * innerR, Math.sin(a1) * innerR];
    const p2 = [Math.cos(a2) * outerR, Math.sin(a2) * outerR];
    const p3 = [Math.cos(a3) * outerR, Math.sin(a3) * outerR];
    const p4 = [Math.cos(a4) * innerR, Math.sin(a4) * innerR];
    if (i === 0) shape.moveTo(p0[0], p0[1]);
    else shape.lineTo(p0[0], p0[1]);
    shape.lineTo(p1[0], p1[1]);
    shape.lineTo(p2[0], p2[1]);
    shape.lineTo(p3[0], p3[1]);
    shape.lineTo(p4[0], p4[1]);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

/**
 * Merges static sub-meshes within a single unit that share the exact same material instance.
 * Reduces WebGL draw calls by 4x–10x on multi-part stairs, trusses, furniture & buildings
 * while preserving exact geometry, UV mapping, and selection picking.
 */
function optimizeUnitByMaterial(
  unit: THREE.Group,
  cadObjectId: string,
) {
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  const keepStandalone: THREE.Object3D[] = [];

  for (const child of unit.children) {
    const mesh = child as THREE.Mesh;
    if (
      !mesh.isMesh ||
      Array.isArray(mesh.material) ||
      mesh.userData.noMerge ||
      mesh.renderOrder > 0
    ) {
      keepStandalone.push(child);
      continue;
    }
    const list = buckets.get(mesh.material) || [];
    list.push(mesh);
    buckets.set(mesh.material, list);
  }

  let hasMergeableBucket = false;
  for (const list of buckets.values()) {
    if (list.length > 1) {
      hasMergeableBucket = true;
      break;
    }
  }
  if (!hasMergeableBucket) return;

  unit.updateMatrixWorld(true);
  const nextChildren: THREE.Object3D[] = [...keepStandalone];

  for (const [mat, meshes] of buckets.entries()) {
    if (meshes.length === 1) {
      nextChildren.push(meshes[0]);
      continue;
    }
    const geos: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      m.updateMatrix();
      g.applyMatrix4(m.matrix);
      g.deleteAttribute('tangent');
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute(
          'uv',
          new THREE.BufferAttribute(new Float32Array(count * 2), 2),
        );
      }
      geos.push(g);
    }
    const merged = BufferGeometryUtils.mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    meshes.forEach((m) => m.geometry.dispose());

    if (merged) {
      merged.computeBoundingSphere();
      const combined = new THREE.Mesh(merged, mat);
      combined.castShadow = meshes[0].castShadow;
      combined.receiveShadow = meshes[0].receiveShadow;
      combined.userData.cadObjectId = cadObjectId;
      nextChildren.push(combined);
    }
  }

  unit.clear();
  nextChildren.forEach((ch) => unit.add(ch));
}

export function buildSingleUnitGroup(
  data: SceneObjectData,
  shadingMode: ShadingMode,
  isSelected: boolean,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  clippingPlanes: THREE.Plane[] = [],
  materialPool?: Map<string, THREE.Material>,
  doubleSide = false,
): THREE.Group {
  const unit = new THREE.Group();
  const p = data.params || {};

  const makeMat = (
    overridePreset?: MaterialConfig['preset'],
    overrideColor?: string,
    roughDelta = 0,
    metalDelta = 0,
  ) => {
    const cfg: MaterialConfig = overridePreset
      ? {
          ...createDefaultMaterial(overridePreset),
          color: overrideColor || createDefaultMaterial(overridePreset).color,
        }
      : data.material;
    return buildMaterialFromConfig(
      cfg,
      shadingMode,
      isSelected,
      maxAnisotropy,
      isSoftwareGl,
      roughDelta,
      metalDelta,
      clippingPlanes,
      materialPool,
      data.modifiers.flatShading,
      doubleSide,
    );
  };

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    options?: { noShadow?: boolean; noMerge?: boolean },
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = !options?.noShadow;
    mesh.receiveShadow = !options?.noShadow;
    mesh.userData.cadObjectId = data.id;
    if (options?.noMerge) mesh.userData.noMerge = true;
    unit.add(mesh);
    return mesh;
  };

  if (data.customMesh) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(data.customMesh.positions, 3),
    );
    if (data.customMesh.uvs && data.customMesh.uvs.length > 0) {
      geo.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(data.customMesh.uvs, 2),
      );
    }
    if (data.customMesh.indices && data.customMesh.indices.length > 0) {
      geo.setIndex(data.customMesh.indices);
    }
    if (data.customMesh.normals && data.customMesh.normals.length > 0) {
      geo.setAttribute(
        'normal',
        new THREE.Float32BufferAttribute(data.customMesh.normals, 3),
      );
    } else {
      geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    addPart(geo, makeMat());
    return unit;
  }

  switch (data.kind) {
    case 'box': {
      const w = p.width ?? 1.6;
      const h = p.height ?? 1.6;
      const d = p.depth ?? 1.6;
      addPart(new THREE.BoxGeometry(w, h, d, 2, 2, 2), makeMat(), [0, h / 2, 0]);
      break;
    }
    case 'cylinder': {
      const r = p.radius ?? 0.75;
      const h = p.height ?? 1.8;
      addPart(
        new THREE.CylinderGeometry(r, r, h, 24, 2),
        makeMat(),
        [0, h / 2, 0],
      );
      break;
    }
    case 'sphere': {
      const r = p.radius ?? 0.9;
      addPart(new THREE.SphereGeometry(r, 28, 20), makeMat(), [0, r, 0]);
      break;
    }
    case 'cone': {
      const r = p.radius ?? 0.85;
      const h = p.height ?? 1.8;
      addPart(new THREE.ConeGeometry(r, h, 24, 2), makeMat(), [0, h / 2, 0]);
      break;
    }
    case 'torus': {
      const r = p.radius ?? 0.85;
      const tube = p.tube ?? 0.28;
      addPart(
        new THREE.TorusGeometry(r, tube, 18, 42),
        makeMat(),
        [0, r + tube, 0],
      );
      break;
    }
    case 'plane': {
      const w = p.width ?? 4;
      const d = p.depth ?? 4;
      addPart(
        new THREE.BoxGeometry(w, 0.08, d, 4, 1, 4),
        makeMat(),
        [0, 0.04, 0],
      );
      break;
    }
    case 'wall': {
      const len = p.width ?? 4.0;
      const h = p.height ?? 2.8;
      const thick = p.depth ?? 0.28;
      const plinthH = 0.14;
      const copingH = 0.08;
      const bodyH = Math.max(0.2, h - plinthH - copingH);
      const bodyMat = makeMat();
      addPart(
        new THREE.BoxGeometry(len + 0.04, plinthH, thick + 0.05),
        makeMat(undefined, undefined, 0.1, -0.02),
        [0, plinthH / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(len, bodyH, thick, 2, 2, 1),
        bodyMat,
        [0, plinthH + bodyH / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(len + 0.05, copingH, thick + 0.06),
        makeMat('steel', '#363C44', -0.25, 0.4),
        [0, plinthH + bodyH + copingH / 2, 0],
      );
      break;
    }
    case 'door_wall': {
      const w = p.width ?? 3.2;
      const h = p.height ?? 2.8;
      const d = p.depth ?? 0.28;
      const doorW = Math.min(1.05, w * 0.45);
      const doorH = Math.min(2.15, h * 0.78);
      const sideW = (w - doorW) / 2;
      const wallMat = makeMat();
      const oakMat = makeMat('oak', '#9A6C44', -0.1);
      const metalMat = makeMat('aluminum', '#CBD2D9', -0.35, 0.85);

      if (sideW > 0.05) {
        addPart(
          new THREE.BoxGeometry(sideW, h, d),
          wallMat,
          [-w / 2 + sideW / 2, h / 2, 0],
        );
        addPart(
          new THREE.BoxGeometry(sideW, h, d),
          wallMat,
          [w / 2 - sideW / 2, h / 2, 0],
        );
      }
      addPart(
        new THREE.BoxGeometry(doorW, h - doorH, d),
        wallMat,
        [0, doorH + (h - doorH) / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(0.06, doorH, d + 0.04),
        oakMat,
        [-doorW / 2 + 0.03, doorH / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(0.06, doorH, d + 0.04),
        oakMat,
        [doorW / 2 - 0.03, doorH / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(doorW, 0.06, d + 0.04),
        oakMat,
        [0, doorH - 0.03, 0],
      );
      addPart(
        new THREE.BoxGeometry(doorW - 0.12, doorH - 0.06, 0.05),
        oakMat,
        [-0.08, (doorH - 0.06) / 2, 0.14],
        [0, -0.22, 0],
      );
      addPart(
        new THREE.BoxGeometry(0.14, 0.03, 0.08),
        metalMat,
        [doorW * 0.3, 1.02, 0.2],
      );
      break;
    }
    case 'column': {
      const r = p.radius ?? 0.24;
      const h = p.height ?? 3.0;
      const baseH = 0.18;
      const capH = 0.16;
      const shaftH = Math.max(0.4, h - baseH - capH);
      const capMat = makeMat('steel', '#32373F', -0.25, 0.5);
      addPart(
        new THREE.BoxGeometry(r * 2.7, baseH, r * 2.7),
        capMat,
        [0, baseH / 2, 0],
      );
      addPart(
        new THREE.CylinderGeometry(r * 1.15, r * 1.25, 0.08, 16),
        makeMat(undefined, undefined, -0.15),
        [0, baseH + 0.04, 0],
      );
      addPart(
        new THREE.CylinderGeometry(r * 0.94, r, shaftH, 20, 1),
        makeMat(),
        [0, baseH + shaftH / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(r * 2.6, capH, r * 2.6),
        capMat,
        [0, baseH + shaftH + capH / 2, 0],
      );
      break;
    }
    case 'staircase': {
      const steps = Math.max(3, Math.round(p.steps ?? 8));
      const width = p.width ?? 1.4;
      const totalH = p.height ?? 2.4;
      const totalD = p.depth ?? 2.8;
      const stepH = totalH / steps;
      const stepD = totalD / steps;
      const treadMat = makeMat();
      const stringerMat = makeMat('steel', '#2D3239', -0.3, 0.65);

      for (let i = 0; i < steps; i++) {
        const y = i * stepH + stepH / 2;
        const z = -totalD / 2 + i * stepD + stepD / 2;
        addPart(
          new THREE.BoxGeometry(width, 0.08, stepD + 0.03),
          treadMat,
          [0, y + stepH / 2 - 0.04, z],
        );
        addPart(
          new THREE.BoxGeometry(width * 0.86, stepH, stepD * 0.28),
          stringerMat,
          [0, y, z - stepD * 0.22],
        );
      }
      const diagLen = Math.hypot(totalH, totalD);
      const angle = Math.atan2(totalH, totalD);
      for (const side of [-1, 1]) {
        addPart(
          new THREE.BoxGeometry(0.06, 0.16, diagLen),
          stringerMat,
          [side * (width / 2 + 0.03), totalH / 2 - 0.06, 0],
          [-angle, 0, 0],
        );
      }
      break;
    }
    case 'spiral_stair': {
      const steps = Math.max(6, Math.round(p.steps ?? 12));
      const radius = p.radius ?? 1.35;
      const totalH = p.height ?? 3.0;
      const stepH = totalH / steps;
      const spineMat = makeMat('steel', '#2D3239', -0.25, 0.75);
      const treadMat = makeMat('oak', '#A67850', 0.1);

      addPart(
        new THREE.CylinderGeometry(0.14, 0.16, totalH + 0.25, 16),
        spineMat,
        [0, (totalH + 0.25) / 2, 0],
      );
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 1.75;
        const y = (i + 1) * stepH;
        const cx = Math.cos(ang) * (radius * 0.55);
        const cz = Math.sin(ang) * (radius * 0.55);
        addPart(
          new THREE.BoxGeometry(radius * 0.9, 0.07, 0.42),
          treadMat,
          [cx, y, cz],
          [0, -ang, 0],
        );
        const px = Math.cos(ang) * (radius * 0.94);
        const pz = Math.sin(ang) * (radius * 0.94);
        addPart(
          new THREE.CylinderGeometry(0.022, 0.022, 0.9, 8),
          spineMat,
          [px, y + 0.45, pz],
        );
      }
      break;
    }
    case 'window_wall': {
      const w = p.width ?? 3.6;
      const h = p.height ?? 2.8;
      const d = p.depth ?? 0.24;
      const frameThick = 0.12;
      const frameMat = makeMat('aluminum', '#48505A', -0.3, 0.75);
      const glassMat = makeMat('glass', '#B8C8CC');
      const sillMat = makeMat('concrete', '#7E848B', 0.25);

      addPart(new THREE.BoxGeometry(w, 0.22, d + 0.06), sillMat, [0, 0.11, 0]);
      addPart(
        new THREE.BoxGeometry(w, 0.24, d + 0.04),
        sillMat,
        [0, h - 0.12, 0],
      );
      addPart(
        new THREE.BoxGeometry(frameThick, h - 0.46, d * 0.8),
        frameMat,
        [-w / 2 + frameThick / 2, h / 2, 0],
      );
      addPart(
        new THREE.BoxGeometry(frameThick, h - 0.46, d * 0.8),
        frameMat,
        [w / 2 - frameThick / 2, h / 2, 0],
      );
      // Intermediate vertical mullions proportional to span
      const mullions = Math.max(1, Math.round(w / 2.2) - 1);
      for (let i = 1; i <= mullions; i++) {
        const mx = -w / 2 + (i * w) / (mullions + 1);
        addPart(
          new THREE.BoxGeometry(0.07, h - 0.46, d * 0.6),
          frameMat,
          [mx, h / 2, 0],
        );
      }
      addPart(
        new THREE.BoxGeometry(w - frameThick * 2, 0.07, d * 0.6),
        frameMat,
        [0, h * 0.68, 0],
      );
      const glassMesh = addPart(
        new THREE.BoxGeometry(w - frameThick * 2, h - 0.48, 0.03),
        glassMat,
        [0, h / 2, 0],
      );
      glassMesh.renderOrder = 2;
      break;
    }
    case 'pavilion_roof': {
      const w = p.width ?? 6.4;
      const d = p.depth ?? 5.2;
      const h = p.height ?? 0.28;
      const fasciaMat = makeMat('steel', '#2A2F37', -0.25, 0.7);
      const soffitMat = makeMat('oak', '#A67850', 0.2);

      addPart(
        new THREE.BoxGeometry(w, h * 0.55, d),
        makeMat(),
        [0, h * 0.72, 0],
      );
      addPart(
        new THREE.BoxGeometry(w - 0.18, h * 0.35, d - 0.18),
        soffitMat,
        [0, h * 0.22, 0],
      );
      addPart(
        new THREE.BoxGeometry(w + 0.06, h * 0.85, 0.06),
        fasciaMat,
        [0, h * 0.5, d / 2],
      );
      addPart(
        new THREE.BoxGeometry(w + 0.06, h * 0.85, 0.06),
        fasciaMat,
        [0, h * 0.5, -d / 2],
      );
      break;
    }
    case 'gable_roof': {
      const w = p.width ?? 5.2;
      const d = p.depth ?? 4.4;
      const h = p.height ?? 1.6;
      const roofMat = makeMat();
      const trimMat = makeMat('oak', '#8E623D', 0.15);
      const halfD = d / 2;
      const slopeLen = Math.hypot(halfD + 0.35, h);
      const angle = Math.atan2(h, halfD);

      addPart(
        new THREE.BoxGeometry(w + 0.4, 0.14, slopeLen),
        roofMat,
        [0, h / 2, halfD / 2 + 0.08],
        [angle, 0, 0],
      );
      addPart(
        new THREE.BoxGeometry(w + 0.4, 0.14, slopeLen),
        roofMat,
        [0, h / 2, -halfD / 2 - 0.08],
        [-angle, 0, 0],
      );
      addPart(
        new THREE.BoxGeometry(w + 0.48, 0.22, 0.18),
        trimMat,
        [0, h + 0.04, 0],
      );
      break;
    }
    case 'archway': {
      const w = p.width ?? 3.2;
      const h = p.height ?? 3.0;
      const d = p.depth ?? 0.45;
      const innerR = w * 0.32;
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0);
      shape.lineTo(-innerR, 0);
      shape.lineTo(-innerR, h - innerR - 0.35);
      shape.absarc(0, h - innerR - 0.35, innerR, Math.PI, 0, true);
      shape.lineTo(innerR, 0);
      shape.lineTo(w / 2, 0);
      shape.lineTo(w / 2, h);
      shape.lineTo(-w / 2, h);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: d,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.025,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -d / 2);
      addPart(geo, makeMat());
      const plinthMat = makeMat('steel', '#32373F', -0.25, 0.45);
      addPart(
        new THREE.BoxGeometry((w - innerR * 2) / 2 + 0.08, 0.16, d + 0.08),
        plinthMat,
        [-(w / 2 + innerR) / 2, 0.08, 0],
      );
      addPart(
        new THREE.BoxGeometry((w - innerR * 2) / 2 + 0.08, 0.16, d + 0.08),
        plinthMat,
        [(w / 2 + innerR) / 2, 0.08, 0],
      );
      break;
    }
    case 'truss': {
      const len = p.width ?? 6.0;
      const h = p.height ?? 0.85;
      const d = p.depth ?? 0.5;
      const bays = 6;
      const bayW = len / bays;
      const chordMat = makeMat();
      const webMat = makeMat('aluminum', '#B4BCC4', -0.2, 0.85);

      addPart(new THREE.BoxGeometry(len, 0.09, d), chordMat, [0, h - 0.045, 0]);
      addPart(new THREE.BoxGeometry(len, 0.09, d), chordMat, [0, 0.045, 0]);
      for (let i = 0; i <= bays; i++) {
        const x = -len / 2 + i * bayW;
        addPart(new THREE.BoxGeometry(0.06, h, d * 0.7), webMat, [x, h / 2, 0]);
        if (i < bays) {
          const diagLen = Math.hypot(bayW, h - 0.08);
          const ang = Math.atan2(h - 0.08, bayW) * (i % 2 === 0 ? 1 : -1);
          addPart(
            new THREE.BoxGeometry(diagLen, 0.055, d * 0.5),
            webMat,
            [x + bayW / 2, h / 2, 0],
            [0, 0, ang],
          );
        }
      }
      break;
    }
    case 'gear': {
      const teeth = Math.max(8, Math.round(p.teeth ?? 16));
      const outerR = p.radius ?? 1.1;
      const innerR = outerR * 0.82;
      const holeR = outerR * 0.24;
      const thickness = p.height ?? 0.28;

      const shape = makeGearShape(teeth, outerR, innerR, holeR);
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      extrudeGeo.rotateX(-Math.PI / 2);
      extrudeGeo.center();
      addPart(extrudeGeo, makeMat(), [0, thickness / 2 + 0.025, 0]);
      addPart(
        new THREE.CylinderGeometry(
          holeR * 1.45,
          holeR * 1.45,
          thickness * 1.35,
          20,
        ),
        makeMat('steel', '#3D444E', 0.15, -0.1),
        [0, thickness * 0.68, 0],
      );
      addPart(
        new THREE.CylinderGeometry(
          holeR * 1.02,
          holeR * 1.02,
          thickness * 1.5,
          18,
        ),
        makeMat('oak', '#C29346', -0.35, 0.85),
        [0, thickness * 0.75, 0],
      );
      break;
    }

    // =========================================================================
    // INTERIOR DESIGN & ARCHITECTURAL LIGHTING LIBRARY
    // =========================================================================
    case 'sofa': {
      const w = p.width ?? 2.8;
      const d = p.depth ?? 1.05;
      const h = p.height ?? 0.78;
      const cushionMat = makeMat();
      const baseMat = makeMat('oak', '#8A5D3B', -0.05);
      const accentMat = makeMat('fabric', '#9A6344', 0.05);

      // Plinth & recessed legs
      addPart(
        new THREE.BoxGeometry(w, 0.1, d),
        baseMat,
        [0, 0.14, 0],
      );
      for (const lx of [-w / 2 + 0.14, w / 2 - 0.14]) {
        for (const lz of [-d / 2 + 0.14, d / 2 - 0.14]) {
          addPart(
            new THREE.CylinderGeometry(0.03, 0.025, 0.09, 8),
            baseMat,
            [lx, 0.045, lz],
          );
        }
      }
      // Three seat cushions
      const cW = (w - 0.34) / 3;
      for (let i = 0; i < 3; i++) {
        const cx = -w / 2 + 0.17 + cW / 2 + i * cW;
        addPart(
          new THREE.BoxGeometry(cW - 0.02, 0.2, d - 0.16),
          cushionMat,
          [cx, 0.29, 0.04],
        );
        // Backrest cushion
        addPart(
          new THREE.BoxGeometry(cW - 0.03, h - 0.36, 0.18),
          cushionMat,
          [cx, 0.38 + (h - 0.36) / 2, -d / 2 + 0.22],
          [-0.12, 0, 0],
        );
      }
      // Frame back & side armrests
      addPart(
        new THREE.BoxGeometry(w, h - 0.22, 0.14),
        cushionMat,
        [0, 0.19 + (h - 0.22) / 2, -d / 2 + 0.07],
      );
      for (const sx of [-1, 1]) {
        addPart(
          new THREE.BoxGeometry(0.16, 0.48, d),
          cushionMat,
          [sx * (w / 2 - 0.08), 0.38, 0],
        );
        // Throw pillow
        addPart(
          new THREE.BoxGeometry(0.36, 0.34, 0.12),
          accentMat,
          [sx * (w / 2 - 0.36), 0.52, -d / 2 + 0.36],
          [-0.2, sx * -0.25, sx * 0.12],
        );
      }
      break;
    }
    case 'dining_table': {
      const w = p.width ?? 2.6;
      const d = p.depth ?? 1.1;
      const h = p.height ?? 0.76;
      const topMat = makeMat();
      const legMat = makeMat('steel', '#2C3036', -0.2, 0.7);
      const chairMat = makeMat('fabric', '#9E9689', 0.1);

      // Tabletop slab
      addPart(new THREE.BoxGeometry(w, 0.07, d), topMat, [0, h - 0.035, 0]);
      // Architectural trestle legs
      for (const sx of [-1, 1]) {
        const lx = sx * (w / 2 - 0.32);
        addPart(new THREE.BoxGeometry(0.08, h - 0.07, 0.08), legMat, [
          lx,
          (h - 0.07) / 2,
          -d / 2 + 0.16,
        ]);
        addPart(new THREE.BoxGeometry(0.08, h - 0.07, 0.08), legMat, [
          lx,
          (h - 0.07) / 2,
          d / 2 - 0.16,
        ]);
        addPart(new THREE.BoxGeometry(0.06, 0.06, d - 0.24), legMat, [
          lx,
          0.18,
          0,
        ]);
      }
      // 6 dining chairs (3 per side)
      for (let i = -1; i <= 1; i++) {
        const cx = i * (w * 0.31);
        for (const side of [-1, 1]) {
          const cz = side * (d / 2 + 0.24);
          // Seat
          addPart(new THREE.BoxGeometry(0.46, 0.06, 0.44), chairMat, [
            cx,
            0.45,
            cz,
          ]);
          // Backrest
          addPart(
            new THREE.BoxGeometry(0.46, 0.42, 0.05),
            chairMat,
            [cx, 0.68, cz + side * 0.2],
            [side * 0.08, 0, 0],
          );
          // 4 slim legs
          for (const lx of [-0.19, 0.19]) {
            for (const lz of [-0.18, 0.18]) {
              addPart(new THREE.BoxGeometry(0.035, 0.44, 0.035), legMat, [
                cx + lx,
                0.22,
                cz + lz,
              ]);
            }
          }
        }
      }
      break;
    }
    case 'kitchen_island': {
      const w = p.width ?? 3.0;
      const d = p.depth ?? 1.15;
      const h = p.height ?? 0.92;
      const counterMat = makeMat('marble', '#EAE6DE', -0.05, 0.02);
      const cabMat = makeMat();
      const steelMat = makeMat('aluminum', '#CFD4D8', -0.25, 0.85);

      // Recessed toe kick
      addPart(new THREE.BoxGeometry(w - 0.16, 0.1, d - 0.18), steelMat, [
        0,
        0.05,
        0,
      ]);
      // Main cabinetry body
      addPart(
        new THREE.BoxGeometry(w - 0.12, h - 0.16, d - 0.22),
        cabMat,
        [0, 0.1 + (h - 0.16) / 2, -0.06],
      );
      // Waterfall marble countertop + side slabs
      addPart(
        new THREE.BoxGeometry(w, 0.06, d),
        counterMat,
        [0, h - 0.03, 0],
      );
      addPart(new THREE.BoxGeometry(0.06, h, d), counterMat, [
        -w / 2 + 0.03,
        h / 2,
        0,
      ]);
      addPart(new THREE.BoxGeometry(0.06, h, d), counterMat, [
        w / 2 - 0.03,
        h / 2,
        0,
      ]);
      // Sink basin & gooseneck faucet
      addPart(new THREE.BoxGeometry(0.68, 0.03, 0.44), steelMat, [
        -0.45,
        h + 0.005,
        -0.08,
      ]);
      addPart(new THREE.CylinderGeometry(0.02, 0.024, 0.3, 10), steelMat, [
        -0.45,
        h + 0.15,
        -0.34,
      ]);
      addPart(new THREE.BoxGeometry(0.03, 0.03, 0.16), steelMat, [
        -0.45,
        h + 0.29,
        -0.27,
      ]);
      // 3 Counter bar stools along front overhang
      for (let i = -1; i <= 1; i++) {
        const sx = i * (w * 0.28);
        const sz = d / 2 + 0.26;
        addPart(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14), cabMat, [
          sx,
          0.66,
          sz,
        ]);
        addPart(new THREE.CylinderGeometry(0.028, 0.035, 0.64, 10), steelMat, [
          sx,
          0.32,
          sz,
        ]);
        addPart(new THREE.CylinderGeometry(0.17, 0.19, 0.03, 14), steelMat, [
          sx,
          0.015,
          sz,
        ]);
      }
      break;
    }
    case 'bed': {
      const w = p.width ?? 2.1;
      const d = p.depth ?? 2.3;
      const h = p.height ?? 1.05;
      const frameMat = makeMat('oak', '#7D5436', 0.05);
      const linenMat = makeMat();
      const duvetMat = makeMat('fabric', '#8D857B', 0.05);

      // Platform base
      addPart(new THREE.BoxGeometry(w, 0.24, d), frameMat, [0, 0.14, 0]);
      // Headboard
      addPart(new THREE.BoxGeometry(w + 0.8, h, 0.14), frameMat, [
        0,
        h / 2 + 0.12,
        -d / 2 + 0.07,
      ]);
      // Mattress
      addPart(new THREE.BoxGeometry(w - 0.12, 0.26, d - 0.22), linenMat, [
        0,
        0.39,
        0.05,
      ]);
      // Folded throw duvet
      addPart(
        new THREE.BoxGeometry(w - 0.08, 0.1, d * 0.56),
        duvetMat,
        [0, 0.52, d * 0.18],
      );
      // 2 Pillows
      for (const px of [-w * 0.24, w * 0.24]) {
        addPart(
          new THREE.BoxGeometry(0.68, 0.12, 0.42),
          linenMat,
          [px, 0.56, -d / 2 + 0.42],
          [0.18, 0, 0],
        );
      }
      // Twin floating nightstands
      for (const sx of [-1, 1]) {
        addPart(new THREE.BoxGeometry(0.46, 0.22, 0.42), frameMat, [
          sx * (w / 2 + 0.34),
          0.34,
          -d / 2 + 0.24,
        ]);
      }
      break;
    }
    case 'bookshelf': {
      const w = p.width ?? 2.4;
      const h = p.height ?? 2.4;
      const d = p.depth ?? 0.42;
      const frameMat = makeMat('steel', '#2C3036', -0.2, 0.7);
      const shelfMat = makeMat();
      const bookMatA = makeMat('fabric', '#9A6344', 0.1);
      const bookMatB = makeMat('plaster', '#CBC5BA', 0.1);

      // 3 Vertical steel uprights (front & back = 6 posts)
      for (const ux of [-w / 2 + 0.03, 0, w / 2 - 0.03]) {
        for (const uz of [-d / 2 + 0.03, d / 2 - 0.03]) {
          addPart(new THREE.BoxGeometry(0.04, h, 0.04), frameMat, [
            ux,
            h / 2,
            uz,
          ]);
        }
      }
      // 5 Shelves + staggered book rows
      const tiers = 5;
      for (let t = 0; t < tiers; t++) {
        const sy = 0.12 + (t * (h - 0.24)) / (tiers - 1);
        addPart(new THREE.BoxGeometry(w - 0.02, 0.04, d - 0.02), shelfMat, [
          0,
          sy,
          0,
        ]);
        if (t > 0 && t < tiers - 1) {
          for (let b = 0; b < 5; b++) {
            const bx = -w * 0.36 + b * 0.18 + (t % 2) * 0.35;
            const bh = 0.22 + ((b + t) % 3) * 0.04;
            addPart(
              new THREE.BoxGeometry(0.05, bh, d * 0.62),
              b % 2 === 0 ? bookMatA : bookMatB,
              [bx, sy + 0.02 + bh / 2, 0],
            );
          }
        }
      }
      break;
    }
    case 'pendant_light': {
      const span = p.width ?? 1.4;
      const drop = p.height ?? 0.95;
      const metalMat = makeMat('aluminum', '#D6B676', -0.2, 0.88);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: new THREE.Color(0xffca7a),
        emissiveIntensity: 1.6,
        roughness: 0.25,
        clippingPlanes,
      });

      // Ceiling canopy
      addPart(new THREE.CylinderGeometry(0.18, 0.2, 0.06, 14), metalMat, [
        0,
        drop - 0.03,
        0,
      ]);
      // Suspension stem & horizontal luminaire bar
      addPart(
        new THREE.CylinderGeometry(0.018, 0.018, drop - 0.2, 8),
        metalMat,
        [0, drop * 0.55, 0],
      );
      addPart(new THREE.BoxGeometry(span, 0.05, 0.05), metalMat, [
        0,
        0.22,
        0,
      ]);
      // 3 Glowing pendant shades & frosted bulbs
      for (let i = -1; i <= 1; i++) {
        const px = i * (span * 0.38);
        addPart(
          new THREE.CylinderGeometry(0.06, 0.16, 0.14, 14),
          metalMat,
          [px, 0.14, 0],
        );
        const bulb = addPart(
          new THREE.SphereGeometry(0.075, 12, 10),
          bulbMat,
          [px, 0.06, 0],
          [0, 0, 0],
          { noShadow: true, noMerge: true },
        );
        if (i === 0) {
          bulb.userData.practicalLightAnchor = true;
          bulb.userData.practicalRange = 14;
        }
      }
      break;
    }
    case 'floor_lamp': {
      const h = p.height ?? 1.75;
      const baseMat = makeMat('marble', '#DEDAD0', 0.0);
      const brassMat = makeMat('aluminum', '#C9A968', -0.15, 0.88);
      const shadeMat = makeMat('fabric', '#ECE7DC', -0.1);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: new THREE.Color(0xffc974),
        emissiveIntensity: 1.5,
        roughness: 0.3,
        clippingPlanes,
      });

      addPart(new THREE.CylinderGeometry(0.2, 0.22, 0.07, 16), baseMat, [
        0,
        0.035,
        0,
      ]);
      addPart(
        new THREE.CylinderGeometry(0.02, 0.025, h - 0.35, 10),
        brassMat,
        [0, (h - 0.35) / 2 + 0.07, 0],
      );
      addPart(
        new THREE.CylinderGeometry(0.18, 0.24, 0.32, 18, 1, true),
        shadeMat,
        [0, h - 0.16, 0],
        [0, 0, 0],
        { noMerge: true },
      );
      const bulb = addPart(
        new THREE.SphereGeometry(0.07, 10, 8),
        bulbMat,
        [0, h - 0.18, 0],
        [0, 0, 0],
        { noShadow: true, noMerge: true },
      );
      bulb.userData.practicalLightAnchor = true;
      bulb.userData.practicalRange = 10;
      break;
    }
    case 'rug': {
      const w = p.width ?? 4.2;
      const d = p.depth ?? 3.0;
      const rugMat = makeMat();
      const borderMat = makeMat('fabric', '#6E665C', 0.02);
      addPart(new THREE.BoxGeometry(w, 0.024, d), borderMat, [0, 0.012, 0]);
      addPart(new THREE.BoxGeometry(w - 0.24, 0.028, d - 0.24), rugMat, [
        0,
        0.014,
        0,
      ]);
      break;
    }
    case 'indoor_plant': {
      const h = p.height ?? 1.85;
      const potMat = makeMat('concrete', '#7A7872', 0.05);
      const barkMat = makeMat('oak', '#5E4634', 0.15);
      const leafMat = makeMat('fabric', '#4F6444', -0.08);

      // Architectural planter cylinder + rim
      addPart(new THREE.CylinderGeometry(0.28, 0.22, 0.48, 16), potMat, [
        0,
        0.24,
        0,
      ]);
      // Trunk + 2 branches
      addPart(
        new THREE.CylinderGeometry(0.035, 0.05, h * 0.55, 8),
        barkMat,
        [0, 0.45 + h * 0.25, 0],
      );
      addPart(
        new THREE.CylinderGeometry(0.022, 0.03, h * 0.35, 7),
        barkMat,
        [0.12, h * 0.68, 0.06],
        [0.2, 0, -0.45],
      );
      addPart(
        new THREE.CylinderGeometry(0.022, 0.03, h * 0.32, 7),
        barkMat,
        [-0.12, h * 0.64, -0.06],
        [-0.2, 0, 0.42],
      );
      // Organic clustered canopy spheres (icosahedrons for crisp faceted foliage)
      const clusters: Array<[number, number, number, number]> = [
        [0, h * 0.85, 0, 0.34],
        [0.22, h * 0.78, 0.12, 0.25],
        [-0.22, h * 0.74, -0.1, 0.26],
        [0.06, h * 0.96, -0.12, 0.22],
      ];
      for (const [cx, cy, cz, cr] of clusters) {
        addPart(
          new THREE.IcosahedronGeometry(cr, 1),
          leafMat,
          [cx, cy, cz],
        );
      }
      break;
    }
    case 'total_station': {
      const h = p.height ?? 1.65;
      const tripodH = Math.max(0.9, h - 0.34);
      const legMat = makeMat('aluminum', '#D89B2B', -0.05, 0.72);
      const darkMetal = makeMat('steel', '#26282A', -0.1, 0.85);
      const bodyMat = makeMat(undefined, data.material.color || '#E07A22');
      const lensMat = makeMat('glass', '#A8C4BC', -0.05, 0.2);

      // 3 telescoping tripod legs + feet spikes
      const spreadR = 0.44;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const bx = Math.cos(a) * spreadR;
        const bz = Math.sin(a) * spreadR;
        const tx = Math.cos(a) * 0.09;
        const tz = Math.sin(a) * 0.09;
        const start = new THREE.Vector3(bx, 0.04, bz);
        const end = new THREE.Vector3(tx, tripodH, tz);
        const dir = new THREE.Vector3().subVectors(end, start);
        const len = dir.length();
        const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          dir.clone().normalize(),
        );
        const eul = new THREE.Euler().setFromQuaternion(q);

        addPart(
          new THREE.CylinderGeometry(0.02, 0.015, len, 8),
          legMat,
          [mid.x, mid.y, mid.z],
          [eul.x, eul.y, eul.z],
        );
        addPart(
          new THREE.ConeGeometry(0.022, 0.08, 8),
          darkMetal,
          [bx, 0.04, bz],
          [Math.PI, 0, 0],
        );
      }

      // Tripod head plate & leveling tribrach
      addPart(new THREE.CylinderGeometry(0.13, 0.14, 0.04, 14), darkMetal, [
        0,
        tripodH,
        0,
      ]);
      addPart(new THREE.CylinderGeometry(0.09, 0.1, 0.06, 12), darkMetal, [
        0,
        tripodH + 0.05,
        0,
      ]);
      // U-shaped Alidade Yoke
      addPart(new THREE.BoxGeometry(0.18, 0.04, 0.12), bodyMat, [
        0,
        tripodH + 0.1,
        0,
      ]);
      addPart(new THREE.BoxGeometry(0.04, 0.17, 0.11), bodyMat, [
        -0.075,
        tripodH + 0.19,
        0,
      ]);
      addPart(new THREE.BoxGeometry(0.04, 0.17, 0.11), bodyMat, [
        0.075,
        tripodH + 0.19,
        0,
      ]);
      // Top carry handle
      addPart(new THREE.BoxGeometry(0.19, 0.025, 0.04), darkMetal, [
        0,
        tripodH + 0.29,
        0,
      ]);
      // EDM Optical Telescope Barrel
      addPart(
        new THREE.CylinderGeometry(0.046, 0.042, 0.2, 14),
        darkMetal,
        [0, tripodH + 0.2, 0],
        [Math.PI / 2, 0, 0],
      );
      addPart(
        new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14),
        lensMat,
        [0, tripodH + 0.2, 0.105],
        [Math.PI / 2, 0, 0],
      );
      // Side LCD Keypad face
      addPart(new THREE.BoxGeometry(0.015, 0.09, 0.08), darkMetal, [
        0.1,
        tripodH + 0.17,
        0,
      ]);
      break;
    }
    case 'laser_level': {
      const h = p.height ?? 1.55;
      const tripodH = Math.max(0.75, h - 0.26);
      const legMat = makeMat('aluminum', '#A8AEB2', -0.1, 0.78);
      const bodyMat = makeMat(undefined, data.material.color || '#E87D24');
      const darkMat = makeMat('steel', '#1E2022', 0, 0.8);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xff6a1a,
        transparent: true,
        opacity: 0.75,
        clippingPlanes,
      });

      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.35;
        const bx = Math.cos(a) * 0.38;
        const bz = Math.sin(a) * 0.38;
        const start = new THREE.Vector3(bx, 0, bz);
        const end = new THREE.Vector3(Math.cos(a) * 0.07, tripodH, Math.sin(a) * 0.07);
        const dir = new THREE.Vector3().subVectors(end, start);
        const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          dir.clone().normalize(),
        );
        const eul = new THREE.Euler().setFromQuaternion(q);
        addPart(
          new THREE.CylinderGeometry(0.016, 0.012, dir.length(), 8),
          legMat,
          [mid.x, mid.y, mid.z],
          [eul.x, eul.y, eul.z],
        );
      }
      // Rotary laser chassis & protective cage
      addPart(new THREE.CylinderGeometry(0.095, 0.105, 0.04, 14), darkMat, [
        0,
        tripodH,
        0,
      ]);
      addPart(new THREE.BoxGeometry(0.14, 0.16, 0.14), bodyMat, [
        0,
        tripodH + 0.1,
        0,
      ]);
      addPart(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), darkMat, [
        0,
        tripodH + 0.21,
        0,
      ]);
      // Glowing rotary laser plane guides (X & Z crosshairs, 6m radius)
      addPart(
        new THREE.CylinderGeometry(0.006, 0.006, 12.0, 6),
        beamMat,
        [0, tripodH + 0.21, 0],
        [0, 0, Math.PI / 2],
        { noShadow: true, noMerge: true },
      );
      addPart(
        new THREE.CylinderGeometry(0.006, 0.006, 12.0, 6),
        beamMat,
        [0, tripodH + 0.21, 0],
        [Math.PI / 2, 0, 0],
        { noShadow: true, noMerge: true },
      );
      break;
    }
    case 'tower_crane': {
      const jibLen = Math.max(8, p.width ?? 16.0);
      const mastH = Math.max(8, p.height ?? 18.0);
      const craneMat = makeMat(undefined, data.material.color || '#D99B26');
      const steelDark = makeMat('steel', '#32363A', -0.05, 0.85);
      const concreteMat = makeMat('concrete', '#787A7C', 0.08);
      const glassMat = makeMat('glass', '#A8C2BE', -0.05, 0.2);

      // Ballast concrete foundation pad
      addPart(new THREE.BoxGeometry(3.2, 0.65, 3.2), concreteMat, [0, 0.325, 0]);

      // 4 Vertical mast corner chords + cross-ties
      const mHalf = 0.52;
      const corners: Array<[number, number]> = [
        [-mHalf, -mHalf],
        [mHalf, -mHalf],
        [mHalf, mHalf],
        [-mHalf, mHalf],
      ];
      for (const [cx, cz] of corners) {
        addPart(new THREE.BoxGeometry(0.11, mastH, 0.11), craneMat, [
          cx,
          mastH * 0.5,
          cz,
        ]);
      }
      const bays = Math.max(5, Math.round(mastH / 2.2));
      for (let i = 1; i <= bays; i++) {
        const y = (i / bays) * (mastH - 0.6);
        addPart(new THREE.BoxGeometry(1.1, 0.07, 1.1), craneMat, [0, y, 0]);
      }

      // Slewing turntable & Operator Cab
      addPart(new THREE.CylinderGeometry(0.75, 0.75, 0.35, 16), steelDark, [
        0,
        mastH + 0.18,
        0,
      ]);
      addPart(new THREE.BoxGeometry(1.15, 1.45, 1.1), craneMat, [
        0.85,
        mastH + 0.9,
        0.75,
      ]);
      addPart(new THREE.BoxGeometry(0.85, 0.95, 0.08), glassMat, [
        1.25,
        mastH + 1.0,
        0.75,
      ]);

      // Cathead apex + tie-back cables
      addPart(
        new THREE.ConeGeometry(0.65, 2.6, 4),
        craneMat,
        [0, mastH + 1.65, 0],
        [0, Math.PI / 4, 0],
      );

      // Counter-jib + Concrete counterweight blocks
      const counterLen = jibLen * 0.34;
      addPart(new THREE.BoxGeometry(counterLen, 0.45, 0.95), craneMat, [
        -counterLen * 0.5,
        mastH + 0.55,
        0,
      ]);
      addPart(new THREE.BoxGeometry(1.5, 1.25, 1.35), concreteMat, [
        -counterLen + 0.85,
        mastH + 0.85,
        0,
      ]);

      // Main cantilevered boom jib
      const boomLen = jibLen * 0.66;
      addPart(new THREE.BoxGeometry(boomLen, 0.62, 0.9), craneMat, [
        boomLen * 0.5,
        mastH + 0.65,
        0,
      ]);
      // Jib tie rods
      const apexTop = new THREE.Vector3(0, mastH + 2.85, 0);
      for (const tx of [boomLen * 0.72, -counterLen * 0.78]) {
        const end = new THREE.Vector3(tx, mastH + 0.85, 0);
        const dir = new THREE.Vector3().subVectors(end, apexTop);
        const mid = new THREE.Vector3().addVectors(apexTop, end).multiplyScalar(0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          dir.clone().normalize(),
        );
        const eul = new THREE.Euler().setFromQuaternion(q);
        addPart(
          new THREE.CylinderGeometry(0.025, 0.025, dir.length(), 6),
          steelDark,
          [mid.x, mid.y, mid.z],
          [eul.x, eul.y, eul.z],
        );
      }

      // Trolley carriage, hoist cable & crane hook block
      const trolleyX = boomLen * 0.65;
      const hookDrop = mastH * 0.42;
      addPart(new THREE.BoxGeometry(0.7, 0.25, 1.05), steelDark, [
        trolleyX,
        mastH + 0.25,
        0,
      ]);
      addPart(
        new THREE.CylinderGeometry(0.025, 0.025, hookDrop, 6),
        steelDark,
        [trolleyX, mastH + 0.25 - hookDrop * 0.5, 0],
      );
      addPart(new THREE.BoxGeometry(0.45, 0.5, 0.32), craneMat, [
        trolleyX,
        mastH + 0.25 - hookDrop,
        0,
      ]);
      break;
    }
    case 'scaffolding': {
      const w = Math.max(1.4, p.width ?? 3.0);
      const h = Math.max(1.8, p.height ?? 4.2);
      const d = Math.max(0.8, p.depth ?? 1.4);
      const tiers = Math.max(1, Math.min(6, Math.round(p.steps ?? 2)));
      const steelMat = makeMat(undefined, data.material.color || '#8D9399');
      const deckMat = makeMat('oak', '#B89768', 0.15);
      const railMat = makeMat('steel', '#E87D24', 0, 0.5);

      const hw = w * 0.5;
      const hd = d * 0.5;
      // 4 vertical standards + base plates
      for (const sx of [-hw, hw]) {
        for (const sz of [-hd, hd]) {
          addPart(new THREE.CylinderGeometry(0.032, 0.032, h, 8), steelMat, [
            sx,
            h * 0.5,
            sz,
          ]);
          addPart(new THREE.BoxGeometry(0.18, 0.03, 0.18), steelMat, [
            sx,
            0.015,
            sz,
          ]);
        }
      }

      const tierH = (h - 0.3) / tiers;
      for (let t = 1; t <= tiers; t++) {
        const y = t * tierH;
        // Ledgers & transoms
        addPart(new THREE.BoxGeometry(w, 0.045, 0.045), steelMat, [0, y, -hd]);
        addPart(new THREE.BoxGeometry(w, 0.045, 0.045), steelMat, [0, y, hd]);
        addPart(new THREE.BoxGeometry(0.045, 0.045, d), steelMat, [-hw, y, 0]);
        addPart(new THREE.BoxGeometry(0.045, 0.045, d), steelMat, [hw, y, 0]);

        // Timber/steel work deck planks + toeboard + safety guardrail
        addPart(new THREE.BoxGeometry(w - 0.08, 0.055, d - 0.12), deckMat, [
          0,
          y + 0.04,
          0,
        ]);
        addPart(new THREE.BoxGeometry(w, 0.04, 0.04), railMat, [
          0,
          y + 0.95,
          hd,
        ]);
        addPart(new THREE.BoxGeometry(w, 0.15, 0.03), railMat, [
          0,
          y + 0.12,
          hd,
        ]);

        // Diagonal cross-brace on back face
        const diagLen = Math.hypot(w, tierH);
        const diagAng = Math.atan2(tierH, w);
        addPart(
          new THREE.BoxGeometry(diagLen, 0.035, 0.035),
          steelMat,
          [0, y - tierH * 0.5, -hd],
          [0, 0, diagAng],
        );
      }
      break;
    }
    case 'rebar_footing': {
      const w = Math.max(0.8, p.width ?? 2.2);
      const h = Math.max(0.35, p.height ?? 0.65);
      const d = Math.max(0.8, p.depth ?? 2.2);
      const concreteMat = makeMat(undefined, data.material.color || '#8D8F91');
      const rebarMat = makeMat('steel', '#5C4338', 0.1, 0.85);

      // Stepped reinforced concrete pad footing
      addPart(new THREE.BoxGeometry(w, h * 0.65, d), concreteMat, [
        0,
        h * 0.325,
        0,
      ]);
      addPart(
        new THREE.BoxGeometry(w * 0.48, h * 0.55, d * 0.48),
        concreteMat,
        [0, h * 0.65 + h * 0.275, 0],
      );

      // Exposed top steel rebar grid mat
      const matY = h * 0.66;
      const bars = 5;
      for (let i = 0; i < bars; i++) {
        const t = -0.38 + (i / (bars - 1)) * 0.76;
        addPart(
          new THREE.CylinderGeometry(0.016, 0.016, w * 0.92, 6),
          rebarMat,
          [0, matY, t * d],
          [0, 0, Math.PI / 2],
        );
        addPart(
          new THREE.CylinderGeometry(0.016, 0.016, d * 0.92, 6),
          rebarMat,
          [t * w, matY + 0.032, 0],
          [Math.PI / 2, 0, 0],
        );
      }

      // Vertical column starter dowels + horizontal stirrups
      const dowelH = h + 0.85;
      const cOffX = w * 0.15;
      const cOffZ = d * 0.15;
      for (const sx of [-cOffX, cOffX]) {
        for (const sz of [-cOffZ, cOffZ]) {
          addPart(
            new THREE.CylinderGeometry(0.018, 0.018, dowelH, 6),
            rebarMat,
            [sx, dowelH * 0.5 + 0.12, sz],
          );
        }
      }
      for (let s = 0; s < 3; s++) {
        const sy = h + 0.25 + s * 0.26;
        addPart(new THREE.BoxGeometry(cOffX * 2 + 0.05, 0.02, 0.02), rebarMat, [
          0,
          sy,
          cOffZ,
        ]);
        addPart(new THREE.BoxGeometry(cOffX * 2 + 0.05, 0.02, 0.02), rebarMat, [
          0,
          sy,
          -cOffZ,
        ]);
      }
      break;
    }
    case 'steel_ibeam': {
      const span = Math.max(0.8, p.width ?? 5.0);
      const secH = Math.max(0.18, p.height ?? 0.38);
      const flangeW = Math.max(0.12, p.depth ?? 0.24);
      const tf = Math.max(0.022, secH * 0.09);
      const tw = Math.max(0.018, flangeW * 0.08);
      const steelMat = makeMat(undefined, data.material.color || '#636B73');
      const plateMat = makeMat('steel', '#3D4247', -0.05, 0.9);

      // Bottom & top flanges + central web
      addPart(new THREE.BoxGeometry(span, tf, flangeW), steelMat, [
        0,
        tf * 0.5,
        0,
      ]);
      addPart(new THREE.BoxGeometry(span, tf, flangeW), steelMat, [
        0,
        secH - tf * 0.5,
        0,
      ]);
      addPart(new THREE.BoxGeometry(span, secH - tf * 2, tw), steelMat, [
        0,
        secH * 0.5,
        0,
      ]);
      // End connection plates with bolt heads
      for (const sx of [-span * 0.5 + 0.015, span * 0.5 - 0.015]) {
        addPart(
          new THREE.BoxGeometry(0.03, secH + 0.04, flangeW + 0.04),
          plateMat,
          [sx, secH * 0.5, 0],
        );
      }
      break;
    }
    case 'mep_duct': {
      const len = Math.max(1.0, p.width ?? 4.8);
      const ductH = Math.max(0.2, p.height ?? 0.42);
      const ductD = Math.max(0.2, p.depth ?? 0.55);
      const galvMat = makeMat(undefined, data.material.color || '#A6B0B7');
      const collarMat = makeMat('steel', '#69727A', 0, 0.85);

      addPart(new THREE.BoxGeometry(len, ductH, ductD), galvMat, [
        0,
        ductH * 0.5,
        0,
      ]);
      // Flanged sheet-metal joint collars + ceiling hanger rods
      const joints = Math.max(2, Math.round(len / 1.5));
      for (let i = 0; i <= joints; i++) {
        const jx = -len * 0.5 + (i / joints) * len;
        addPart(
          new THREE.BoxGeometry(0.05, ductH + 0.07, ductD + 0.07),
          collarMat,
          [jx, ductH * 0.5, 0],
        );
        if (i > 0 && i < joints) {
          for (const sz of [-ductD * 0.48, ductD * 0.48]) {
            addPart(
              new THREE.CylinderGeometry(0.01, 0.01, 0.85, 6),
              collarMat,
              [jx, ductH + 0.42, sz],
            );
          }
        }
      }
      break;
    }
    case 'railing': {
      const w = Math.max(0.8, p.width ?? 3.6);
      const h = Math.max(0.75, p.height ?? 1.05);
      const d = Math.max(0.05, p.depth ?? 0.08);
      const metalMat = makeMat(undefined, data.material.color || '#7B8288');
      const glassMat = makeMat('glass', '#B8CEC9', -0.05, 0.15);

      // Top handrail & base shoe
      addPart(new THREE.BoxGeometry(w, 0.045, d * 0.9), metalMat, [
        0,
        h - 0.025,
        0,
      ]);
      addPart(new THREE.BoxGeometry(w, 0.05, d), metalMat, [0, 0.025, 0]);
      // Structural stanchion posts
      const posts = Math.max(2, Math.round(w / 1.2) + 1);
      for (let i = 0; i < posts; i++) {
        const px = -w * 0.5 + (i / (posts - 1)) * w;
        addPart(new THREE.BoxGeometry(0.045, h - 0.04, d * 0.8), metalMat, [
          px,
          (h - 0.04) * 0.5,
          0,
        ]);
      }
      // Tempered glass balustrade infill
      addPart(new THREE.BoxGeometry(w - 0.08, h - 0.14, 0.02), glassMat, [
        0,
        h * 0.5,
        0,
      ]);
      break;
    }
    case 'studio_light': {
      const h = p.height ?? 1.85;
      const darkMat = makeMat(undefined, data.material.color || '#2C3034');
      const brassMat = makeMat('aluminum', '#C7A96D', -0.1, 0.85);
      const emitterMat = new THREE.MeshStandardMaterial({
        color: 0xfff5dc,
        emissive: new THREE.Color(0xffd28a),
        emissiveIntensity: 1.8,
        roughness: 0.2,
        clippingPlanes,
      });

      // Heavy tripod base + telescoping pole
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        addPart(
          new THREE.BoxGeometry(0.04, 0.04, 0.42),
          darkMat,
          [Math.cos(a) * 0.18, 0.03, Math.sin(a) * 0.18],
          [0, -a + Math.PI / 2, 0],
        );
      }
      addPart(new THREE.CylinderGeometry(0.026, 0.032, h - 0.25, 10), darkMat, [
        0,
        (h - 0.25) * 0.5,
        0,
      ]);
      // Lamp yoke & barn-door housing
      addPart(new THREE.BoxGeometry(0.42, 0.04, 0.06), brassMat, [
        0,
        h - 0.25,
        0,
      ]);
      addPart(
        new THREE.BoxGeometry(0.38, 0.26, 0.2),
        darkMat,
        [0, h - 0.08, 0],
        [0.32, 0, 0],
      );
      const led = addPart(
        new THREE.BoxGeometry(0.32, 0.2, 0.02),
        emitterMat,
        [0, h - 0.11, 0.1],
        [0.32, 0, 0],
        { noShadow: true, noMerge: true },
      );
      led.userData.practicalLightAnchor = true;
      led.userData.practicalRange = 18;
      break;
    }
    case 'road_segment': {
      const w = p.width ?? 14.0;
      const d = p.depth ?? 6.2;
      const hasCrosswalk = (p.steps ?? 0) >= 1 && w >= 6.0;
      const curbW = 0.22;
      const walkW = 1.15;
      const laneW = Math.max(2.6, d - (curbW + walkW) * 2);
      const asphaltMat = makeMat('concrete', data.material.color || '#2A2E33', 0.18, 0.02);
      const walkMat = makeMat('concrete', '#ABA8A0', 0.14, 0.0);
      const curbMat = makeMat('concrete', '#96938B', 0.12, 0.0);
      const stripeMat = makeMat('plaster', '#ECEBE4', 0.15, 0.0);

      // Asphalt carriageway embedded cleanly into terrain pad (-0.025 .. +0.060)
      addPart(new THREE.BoxGeometry(w, 0.085, laneW), asphaltMat, [0, 0.0175, 0]);

      // Raised Curbs (-0.025 .. +0.115) & Sidewalks (-0.025 .. +0.095)
      const sideOffset = laneW * 0.5 + curbW * 0.5;
      const walkOffset = laneW * 0.5 + curbW + walkW * 0.5;
      for (const s of [-1, 1]) {
        addPart(new THREE.BoxGeometry(w, 0.14, curbW), curbMat, [0, 0.045, s * sideOffset]);
        addPart(new THREE.BoxGeometry(w, 0.12, walkW), walkMat, [0, 0.035, s * walkOffset]);
        // Edge lane boundary lines strictly clear of asphalt (+0.061 .. +0.067)
        addPart(
          new THREE.BoxGeometry(Math.max(0.5, w - 0.12), 0.006, 0.085),
          stripeMat,
          [0, 0.064, s * (laneW * 0.5 - 0.22)],
          [0, 0, 0],
          { noShadow: true },
        );
      }

      // Optional mid-block pedestrian zebra crosswalk (steps >= 1)
      if (hasCrosswalk) {
        const zebraCount = 6;
        const spanZ = Math.max(1.8, laneW - 0.62);
        for (let i = 0; i < zebraCount; i++) {
          const z = -spanZ * 0.5 + (spanZ * i) / Math.max(1, zebraCount - 1);
          addPart(
            new THREE.BoxGeometry(2.2, 0.006, 0.26),
            stripeMat,
            [0, 0.064, z],
            [0, 0, 0],
            { noShadow: true },
          );
        }
        // Approach stop bars on right-hand lanes
        addPart(
          new THREE.BoxGeometry(0.16, 0.006, laneW * 0.42),
          stripeMat,
          [-2.05, 0.064, laneW * 0.24],
          [0, 0, 0],
          { noShadow: true },
        );
        addPart(
          new THREE.BoxGeometry(0.16, 0.006, laneW * 0.42),
          stripeMat,
          [2.05, 0.064, -laneW * 0.24],
          [0, 0, 0],
          { noShadow: true },
        );
      }

      // Dashed center road divider lines (skipping crosswalk zone cleanly)
      const dashCount = Math.max(2, Math.round(w / 2.2));
      const stepX = w / dashCount;
      for (let i = 0; i < dashCount; i++) {
        const dx = -w * 0.5 + stepX * (i + 0.5);
        if (hasCrosswalk && Math.abs(dx) < 2.65) continue;
        addPart(
          new THREE.BoxGeometry(Math.min(1.15, stepX * 0.52), 0.006, 0.1),
          stripeMat,
          [dx, 0.064, 0],
          [0, 0, 0],
          { noShadow: true },
        );
      }
      break;
    }
    case 'road_intersection': {
      const w = p.width ?? 6.8;
      const d = p.depth ?? 6.8;
      const asphaltMat = makeMat('concrete', data.material.color || '#2A2E33', 0.18, 0.02);
      const walkMat = makeMat('concrete', '#ABA8A0', 0.14, 0.0);
      const curbMat = makeMat('concrete', '#96938B', 0.12, 0.0);
      const stripeMat = makeMat('plaster', '#ECEBE4', 0.15, 0.0);

      // Intersection asphalt pad embedded into terrain (-0.025 .. +0.060)
      addPart(new THREE.BoxGeometry(w, 0.085, d), asphaltMat, [0, 0.0175, 0]);

      // 4 Corner sidewalk islands matching road_segment curb+sidewalk width (1.37m)
      const cornerW = Math.min(w * 0.28, 1.37);
      const cornerD = Math.min(d * 0.28, 1.37);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cx = sx * (w * 0.5 - cornerW * 0.5);
          const cz = sz * (d * 0.5 - cornerD * 0.5);
          addPart(new THREE.BoxGeometry(cornerW, 0.12, cornerD), walkMat, [cx, 0.035, cz]);
          // Crisp curb borders along interior road-facing edges
          addPart(new THREE.BoxGeometry(cornerW, 0.14, 0.2), curbMat, [
            cx,
            0.045,
            sz * (d * 0.5 - cornerD + 0.1),
          ]);
          addPart(new THREE.BoxGeometry(0.2, 0.14, cornerD), curbMat, [
            sx * (w * 0.5 - cornerW + 0.1),
            0.045,
            cz,
          ]);
        }
      }

      // Zebra pedestrian crosswalk bars strictly inside road clearings
      const spanX = Math.max(1.6, w - cornerW * 2 - 0.5);
      const spanZ = Math.max(1.6, d - cornerD * 2 - 0.5);
      const barCount = 5;
      for (let i = 0; i < barCount; i++) {
        const tx = -spanX * 0.45 + (spanX * 0.9 * i) / Math.max(1, barCount - 1);
        const tz = -spanZ * 0.45 + (spanZ * 0.9 * i) / Math.max(1, barCount - 1);
        for (const s of [-1, 1]) {
          addPart(
            new THREE.BoxGeometry(0.26, 0.006, 1.05),
            stripeMat,
            [tx, 0.064, s * (d * 0.5 - 0.65)],
            [0, 0, 0],
            { noShadow: true },
          );
          addPart(
            new THREE.BoxGeometry(1.05, 0.006, 0.26),
            stripeMat,
            [s * (w * 0.5 - 0.65), 0.064, tz],
            [0, 0, 0],
            { noShadow: true },
          );
        }
      }
      break;
    }
    case 'tree': {
      const h = p.height ?? 5.4;
      const r = p.radius ?? 1.7;
      const barkMat = makeMat('oak', '#5B402A', 0.35, 0.0);
      const leafBaseMat = makeMat('clay', data.material.color || '#3D6E2D', 0.38, 0.0);
      const leafMidMat = makeMat('clay', '#4D8437', 0.36, 0.0);
      const leafSunMat = makeMat('clay', '#609844', 0.34, 0.0);

      // Trunk + angled structural boughs
      const trunkH = h * 0.46;
      addPart(
        new THREE.CylinderGeometry(0.14, 0.23, trunkH, 8),
        barkMat,
        [0, trunkH * 0.5, 0],
      );
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2 + 0.4;
        addPart(
          new THREE.CylinderGeometry(0.05, 0.1, trunkH * 0.65, 6),
          barkMat,
          [Math.cos(ang) * r * 0.24, trunkH * 0.92, Math.sin(ang) * r * 0.24],
          [Math.sin(ang) * 0.48, 0, -Math.cos(ang) * 0.48],
        );
      }

      // Layered organic canopy clusters (low-poly icosahedron volumes)
      const crownY = h * 0.62;
      addPart(
        new THREE.IcosahedronGeometry(r * 0.88, 1),
        leafBaseMat,
        [0, crownY, 0],
        [0.2, 0.4, 0.1],
      );
      addPart(
        new THREE.IcosahedronGeometry(r * 0.68, 1),
        leafMidMat,
        [r * 0.42, crownY - r * 0.14, r * 0.26],
        [0, 0.9, 0.2],
      );
      addPart(
        new THREE.IcosahedronGeometry(r * 0.65, 1),
        leafMidMat,
        [-r * 0.38, crownY - r * 0.1, -r * 0.3],
        [0.3, 0.2, 0],
      );
      addPart(
        new THREE.IcosahedronGeometry(r * 0.62, 1),
        leafSunMat,
        [-r * 0.12, crownY + r * 0.55, r * 0.14],
        [0.1, 0.6, 0.2],
      );
      break;
    }
    case 'person': {
      const h = p.height ?? 1.75;
      const scale = h / 1.75;
      const jacketMat = makeMat('fabric', data.material.color || '#C86A38', 0.2, 0.0);
      const pantsMat = makeMat('fabric', '#2D3744', 0.25, 0.0);
      const skinMat = makeMat('clay', '#D4A584', 0.12, 0.0);
      const hairMat = makeMat('clay', '#2A231E', 0.3, 0.0);

      // Legs
      for (const sx of [-1, 1]) {
        addPart(
          new THREE.CylinderGeometry(0.068 * scale, 0.056 * scale, 0.82 * scale, 8),
          pantsMat,
          [sx * 0.095 * scale, 0.41 * scale, 0],
        );
        addPart(
          new THREE.BoxGeometry(0.11 * scale, 0.06 * scale, 0.21 * scale),
          hairMat,
          [sx * 0.095 * scale, 0.03 * scale, 0.03 * scale],
        );
      }
      // Torso jacket
      addPart(
        new THREE.CylinderGeometry(0.17 * scale, 0.145 * scale, 0.58 * scale, 10),
        jacketMat,
        [0, 1.11 * scale, 0],
      );
      // Arms
      for (const sx of [-1, 1]) {
        addPart(
          new THREE.CylinderGeometry(0.048 * scale, 0.04 * scale, 0.54 * scale, 8),
          jacketMat,
          [sx * 0.22 * scale, 1.08 * scale, 0],
          [sx * 0.08, 0, -sx * 0.09],
        );
      }
      // Neck & Head & Hair
      addPart(
        new THREE.CylinderGeometry(0.045 * scale, 0.05 * scale, 0.1 * scale, 8),
        skinMat,
        [0, 1.44 * scale, 0],
      );
      addPart(
        new THREE.SphereGeometry(0.115 * scale, 12, 10),
        skinMat,
        [0, 1.58 * scale, 0],
      );
      addPart(
        new THREE.SphereGeometry(0.12 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat,
        [0, 1.6 * scale, -0.01 * scale],
      );
      break;
    }
    case 'car': {
      const len = p.width ?? 4.4;
      const h = p.height ?? 1.48;
      const w = p.depth ?? 1.88;
      const bodyMat = makeMat('aluminum', data.material.color || '#A7B2BD', -0.05, 0.72);
      const cabinGlassMat = makeMat('glass', '#1B2834', -0.22, 0.25);
      const tireMat = makeMat('clay', '#1E2024', 0.45, 0.05);
      const rimMat = makeMat('aluminum', '#CFD4D8', -0.1, 0.9);
      const headLightMat = new THREE.MeshStandardMaterial({
        color: 0xfff8e6,
        emissive: new THREE.Color(0xffe7b8),
        emissiveIntensity: 1.4,
        roughness: 0.2,
        clippingPlanes,
      });
      const tailLightMat = new THREE.MeshStandardMaterial({
        color: 0xc92a2a,
        emissive: new THREE.Color(0xb82020),
        emissiveIntensity: 1.1,
        roughness: 0.25,
        clippingPlanes,
      });

      const wheelR = h * 0.225;
      const clearance = wheelR * 0.62;
      const beltY = wheelR + h * 0.34;
      const roofY = h * 0.96;

      // Sculpted automotive fastback body profile extruded across width
      const bodyDepth = w * 0.84;
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-len * 0.49, clearance);
      bodyShape.lineTo(len * 0.49, clearance);
      bodyShape.lineTo(len * 0.49, beltY * 0.84);
      bodyShape.lineTo(len * 0.43, beltY);
      bodyShape.lineTo(len * 0.22, beltY + 0.03);
      bodyShape.lineTo(len * 0.06, roofY);
      bodyShape.lineTo(-len * 0.19, roofY);
      bodyShape.lineTo(-len * 0.39, beltY + 0.04);
      bodyShape.lineTo(-len * 0.48, beltY);
      bodyShape.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyDepth,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.035,
        bevelSegments: 2,
      });
      bodyGeo.translate(0, 0, -bodyDepth * 0.5);
      addPart(bodyGeo, bodyMat, [0, 0, 0]);

      // Recessed dark lower rocker & diffuser trim
      addPart(
        new THREE.BoxGeometry(len * 0.96, h * 0.1, w * 0.88),
        tireMat,
        [0, clearance + 0.02, 0],
      );

      // Tinted cabin greenhouse extending slightly proud on side windows + raked windshields
      const glassDepth = w * 0.88;
      const glassShape = new THREE.Shape();
      glassShape.moveTo(-len * 0.34, beltY + 0.03);
      glassShape.lineTo(len * 0.2, beltY + 0.025);
      glassShape.lineTo(len * 0.05, roofY - 0.055);
      glassShape.lineTo(-len * 0.18, roofY - 0.055);
      glassShape.closePath();

      const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
        depth: glassDepth,
        bevelEnabled: false,
      });
      glassGeo.translate(0, 0, -glassDepth * 0.5);
      addPart(glassGeo, cabinGlassMat, [0, 0, 0]);

      // Flush front windshield & rear glass panes proud of angled pillars
      addPart(
        new THREE.BoxGeometry(0.03, h * 0.36, w * 0.78),
        cabinGlassMat,
        [len * 0.145, beltY + (roofY - beltY) * 0.48, 0],
        [0, 0, 0.54],
      );
      addPart(
        new THREE.BoxGeometry(0.03, h * 0.36, w * 0.78),
        cabinGlassMat,
        [-len * 0.285, beltY + (roofY - beltY) * 0.48, 0],
        [0, 0, -0.59],
      );

      // 4 Wheels + alloy rims resting cleanly at y = 0
      const wheelX = len * 0.31;
      const wheelZ = w * 0.445;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addPart(
            new THREE.CylinderGeometry(wheelR, wheelR, 0.22, 16),
            tireMat,
            [sx * wheelX, wheelR, sz * wheelZ],
            [Math.PI / 2, 0, 0],
          );
          addPart(
            new THREE.CylinderGeometry(wheelR * 0.58, wheelR * 0.58, 0.232, 12),
            rimMat,
            [sx * wheelX, wheelR, sz * wheelZ],
            [Math.PI / 2, 0, 0],
          );
        }
      }

      // Front headlights (+X front) & Rear taillights (-X rear) proud of bumper bevel
      const frontX = len * 0.49 + 0.042;
      const rearX = -(len * 0.49 + 0.042);
      for (const sz of [-1, 1]) {
        addPart(
          new THREE.BoxGeometry(0.035, 0.1, 0.32),
          headLightMat,
          [frontX, beltY * 0.78, sz * w * 0.3],
          [0, 0, 0],
          { noShadow: true },
        );
        addPart(
          new THREE.BoxGeometry(0.035, 0.095, 0.34),
          tailLightMat,
          [rearX, beltY * 0.85, sz * w * 0.3],
          [0, 0, 0],
          { noShadow: true },
        );
      }
      break;
    }
    case 'street_lamp': {
      const h = p.height ?? 4.8;
      const poleMat = makeMat('steel', data.material.color || '#2B2F34', -0.05, 0.7);
      const emitterMat = new THREE.MeshStandardMaterial({
        color: 0xfff3d4,
        emissive: new THREE.Color(0xffcc7a),
        emissiveIntensity: 1.9,
        roughness: 0.2,
        clippingPlanes,
      });

      // Flanged base pedestal + tapered pole
      addPart(new THREE.CylinderGeometry(0.14, 0.19, 0.42, 10), poleMat, [0, 0.21, 0]);
      addPart(new THREE.CylinderGeometry(0.055, 0.095, h - 0.4, 10), poleMat, [
        0,
        (h + 0.4) * 0.5,
        0,
      ]);
      // Cantilever luminaire arm + head
      addPart(new THREE.BoxGeometry(1.15, 0.07, 0.09), poleMat, [0.54, h - 0.04, 0]);
      addPart(new THREE.BoxGeometry(0.56, 0.1, 0.28), poleMat, [1.02, h - 0.05, 0]);
      const lampLed = addPart(
        new THREE.BoxGeometry(0.42, 0.04, 0.2),
        emitterMat,
        [1.02, h - 0.11, 0],
        [0, 0, 0],
        { noShadow: true, noMerge: true },
      );
      lampLed.userData.practicalLightAnchor = true;
      lampLed.userData.practicalRange = 16;
      break;
    }
    case 'park_bench': {
      const w = p.width ?? 1.85;
      const h = p.height ?? 0.82;
      const d = p.depth ?? 0.62;
      const woodMat = makeMat('oak', data.material.color || '#9A7248', 0.15, 0.0);
      const legMat = makeMat('steel', '#26292D', -0.05, 0.75);

      // Steel side frames
      for (const sx of [-1, 1]) {
        const px = sx * (w * 0.42);
        addPart(new THREE.BoxGeometry(0.06, h * 0.52, d * 0.88), legMat, [
          px,
          h * 0.26,
          0,
        ]);
        addPart(
          new THREE.BoxGeometry(0.06, h * 0.55, 0.06),
          legMat,
          [px, h * 0.72, -d * 0.38],
          [-0.18, 0, 0],
        );
      }
      // Slatted oak seat & backrest
      for (let i = 0; i < 3; i++) {
        addPart(new THREE.BoxGeometry(w, 0.045, d * 0.24), woodMat, [
          0,
          h * 0.53,
          -d * 0.24 + i * d * 0.27,
        ]);
      }
      for (let i = 0; i < 2; i++) {
        addPart(
          new THREE.BoxGeometry(w, 0.12, 0.04),
          woodMat,
          [0, h * (0.68 + i * 0.18), -d * (0.37 + i * 0.03)],
          [-0.18, 0, 0],
        );
      }
      break;
    }
    case 'extruded_cad': {
      const pts = data.cadPoints || [
        { x: -1, z: -1 },
        { x: 1, z: -1 },
        { x: 1, z: 1 },
        { x: -1, z: 1 },
      ];
      const extrudeH = p.height ?? 2.4;
      const shape = new THREE.Shape();
      if (pts.length >= 3) {
        shape.moveTo(pts[0].x, -pts[0].z);
        for (let i = 1; i < pts.length; i++) {
          shape.lineTo(pts[i].x, -pts[i].z);
        }
        shape.closePath();
      }
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeH,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 1,
      });
      geo.rotateX(-Math.PI / 2);
      addPart(geo, makeMat(), [0, 0, 0]);
      break;
    }
    default: {
      addPart(new THREE.BoxGeometry(1, 1, 1), makeMat(), [0, 0.5, 0]);
    }
  }

  // Batch static sub-parts sharing the same material into single draw calls
  if (shadingMode !== 'wireframe') {
    optimizeUnitByMaterial(unit, data.id);
  }

  return unit;
}

export function buildSceneObject(
  data: SceneObjectData,
  shadingMode: ShadingMode,
  isSelected: boolean,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  clippingPlanes: THREE.Plane[] = [],
  layerVisible = true,
  materialPool?: Map<string, THREE.Material>,
): THREE.Group {
  const root = new THREE.Group();
  root.name = data.name;
  root.userData.cadObjectId = data.id;
  root.visible = data.visible && layerVisible;
  root.position.set(data.position.x, data.position.y, data.position.z);
  root.rotation.set(data.rotation.x, data.rotation.y, data.rotation.z);
  root.scale.set(data.scale.x, data.scale.y, data.scale.z);

  const count = Math.max(
    1,
    Math.min(8, Math.round(data.modifiers.arrayCount || 1)),
  );
  const mirrorCombos: Array<[number, number]> = [[1, 1]];
  if (data.modifiers.mirrorX) mirrorCombos.push([-1, 1]);
  if (data.modifiers.mirrorZ) mirrorCombos.push([1, -1]);
  if (data.modifiers.mirrorX && data.modifiers.mirrorZ)
    mirrorCombos.push([-1, -1]);

  let primaryUnit: THREE.Group | null = null;
  let flippedUnit: THREE.Group | null = null;

  for (let i = 0; i < count; i++) {
    for (const [mx, mz] of mirrorCombos) {
      const isFlipped = mx * mz < 0;
      let unit: THREE.Group;
      if (isFlipped) {
        if (!flippedUnit) {
          flippedUnit = buildSingleUnitGroup(
            data,
            shadingMode,
            isSelected,
            maxAnisotropy,
            isSoftwareGl,
            clippingPlanes,
            materialPool,
            true,
          );
          unit = flippedUnit;
        } else {
          unit = flippedUnit.clone(true);
        }
      } else {
        if (!primaryUnit) {
          primaryUnit = buildSingleUnitGroup(
            data,
            shadingMode,
            isSelected,
            maxAnisotropy,
            isSoftwareGl,
            clippingPlanes,
            materialPool,
            false,
          );
          unit = primaryUnit;
        } else {
          unit = primaryUnit.clone(true);
        }
      }

      unit.position.set(
        i * data.modifiers.arrayOffsetX,
        0,
        i * data.modifiers.arrayOffsetZ,
      );
      if (mx === -1 || mz === -1) {
        unit.scale.set(mx, 1, mz);
      }
      root.add(unit);
    }
  }

  return root;
}

export function extractCustomMeshPayload(
  data: SceneObjectData,
): CustomMeshPayload {
  const unit = buildSingleUnitGroup(data, 'solid', false, 1, true);
  unit.updateMatrixWorld(true);

  const geometries: THREE.BufferGeometry[] = [];
  unit.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      let g = mesh.geometry.clone();
      if (g.index) {
        g = g.toNonIndexed();
      }
      g.applyMatrix4(mesh.matrix);
      g.deleteAttribute('tangent');
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count;
        g.setAttribute(
          'uv',
          new THREE.BufferAttribute(new Float32Array(count * 2), 2),
        );
      }
      geometries.push(g);
    }
  });

  if (geometries.length === 0) {
    geometries.push(new THREE.BoxGeometry(1, 1, 1).toNonIndexed());
  }

  const merged =
    geometries.length === 1
      ? geometries[0]
      : BufferGeometryUtils.mergeGeometries(geometries, false);

  const welded = BufferGeometryUtils.mergeVertices(merged, 1e-4);
  welded.computeVertexNormals();

  const pos = welded.getAttribute('position');
  const norm = welded.getAttribute('normal');
  const uv = welded.getAttribute('uv');
  const idx = welded.getIndex();

  const payload: CustomMeshPayload = {
    positions: Array.from(pos.array as Float32Array),
    normals: norm ? Array.from(norm.array as Float32Array) : undefined,
    uvs: uv ? Array.from(uv.array as Float32Array) : undefined,
    indices: idx ? Array.from(idx.array as Uint16Array | Uint32Array) : undefined,
  };

  geometries.forEach((g) => g.dispose());
  merged.dispose();
  welded.dispose();

  return payload;
}

export function subdivideCustomMesh(
  payload: CustomMeshPayload,
): CustomMeshPayload {
  const srcPos = payload.positions;
  const indices = payload.indices;
  const triCount = indices ? indices.length / 3 : srcPos.length / 9;
  if (triCount > 4500) return payload;

  const newPositions: number[] = [];
  const getV = (idx: number): [number, number, number] => [
    srcPos[idx * 3],
    srcPos[idx * 3 + 1],
    srcPos[idx * 3 + 2],
  ];
  const mid = (
    a: [number, number, number],
    b: [number, number, number],
  ): [number, number, number] => [
    (a[0] + b[0]) * 0.5,
    (a[1] + b[1]) * 0.5,
    (a[2] + b[2]) * 0.5,
  ];

  for (let t = 0; t < triCount; t++) {
    const i0 = indices ? indices[t * 3] : t * 3;
    const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
    const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;

    const v0 = getV(i0);
    const v1 = getV(i1);
    const v2 = getV(i2);
    const m01 = mid(v0, v1);
    const m12 = mid(v1, v2);
    const m20 = mid(v2, v0);

    newPositions.push(...v0, ...m01, ...m20);
    newPositions.push(...m01, ...v1, ...m12);
    newPositions.push(...m20, ...m12, ...v2);
    newPositions.push(...m01, ...m12, ...m20);
  }

  const rawGeo = new THREE.BufferGeometry();
  rawGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(newPositions, 3),
  );
  const welded = BufferGeometryUtils.mergeVertices(rawGeo, 1e-4);
  welded.computeVertexNormals();

  const out: CustomMeshPayload = {
    positions: Array.from(welded.getAttribute('position').array as Float32Array),
    normals: Array.from(welded.getAttribute('normal').array as Float32Array),
    indices: welded.getIndex()
      ? Array.from(welded.getIndex()!.array as Uint16Array | Uint32Array)
      : undefined,
  };
  rawGeo.dispose();
  welded.dispose();
  return out;
}

export function createObjectTemplate(
  kind: ObjectKind,
  position: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
): SceneObjectData {
  const names: Record<ObjectKind, string> = {
    box: 'Cube',
    cylinder: 'Cylinder',
    sphere: 'Sphere',
    cone: 'Cone',
    torus: 'Torus',
    plane: 'Slab Plane',
    wall: 'Arch Wall',
    door_wall: 'Doorway Wall',
    column: 'Structural Column',
    staircase: 'Staircase Flight',
    spiral_stair: 'Spiral Stair',
    window_wall: 'Curtain Wall Bay',
    pavilion_roof: 'Cantilever Roof',
    gable_roof: 'Gable Roof',
    archway: 'Masonry Archway',
    truss: 'Space Truss',
    gear: 'Spur Gear',
    sofa: 'Modular Lounge Sofa',
    dining_table: 'Dining / Conf Set',
    kitchen_island: 'Kitchen Island Bar',
    bed: 'Platform Bed Suite',
    bookshelf: 'Architectural Shelf',
    pendant_light: 'Pendant Chandelier',
    floor_lamp: 'Floor Lamp',
    rug: 'Woven Area Rug',
    indoor_plant: 'Indoor Planter Tree',
    total_station: 'Survey Total Station',
    laser_level: 'Rotary Laser Level',
    tower_crane: 'Construction Tower Crane',
    scaffolding: 'Steel Scaffolding Bay',
    rebar_footing: 'Rebar Pad Footing',
    steel_ibeam: 'Steel Wide-Flange I-Beam',
    mep_duct: 'HVAC Duct Trunk',
    railing: 'Safety Glass Balustrade',
    studio_light: 'Site / Studio Floodlight',
    road_segment: 'Asphalt Road Segment',
    road_intersection: 'Crosswalk Intersection',
    tree: 'Landscape Tree',
    person: 'Scale Person',
    car: 'Urban Sedan EV',
    street_lamp: 'Street Lamp Post',
    park_bench: 'Timber Plaza Bench',
    extruded_cad: 'Extruded Sketch',
    custom_mesh: 'Editable Mesh',
  };

  const defaultParams: Partial<Record<ObjectKind, Record<string, number>>> = {
    box: { width: 1.6, height: 1.6, depth: 1.6 },
    cylinder: { radius: 0.75, height: 1.8 },
    sphere: { radius: 0.9 },
    cone: { radius: 0.85, height: 1.8 },
    torus: { radius: 0.85, tube: 0.28 },
    plane: { width: 4, depth: 4 },
    wall: { width: 4.0, height: 2.8, depth: 0.28 },
    door_wall: { width: 3.2, height: 2.8, depth: 0.28 },
    column: { radius: 0.24, height: 3.0 },
    staircase: { width: 1.4, height: 2.4, depth: 2.8, steps: 8 },
    spiral_stair: { radius: 1.35, height: 3.0, steps: 12 },
    window_wall: { width: 3.6, height: 2.8, depth: 0.24 },
    pavilion_roof: { width: 6.4, height: 0.28, depth: 5.2 },
    gable_roof: { width: 5.2, height: 1.6, depth: 4.4 },
    archway: { width: 3.2, height: 3.0, depth: 0.45 },
    truss: { width: 6.0, height: 0.85, depth: 0.5 },
    gear: { teeth: 16, radius: 1.1, height: 0.28 },
    sofa: { width: 2.8, height: 0.78, depth: 1.05 },
    dining_table: { width: 2.6, height: 0.76, depth: 1.1 },
    kitchen_island: { width: 3.0, height: 0.92, depth: 1.15 },
    bed: { width: 2.1, height: 1.05, depth: 2.3 },
    bookshelf: { width: 2.4, height: 2.4, depth: 0.42 },
    pendant_light: { width: 1.4, height: 0.95 },
    floor_lamp: { height: 1.75 },
    rug: { width: 4.2, depth: 3.0 },
    indoor_plant: { height: 1.85 },
    total_station: { height: 1.65 },
    laser_level: { height: 1.55 },
    tower_crane: { width: 16.0, height: 18.0 },
    scaffolding: { width: 3.0, height: 4.2, depth: 1.4, steps: 2 },
    rebar_footing: { width: 2.2, height: 0.65, depth: 2.2 },
    steel_ibeam: { width: 5.0, height: 0.38, depth: 0.24 },
    mep_duct: { width: 4.8, height: 0.42, depth: 0.55 },
    railing: { width: 3.6, height: 1.05, depth: 0.08 },
    studio_light: { height: 1.85 },
    road_segment: { width: 14.0, depth: 6.2, steps: 0 },
    road_intersection: { width: 6.8, depth: 6.8 },
    tree: { height: 5.4, radius: 1.7 },
    person: { height: 1.75 },
    car: { width: 4.4, height: 1.48, depth: 1.88 },
    street_lamp: { height: 4.8 },
    park_bench: { width: 1.85, height: 0.82, depth: 0.62 },
  };

  const layerMap: Partial<Record<ObjectKind, string>> = {
    wall: 'A-WALL',
    door_wall: 'A-WALL',
    archway: 'A-WALL',
    railing: 'A-WALL',
    window_wall: 'A-GLAZ',
    column: 'A-STRUC',
    truss: 'A-STRUC',
    staircase: 'A-STRUC',
    spiral_stair: 'A-STRUC',
    rebar_footing: 'A-STRUC',
    steel_ibeam: 'A-STRUC',
    pavilion_roof: 'A-ROOF',
    gable_roof: 'A-ROOF',
    gear: 'M-MECH',
    mep_duct: 'A-MEP',
    total_station: 'A-SITE',
    laser_level: 'A-SITE',
    tower_crane: 'A-SITE',
    scaffolding: 'A-SITE',
    road_segment: 'A-SITE',
    road_intersection: 'A-SITE',
    tree: 'A-SITE',
    person: 'A-SITE',
    car: 'A-SITE',
    park_bench: 'A-SITE',
    sofa: 'A-INT',
    dining_table: 'A-INT',
    kitchen_island: 'A-INT',
    bed: 'A-INT',
    bookshelf: 'A-INT',
    rug: 'A-INT',
    indoor_plant: 'A-INT',
    pendant_light: 'A-LITE',
    floor_lamp: 'A-LITE',
    studio_light: 'A-LITE',
    street_lamp: 'A-LITE',
  };

  const presetMap: Partial<Record<ObjectKind, MaterialConfig['preset']>> = {
    wall: 'plaster',
    door_wall: 'plaster',
    archway: 'brick',
    column: 'concrete',
    truss: 'steel',
    staircase: 'oak',
    spiral_stair: 'oak',
    window_wall: 'aluminum',
    pavilion_roof: 'concrete',
    gable_roof: 'brick',
    gear: 'aluminum',
    sofa: 'fabric',
    dining_table: 'oak',
    kitchen_island: 'oak',
    bed: 'plaster',
    bookshelf: 'oak',
    rug: 'fabric',
    indoor_plant: 'concrete',
    pendant_light: 'aluminum',
    floor_lamp: 'fabric',
    total_station: 'aluminum',
    laser_level: 'aluminum',
    tower_crane: 'steel',
    scaffolding: 'steel',
    rebar_footing: 'concrete',
    steel_ibeam: 'steel',
    mep_duct: 'aluminum',
    railing: 'aluminum',
    studio_light: 'steel',
    road_segment: 'concrete',
    road_intersection: 'concrete',
    tree: 'clay',
    person: 'fabric',
    car: 'aluminum',
    street_lamp: 'steel',
    park_bench: 'oak',
    extruded_cad: 'concrete',
  };

  const defaultObj: SceneObjectData = {
    id: nextId(kind),
    name: names[kind],
    kind,
    layer: layerMap[kind] || '0 - Default',
    visible: true,
    locked: false,
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    params: defaultParams[kind] ? { ...defaultParams[kind] } : undefined,
    material: createDefaultMaterial(presetMap[kind] || 'clay'),
    modifiers: createDefaultModifiers(),
  };

  if (kind === 'total_station') {
    defaultObj.material.color = '#E07A22';
  } else if (kind === 'laser_level') {
    defaultObj.material.color = '#E87D24';
  } else if (kind === 'tower_crane') {
    defaultObj.material.color = '#D99B26';
  } else if (kind === 'road_segment' || kind === 'road_intersection') {
    defaultObj.material.color = '#2A2E33';
  } else if (kind === 'tree') {
    defaultObj.material.color = '#3D6E2D';
  } else if (kind === 'person') {
    defaultObj.material.color = '#C86A38';
  } else if (kind === 'car') {
    defaultObj.material.color = '#B0BAC4';
  } else if (kind === 'street_lamp') {
    defaultObj.material.color = '#2B2F34';
  }
  return defaultObj;
}

export function getPresetScene(presetId: ScenePresetId): SceneObjectData[] {
  if (presetId === 'blank' || presetId === 'empty_land') return [];

  if (presetId === 'gears') {
    return [
      {
        id: nextId('base'),
        name: 'Machined Base Plate',
        kind: 'box',
        layer: 'M-MECH',
        visible: true,
        locked: false,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 5.2, height: 0.26, depth: 3.4 },
        material: createDefaultMaterial('steel'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('gear1'),
        name: 'Primary Drive Gear (20T)',
        kind: 'gear',
        layer: 'M-MECH',
        visible: true,
        locked: false,
        position: { x: -1.1, y: 0.26, z: 0 },
        rotation: { x: 0, y: 0.08, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { teeth: 20, radius: 1.25, height: 0.34 },
        material: createDefaultMaterial('aluminum'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('gear2'),
        name: 'Driven Pinion Gear (12T)',
        kind: 'gear',
        layer: 'M-MECH',
        visible: true,
        locked: false,
        position: { x: 0.92, y: 0.26, z: 0 },
        rotation: { x: 0, y: 0.22, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { teeth: 12, radius: 0.82, height: 0.34 },
        material: createDefaultMaterial('aluminum'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('shaft'),
        name: 'Drive Shaft Column',
        kind: 'column',
        layer: 'M-MECH',
        visible: true,
        locked: false,
        position: { x: -1.1, y: 0.26, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { radius: 0.2, height: 1.4 },
        material: createDefaultMaterial('steel'),
        modifiers: createDefaultModifiers(),
      },
    ];
  }

  if (presetId === 'interior') {
    return [
      {
        id: nextId('floor'),
        name: 'Oak Loft Floor Slab',
        kind: 'box',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 10.6, height: 0.22, depth: 8.2 },
        material: createDefaultMaterial('oak'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('backwall'),
        name: 'North Marble Feature Wall',
        kind: 'wall',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: 0, y: 0.22, z: -3.9 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 10.6, height: 3.4, depth: 0.28 },
        material: createDefaultMaterial('marble'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('westglaze'),
        name: 'West Panorama Glazing',
        kind: 'window_wall',
        layer: 'A-GLAZ',
        visible: true,
        locked: false,
        position: { x: -5.15, y: 0.22, z: 0 },
        rotation: { x: 0, y: Math.PI / 2, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 7.6, height: 3.4, depth: 0.22 },
        material: createDefaultMaterial('aluminum'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('rug'),
        name: 'Living Area Rug',
        kind: 'rug',
        layer: 'A-INT',
        visible: true,
        locked: false,
        position: { x: -1.8, y: 0.22, z: 0.4 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 4.4, depth: 3.2 },
        material: createDefaultMaterial('fabric'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('sofa'),
        name: 'Lounge Sofa',
        kind: 'sofa',
        layer: 'A-INT',
        visible: true,
        locked: false,
        position: { x: -1.8, y: 0.22, z: -0.6 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 3.0, height: 0.78, depth: 1.05 },
        material: createDefaultMaterial('fabric'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('lamp'),
        name: 'Corner Floor Lamp',
        kind: 'floor_lamp',
        layer: 'A-LITE',
        visible: true,
        locked: false,
        position: { x: -3.7, y: 0.22, z: -0.9 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { height: 1.8 },
        material: createDefaultMaterial('fabric'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('island'),
        name: 'Kitchen Island Bar',
        kind: 'kitchen_island',
        layer: 'A-INT',
        visible: true,
        locked: false,
        position: { x: 2.6, y: 0.22, z: -1.6 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 3.2, height: 0.92, depth: 1.15 },
        material: createDefaultMaterial('oak'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('dining'),
        name: 'Oak Dining Set',
        kind: 'dining_table',
        layer: 'A-INT',
        visible: true,
        locked: false,
        position: { x: 2.5, y: 0.22, z: 1.6 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 2.6, height: 0.76, depth: 1.1 },
        material: createDefaultMaterial('oak'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('pendant'),
        name: 'Dining Pendant Chandelier',
        kind: 'pendant_light',
        layer: 'A-LITE',
        visible: true,
        locked: false,
        position: { x: 2.5, y: 2.5, z: 1.6 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 1.6, height: 1.1 },
        material: createDefaultMaterial('aluminum'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('shelf'),
        name: 'Feature Bookcase',
        kind: 'bookshelf',
        layer: 'A-INT',
        visible: true,
        locked: false,
        position: { x: -1.8, y: 0.22, z: -3.5 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 2.8, height: 2.5, depth: 0.44 },
        material: createDefaultMaterial('oak'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('plant'),
        name: 'Ficus Planter',
        kind: 'indoor_plant',
        layer: 'A-INT',
        visible: true,
        locked: false,
        position: { x: 4.3, y: 0.22, z: -3.1 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { height: 2.0 },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      },
    ];
  }

  if (presetId === 'tower') {
    return [
      {
        id: nextId('plinth'),
        name: 'Atrium Foundation',
        kind: 'box',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 8.2, height: 0.3, depth: 6.4 },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('arch'),
        name: 'West Brick Arcade',
        kind: 'archway',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: -2.2, y: 0.3, z: 2.2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 3.4, height: 3.2, depth: 0.45 },
        material: createDefaultMaterial('brick'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('door'),
        name: 'Entry Portal Wall',
        kind: 'door_wall',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: 1.6, y: 0.3, z: 2.2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 3.6, height: 3.2, depth: 0.3 },
        material: createDefaultMaterial('plaster'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('spiral'),
        name: 'Atrium Spiral Stair',
        kind: 'spiral_stair',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: -1.4, y: 0.3, z: -0.6 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { radius: 1.35, height: 3.2, steps: 12 },
        material: createDefaultMaterial('oak'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('truss'),
        name: 'Long-Span Steel Truss',
        kind: 'truss',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: 0, y: 3.5, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 7.4, height: 0.85, depth: 0.48 },
        material: createDefaultMaterial('steel'),
        modifiers: {
          ...createDefaultModifiers(),
          arrayCount: 2,
          arrayOffsetX: 0,
          arrayOffsetZ: 2.0,
        },
      },
      {
        id: nextId('gable'),
        name: 'Gable Roof Crown',
        kind: 'gable_roof',
        layer: 'A-ROOF',
        visible: true,
        locked: false,
        position: { x: 0, y: 4.35, z: 0.2 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 7.8, height: 1.8, depth: 5.6 },
        material: createDefaultMaterial('brick'),
        modifiers: createDefaultModifiers(),
      },
    ];
  }

  if (presetId === 'pavilion') {
    return [
      {
        id: nextId('plinth'),
        name: 'Foundation Plinth',
        kind: 'box',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 7.4, height: 0.24, depth: 6.0 },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('backwall'),
        name: 'North Core Wall',
        kind: 'door_wall',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: -0.6, y: 0.24, z: -2.4 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 5.4, height: 2.9, depth: 0.3 },
        material: createDefaultMaterial('plaster'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('curtain'),
        name: 'South Curtain Glazing',
        kind: 'window_wall',
        layer: 'A-GLAZ',
        visible: true,
        locked: false,
        position: { x: -0.2, y: 0.24, z: 2.0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 3.8, height: 2.9, depth: 0.22 },
        material: createDefaultMaterial('aluminum'),
        modifiers: createDefaultModifiers(),
      },
      {
        id: nextId('roof'),
        name: 'Cantilever Roof Canopy',
        kind: 'pavilion_roof',
        layer: 'A-ROOF',
        visible: true,
        locked: false,
        position: { x: 0, y: 3.14, z: -0.1 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: 7.4, height: 0.3, depth: 5.6 },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      },
    ];
  }

  // Default: Grand 3-Story Modern Atrium Commercial Complex + Furnished Interior
  return [
    {
      id: nextId('plaza'),
      name: 'Granite Podium Plaza',
      kind: 'box',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 17.6, height: 0.38, depth: 13.2 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('plaza_steps'),
      name: 'Plaza Entrance Steps',
      kind: 'staircase',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: 0, y: 0, z: 7.2 },
      rotation: { x: 0, y: Math.PI, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 5.6, height: 0.38, depth: 1.4, steps: 3 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
    },
    // Level 1 (Ground Floor, y = 0.38, height = 3.4m)
    {
      id: nextId('l1_col_south'),
      name: 'South Perimeter Columns',
      kind: 'column',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: -6.8, y: 0.38, z: 4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { radius: 0.24, height: 10.2 },
      material: createDefaultMaterial('steel'),
      modifiers: {
        ...createDefaultModifiers(),
        arrayCount: 4,
        arrayOffsetX: 4.53,
        arrayOffsetZ: 0,
      },
    },
    {
      id: nextId('l1_col_north'),
      name: 'North Core Columns',
      kind: 'column',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: -6.8, y: 0.38, z: -4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { radius: 0.24, height: 10.2 },
      material: createDefaultMaterial('steel'),
      modifiers: {
        ...createDefaultModifiers(),
        arrayCount: 4,
        arrayOffsetX: 4.53,
        arrayOffsetZ: 0,
      },
    },
    {
      id: nextId('l1_core_north'),
      name: 'L1 North Masonry Core',
      kind: 'wall',
      layer: 'A-WALL',
      visible: true,
      locked: false,
      position: { x: -1.5, y: 0.38, z: -4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 10.6, height: 3.4, depth: 0.34 },
      material: createDefaultMaterial('brick'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_portal'),
      name: 'L1 Main Lobby Portal',
      kind: 'door_wall',
      layer: 'A-WALL',
      visible: true,
      locked: false,
      position: { x: 4.2, y: 0.38, z: 4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 5.2, height: 3.4, depth: 0.3 },
      material: createDefaultMaterial('plaster'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_glaze_south'),
      name: 'L1 South Atrium Glazing',
      kind: 'window_wall',
      layer: 'A-GLAZ',
      visible: true,
      locked: false,
      position: { x: -2.6, y: 0.38, z: 4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 8.4, height: 3.4, depth: 0.24 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_glaze_west'),
      name: 'L1 West Curtain Facade',
      kind: 'window_wall',
      layer: 'A-GLAZ',
      visible: true,
      locked: false,
      position: { x: -6.8, y: 0.38, z: 0 },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 9.4, height: 3.4, depth: 0.24 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_spiral'),
      name: 'Atrium Grand Spiral Stair',
      kind: 'spiral_stair',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: 4.6, y: 0.38, z: -1.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { radius: 1.55, height: 3.4, steps: 14 },
      material: createDefaultMaterial('oak'),
      modifiers: createDefaultModifiers(),
    },
    // L1 Interior Design Suite
    {
      id: nextId('l1_rug'),
      name: 'L1 Lobby Lounge Rug',
      kind: 'rug',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: -3.2, y: 0.38, z: 1.4 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 4.6, depth: 3.4 },
      material: createDefaultMaterial('fabric'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_sofa'),
      name: 'L1 Reception Lounge Sofa',
      kind: 'sofa',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: -3.2, y: 0.38, z: 0.5 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 3.2, height: 0.78, depth: 1.1 },
      material: createDefaultMaterial('fabric'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_lamp'),
      name: 'L1 Lounge Floor Lamp',
      kind: 'floor_lamp',
      layer: 'A-LITE',
      visible: true,
      locked: false,
      position: { x: -5.3, y: 0.38, z: 0.3 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 1.85 },
      material: createDefaultMaterial('fabric'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_conf'),
      name: 'L1 Studio Conference Table',
      kind: 'dining_table',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: 0.9, y: 0.38, z: 1.5 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 2.8, height: 0.76, depth: 1.15 },
      material: createDefaultMaterial('oak'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_pendant'),
      name: 'L1 Lobby Chandelier',
      kind: 'pendant_light',
      layer: 'A-LITE',
      visible: true,
      locked: false,
      position: { x: 0.9, y: 2.65, z: 1.5 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 1.8, height: 1.15 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l1_plant'),
      name: 'L1 Atrium Ficus Planter',
      kind: 'indoor_plant',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: -5.6, y: 0.38, z: -3.5 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 2.1 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
    },
    // Level 2 Slab & Facade (y = 3.78, height = 3.3m)
    {
      id: nextId('l2_slab'),
      name: 'Level 2 Cantilever Slab',
      kind: 'box',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: 0, y: 3.78, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 15.6, height: 0.28, depth: 10.6 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l2_glaze_south'),
      name: 'L2 South Curtain Wall',
      kind: 'window_wall',
      layer: 'A-GLAZ',
      visible: true,
      locked: false,
      position: { x: 0, y: 4.06, z: 4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 13.6, height: 3.2, depth: 0.22 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l2_wall_east'),
      name: 'L2 East Brick Wing',
      kind: 'wall',
      layer: 'A-WALL',
      visible: true,
      locked: false,
      position: { x: 6.8, y: 4.06, z: 0 },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 9.6, height: 3.2, depth: 0.32 },
      material: createDefaultMaterial('brick'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l2_glaze_west'),
      name: 'L2 West Curtain Wall',
      kind: 'window_wall',
      layer: 'A-GLAZ',
      visible: true,
      locked: false,
      position: { x: -6.8, y: 4.06, z: 0 },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 9.6, height: 3.2, depth: 0.22 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l2_island'),
      name: 'L2 Studio Kitchen Island',
      kind: 'kitchen_island',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: -2.4, y: 4.06, z: -1.6 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 3.2, height: 0.92, depth: 1.15 },
      material: createDefaultMaterial('oak'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l2_pendant'),
      name: 'L2 Executive Pendant',
      kind: 'pendant_light',
      layer: 'A-LITE',
      visible: true,
      locked: false,
      position: { x: -2.4, y: 6.15, z: -1.6 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 1.6, height: 1.05 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l2_shelf'),
      name: 'L2 Design Library Shelf',
      kind: 'bookshelf',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: 3.4, y: 4.06, z: -3.6 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 2.8, height: 2.4, depth: 0.44 },
      material: createDefaultMaterial('oak'),
      modifiers: createDefaultModifiers(),
    },
    // Level 3 Sky Gallery & Roof Crown (y = 7.26 -> 11.4m)
    {
      id: nextId('l3_slab'),
      name: 'Level 3 Gallery Slab',
      kind: 'box',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: -0.6, y: 7.26, z: -0.2 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 14.2, height: 0.28, depth: 10.4 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l3_glaze_south'),
      name: 'L3 Penthouse Glazing',
      kind: 'window_wall',
      layer: 'A-GLAZ',
      visible: true,
      locked: false,
      position: { x: -0.6, y: 7.54, z: 4.6 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 12.6, height: 3.0, depth: 0.22 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l3_wall_north'),
      name: 'L3 Clerestory Plaster Wall',
      kind: 'wall',
      layer: 'A-WALL',
      visible: true,
      locked: false,
      position: { x: -0.6, y: 7.54, z: -4.8 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 13.6, height: 3.0, depth: 0.3 },
      material: createDefaultMaterial('plaster'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('l3_bed'),
      name: 'L3 Penthouse Suite Bed',
      kind: 'bed',
      layer: 'A-INT',
      visible: true,
      locked: false,
      position: { x: -2.8, y: 7.54, z: -2.4 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 2.2, height: 1.05, depth: 2.3 },
      material: createDefaultMaterial('plaster'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('roof_truss'),
      name: 'Roof Space Truss Array',
      kind: 'truss',
      layer: 'A-STRUC',
      visible: true,
      locked: false,
      position: { x: 0, y: 10.54, z: -3.2 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 15.0, height: 0.78, depth: 0.48 },
      material: createDefaultMaterial('steel'),
      modifiers: {
        ...createDefaultModifiers(),
        arrayCount: 3,
        arrayOffsetX: 0,
        arrayOffsetZ: 3.2,
      },
    },
    {
      id: nextId('roof_crown'),
      name: 'Penthouse Cantilever Roof',
      kind: 'pavilion_roof',
      layer: 'A-ROOF',
      visible: true,
      locked: false,
      position: { x: 0, y: 11.32, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 16.4, height: 0.38, depth: 11.8 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
    },
    // Seamless Atrium Boulevard with integrated mid-block crosswalk & street lamps
    {
      id: nextId('road_boulevard'),
      name: 'Atrium Boulevard & Crosswalk',
      kind: 'road_segment',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 0, y: 0, z: 11.4 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 28.0, depth: 6.2, steps: 1 },
      material: { ...createDefaultMaterial('concrete'), color: '#2A2E33' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('lamp_west'),
      name: 'West Boulevard Street Lamp',
      kind: 'street_lamp',
      layer: 'A-LITE',
      visible: true,
      locked: false,
      position: { x: -5.2, y: 0.095, z: 8.88 },
      rotation: { x: 0, y: -Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 4.8 },
      material: { ...createDefaultMaterial('steel'), color: '#2B2F34' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('lamp_east'),
      name: 'East Boulevard Street Lamp',
      kind: 'street_lamp',
      layer: 'A-LITE',
      visible: true,
      locked: false,
      position: { x: 5.2, y: 0.095, z: 8.88 },
      rotation: { x: 0, y: -Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 4.8 },
      material: { ...createDefaultMaterial('steel'), color: '#2B2F34' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('bench_west'),
      name: 'West Plaza Timber Bench',
      kind: 'park_bench',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: -5.6, y: 0.38, z: 5.9 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 1.9, height: 0.82, depth: 0.62 },
      material: createDefaultMaterial('oak'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('bench_east'),
      name: 'East Plaza Timber Bench',
      kind: 'park_bench',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 5.6, y: 0.38, z: 5.9 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 1.9, height: 0.82, depth: 0.62 },
      material: createDefaultMaterial('oak'),
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('tree_sw'),
      name: 'Southwest Lawn Oak',
      kind: 'tree',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: -11.4, y: 0, z: 4.8 },
      rotation: { x: 0, y: 0.5, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 5.8, radius: 1.9 },
      material: { ...createDefaultMaterial('clay'), color: '#3D6E2D' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('tree_nw'),
      name: 'Northwest Courtyard Maple',
      kind: 'tree',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: -11.2, y: 0, z: -4.2 },
      rotation: { x: 0, y: 1.8, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 6.4, radius: 2.0 },
      material: { ...createDefaultMaterial('clay'), color: '#457632' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('tree_se'),
      name: 'Southeast Lawn Oak',
      kind: 'tree',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 11.4, y: 0, z: 4.8 },
      rotation: { x: 0, y: 2.4, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 5.4, radius: 1.75 },
      material: { ...createDefaultMaterial('clay'), color: '#3E722F' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('tree_ne'),
      name: 'Northeast Park Tree',
      kind: 'tree',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 11.2, y: 0, z: -4.4 },
      rotation: { x: 0, y: 0.9, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 6.1, radius: 1.85 },
      material: { ...createDefaultMaterial('clay'), color: '#3A6A2A' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('car_eastbound'),
      name: 'Eastbound Urban Sedan',
      kind: 'car',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: -6.8, y: 0.06, z: 12.25 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 4.4, height: 1.48, depth: 1.88 },
      material: { ...createDefaultMaterial('aluminum'), color: '#C2CBD4' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('car_westbound'),
      name: 'Westbound Coupe EV',
      kind: 'car',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 7.4, y: 0.06, z: 10.55 },
      rotation: { x: 0, y: Math.PI, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { width: 4.3, height: 1.46, depth: 1.86 },
      material: { ...createDefaultMaterial('aluminum'), color: '#9E4B35' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('person_plaza1'),
      name: 'Pedestrian Entering Plaza',
      kind: 'person',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 1.1, y: 0.38, z: 5.8 },
      rotation: { x: 0, y: 2.8, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 1.76 },
      material: { ...createDefaultMaterial('fabric'), color: '#C86A38' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('person_plaza2'),
      name: 'Architect on Terrace',
      kind: 'person',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: -2.4, y: 0.38, z: 5.6 },
      rotation: { x: 0, y: 0.6, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 1.72 },
      material: { ...createDefaultMaterial('fabric'), color: '#475563' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('person_walk1'),
      name: 'Sidewalk Pedestrian West',
      kind: 'person',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: -4.1, y: 0.095, z: 8.9 },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 1.78 },
      material: { ...createDefaultMaterial('fabric'), color: '#7D6A4E' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('person_cross'),
      name: 'Crosswalk Pedestrian',
      kind: 'person',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 0.35, y: 0.06, z: 11.2 },
      rotation: { x: 0, y: Math.PI, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 1.68 },
      material: { ...createDefaultMaterial('fabric'), color: '#5A7552' },
      modifiers: createDefaultModifiers(),
    },
    {
      id: nextId('person_lobby'),
      name: 'Atrium Visitor',
      kind: 'person',
      layer: 'A-SITE',
      visible: true,
      locked: false,
      position: { x: 2.2, y: 0.38, z: 2.5 },
      rotation: { x: 0, y: -0.9, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      params: { height: 1.74 },
      material: { ...createDefaultMaterial('fabric'), color: '#8A543E' },
      modifiers: createDefaultModifiers(),
    },
  ];
}
