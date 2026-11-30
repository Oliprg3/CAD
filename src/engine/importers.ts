import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { CustomMeshPayload, SceneObjectData } from '../types/cad';
import {
  createDefaultMaterial,
  createDefaultModifiers,
  nextId,
} from './geometryBuilder';

function normalizeAndConvertGeometries(
  geos: THREE.BufferGeometry[],
): CustomMeshPayload {
  const prepared: THREE.BufferGeometry[] = [];
  for (const raw of geos) {
    let g = raw.clone();
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('tangent');
    g.deleteAttribute('color');
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    prepared.push(g);
  }

  const merged =
    prepared.length === 1
      ? prepared[0]
      : BufferGeometryUtils.mergeGeometries(prepared, false);

  // Center XZ and ground bottom Y=0, normalize oversized models to fit ~3.5m studio scale
  merged.computeBoundingBox();
  const box = merged.boundingBox!;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scaleFactor = maxDim > 8 || maxDim < 0.25 ? 3.2 / maxDim : 1;

  merged.translate(-center.x, -box.min.y, -center.z);
  if (scaleFactor !== 1) {
    merged.scale(scaleFactor, scaleFactor, scaleFactor);
  }

  const welded = BufferGeometryUtils.mergeVertices(merged, 1e-4);
  welded.computeVertexNormals();

  const payload: CustomMeshPayload = {
    positions: Array.from(welded.getAttribute('position').array as Float32Array),
    normals: Array.from(welded.getAttribute('normal').array as Float32Array),
    indices: welded.getIndex()
      ? Array.from(welded.getIndex()!.array as Uint16Array | Uint32Array)
      : undefined,
  };

  prepared.forEach((g) => g.dispose());
  merged.dispose();
  welded.dispose();
  return payload;
}

export async function import3DFile(
  file: File,
): Promise<{ objects?: SceneObjectData[]; message: string }> {
  const name = file.name;
  const lower = name.toLowerCase();
  const baseName = name.replace(/\.[^.]+$/, '');

  if (lower.endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : parsed?.objects;
    if (!Array.isArray(list)) {
      throw new Error('Invalid FormaCAD JSON project');
    }
    return { objects: list, message: `Opened ${list.length} objects from ${name}` };
  }

  if (lower.endsWith('.obj')) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    const geos: THREE.BufferGeometry[] = [];
    group.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const m = ch as THREE.Mesh;
        m.updateMatrixWorld(true);
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        geos.push(g);
      }
    });
    if (geos.length === 0) throw new Error('No mesh geometry found in OBJ');
    const customMesh = normalizeAndConvertGeometries(geos);
    geos.forEach((g) => g.dispose());
    const obj: SceneObjectData = {
      id: nextId('obj_imp'),
      name: baseName,
      kind: 'custom_mesh',
      layer: '0 - Default',
      visible: true,
      locked: false,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: createDefaultMaterial('clay'),
      modifiers: createDefaultModifiers(),
      customMesh,
    };
    return { objects: [obj], message: `Imported OBJ: ${baseName}` };
  }

  if (lower.endsWith('.stl')) {
    const buf = await file.arrayBuffer();
    const loader = new STLLoader();
    const geo = loader.parse(buf);
    const customMesh = normalizeAndConvertGeometries([geo]);
    geo.dispose();
    const obj: SceneObjectData = {
      id: nextId('stl_imp'),
      name: baseName,
      kind: 'custom_mesh',
      layer: 'M-MECH',
      visible: true,
      locked: false,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: createDefaultMaterial('aluminum'),
      modifiers: createDefaultModifiers(),
      customMesh,
    };
    return { objects: [obj], message: `Imported STL: ${baseName}` };
  }

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const buf = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buf, '', resolve, reject);
    });
    const geos: THREE.BufferGeometry[] = [];
    gltf.scene.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        const m = ch as THREE.Mesh;
        m.updateMatrixWorld(true);
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        geos.push(g);
      }
    });
    if (geos.length === 0) throw new Error('No mesh geometry found in GLB/GLTF');
    const customMesh = normalizeAndConvertGeometries(geos);
    geos.forEach((g) => g.dispose());
    const obj: SceneObjectData = {
      id: nextId('glb_imp'),
      name: baseName,
      kind: 'custom_mesh',
      layer: '0 - Default',
      visible: true,
      locked: false,
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      material: createDefaultMaterial('concrete'),
      modifiers: createDefaultModifiers(),
      customMesh,
    };
    return { objects: [obj], message: `Imported GLB/GLTF: ${baseName}` };
  }

  throw new Error('Unsupported format. Use .glb, .gltf, .obj, .stl, or .json');
}
