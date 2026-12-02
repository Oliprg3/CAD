import { BuildingLevel, SceneObjectData } from '../types/cad';

export type BimDiscipline =
  | 'Structure'
  | 'Envelope'
  | 'Glazing'
  | 'Site & Survey'
  | 'MEP & Lighting'
  | 'Interior'
  | 'Massing';

export interface ObjectQuantityMetrics {
  id: string;
  name: string;
  kind: SceneObjectData['kind'];
  layer: string;
  discipline: BimDiscipline;
  levelName: string;
  widthM: number;
  heightM: number;
  depthM: number;
  footprintM2: number;
  surfaceAreaM2: number;
  volumeM3: number;
  concreteM3: number;
  steelKg: number;
  glazingM2: number;
  estimatedCostUsd: number;
  center: { x: number; y: number; z: number };
}

export interface ProjectBOQSummary {
  rows: ObjectQuantityMetrics[];
  totalObjects: number;
  totalFootprintM2: number;
  totalVolumeM3: number;
  totalConcreteM3: number;
  totalSteelKg: number;
  totalGlazingM2: number;
  totalWallAreaM2: number;
  totalEstimatedCostUsd: number;
  byDiscipline: Record<
    BimDiscipline,
    { count: number; volumeM3: number; costUsd: number }
  >;
}

export interface ConstructionClash {
  id: string;
  objectAId: string;
  objectAName: string;
  objectBId: string;
  objectBName: string;
  overlapVolumeM3: number;
  maxPenetrationM: number;
  midpoint: { x: number; y: number; z: number };
  severity: 'critical' | 'warning';
}

export interface PlanUnderlayItem {
  id: string;
  name: string;
  kind: SceneObjectData['kind'];
  cx: number;
  cz: number;
  width: number;
  depth: number;
  rotY: number;
  isRound: boolean;
}

export const DEFAULT_BUILDING_LEVELS: BuildingLevel[] = [
  { id: 'lvl_found', name: 'Foundation (-1.2m)', elevation: -1.2, height: 1.2 },
  { id: 'lvl_0', name: 'Ground FL (+0.0m)', elevation: 0, height: 3.4 },
  { id: 'lvl_1', name: 'Level 1 (+3.4m)', elevation: 3.4, height: 3.4 },
  { id: 'lvl_2', name: 'Level 2 (+6.8m)', elevation: 6.8, height: 3.4 },
  { id: 'lvl_roof', name: 'Roof (+10.2m)', elevation: 10.2, height: 3.0 },
];

export function resolveObjectBoundsLocal(obj: SceneObjectData): {
  w: number;
  h: number;
  d: number;
} {
  const p = obj.params || {};
  const sx = Math.abs(obj.scale.x || 1);
  const sy = Math.abs(obj.scale.y || 1);
  const sz = Math.abs(obj.scale.z || 1);

  let w = 1.6;
  let h = 1.6;
  let d = 1.6;

  switch (obj.kind) {
    case 'wall':
    case 'door_wall':
    case 'window_wall':
    case 'pavilion_roof':
    case 'gable_roof':
    case 'archway':
    case 'truss':
    case 'box':
    case 'sofa':
    case 'dining_table':
    case 'kitchen_island':
    case 'bed':
    case 'bookshelf':
    case 'staircase':
    case 'rebar_footing':
    case 'steel_ibeam':
    case 'mep_duct':
    case 'railing':
    case 'scaffolding':
      w = p.width ?? (obj.kind === 'scaffolding' ? 3.0 : obj.kind === 'steel_ibeam' ? 5.0 : 2.0);
      h = p.height ?? (obj.kind === 'scaffolding' ? 4.2 : obj.kind === 'steel_ibeam' ? 0.36 : 2.0);
      d = p.depth ?? (obj.kind === 'scaffolding' ? 1.4 : obj.kind === 'steel_ibeam' ? 0.22 : 0.4);
      break;
    case 'plane':
    case 'rug':
      w = p.width ?? 4.0;
      h = 0.06;
      d = p.depth ?? 4.0;
      break;
    case 'column':
    case 'cylinder':
    case 'cone': {
      const r = p.radius ?? 0.35;
      w = r * 2;
      d = r * 2;
      h = p.height ?? 3.0;
      break;
    }
    case 'spiral_stair': {
      const r = p.radius ?? 1.35;
      w = r * 2;
      d = r * 2;
      h = p.height ?? 3.0;
      break;
    }
    case 'sphere': {
      const r = p.radius ?? 0.9;
      w = r * 2;
      h = r * 2;
      d = r * 2;
      break;
    }
    case 'torus': {
      const r = p.radius ?? 0.85;
      const t = p.tube ?? 0.28;
      w = (r + t) * 2;
      d = (r + t) * 2;
      h = t * 2;
      break;
    }
    case 'gear': {
      const r = p.radius ?? 1.1;
      w = r * 2;
      d = r * 2;
      h = p.height ?? 0.28;
      break;
    }
    case 'total_station':
    case 'laser_level':
    case 'studio_light':
      w = 0.9;
      d = 0.9;
      h = p.height ?? 1.65;
      break;
    case 'tower_crane':
      w = p.width ?? 16.0;
      d = 2.6;
      h = p.height ?? 18.0;
      break;
    case 'pendant_light':
      w = p.width ?? 1.4;
      d = p.width ?? 1.4;
      h = p.height ?? 0.95;
      break;
    case 'floor_lamp':
      w = 0.45;
      d = 0.45;
      h = p.height ?? 1.75;
      break;
    case 'indoor_plant':
      w = 0.95;
      d = 0.95;
      h = p.height ?? 1.85;
      break;
    case 'road_segment':
      w = p.width ?? 14.0;
      d = p.depth ?? 6.2;
      h = 0.12;
      break;
    case 'road_intersection':
      w = p.width ?? 6.8;
      d = p.depth ?? 6.8;
      h = 0.12;
      break;
    case 'tree': {
      const r = p.radius ?? 1.7;
      w = r * 2;
      d = r * 2;
      h = p.height ?? 5.4;
      break;
    }
    case 'person':
      w = 0.55;
      d = 0.4;
      h = p.height ?? 1.75;
      break;
    case 'car':
      w = p.width ?? 4.4;
      d = p.depth ?? 1.88;
      h = p.height ?? 1.48;
      break;
    case 'street_lamp':
      w = 1.25;
      d = 0.45;
      h = p.height ?? 4.8;
      break;
    case 'park_bench':
      w = p.width ?? 1.85;
      d = p.depth ?? 0.65;
      h = p.height ?? 0.82;
      break;
    case 'extruded_cad': {
      const pts = obj.cadPoints || [];
      if (pts.length >= 2) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const pt of pts) {
          if (pt.x < minX) minX = pt.x;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.z < minZ) minZ = pt.z;
          if (pt.z > maxZ) maxZ = pt.z;
        }
        w = Math.max(0.2, maxX - minX);
        d = Math.max(0.2, maxZ - minZ);
      }
      h = p.height ?? 2.4;
      break;
    }
    case 'custom_mesh': {
      const pos = obj.customMesh?.positions;
      if (pos && pos.length >= 3) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i];
          const y = pos[i + 1];
          const z = pos[i + 2];
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
        w = Math.max(0.1, maxX - minX);
        h = Math.max(0.1, maxY - minY);
        d = Math.max(0.1, maxZ - minZ);
      }
      break;
    }
  }

  return { w: w * sx, h: h * sy, d: d * sz };
}

export function classifyDiscipline(obj: SceneObjectData): BimDiscipline {
  switch (obj.kind) {
    case 'column':
    case 'rebar_footing':
    case 'steel_ibeam':
    case 'truss':
    case 'staircase':
    case 'spiral_stair':
      return 'Structure';
    case 'wall':
    case 'door_wall':
    case 'archway':
    case 'pavilion_roof':
    case 'gable_roof':
    case 'railing':
      return 'Envelope';
    case 'window_wall':
      return 'Glazing';
    case 'total_station':
    case 'laser_level':
    case 'tower_crane':
    case 'scaffolding':
    case 'road_segment':
    case 'road_intersection':
    case 'tree':
    case 'person':
    case 'car':
    case 'park_bench':
      return 'Site & Survey';
    case 'mep_duct':
    case 'pendant_light':
    case 'floor_lamp':
    case 'studio_light':
    case 'street_lamp':
      return 'MEP & Lighting';
    case 'sofa':
    case 'dining_table':
    case 'kitchen_island':
    case 'bed':
    case 'bookshelf':
    case 'rug':
    case 'indoor_plant':
      return 'Interior';
    default:
      return obj.layer === 'A-STRUC'
        ? 'Structure'
        : obj.layer === 'A-WALL'
          ? 'Envelope'
          : 'Massing';
  }
}

export function resolveObjectLevelName(
  elevationY: number,
  levels: BuildingLevel[] = DEFAULT_BUILDING_LEVELS,
): string {
  const sorted = [...levels].sort((a, b) => a.elevation - b.elevation);
  let chosen = sorted[0];
  for (const lvl of sorted) {
    if (elevationY >= lvl.elevation - 0.35) {
      chosen = lvl;
    }
  }
  return chosen ? chosen.name : 'Ground FL (+0.0m)';
}

export function computeObjectQuantities(
  obj: SceneObjectData,
  levels: BuildingLevel[] = DEFAULT_BUILDING_LEVELS,
): ObjectQuantityMetrics {
  const { w, h, d } = resolveObjectBoundsLocal(obj);
  const copies =
    Math.max(1, Math.round(obj.modifiers.arrayCount || 1)) *
    (obj.modifiers.mirrorX ? 2 : 1) *
    (obj.modifiers.mirrorZ ? 2 : 1);

  const discipline = classifyDiscipline(obj);

  let footprintM2 = w * d;
  let volumeM3 = w * h * d;
  let surfaceAreaM2 = 2 * (w * h + d * h + w * d);

  if (obj.kind === 'column' || obj.kind === 'cylinder') {
    const r = Math.min(w, d) * 0.5;
    footprintM2 = Math.PI * r * r;
    volumeM3 = footprintM2 * h;
    surfaceAreaM2 = 2 * Math.PI * r * h + 2 * footprintM2;
  } else if (obj.kind === 'sphere') {
    const r = w * 0.5;
    footprintM2 = Math.PI * r * r;
    volumeM3 = (4 / 3) * Math.PI * r * r * r;
    surfaceAreaM2 = 4 * Math.PI * r * r;
  } else if (obj.kind === 'steel_ibeam') {
    // Wide flange section fills ~18% of bounding box
    volumeM3 = w * h * d * 0.18;
    surfaceAreaM2 = (w * (2 * d + 2 * h)) * 0.85;
  } else if (obj.kind === 'truss' || obj.kind === 'scaffolding' || obj.kind === 'tower_crane') {
    volumeM3 = w * h * d * 0.08;
  } else if (obj.kind === 'mep_duct') {
    surfaceAreaM2 = 2 * (h + d) * w;
    volumeM3 = w * h * d * 0.12;
  }

  footprintM2 *= copies;
  volumeM3 *= copies;
  surfaceAreaM2 *= copies;

  let concreteM3 = 0;
  let steelKg = 0;
  let glazingM2 = 0;
  let estimatedCostUsd = 0;

  if (obj.kind === 'rebar_footing') {
    concreteM3 = volumeM3 * 0.72;
    steelKg = concreteM3 * 125; // 125 kg rebar / m3
    estimatedCostUsd = concreteM3 * 165 + steelKg * 1.65;
  } else if (obj.kind === 'steel_ibeam' || obj.kind === 'truss') {
    steelKg = volumeM3 * 7850;
    estimatedCostUsd = steelKg * 2.4;
  } else if (obj.kind === 'window_wall') {
    glazingM2 = w * h * 0.82 * copies;
    steelKg = w * h * 8.5 * copies;
    estimatedCostUsd = glazingM2 * 340 + steelKg * 3.1;
  } else if (obj.material.preset === 'concrete') {
    concreteM3 = volumeM3;
    steelKg = concreteM3 * 85;
    estimatedCostUsd = concreteM3 * 155 + steelKg * 1.5;
  } else if (obj.material.preset === 'steel' || obj.material.preset === 'aluminum') {
    steelKg = Math.min(volumeM3 * 2200, (w + h + d) * 32 * copies);
    estimatedCostUsd = steelKg * 2.8;
  } else if (discipline === 'Site & Survey') {
    estimatedCostUsd =
      obj.kind === 'tower_crane'
        ? 4500 * copies
        : obj.kind === 'scaffolding'
          ? w * h * 42 * copies
          : obj.kind === 'total_station'
            ? 850 * copies
            : 320 * copies;
  } else if (discipline === 'MEP & Lighting') {
    estimatedCostUsd =
      obj.kind === 'mep_duct'
        ? w * 145 * copies
        : 280 * copies;
  } else if (discipline === 'Envelope') {
    const faceArea = w * h * copies;
    estimatedCostUsd = faceArea * (obj.material.preset === 'brick' ? 145 : 95);
  } else if (discipline === 'Interior') {
    estimatedCostUsd = 650 * copies;
  } else {
    estimatedCostUsd = Math.max(40, volumeM3 * 110);
  }

  return {
    id: obj.id,
    name: obj.name,
    kind: obj.kind,
    layer: obj.layer,
    discipline,
    levelName: resolveObjectLevelName(obj.position.y, levels),
    widthM: w,
    heightM: h,
    depthM: d,
    footprintM2,
    surfaceAreaM2,
    volumeM3,
    concreteM3,
    steelKg,
    glazingM2,
    estimatedCostUsd,
    center: {
      x: obj.position.x,
      y: obj.position.y + h * 0.5,
      z: obj.position.z,
    },
  };
}

export function computeProjectBOQ(
  objects: SceneObjectData[],
  levels: BuildingLevel[] = DEFAULT_BUILDING_LEVELS,
): ProjectBOQSummary {
  const visible = objects.filter((o) => o.visible);
  const rows = visible.map((o) => computeObjectQuantities(o, levels));

  const byDiscipline: ProjectBOQSummary['byDiscipline'] = {
    Structure: { count: 0, volumeM3: 0, costUsd: 0 },
    Envelope: { count: 0, volumeM3: 0, costUsd: 0 },
    Glazing: { count: 0, volumeM3: 0, costUsd: 0 },
    'Site & Survey': { count: 0, volumeM3: 0, costUsd: 0 },
    'MEP & Lighting': { count: 0, volumeM3: 0, costUsd: 0 },
    Interior: { count: 0, volumeM3: 0, costUsd: 0 },
    Massing: { count: 0, volumeM3: 0, costUsd: 0 },
  };

  let totalFootprintM2 = 0;
  let totalVolumeM3 = 0;
  let totalConcreteM3 = 0;
  let totalSteelKg = 0;
  let totalGlazingM2 = 0;
  let totalWallAreaM2 = 0;
  let totalEstimatedCostUsd = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    totalFootprintM2 += r.footprintM2;
    totalVolumeM3 += r.volumeM3;
    totalConcreteM3 += r.concreteM3;
    totalSteelKg += r.steelKg;
    totalGlazingM2 += r.glazingM2;
    if (r.kind === 'wall' || r.kind === 'door_wall') {
      totalWallAreaM2 += r.widthM * r.heightM;
    }
    totalEstimatedCostUsd += r.estimatedCostUsd;

    byDiscipline[r.discipline].count += 1;
    byDiscipline[r.discipline].volumeM3 += r.volumeM3;
    byDiscipline[r.discipline].costUsd += r.estimatedCostUsd;
  }

  return {
    rows,
    totalObjects: rows.length,
    totalFootprintM2,
    totalVolumeM3,
    totalConcreteM3,
    totalSteelKg,
    totalGlazingM2,
    totalWallAreaM2,
    totalEstimatedCostUsd,
    byDiscipline,
  };
}

function getWorldAABB(obj: SceneObjectData): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  const { w, h, d } = resolveObjectBoundsLocal(obj);
  const c = Math.abs(Math.cos(obj.rotation.y || 0));
  const s = Math.abs(Math.sin(obj.rotation.y || 0));
  const rw = w * c + d * s;
  const rd = w * s + d * c;
  const cx = obj.position.x;
  const cz = obj.position.z;
  const minY = obj.position.y;
  const maxY = obj.position.y + h;
  return {
    minX: cx - rw * 0.5,
    maxX: cx + rw * 0.5,
    minY,
    maxY,
    minZ: cz - rd * 0.5,
    maxZ: cz + rd * 0.5,
  };
}

export function detectConstructionClashes(
  objects: SceneObjectData[],
  clearanceTol = 0.04,
): ConstructionClash[] {
  const candidates = objects.filter(
    (o) =>
      o.visible &&
      o.kind !== 'plane' &&
      o.kind !== 'rug' &&
      o.kind !== 'pavilion_roof',
  );
  const boxes = candidates.map((o) => ({ obj: o, box: getWorldAABB(o) }));
  const clashes: ConstructionClash[] = [];

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i];
      const B = boxes[j];

      // Skip intentional wall-to-wall T/L corner joints (< 0.35m overlap)
      const isBothWalls =
        (A.obj.kind === 'wall' || A.obj.kind === 'window_wall' || A.obj.kind === 'door_wall') &&
        (B.obj.kind === 'wall' || B.obj.kind === 'window_wall' || B.obj.kind === 'door_wall');

      const ox = Math.min(A.box.maxX, B.box.maxX) - Math.max(A.box.minX, B.box.minX);
      const oy = Math.min(A.box.maxY, B.box.maxY) - Math.max(A.box.minY, B.box.minY);
      const oz = Math.min(A.box.maxZ, B.box.maxZ) - Math.max(A.box.minZ, B.box.minZ);

      if (ox > clearanceTol && oy > clearanceTol && oz > clearanceTol) {
        const minPen = Math.min(ox, oy, oz);
        if (isBothWalls && minPen < 0.32) continue;
        // Ignore stacked slab-to-wall contact where Y overlap < 0.08m
        if (oy < 0.08) continue;

        const overlapVolumeM3 = ox * oy * oz;
        if (overlapVolumeM3 < 0.008) continue;

        const mx =
          (Math.max(A.box.minX, B.box.minX) + Math.min(A.box.maxX, B.box.maxX)) * 0.5;
        const my =
          (Math.max(A.box.minY, B.box.minY) + Math.min(A.box.maxY, B.box.maxY)) * 0.5;
        const mz =
          (Math.max(A.box.minZ, B.box.minZ) + Math.min(A.box.maxZ, B.box.maxZ)) * 0.5;

        const involvesMepOrStructure =
          classifyDiscipline(A.obj) === 'MEP & Lighting' ||
          classifyDiscipline(B.obj) === 'MEP & Lighting' ||
          classifyDiscipline(A.obj) === 'Structure' ||
          classifyDiscipline(B.obj) === 'Structure';

        clashes.push({
          id: `clash_${A.obj.id}_${B.obj.id}`,
          objectAId: A.obj.id,
          objectAName: A.obj.name,
          objectBId: B.obj.id,
          objectBName: B.obj.name,
          overlapVolumeM3,
          maxPenetrationM: minPen,
          midpoint: { x: mx, y: my, z: mz },
          severity: involvesMepOrStructure && minPen > 0.12 ? 'critical' : 'warning',
        });
      }
    }
  }

  return clashes.sort((a, b) => b.overlapVolumeM3 - a.overlapVolumeM3).slice(0, 30);
}

export function project3DPlanUnderlay(
  objects: SceneObjectData[],
): PlanUnderlayItem[] {
  return objects
    .filter((o) => o.visible)
    .map((o) => {
      const { w, d } = resolveObjectBoundsLocal(o);
      const isRound =
        o.kind === 'column' ||
        o.kind === 'cylinder' ||
        o.kind === 'spiral_stair' ||
        o.kind === 'sphere' ||
        o.kind === 'gear';
      return {
        id: o.id,
        name: o.name,
        kind: o.kind,
        cx: o.position.x,
        cz: o.position.z,
        width: w,
        depth: d,
        rotY: -(o.rotation.y || 0),
        isRound,
      };
    });
}
