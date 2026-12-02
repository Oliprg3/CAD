import { SceneObjectData } from '../types/cad';
import {
  Cad2DArc,
  Cad2DBlock,
  Cad2DBlockRef,
  Cad2DCircle,
  Cad2DEntity,
  Cad2DHatch,
  Cad2DLine,
  Cad2DPolygon,
  Cad2DPolyline,
  Cad2DRect,
  Cad2DSnapSettings,
  Cad2DSnapType,
  Point2D,
} from '../types/cad2d';
import {
  createDefaultMaterial,
  createDefaultModifiers,
  nextId,
} from './geometryBuilder';

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function midpoint2D(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
}

export function rotatePointAround(
  pt: Point2D,
  center: Point2D,
  angleRad: number,
): Point2D {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * c - dy * s,
    y: center.y + dx * s + dy * c,
  };
}

export function pointToSegmentDist(
  p: Point2D,
  a: Point2D,
  b: Point2D,
): { dist: number; closest: Point2D; t: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-10) {
    return { dist: dist2D(p, a), closest: { ...a }, t: 0 };
  }
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2;
  t = Math.max(0, Math.min(1, t));
  const closest = { x: a.x + t * vx, y: a.y + t * vy };
  return { dist: dist2D(p, closest), closest, t };
}

export function lineLineIntersection(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
): { point: Point2D; tA: number; tB: number } | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-9) return null;
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const tA = (dx * dby - dy * dbx) / denom;
  const tB = (dx * day - dy * dax) / denom;
  return {
    point: { x: a1.x + tA * dax, y: a1.y + tA * day },
    tA,
    tB,
  };
}

export function segmentIntersection(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  eps = 1e-5,
): { point: Point2D; tA: number; tB: number } | null {
  const hit = lineLineIntersection(a1, a2, b1, b2);
  if (!hit) return null;
  if (
    hit.tA >= -eps &&
    hit.tA <= 1 + eps &&
    hit.tB >= -eps &&
    hit.tB <= 1 + eps
  ) {
    return hit;
  }
  return null;
}

export function evaluateSplinePoints(
  pts: Point2D[],
  closed: boolean,
  segmentsPerSpan = 10,
): Point2D[] {
  if (pts.length < 2) return pts;
  if (pts.length === 2) return pts;
  const out: Point2D[] = [];
  const count = closed ? pts.length : pts.length - 1;
  const getPt = (idx: number): Point2D => {
    if (closed) {
      return pts[((idx % pts.length) + pts.length) % pts.length];
    }
    if (idx < 0) return pts[0];
    if (idx >= pts.length) return pts[pts.length - 1];
    return pts[idx];
  };

  for (let i = 0; i < count; i++) {
    const p0 = getPt(i - 1);
    const p1 = getPt(i);
    const p2 = getPt(i + 1);
    const p3 = getPt(i + 2);
    for (let j = 0; j < segmentsPerSpan; j++) {
      const t = j / segmentsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  out.push(closed ? pts[0] : pts[pts.length - 1]);
  return out;
}

export function getRectCorners(r: Cad2DRect): Point2D[] {
  const cx = r.x + r.width * 0.5;
  const cy = r.y + r.height * 0.5;
  const raw: Point2D[] = [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ];
  if (Math.abs(r.rotation) < 1e-6) return raw;
  return raw.map((p) => rotatePointAround(p, { x: cx, y: cy }, r.rotation));
}

export function getPolygonVertices(poly: Cad2DPolygon): Point2D[] {
  const pts: Point2D[] = [];
  const sides = Math.max(3, Math.round(poly.sides));
  for (let i = 0; i < sides; i++) {
    const a = poly.rotation + (i / sides) * Math.PI * 2;
    pts.push({
      x: poly.cx + Math.cos(a) * poly.r,
      y: poly.cy + Math.sin(a) * poly.r,
    });
  }
  return pts;
}

export function transformBlockEntity(
  ent: Cad2DEntity,
  ref: Cad2DBlockRef,
  basePoint: Point2D,
): Cad2DEntity {
  const xform = (p: Point2D): Point2D => {
    const lx = (p.x - basePoint.x) * ref.scaleX;
    const ly = (p.y - basePoint.y) * ref.scaleY;
    const c = Math.cos(ref.rotation);
    const s = Math.sin(ref.rotation);
    return {
      x: ref.x + lx * c - ly * s,
      y: ref.y + lx * s + ly * c,
    };
  };
  const avgScale = (Math.abs(ref.scaleX) + Math.abs(ref.scaleY)) * 0.5;

  switch (ent.kind) {
    case 'line':
    case 'xline': {
      const p1 = xform({ x: ent.x1, y: ent.y1 });
      const p2 = xform({ x: ent.x2, y: ent.y2 });
      return { ...ent, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'polyline':
    case 'spline':
      return { ...ent, points: ent.points.map(xform) };
    case 'rect': {
      const c = xform({
        x: ent.x + ent.width * 0.5,
        y: ent.y + ent.height * 0.5,
      });
      const w = ent.width * ref.scaleX;
      const h = ent.height * ref.scaleY;
      return {
        ...ent,
        x: c.x - w * 0.5,
        y: c.y - h * 0.5,
        width: w,
        height: h,
        rotation: ent.rotation + ref.rotation,
      };
    }
    case 'circle': {
      const c = xform({ x: ent.cx, y: ent.cy });
      return { ...ent, cx: c.x, cy: c.y, r: ent.r * avgScale };
    }
    case 'ellipse': {
      const c = xform({ x: ent.cx, y: ent.cy });
      return {
        ...ent,
        cx: c.x,
        cy: c.y,
        rx: ent.rx * Math.abs(ref.scaleX),
        ry: ent.ry * Math.abs(ref.scaleY),
        rotation: ent.rotation + ref.rotation,
      };
    }
    case 'arc': {
      const c = xform({ x: ent.cx, y: ent.cy });
      return {
        ...ent,
        cx: c.x,
        cy: c.y,
        r: ent.r * avgScale,
        startAngle: ent.startAngle + ref.rotation,
        endAngle: ent.endAngle + ref.rotation,
      };
    }
    case 'polygon': {
      const c = xform({ x: ent.cx, y: ent.cy });
      return {
        ...ent,
        cx: c.x,
        cy: c.y,
        r: ent.r * avgScale,
        rotation: ent.rotation + ref.rotation,
      };
    }
    case 'hatch':
      return { ...ent, boundary: ent.boundary.map(xform) };
    case 'text': {
      const p = xform({ x: ent.x, y: ent.y });
      return {
        ...ent,
        x: p.x,
        y: p.y,
        height: ent.height * avgScale,
        rotation: ent.rotation + ref.rotation,
      };
    }
    case 'dimension': {
      const p1 = xform({ x: ent.x1, y: ent.y1 });
      const p2 = xform({ x: ent.x2, y: ent.y2 });
      return { ...ent, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'block_ref': {
      const p = xform({ x: ent.x, y: ent.y });
      return {
        ...ent,
        x: p.x,
        y: p.y,
        scaleX: ent.scaleX * ref.scaleX,
        scaleY: ent.scaleY * ref.scaleY,
        rotation: ent.rotation + ref.rotation,
      };
    }
  }
}

export function sampleEntitySegments(
  ent: Cad2DEntity,
  blocks: Cad2DBlock[],
  arcSteps = 28,
): Array<[Point2D, Point2D]> {
  switch (ent.kind) {
    case 'line':
      return [
        [
          { x: ent.x1, y: ent.y1 },
          { x: ent.x2, y: ent.y2 },
        ],
      ];
    case 'xline': {
      const dx = ent.x2 - ent.x1;
      const dy = ent.y2 - ent.y1;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      return [
        [
          { x: ent.x1 - ux * 120, y: ent.y1 - uy * 120 },
          { x: ent.x1 + ux * 120, y: ent.y1 + uy * 120 },
        ],
      ];
    }
    case 'polyline': {
      const segs: Array<[Point2D, Point2D]> = [];
      for (let i = 0; i < ent.points.length - 1; i++) {
        segs.push([ent.points[i], ent.points[i + 1]]);
      }
      if (ent.closed && ent.points.length >= 3) {
        segs.push([ent.points[ent.points.length - 1], ent.points[0]]);
      }
      return segs;
    }
    case 'spline': {
      const pts = evaluateSplinePoints(ent.points, ent.closed, 8);
      const segs: Array<[Point2D, Point2D]> = [];
      for (let i = 0; i < pts.length - 1; i++) {
        segs.push([pts[i], pts[i + 1]]);
      }
      return segs;
    }
    case 'rect': {
      const c = getRectCorners(ent);
      return [
        [c[0], c[1]],
        [c[1], c[2]],
        [c[2], c[3]],
        [c[3], c[0]],
      ];
    }
    case 'polygon': {
      const v = getPolygonVertices(ent);
      const segs: Array<[Point2D, Point2D]> = [];
      for (let i = 0; i < v.length; i++) {
        segs.push([v[i], v[(i + 1) % v.length]]);
      }
      return segs;
    }
    case 'circle': {
      const segs: Array<[Point2D, Point2D]> = [];
      for (let i = 0; i < arcSteps; i++) {
        const a0 = (i / arcSteps) * Math.PI * 2;
        const a1 = ((i + 1) / arcSteps) * Math.PI * 2;
        segs.push([
          { x: ent.cx + Math.cos(a0) * ent.r, y: ent.cy + Math.sin(a0) * ent.r },
          { x: ent.cx + Math.cos(a1) * ent.r, y: ent.cy + Math.sin(a1) * ent.r },
        ]);
      }
      return segs;
    }
    case 'ellipse': {
      const segs: Array<[Point2D, Point2D]> = [];
      const c = Math.cos(ent.rotation);
      const s = Math.sin(ent.rotation);
      const ptAt = (a: number): Point2D => {
        const lx = Math.cos(a) * ent.rx;
        const ly = Math.sin(a) * ent.ry;
        return {
          x: ent.cx + lx * c - ly * s,
          y: ent.cy + lx * s + ly * c,
        };
      };
      for (let i = 0; i < arcSteps; i++) {
        const a0 = (i / arcSteps) * Math.PI * 2;
        const a1 = ((i + 1) / arcSteps) * Math.PI * 2;
        segs.push([ptAt(a0), ptAt(a1)]);
      }
      return segs;
    }
    case 'arc': {
      let sweep = ent.endAngle - ent.startAngle;
      while (sweep <= 0) sweep += Math.PI * 2;
      const steps = Math.max(8, Math.ceil((sweep / (Math.PI * 2)) * arcSteps));
      const segs: Array<[Point2D, Point2D]> = [];
      for (let i = 0; i < steps; i++) {
        const a0 = ent.startAngle + (i / steps) * sweep;
        const a1 = ent.startAngle + ((i + 1) / steps) * sweep;
        segs.push([
          { x: ent.cx + Math.cos(a0) * ent.r, y: ent.cy + Math.sin(a0) * ent.r },
          { x: ent.cx + Math.cos(a1) * ent.r, y: ent.cy + Math.sin(a1) * ent.r },
        ]);
      }
      return segs;
    }
    case 'hatch': {
      const segs: Array<[Point2D, Point2D]> = [];
      for (let i = 0; i < ent.boundary.length; i++) {
        segs.push([
          ent.boundary[i],
          ent.boundary[(i + 1) % ent.boundary.length],
        ]);
      }
      return segs;
    }
    case 'block_ref': {
      const blk = blocks.find((b) => b.id === ent.blockId);
      if (!blk) return [];
      const segs: Array<[Point2D, Point2D]> = [];
      for (const child of blk.entities) {
        const xformed = transformBlockEntity(child, ent, blk.basePoint);
        segs.push(...sampleEntitySegments(xformed, blocks, 16));
      }
      return segs;
    }
    case 'dimension':
      return [
        [
          { x: ent.x1, y: ent.y1 },
          { x: ent.x2, y: ent.y2 },
        ],
      ];
    case 'text':
      return [];
  }
}

export function getEntitySnapCandidates(
  ent: Cad2DEntity,
  blocks: Cad2DBlock[],
): { endpoints: Point2D[]; midpoints: Point2D[]; centers: Point2D[] } {
  const endpoints: Point2D[] = [];
  const midpoints: Point2D[] = [];
  const centers: Point2D[] = [];

  switch (ent.kind) {
    case 'line':
      endpoints.push({ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 });
      midpoints.push(
        midpoint2D({ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 }),
      );
      break;
    case 'polyline':
    case 'spline': {
      for (let i = 0; i < ent.points.length; i++) {
        endpoints.push(ent.points[i]);
        if (i < ent.points.length - 1) {
          midpoints.push(midpoint2D(ent.points[i], ent.points[i + 1]));
        }
      }
      if (ent.closed && ent.points.length >= 3) {
        midpoints.push(
          midpoint2D(ent.points[ent.points.length - 1], ent.points[0]),
        );
      }
      break;
    }
    case 'rect': {
      const c = getRectCorners(ent);
      endpoints.push(...c);
      midpoints.push(
        midpoint2D(c[0], c[1]),
        midpoint2D(c[1], c[2]),
        midpoint2D(c[2], c[3]),
        midpoint2D(c[3], c[0]),
      );
      centers.push({
        x: ent.x + ent.width * 0.5,
        y: ent.y + ent.height * 0.5,
      });
      break;
    }
    case 'polygon': {
      const v = getPolygonVertices(ent);
      endpoints.push(...v);
      for (let i = 0; i < v.length; i++) {
        midpoints.push(midpoint2D(v[i], v[(i + 1) % v.length]));
      }
      centers.push({ x: ent.cx, y: ent.cy });
      break;
    }
    case 'circle':
      centers.push({ x: ent.cx, y: ent.cy });
      endpoints.push(
        { x: ent.cx + ent.r, y: ent.cy },
        { x: ent.cx - ent.r, y: ent.cy },
        { x: ent.cx, y: ent.cy + ent.r },
        { x: ent.cx, y: ent.cy - ent.r },
      );
      break;
    case 'ellipse':
      centers.push({ x: ent.cx, y: ent.cy });
      break;
    case 'arc': {
      centers.push({ x: ent.cx, y: ent.cy });
      endpoints.push(
        {
          x: ent.cx + Math.cos(ent.startAngle) * ent.r,
          y: ent.cy + Math.sin(ent.startAngle) * ent.r,
        },
        {
          x: ent.cx + Math.cos(ent.endAngle) * ent.r,
          y: ent.cy + Math.sin(ent.endAngle) * ent.r,
        },
      );
      let midAng = (ent.startAngle + ent.endAngle) * 0.5;
      if (ent.endAngle < ent.startAngle) midAng += Math.PI;
      midpoints.push({
        x: ent.cx + Math.cos(midAng) * ent.r,
        y: ent.cy + Math.sin(midAng) * ent.r,
      });
      break;
    }
    case 'block_ref': {
      centers.push({ x: ent.x, y: ent.y });
      const blk = blocks.find((b) => b.id === ent.blockId);
      if (blk) {
        for (const ch of blk.entities) {
          const xf = transformBlockEntity(ch, ent, blk.basePoint);
          const sub = getEntitySnapCandidates(xf, blocks);
          endpoints.push(...sub.endpoints);
          midpoints.push(...sub.midpoints);
          centers.push(...sub.centers);
        }
      }
      break;
    }
    case 'dimension':
      endpoints.push({ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 });
      break;
    case 'text':
      endpoints.push({ x: ent.x, y: ent.y });
      break;
    default:
      break;
  }

  return { endpoints, midpoints, centers };
}

export interface SnapResult {
  point: Point2D;
  snapType: Cad2DSnapType | null;
}

export function findSnapPoint(
  rawPt: Point2D,
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
  snapCfg: Cad2DSnapSettings,
  gridStep: number,
  worldPerPx: number,
  refPt?: Point2D | null,
): SnapResult {
  const osnapRadius = Math.max(0.18, 14 * worldPerPx);
  let bestDist = osnapRadius;
  let bestPt: Point2D | null = null;
  let bestType: Cad2DSnapType | null = null;

  const visibleEntities = entities.filter((e) => e.visible);

  // 1. Endpoints, Midpoints, Centers
  for (const ent of visibleEntities) {
    const cands = getEntitySnapCandidates(ent, blocks);
    if (snapCfg.endpoint) {
      for (const p of cands.endpoints) {
        const d = dist2D(rawPt, p);
        if (d < bestDist) {
          bestDist = d;
          bestPt = p;
          bestType = 'end';
        }
      }
    }
    if (snapCfg.midpoint) {
      for (const p of cands.midpoints) {
        const d = dist2D(rawPt, p);
        if (d < bestDist) {
          bestDist = d;
          bestPt = p;
          bestType = 'mid';
        }
      }
    }
    if (snapCfg.center) {
      for (const p of cands.centers) {
        const d = dist2D(rawPt, p);
        if (d < bestDist) {
          bestDist = d;
          bestPt = p;
          bestType = 'cen';
        }
      }
    }
  }

  // 2. Intersections (sampled on nearby segments for speed)
  if (snapCfg.intersection) {
    const nearSegs: Array<[Point2D, Point2D]> = [];
    for (const ent of visibleEntities) {
      if (ent.kind === 'line' || ent.kind === 'polyline' || ent.kind === 'rect' || ent.kind === 'polygon' || ent.kind === 'xline') {
        for (const seg of sampleEntitySegments(ent, blocks, 16)) {
          if (pointToSegmentDist(rawPt, seg[0], seg[1]).dist < osnapRadius * 2.5) {
            nearSegs.push(seg);
          }
        }
      }
    }
    for (let i = 0; i < nearSegs.length; i++) {
      for (let j = i + 1; j < nearSegs.length; j++) {
        const hit = segmentIntersection(
          nearSegs[i][0],
          nearSegs[i][1],
          nearSegs[j][0],
          nearSegs[j][1],
        );
        if (hit) {
          const d = dist2D(rawPt, hit.point);
          if (d < bestDist) {
            bestDist = d;
            bestPt = hit.point;
            bestType = 'int';
          }
        }
      }
    }
  }

  // 3. Perpendicular snap from refPt onto nearby lines
  if (snapCfg.perpendicular && refPt) {
    for (const ent of visibleEntities) {
      if (ent.kind === 'line' || ent.kind === 'polyline' || ent.kind === 'rect' || ent.kind === 'xline') {
        for (const [a, b] of sampleEntitySegments(ent, blocks, 12)) {
          const vx = b.x - a.x;
          const vy = b.y - a.y;
          const len2 = vx * vx + vy * vy;
          if (len2 < 1e-8) continue;
          const t = ((refPt.x - a.x) * vx + (refPt.y - a.y) * vy) / len2;
          if (t >= 0 && t <= 1) {
            const perpPt = { x: a.x + t * vx, y: a.y + t * vy };
            const d = dist2D(rawPt, perpPt);
            if (d < bestDist) {
              bestDist = d;
              bestPt = perpPt;
              bestType = 'perp';
            }
          }
        }
      }
    }
  }

  if (bestPt && bestType) {
    return { point: bestPt, snapType: bestType };
  }

  // 4. Polar Angular Tracking from reference point
  let working = { ...rawPt };
  let polarHit = false;
  if (snapCfg.polar && refPt && snapCfg.polarDeg > 0) {
    const dx = working.x - refPt.x;
    const dy = working.y - refPt.y;
    const len = Math.hypot(dx, dy);
    if (len > osnapRadius * 0.5) {
      const ang = Math.atan2(dy, dx);
      const stepRad = (snapCfg.polarDeg * Math.PI) / 180;
      const snappedAng = Math.round(ang / stepRad) * stepRad;
      if (Math.abs(ang - snappedAng) < (5.5 * Math.PI) / 180) {
        working = {
          x: refPt.x + Math.cos(snappedAng) * len,
          y: refPt.y + Math.sin(snappedAng) * len,
        };
        polarHit = true;
      }
    }
  }

  // 5. Grid Snap
  if (snapCfg.grid && gridStep > 0 && !polarHit) {
    return {
      point: {
        x: Number((Math.round(working.x / gridStep) * gridStep).toFixed(4)),
        y: Number((Math.round(working.y / gridStep) * gridStep).toFixed(4)),
      },
      snapType: 'grid',
    };
  }

  return {
    point: {
      x: Number(working.x.toFixed(4)),
      y: Number(working.y.toFixed(4)),
    },
    snapType: polarHit ? 'polar' : null,
  };
}

export function getEntityBounds(
  ent: Cad2DEntity,
  blocks: Cad2DBlock[],
): { minX: number; minY: number; maxX: number; maxY: number } {
  if (ent.kind === 'text') {
    const w = Math.max(0.5, ent.text.length * ent.height * 0.6);
    return {
      minX: ent.x,
      minY: ent.y - ent.height * 0.2,
      maxX: ent.x + w,
      maxY: ent.y + ent.height,
    };
  }
  const segs = sampleEntitySegments(ent, blocks, 20);
  if (segs.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [a, b] of segs) {
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x > maxX) maxX = b.x;
    if (b.y > maxY) maxY = b.y;
  }
  return { minX, minY, maxX, maxY };
}

export function hitTestEntities(
  pt: Point2D,
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
  tolerance: number,
): Cad2DEntity | null {
  let best: Cad2DEntity | null = null;
  let bestDist = tolerance;

  for (let idx = entities.length - 1; idx >= 0; idx--) {
    const ent = entities[idx];
    if (!ent.visible) continue;

    if (ent.kind === 'text') {
      const b = getEntityBounds(ent, blocks);
      if (
        pt.x >= b.minX - tolerance &&
        pt.x <= b.maxX + tolerance &&
        pt.y >= b.minY - tolerance &&
        pt.y <= b.maxY + tolerance
      ) {
        return ent;
      }
      continue;
    }

    const segs = sampleEntitySegments(ent, blocks, 24);
    for (const [a, b] of segs) {
      const d = pointToSegmentDist(pt, a, b).dist;
      if (d < bestDist) {
        bestDist = d;
        best = ent;
      }
    }
  }
  return best;
}

export function selectEntitiesInBox(
  p1: Point2D,
  p2: Point2D,
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
  crossing: boolean,
): string[] {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);
  const ids: string[] = [];

  for (const ent of entities) {
    if (!ent.visible) continue;
    const b = getEntityBounds(ent, blocks);
    if (!crossing) {
      if (
        b.minX >= minX &&
        b.maxX <= maxX &&
        b.minY >= minY &&
        b.maxY <= maxY
      ) {
        ids.push(ent.id);
      }
    } else {
      const overlaps =
        b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
      if (overlaps) ids.push(ent.id);
    }
  }
  return ids;
}

export function parseCoordinateInput(
  raw: string,
  refPt?: Point2D | null,
): Point2D | null {
  const s = raw.trim();
  if (!s) return null;
  const isRel = s.startsWith('@');
  const body = isRel ? s.slice(1).trim() : s;

  if (body.includes('<')) {
    const parts = body.split('<');
    if (parts.length !== 2) return null;
    const len = parseFloat(parts[0]);
    const deg = parseFloat(parts[1]);
    if (!Number.isFinite(len) || !Number.isFinite(deg)) return null;
    const rad = (deg * Math.PI) / 180;
    const base = isRel && refPt ? refPt : refPt || { x: 0, y: 0 };
    return {
      x: Number((base.x + Math.cos(rad) * len).toFixed(4)),
      y: Number((base.y + Math.sin(rad) * len).toFixed(4)),
    };
  }

  if (body.includes(',')) {
    const parts = body.split(',');
    if (parts.length !== 2) return null;
    const x = parseFloat(parts[0]);
    const y = parseFloat(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (isRel && refPt) {
      return {
        x: Number((refPt.x + x).toFixed(4)),
        y: Number((refPt.y + y).toFixed(4)),
      };
    }
    return { x, y };
  }

  return null;
}

export function translateEntity(
  ent: Cad2DEntity,
  dx: number,
  dy: number,
  newId?: string,
): Cad2DEntity {
  const id = newId || ent.id;
  switch (ent.kind) {
    case 'line':
    case 'xline':
      return {
        ...ent,
        id,
        x1: ent.x1 + dx,
        y1: ent.y1 + dy,
        x2: ent.x2 + dx,
        y2: ent.y2 + dy,
      };
    case 'polyline':
    case 'spline':
      return {
        ...ent,
        id,
        points: ent.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    case 'rect':
      return { ...ent, id, x: ent.x + dx, y: ent.y + dy };
    case 'circle':
    case 'ellipse':
    case 'arc':
    case 'polygon':
      return { ...ent, id, cx: ent.cx + dx, cy: ent.cy + dy };
    case 'hatch':
      return {
        ...ent,
        id,
        boundary: ent.boundary.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    case 'text':
    case 'block_ref':
      return { ...ent, id, x: ent.x + dx, y: ent.y + dy };
    case 'dimension':
      return {
        ...ent,
        id,
        x1: ent.x1 + dx,
        y1: ent.y1 + dy,
        x2: ent.x2 + dx,
        y2: ent.y2 + dy,
      };
  }
}

export function rotateEntityAround(
  ent: Cad2DEntity,
  center: Point2D,
  angleRad: number,
  newId?: string,
): Cad2DEntity {
  const id = newId || ent.id;
  switch (ent.kind) {
    case 'line':
    case 'xline': {
      const p1 = rotatePointAround({ x: ent.x1, y: ent.y1 }, center, angleRad);
      const p2 = rotatePointAround({ x: ent.x2, y: ent.y2 }, center, angleRad);
      return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'polyline':
    case 'spline':
      return {
        ...ent,
        id,
        points: ent.points.map((p) => rotatePointAround(p, center, angleRad)),
      };
    case 'rect': {
      const rc = { x: ent.x + ent.width * 0.5, y: ent.y + ent.height * 0.5 };
      const nc = rotatePointAround(rc, center, angleRad);
      return {
        ...ent,
        id,
        x: nc.x - ent.width * 0.5,
        y: nc.y - ent.height * 0.5,
        rotation: ent.rotation + angleRad,
      };
    }
    case 'circle': {
      const nc = rotatePointAround({ x: ent.cx, y: ent.cy }, center, angleRad);
      return { ...ent, id, cx: nc.x, cy: nc.y };
    }
    case 'ellipse':
    case 'polygon': {
      const nc = rotatePointAround({ x: ent.cx, y: ent.cy }, center, angleRad);
      return {
        ...ent,
        id,
        cx: nc.x,
        cy: nc.y,
        rotation: ent.rotation + angleRad,
      };
    }
    case 'arc': {
      const nc = rotatePointAround({ x: ent.cx, y: ent.cy }, center, angleRad);
      return {
        ...ent,
        id,
        cx: nc.x,
        cy: nc.y,
        startAngle: ent.startAngle + angleRad,
        endAngle: ent.endAngle + angleRad,
      };
    }
    case 'hatch':
      return {
        ...ent,
        id,
        boundary: ent.boundary.map((p) => rotatePointAround(p, center, angleRad)),
        angleDeg: ent.angleDeg + (angleRad * 180) / Math.PI,
      };
    case 'text':
    case 'block_ref': {
      const np = rotatePointAround({ x: ent.x, y: ent.y }, center, angleRad);
      return { ...ent, id, x: np.x, y: np.y, rotation: ent.rotation + angleRad };
    }
    case 'dimension': {
      const p1 = rotatePointAround({ x: ent.x1, y: ent.y1 }, center, angleRad);
      const p2 = rotatePointAround({ x: ent.x2, y: ent.y2 }, center, angleRad);
      return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
  }
}

export function scaleEntityAround(
  ent: Cad2DEntity,
  center: Point2D,
  factor: number,
  newId?: string,
): Cad2DEntity {
  const id = newId || ent.id;
  const f = Math.max(0.05, factor);
  const sc = (p: Point2D): Point2D => ({
    x: center.x + (p.x - center.x) * f,
    y: center.y + (p.y - center.y) * f,
  });

  switch (ent.kind) {
    case 'line':
    case 'xline': {
      const p1 = sc({ x: ent.x1, y: ent.y1 });
      const p2 = sc({ x: ent.x2, y: ent.y2 });
      return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'polyline':
    case 'spline':
      return { ...ent, id, points: ent.points.map(sc) };
    case 'rect': {
      const p = sc({ x: ent.x, y: ent.y });
      return {
        ...ent,
        id,
        x: p.x,
        y: p.y,
        width: ent.width * f,
        height: ent.height * f,
      };
    }
    case 'circle':
    case 'arc':
    case 'polygon': {
      const c = sc({ x: ent.cx, y: ent.cy });
      return { ...ent, id, cx: c.x, cy: c.y, r: ent.r * f };
    }
    case 'ellipse': {
      const c = sc({ x: ent.cx, y: ent.cy });
      return { ...ent, id, cx: c.x, cy: c.y, rx: ent.rx * f, ry: ent.ry * f };
    }
    case 'hatch':
      return { ...ent, id, boundary: ent.boundary.map(sc) };
    case 'text': {
      const p = sc({ x: ent.x, y: ent.y });
      return { ...ent, id, x: p.x, y: p.y, height: ent.height * f };
    }
    case 'block_ref': {
      const p = sc({ x: ent.x, y: ent.y });
      return {
        ...ent,
        id,
        x: p.x,
        y: p.y,
        scaleX: ent.scaleX * f,
        scaleY: ent.scaleY * f,
      };
    }
    case 'dimension': {
      const p1 = sc({ x: ent.x1, y: ent.y1 });
      const p2 = sc({ x: ent.x2, y: ent.y2 });
      return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
  }
}

export function mirrorEntityAcrossLine(
  ent: Cad2DEntity,
  a: Point2D,
  b: Point2D,
  newId?: string,
): Cad2DEntity {
  const id = newId || ent.id;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const ux = dx / Math.sqrt(len2);
  const uy = dy / Math.sqrt(len2);
  const lineAng = Math.atan2(uy, ux);

  const mir = (p: Point2D): Point2D => {
    const vx = p.x - a.x;
    const vy = p.y - a.y;
    const dot = vx * ux + vy * uy;
    const projX = a.x + dot * ux;
    const projY = a.y + dot * uy;
    return { x: 2 * projX - p.x, y: 2 * projY - p.y };
  };

  switch (ent.kind) {
    case 'line':
    case 'xline': {
      const p1 = mir({ x: ent.x1, y: ent.y1 });
      const p2 = mir({ x: ent.x2, y: ent.y2 });
      return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'polyline':
    case 'spline':
      return { ...ent, id, points: ent.points.map(mir) };
    case 'rect': {
      const corners = getRectCorners(ent).map(mir);
      return {
        id,
        kind: 'polyline',
        layer: ent.layer,
        color: ent.color,
        lineWeight: ent.lineWeight,
        lineType: ent.lineType,
        visible: ent.visible,
        locked: ent.locked,
        points: corners,
        closed: true,
      };
    }
    case 'circle': {
      const c = mir({ x: ent.cx, y: ent.cy });
      return { ...ent, id, cx: c.x, cy: c.y };
    }
    case 'ellipse': {
      const c = mir({ x: ent.cx, y: ent.cy });
      return {
        ...ent,
        id,
        cx: c.x,
        cy: c.y,
        rotation: 2 * lineAng - ent.rotation,
      };
    }
    case 'arc': {
      const c = mir({ x: ent.cx, y: ent.cy });
      const s2 = 2 * lineAng - ent.endAngle;
      const e2 = 2 * lineAng - ent.startAngle;
      return { ...ent, id, cx: c.x, cy: c.y, startAngle: s2, endAngle: e2 };
    }
    case 'polygon': {
      const c = mir({ x: ent.cx, y: ent.cy });
      return {
        ...ent,
        id,
        cx: c.x,
        cy: c.y,
        rotation: 2 * lineAng - ent.rotation,
      };
    }
    case 'hatch':
      return { ...ent, id, boundary: ent.boundary.map(mir) };
    case 'text': {
      const p = mir({ x: ent.x, y: ent.y });
      return { ...ent, id, x: p.x, y: p.y };
    }
    case 'block_ref': {
      const p = mir({ x: ent.x, y: ent.y });
      return {
        ...ent,
        id,
        x: p.x,
        y: p.y,
        scaleX: -ent.scaleX,
        rotation: 2 * lineAng - ent.rotation,
      };
    }
    case 'dimension': {
      const p1 = mir({ x: ent.x1, y: ent.y1 });
      const p2 = mir({ x: ent.x2, y: ent.y2 });
      return { ...ent, id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
  }
}

export function offsetEntity(
  ent: Cad2DEntity,
  distance: number,
  sidePt: Point2D,
): Cad2DEntity | null {
  const d = Math.abs(distance);
  if (d < 1e-4) return null;

  if (ent.kind === 'line') {
    const dx = ent.x2 - ent.x1;
    const dy = ent.y2 - ent.y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const side = (sidePt.x - ent.x1) * nx + (sidePt.y - ent.y1) * ny;
    const sign = side >= 0 ? 1 : -1;
    return {
      ...ent,
      id: nextId('c2d'),
      x1: ent.x1 + nx * d * sign,
      y1: ent.y1 + ny * d * sign,
      x2: ent.x2 + nx * d * sign,
      y2: ent.y2 + ny * d * sign,
    };
  }

  if (ent.kind === 'circle') {
    const distCenter = dist2D(sidePt, { x: ent.cx, y: ent.cy });
    const nextR = distCenter >= ent.r ? ent.r + d : Math.max(0.05, ent.r - d);
    return { ...ent, id: nextId('c2d'), r: nextR };
  }

  if (ent.kind === 'arc') {
    const distCenter = dist2D(sidePt, { x: ent.cx, y: ent.cy });
    const nextR = distCenter >= ent.r ? ent.r + d : Math.max(0.05, ent.r - d);
    return { ...ent, id: nextId('c2d'), r: nextR };
  }

  if (ent.kind === 'rect') {
    const cx = ent.x + ent.width * 0.5;
    const cy = ent.y + ent.height * 0.5;
    const localSide = rotatePointAround(sidePt, { x: cx, y: cy }, -ent.rotation);
    const outside =
      Math.abs(localSide.x - cx) > ent.width * 0.5 ||
      Math.abs(localSide.y - cy) > ent.height * 0.5;
    const sign = outside ? 1 : -1;
    const nw = Math.max(0.05, ent.width + sign * 2 * d);
    const nh = Math.max(0.05, ent.height + sign * 2 * d);
    return {
      ...ent,
      id: nextId('c2d'),
      x: cx - nw * 0.5,
      y: cy - nh * 0.5,
      width: nw,
      height: nh,
    };
  }

  if (ent.kind === 'polygon') {
    const distCenter = dist2D(sidePt, { x: ent.cx, y: ent.cy });
    const nextR = distCenter >= ent.r ? ent.r + d : Math.max(0.05, ent.r - d);
    return { ...ent, id: nextId('c2d'), r: nextR };
  }

  if (ent.kind === 'polyline' && ent.points.length >= 2) {
    // Find nearest segment to determine side sign
    let bestSegIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < ent.points.length - 1; i++) {
      const res = pointToSegmentDist(sidePt, ent.points[i], ent.points[i + 1]);
      if (res.dist < bestD) {
        bestD = res.dist;
        bestSegIdx = i;
      }
    }
    const a = ent.points[bestSegIdx];
    const b = ent.points[bestSegIdx + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const sign = (sidePt.x - a.x) * nx + (sidePt.y - a.y) * ny >= 0 ? 1 : -1;

    const segOffsets: Array<[Point2D, Point2D]> = [];
    const totalSegs = ent.closed ? ent.points.length : ent.points.length - 1;
    for (let i = 0; i < totalSegs; i++) {
      const p0 = ent.points[i];
      const p1 = ent.points[(i + 1) % ent.points.length];
      const sx = p1.x - p0.x;
      const sy = p1.y - p0.y;
      const sl = Math.hypot(sx, sy) || 1;
      const onx = (-sy / sl) * d * sign;
      const ony = (sx / sl) * d * sign;
      segOffsets.push([
        { x: p0.x + onx, y: p0.y + ony },
        { x: p1.x + onx, y: p1.y + ony },
      ]);
    }

    const outPts: Point2D[] = [];
    if (!ent.closed) {
      outPts.push(segOffsets[0][0]);
      for (let i = 0; i < segOffsets.length - 1; i++) {
        const hit = lineLineIntersection(
          segOffsets[i][0],
          segOffsets[i][1],
          segOffsets[i + 1][0],
          segOffsets[i + 1][1],
        );
        outPts.push(hit ? hit.point : segOffsets[i][1]);
      }
      outPts.push(segOffsets[segOffsets.length - 1][1]);
    } else {
      for (let i = 0; i < segOffsets.length; i++) {
        const prev = segOffsets[(i - 1 + segOffsets.length) % segOffsets.length];
        const curr = segOffsets[i];
        const hit = lineLineIntersection(prev[0], prev[1], curr[0], curr[1]);
        outPts.push(hit ? hit.point : curr[0]);
      }
    }
    return { ...ent, id: nextId('c2d'), points: outPts };
  }

  return null;
}

export function trimEntityAtPoint(
  targetId: string,
  clickPt: Point2D,
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
): Cad2DEntity[] {
  const target = entities.find((e) => e.id === targetId);
  if (!target) return entities;

  // Convert rect or polygon to line segments first if trimmed
  if (target.kind === 'rect' || target.kind === 'polygon' || target.kind === 'polyline') {
    const exploded = explodeEntity(target, blocks);
    const hitSeg = exploded.find(
      (seg) =>
        seg.kind === 'line' &&
        pointToSegmentDist(
          clickPt,
          { x: seg.x1, y: seg.y1 },
          { x: seg.x2, y: seg.y2 },
        ).dist < 0.35,
    );
    if (!hitSeg || hitSeg.kind !== 'line') return entities;

    const others = entities.filter((e) => e.id !== targetId);
    const trimmedSegs = trimLineAgainstEntities(hitSeg, [...others, ...exploded.filter((e) => e.id !== hitSeg.id)], blocks, clickPt);
    return [
      ...others,
      ...exploded.filter((e) => e.id !== hitSeg.id),
      ...trimmedSegs,
    ];
  }

  if (target.kind === 'line') {
    const others = entities.filter((e) => e.id !== targetId);
    const trimmed = trimLineAgainstEntities(target, others, blocks, clickPt);
    return [...others, ...trimmed];
  }

  return entities;
}

function trimLineAgainstEntities(
  line: Cad2DLine,
  others: Cad2DEntity[],
  blocks: Cad2DBlock[],
  clickPt: Point2D,
): Cad2DLine[] {
  const a = { x: line.x1, y: line.y1 };
  const b = { x: line.x2, y: line.y2 };
  const ts: number[] = [0, 1];

  for (const other of others) {
    if (!other.visible) continue;
    for (const [s1, s2] of sampleEntitySegments(other, blocks, 24)) {
      const hit = segmentIntersection(a, b, s1, s2);
      if (hit && hit.tA > 0.002 && hit.tA < 0.998) {
        ts.push(hit.tA);
      }
    }
  }

  ts.sort((x, y) => x - y);
  const uniq: number[] = [];
  for (const t of ts) {
    if (uniq.length === 0 || Math.abs(t - uniq[uniq.length - 1]) > 0.002) {
      uniq.push(t);
    }
  }
  if (uniq.length <= 2) return [line];

  const clickProj = pointToSegmentDist(clickPt, a, b).t;
  const out: Cad2DLine[] = [];
  for (let i = 0; i < uniq.length - 1; i++) {
    const t0 = uniq[i];
    const t1 = uniq[i + 1];
    if (clickProj >= t0 - 0.001 && clickProj <= t1 + 0.001) {
      continue; // Remove this sub-span!
    }
    out.push({
      ...line,
      id: out.length === 0 ? line.id : nextId('c2d'),
      x1: a.x + (b.x - a.x) * t0,
      y1: a.y + (b.y - a.y) * t0,
      x2: a.x + (b.x - a.x) * t1,
      y2: a.y + (b.y - a.y) * t1,
    });
  }
  return out;
}

export function extendEntityAtPoint(
  targetId: string,
  clickPt: Point2D,
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
): Cad2DEntity[] {
  const target = entities.find((e) => e.id === targetId);
  if (!target || target.kind !== 'line') return entities;

  const p1 = { x: target.x1, y: target.y1 };
  const p2 = { x: target.x2, y: target.y2 };
  const extendEnd = dist2D(clickPt, p2) <= dist2D(clickPt, p1);
  const origin = extendEnd ? p1 : p2;
  const tip = extendEnd ? p2 : p1;
  const dx = tip.x - origin.x;
  const dy = tip.y - origin.y;
  const baseLen = Math.hypot(dx, dy);
  if (baseLen < 1e-6) return entities;

  let bestT = Infinity;
  let bestPt: Point2D | null = null;

  for (const other of entities) {
    if (other.id === targetId || !other.visible) continue;
    for (const [s1, s2] of sampleEntitySegments(other, blocks, 24)) {
      const hit = lineLineIntersection(origin, tip, s1, s2);
      if (hit && hit.tA > 1.001 && hit.tB >= -0.001 && hit.tB <= 1.001) {
        if (hit.tA < bestT) {
          bestT = hit.tA;
          bestPt = hit.point;
        }
      }
    }
  }

  if (!bestPt) return entities;

  return entities.map((e) => {
    if (e.id !== targetId) return e;
    return extendEnd
      ? { ...target, x2: bestPt!.x, y2: bestPt!.y }
      : { ...target, x1: bestPt!.x, y1: bestPt!.y };
  });
}

export function filletTwoLines(
  lineA: Cad2DLine,
  lineB: Cad2DLine,
  radius: number,
): { nextA: Cad2DLine; nextB: Cad2DLine; arc: Cad2DArc | null } | null {
  const a1 = { x: lineA.x1, y: lineA.y1 };
  const a2 = { x: lineA.x2, y: lineA.y2 };
  const b1 = { x: lineB.x1, y: lineB.y1 };
  const b2 = { x: lineB.x2, y: lineB.y2 };
  const hit = lineLineIntersection(a1, a2, b1, b2);
  if (!hit) return null;
  const I = hit.point;

  // Keep the far end of each line relative to intersection I
  const keepA = dist2D(a1, I) >= dist2D(a2, I) ? a1 : a2;
  const keepB = dist2D(b1, I) >= dist2D(b2, I) ? b1 : b2;
  const uAx = keepA.x - I.x;
  const uAy = keepA.y - I.y;
  const lenA = Math.hypot(uAx, uAy);
  const uBx = keepB.x - I.x;
  const uBy = keepB.y - I.y;
  const lenB = Math.hypot(uBx, uBy);
  if (lenA < 1e-4 || lenB < 1e-4) return null;

  const vA = { x: uAx / lenA, y: uAy / lenA };
  const vB = { x: uBx / lenB, y: uBy / lenB };

  if (radius <= 0.001) {
    return {
      nextA: { ...lineA, x1: keepA.x, y1: keepA.y, x2: I.x, y2: I.y },
      nextB: { ...lineB, x1: keepB.x, y1: keepB.y, x2: I.x, y2: I.y },
      arc: null,
    };
  }

  const dot = Math.max(-0.999, Math.min(0.999, vA.x * vB.x + vA.y * vB.y));
  const theta = Math.acos(dot);
  const tanHalf = Math.tan(theta * 0.5);
  if (tanHalf < 1e-4) return null;

  const tangentDist = Math.min(radius / tanHalf, lenA * 0.9, lenB * 0.9);
  const effectiveRadius = tangentDist * tanHalf;
  const tA = { x: I.x + vA.x * tangentDist, y: I.y + vA.y * tangentDist };
  const tB = { x: I.x + vB.x * tangentDist, y: I.y + vB.y * tangentDist };

  const bisX = vA.x + vB.x;
  const bisY = vA.y + vB.y;
  const bisLen = Math.hypot(bisX, bisY) || 1;
  const distCenter = effectiveRadius / Math.sin(theta * 0.5);
  const cx = I.x + (bisX / bisLen) * distCenter;
  const cy = I.y + (bisY / bisLen) * distCenter;

  let angA = Math.atan2(tA.y - cy, tA.x - cx);
  let angB = Math.atan2(tB.y - cy, tB.x - cx);
  let diff = angB - angA;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;

  const startAngle = diff >= 0 ? angA : angB;
  const endAngle = diff >= 0 ? angB : angA;

  return {
    nextA: { ...lineA, x1: keepA.x, y1: keepA.y, x2: tA.x, y2: tA.y },
    nextB: { ...lineB, x1: keepB.x, y1: keepB.y, x2: tB.x, y2: tB.y },
    arc: {
      id: nextId('c2d'),
      kind: 'arc',
      layer: lineA.layer,
      color: lineA.color,
      lineWeight: lineA.lineWeight,
      lineType: lineA.lineType,
      visible: true,
      locked: false,
      cx,
      cy,
      r: effectiveRadius,
      startAngle,
      endAngle,
    },
  };
}

export function chamferTwoLines(
  lineA: Cad2DLine,
  lineB: Cad2DLine,
  dist: number,
): { nextA: Cad2DLine; nextB: Cad2DLine; chamfer: Cad2DLine } | null {
  const a1 = { x: lineA.x1, y: lineA.y1 };
  const a2 = { x: lineA.x2, y: lineA.y2 };
  const b1 = { x: lineB.x1, y: lineB.y1 };
  const b2 = { x: lineB.x2, y: lineB.y2 };
  const hit = lineLineIntersection(a1, a2, b1, b2);
  if (!hit) return null;
  const I = hit.point;
  const keepA = dist2D(a1, I) >= dist2D(a2, I) ? a1 : a2;
  const keepB = dist2D(b1, I) >= dist2D(b2, I) ? b1 : b2;
  const lenA = dist2D(I, keepA);
  const lenB = dist2D(I, keepB);
  const d = Math.min(Math.max(0.05, dist), lenA * 0.9, lenB * 0.9);
  const tA = {
    x: I.x + ((keepA.x - I.x) / lenA) * d,
    y: I.y + ((keepA.y - I.y) / lenA) * d,
  };
  const tB = {
    x: I.x + ((keepB.x - I.x) / lenB) * d,
    y: I.y + ((keepB.y - I.y) / lenB) * d,
  };
  return {
    nextA: { ...lineA, x1: keepA.x, y1: keepA.y, x2: tA.x, y2: tA.y },
    nextB: { ...lineB, x1: keepB.x, y1: keepB.y, x2: tB.x, y2: tB.y },
    chamfer: {
      id: nextId('c2d'),
      kind: 'line',
      layer: lineA.layer,
      color: lineA.color,
      lineWeight: lineA.lineWeight,
      lineType: lineA.lineType,
      visible: true,
      locked: false,
      x1: tA.x,
      y1: tA.y,
      x2: tB.x,
      y2: tB.y,
    },
  };
}

export function arrayLinearEntities(
  selected: Cad2DEntity[],
  rows: number,
  cols: number,
  dx: number,
  dy: number,
): Cad2DEntity[] {
  const out: Cad2DEntity[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue;
      for (const ent of selected) {
        out.push(translateEntity(ent, c * dx, r * dy, nextId('c2d')));
      }
    }
  }
  return out;
}

export function arrayPolarEntities(
  selected: Cad2DEntity[],
  center: Point2D,
  count: number,
  totalDeg = 360,
): Cad2DEntity[] {
  const out: Cad2DEntity[] = [];
  const n = Math.max(2, Math.round(count));
  const stepRad =
    totalDeg >= 359.9
      ? (Math.PI * 2) / n
      : ((totalDeg * Math.PI) / 180) / Math.max(1, n - 1);
  for (let i = 1; i < n; i++) {
    for (const ent of selected) {
      out.push(rotateEntityAround(ent, center, i * stepRad, nextId('c2d')));
    }
  }
  return out;
}

export function joinEntities(selected: Cad2DEntity[]): Cad2DEntity[] {
  const chains: Point2D[][] = [];
  const untouched: Cad2DEntity[] = [];
  let template: Cad2DEntity | null = null;

  for (const ent of selected) {
    if (ent.kind === 'line') {
      if (!template) template = ent;
      chains.push([
        { x: ent.x1, y: ent.y1 },
        { x: ent.x2, y: ent.y2 },
      ]);
    } else if (ent.kind === 'polyline' && !ent.closed && ent.points.length >= 2) {
      if (!template) template = ent;
      chains.push([...ent.points]);
    } else {
      untouched.push(ent);
    }
  }

  if (chains.length === 0 || !template) return selected;

  const eps = 0.03;
  let merged = true;
  while (merged && chains.length > 1) {
    merged = false;
    outer: for (let i = 0; i < chains.length; i++) {
      for (let j = i + 1; j < chains.length; j++) {
        const A = chains[i];
        const B = chains[j];
        const aStart = A[0];
        const aEnd = A[A.length - 1];
        const bStart = B[0];
        const bEnd = B[B.length - 1];

        if (dist2D(aEnd, bStart) < eps) {
          chains[i] = [...A, ...B.slice(1)];
        } else if (dist2D(aEnd, bEnd) < eps) {
          chains[i] = [...A, ...[...B].reverse().slice(1)];
        } else if (dist2D(aStart, bEnd) < eps) {
          chains[i] = [...B, ...A.slice(1)];
        } else if (dist2D(aStart, bStart) < eps) {
          chains[i] = [...[...B].reverse(), ...A.slice(1)];
        } else {
          continue;
        }
        chains.splice(j, 1);
        merged = true;
        break outer;
      }
    }
  }

  const joinedPolys: Cad2DPolyline[] = chains.map((pts) => {
    const isClosed = pts.length >= 3 && dist2D(pts[0], pts[pts.length - 1]) < eps;
    return {
      id: nextId('c2d'),
      kind: 'polyline',
      layer: template!.layer,
      color: template!.color,
      lineWeight: template!.lineWeight,
      lineType: template!.lineType,
      visible: true,
      locked: false,
      points: isClosed ? pts.slice(0, -1) : pts,
      closed: isClosed,
    };
  });

  return [...untouched, ...joinedPolys];
}

export function explodeEntity(
  ent: Cad2DEntity,
  blocks: Cad2DBlock[],
): Cad2DEntity[] {
  const mkLine = (p1: Point2D, p2: Point2D): Cad2DLine => ({
    id: nextId('c2d'),
    kind: 'line',
    layer: ent.layer,
    color: ent.color,
    lineWeight: ent.lineWeight,
    lineType: ent.lineType,
    visible: ent.visible,
    locked: ent.locked,
    x1: p1.x,
    y1: p1.y,
    x2: p2.x,
    y2: p2.y,
  });

  if (ent.kind === 'rect') {
    const c = getRectCorners(ent);
    return [
      mkLine(c[0], c[1]),
      mkLine(c[1], c[2]),
      mkLine(c[2], c[3]),
      mkLine(c[3], c[0]),
    ];
  }
  if (ent.kind === 'polygon') {
    const v = getPolygonVertices(ent);
    return v.map((pt, i) => mkLine(pt, v[(i + 1) % v.length]));
  }
  if (ent.kind === 'polyline') {
    const out: Cad2DLine[] = [];
    for (let i = 0; i < ent.points.length - 1; i++) {
      out.push(mkLine(ent.points[i], ent.points[i + 1]));
    }
    if (ent.closed && ent.points.length >= 3) {
      out.push(mkLine(ent.points[ent.points.length - 1], ent.points[0]));
    }
    return out;
  }
  if (ent.kind === 'block_ref') {
    const blk = blocks.find((b) => b.id === ent.blockId);
    if (!blk) return [];
    return blk.entities.map((ch) => ({
      ...transformBlockEntity(ch, ent, blk.basePoint),
      id: nextId('c2d'),
    }));
  }
  return [ent];
}

export function extractClosedBoundary(ent: Cad2DEntity): Point2D[] | null {
  if (ent.kind === 'rect') return getRectCorners(ent);
  if (ent.kind === 'polygon') return getPolygonVertices(ent);
  if ((ent.kind === 'polyline' || ent.kind === 'spline') && ent.closed && ent.points.length >= 3) {
    return ent.kind === 'spline'
      ? evaluateSplinePoints(ent.points, true, 6)
      : ent.points;
  }
  if (ent.kind === 'circle') {
    const pts: Point2D[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push({ x: ent.cx + Math.cos(a) * ent.r, y: ent.cy + Math.sin(a) * ent.r });
    }
    return pts;
  }
  if (ent.kind === 'ellipse') {
    const pts: Point2D[] = [];
    const c = Math.cos(ent.rotation);
    const s = Math.sin(ent.rotation);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const lx = Math.cos(a) * ent.rx;
      const ly = Math.sin(a) * ent.ry;
      pts.push({ x: ent.cx + lx * c - ly * s, y: ent.cy + lx * s + ly * c });
    }
    return pts;
  }
  return null;
}

export function convert2DEntitiesTo3D(
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
  wallHeight = 2.8,
): SceneObjectData[] {
  const created: SceneObjectData[] = [];

  const pushEntity = (ent: Cad2DEntity) => {
    if (!ent.visible) return;
    if (ent.kind === 'line') {
      const dx = ent.x2 - ent.x1;
      const dz = ent.y2 - ent.y1;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) return;
      created.push({
        id: nextId('wall2d'),
        name: `CAD Wall ${len.toFixed(2)}m`,
        kind: 'wall',
        layer: 'A-WALL',
        visible: true,
        locked: false,
        position: { x: (ent.x1 + ent.x2) * 0.5, y: 0, z: (ent.y1 + ent.y2) * 0.5 },
        rotation: { x: 0, y: -Math.atan2(dz, dx), z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { width: len, height: wallHeight, depth: 0.24 },
        material: createDefaultMaterial('plaster'),
        modifiers: createDefaultModifiers(),
      });
    } else if (ent.kind === 'rect') {
      const cx = ent.x + ent.width * 0.5;
      const cz = ent.y + ent.height * 0.5;
      created.push({
        id: nextId('mass2d'),
        name: `CAD Mass ${Math.abs(ent.width).toFixed(1)}×${Math.abs(ent.height).toFixed(1)}m`,
        kind: 'box',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: cx, y: 0, z: cz },
        rotation: { x: 0, y: -ent.rotation, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: {
          width: Math.max(0.1, Math.abs(ent.width)),
          height: wallHeight,
          depth: Math.max(0.1, Math.abs(ent.height)),
        },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      });
    } else if (ent.kind === 'circle') {
      created.push({
        id: nextId('col2d'),
        name: `CAD Column R${ent.r.toFixed(2)}m`,
        kind: 'column',
        layer: 'A-STRUC',
        visible: true,
        locked: false,
        position: { x: ent.cx, y: 0, z: ent.cy },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        params: { radius: Math.max(0.08, ent.r), height: wallHeight },
        material: createDefaultMaterial('concrete'),
        modifiers: createDefaultModifiers(),
      });
    } else if (
      (ent.kind === 'polyline' || ent.kind === 'polygon' || ent.kind === 'spline')
    ) {
      const pts =
        ent.kind === 'polygon'
          ? getPolygonVertices(ent)
          : ent.kind === 'spline'
            ? evaluateSplinePoints(ent.points, ent.closed, 6)
            : ent.points;
      if (pts.length >= 3 && (ent.kind === 'polygon' || ent.closed)) {
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const cz = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        created.push({
          id: nextId('ext2d'),
          name: `CAD Extrusion (${pts.length}pts)`,
          kind: 'extruded_cad',
          layer: 'A-WALL',
          visible: true,
          locked: false,
          position: { x: cx, y: 0, z: cz },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          params: { height: wallHeight },
          cadPoints: pts.map((p) => ({ x: p.x - cx, z: p.y - cz })),
          material: createDefaultMaterial('concrete'),
          modifiers: createDefaultModifiers(),
        });
      } else {
        for (let i = 0; i < pts.length - 1; i++) {
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const dx = p2.x - p1.x;
          const dz = p2.y - p1.y;
          const len = Math.hypot(dx, dz);
          if (len < 0.1) continue;
          created.push({
            id: nextId('wall2d'),
            name: `CAD Seg ${len.toFixed(2)}m`,
            kind: 'wall',
            layer: 'A-WALL',
            visible: true,
            locked: false,
            position: { x: (p1.x + p2.x) * 0.5, y: 0, z: (p1.y + p2.y) * 0.5 },
            rotation: { x: 0, y: -Math.atan2(dz, dx), z: 0 },
            scale: { x: 1, y: 1, z: 1 },
            params: { width: len, height: wallHeight, depth: 0.24 },
            material: createDefaultMaterial('plaster'),
            modifiers: createDefaultModifiers(),
          });
        }
      }
    } else if (ent.kind === 'block_ref') {
      const blk = blocks.find((b) => b.id === ent.blockId);
      if (blk) {
        blk.entities.forEach((ch) =>
          pushEntity(transformBlockEntity(ch, ent, blk.basePoint)),
        );
      }
    }
  };

  entities.forEach(pushEntity);
  return created;
}

export function createHatchEntity(
  boundary: Point2D[],
  layer = 'A-ANNO',
  pattern: Cad2DHatch['pattern'] = 'ansi31',
): Cad2DHatch {
  return {
    id: nextId('hatch'),
    kind: 'hatch',
    layer,
    lineWeight: 0.13,
    lineType: 'solid',
    visible: true,
    locked: false,
    boundary,
    pattern,
    scale: 1,
    angleDeg: 45,
  };
}
