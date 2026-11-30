import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CustomMeshPayload, SculptBrush } from '../types/cad';

function ensureIndexedPayload(payload: CustomMeshPayload): {
  positions: number[];
  indices: number[];
} {
  if (payload.indices && payload.indices.length >= 3) {
    return {
      positions: [...payload.positions],
      indices: [...payload.indices],
    };
  }
  const vertCount = Math.floor(payload.positions.length / 3);
  const indices: number[] = [];
  for (let i = 0; i < vertCount; i++) indices.push(i);
  return { positions: [...payload.positions], indices };
}

function finalizePayload(
  positions: number[],
  indices?: number[],
): CustomMeshPayload {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (indices && indices.length >= 3) {
    geo.setIndex(indices);
  }
  const welded = BufferGeometryUtils.mergeVertices(geo, 1e-4);
  welded.computeVertexNormals();
  const out: CustomMeshPayload = {
    positions: Array.from(welded.getAttribute('position').array as Float32Array),
    normals: Array.from(welded.getAttribute('normal').array as Float32Array),
    indices: welded.getIndex()
      ? Array.from(welded.getIndex()!.array as Uint16Array | Uint32Array)
      : undefined,
  };
  geo.dispose();
  welded.dispose();
  return out;
}

/**
 * Extrudes a single triangle face (faceIndex) along its normal by `distance`.
 */
export function extrudeFace(
  payload: CustomMeshPayload,
  faceIndex: number,
  distance = 0.35,
): CustomMeshPayload {
  const { positions, indices } = ensureIndexedPayload(payload);
  const triStart = faceIndex * 3;
  if (triStart + 2 >= indices.length) return payload;

  const i0 = indices[triStart];
  const i1 = indices[triStart + 1];
  const i2 = indices[triStart + 2];

  const v0 = new THREE.Vector3(
    positions[i0 * 3],
    positions[i0 * 3 + 1],
    positions[i0 * 3 + 2],
  );
  const v1 = new THREE.Vector3(
    positions[i1 * 3],
    positions[i1 * 3 + 1],
    positions[i1 * 3 + 2],
  );
  const v2 = new THREE.Vector3(
    positions[i2 * 3],
    positions[i2 * 3 + 1],
    positions[i2 * 3 + 2],
  );

  const edge1 = new THREE.Vector3().subVectors(v1, v0);
  const edge2 = new THREE.Vector3().subVectors(v2, v0);
  const normal = new THREE.Vector3().crossVectors(edge1, edge2).normalize();
  if (normal.lengthSq() < 1e-6) return payload;

  const offset = normal.multiplyScalar(distance);
  const n0 = v0.clone().add(offset);
  const n1 = v1.clone().add(offset);
  const n2 = v2.clone().add(offset);

  const baseIdx = positions.length / 3;
  positions.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);

  const j0 = baseIdx;
  const j1 = baseIdx + 1;
  const j2 = baseIdx + 2;

  // Replace original face with extruded cap
  indices[triStart] = j0;
  indices[triStart + 1] = j1;
  indices[triStart + 2] = j2;

  // Add 3 side quad walls (6 triangles)
  indices.push(i0, i1, j1, i0, j1, j0);
  indices.push(i1, i2, j2, i1, j2, j1);
  indices.push(i2, i0, j0, i2, j0, j2);

  return finalizePayload(positions, indices);
}

/**
 * Insets a single triangle face (faceIndex) toward its centroid by `ratio` (0.1 - 0.8).
 */
export function insetFace(
  payload: CustomMeshPayload,
  faceIndex: number,
  ratio = 0.35,
): CustomMeshPayload {
  const { positions, indices } = ensureIndexedPayload(payload);
  const triStart = faceIndex * 3;
  if (triStart + 2 >= indices.length) return payload;

  const i0 = indices[triStart];
  const i1 = indices[triStart + 1];
  const i2 = indices[triStart + 2];

  const v0 = new THREE.Vector3(
    positions[i0 * 3],
    positions[i0 * 3 + 1],
    positions[i0 * 3 + 2],
  );
  const v1 = new THREE.Vector3(
    positions[i1 * 3],
    positions[i1 * 3 + 1],
    positions[i1 * 3 + 2],
  );
  const v2 = new THREE.Vector3(
    positions[i2 * 3],
    positions[i2 * 3 + 1],
    positions[i2 * 3 + 2],
  );

  const center = new THREE.Vector3()
    .add(v0)
    .add(v1)
    .add(v2)
    .divideScalar(3);

  const n0 = v0.clone().lerp(center, ratio);
  const n1 = v1.clone().lerp(center, ratio);
  const n2 = v2.clone().lerp(center, ratio);

  const baseIdx = positions.length / 3;
  positions.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);

  const j0 = baseIdx;
  const j1 = baseIdx + 1;
  const j2 = baseIdx + 2;

  indices[triStart] = j0;
  indices[triStart + 1] = j1;
  indices[triStart + 2] = j2;

  indices.push(i0, i1, j1, i0, j1, j0);
  indices.push(i1, i2, j2, i1, j2, j1);
  indices.push(i2, i0, j0, i2, j0, j2);

  return finalizePayload(positions, indices);
}

/**
 * Deletes a single triangle face.
 */
export function deleteFace(
  payload: CustomMeshPayload,
  faceIndex: number,
): CustomMeshPayload {
  const { positions, indices } = ensureIndexedPayload(payload);
  const triStart = faceIndex * 3;
  if (triStart + 2 >= indices.length || indices.length <= 3) return payload;
  indices.splice(triStart, 3);
  return finalizePayload(positions, indices);
}

/**
 * Laplacian Smooth: relaxes vertices toward neighbor averages to create smooth organic meshes.
 */
export function smoothCustomMesh(
  payload: CustomMeshPayload,
  factor = 0.45,
): CustomMeshPayload {
  const { positions, indices } = ensureIndexedPayload(payload);
  const vertCount = Math.floor(positions.length / 3);
  const neighbors: Set<number>[] = Array.from(
    { length: vertCount },
    () => new Set<number>(),
  );

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    if (a < vertCount && b < vertCount && c < vertCount) {
      neighbors[a].add(b).add(c);
      neighbors[b].add(a).add(c);
      neighbors[c].add(a).add(b);
    }
  }

  const nextPos = [...positions];
  for (let v = 0; v < vertCount; v++) {
    const nbrs = neighbors[v];
    if (nbrs.size === 0) continue;
    let ax = 0;
    let ay = 0;
    let az = 0;
    nbrs.forEach((n) => {
      ax += positions[n * 3];
      ay += positions[n * 3 + 1];
      az += positions[n * 3 + 2];
    });
    ax /= nbrs.size;
    ay /= nbrs.size;
    az /= nbrs.size;

    nextPos[v * 3] = THREE.MathUtils.lerp(positions[v * 3], ax, factor);
    nextPos[v * 3 + 1] = THREE.MathUtils.lerp(positions[v * 3 + 1], ay, factor);
    nextPos[v * 3 + 2] = THREE.MathUtils.lerp(positions[v * 3 + 2], az, factor);
  }

  return finalizePayload(nextPos, indices);
}

/**
 * Applies a live Sculpt Brush stroke directly onto a Three.js BufferGeometry.
 */
export function applySculptStrokeOnGeometry(
  geometry: THREE.BufferGeometry,
  localHitPoint: THREE.Vector3,
  localHitNormal: THREE.Vector3,
  localDragDelta: THREE.Vector3,
  brush: SculptBrush,
  radius: number,
  strength: number,
): boolean {
  const posAttr = geometry.getAttribute('position');
  const normAttr = geometry.getAttribute('normal');
  if (!posAttr) return false;

  const count = posAttr.count;
  const rSq = radius * radius;
  let modified = false;

  if (brush === 'smooth') {
    const indexAttr = geometry.getIndex();
    const affected: number[] = [];
    for (let i = 0; i < count; i++) {
      const dx = posAttr.getX(i) - localHitPoint.x;
      const dy = posAttr.getY(i) - localHitPoint.y;
      const dz = posAttr.getZ(i) - localHitPoint.z;
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        affected.push(i);
      }
    }
    if (affected.length === 0) return false;
    // Compute local centroid of affected region for fast smooth
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const idx of affected) {
      cx += posAttr.getX(idx);
      cy += posAttr.getY(idx);
      cz += posAttr.getZ(idx);
    }
    cx /= affected.length;
    cy /= affected.length;
    cz /= affected.length;
    void indexAttr;

    for (const idx of affected) {
      const vx = posAttr.getX(idx);
      const vy = posAttr.getY(idx);
      const vz = posAttr.getZ(idx);
      const dist = Math.hypot(
        vx - localHitPoint.x,
        vy - localHitPoint.y,
        vz - localHitPoint.z,
      );
      const falloff = 0.5 * (1 + Math.cos((Math.PI * dist) / radius));
      const amt = Math.min(0.45, strength * falloff * 0.25);
      posAttr.setXYZ(
        idx,
        THREE.MathUtils.lerp(vx, cx, amt),
        THREE.MathUtils.lerp(vy, cy, amt),
        THREE.MathUtils.lerp(vz, cz, amt),
      );
      modified = true;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const dx = vx - localHitPoint.x;
      const dy = vy - localHitPoint.y;
      const dz = vz - localHitPoint.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq) continue;

      const dist = Math.sqrt(dSq);
      const falloff = 0.5 * (1 + Math.cos((Math.PI * dist) / radius));
      modified = true;

      if (brush === 'grab') {
        posAttr.setXYZ(
          i,
          vx + localDragDelta.x * falloff,
          vy + localDragDelta.y * falloff,
          vz + localDragDelta.z * falloff,
        );
      } else {
        const dirSign = brush === 'carve' ? -1 : 1;
        const nx = normAttr ? normAttr.getX(i) : localHitNormal.x;
        const ny = normAttr ? normAttr.getY(i) : localHitNormal.y;
        const nz = normAttr ? normAttr.getZ(i) : localHitNormal.z;
        const disp = dirSign * strength * falloff * 0.08;
        posAttr.setXYZ(i, vx + nx * disp, vy + ny * disp, vz + nz * disp);
      }
    }
  }

  if (modified) {
    posAttr.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return modified;
}
