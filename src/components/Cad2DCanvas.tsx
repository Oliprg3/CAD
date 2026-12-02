import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Box,
  Circle,
  Copy,
  CornerUpRight,
  Download,
  FileCode2,
  FlipHorizontal,
  Grid,
  Hexagon,
  Layers,
  Minus,
  MousePointer,
  Move,
  PenTool,
  Plus,
  RotateCw,
  Ruler,
  Scissors,
  Slash,
  Spline,
  Square,
  Trash2,
  Type,
} from 'lucide-react';
import {
  arrayLinearEntities,
  arrayPolarEntities,
  chamferTwoLines,
  convert2DEntitiesTo3D,
  createHatchEntity,
  dist2D,
  evaluateSplinePoints,
  explodeEntity,
  extendEntityAtPoint,
  extractClosedBoundary,
  filletTwoLines,
  findSnapPoint,
  getPolygonVertices,
  getRectCorners,
  hitTestEntities,
  joinEntities,
  mirrorEntityAcrossLine,
  offsetEntity,
  parseCoordinateInput,
  rotateEntityAround,
  sampleEntitySegments,
  scaleEntityAround,
  selectEntitiesInBox,
  translateEntity,
  trimEntityAtPoint,
} from '../engine/cad2dKernel';
import { project3DPlanUnderlay } from '../engine/constructionEngine';
import { export2DToDXF, export2DToSVG } from '../engine/exporters';
import { nextId } from '../engine/geometryBuilder';
import { CadLayer, SceneObjectData, ThemeMode } from '../types/cad';
import {
  Cad2DActiveTool,
  Cad2DBlock,
  Cad2DEntity,
  Cad2DSnapSettings,
  Cad2DSnapType,
  DrawingSheetConfig,
  HatchPatternId,
  LineTypeId,
  LineWeightMm,
  PaperSizeId,
  Point2D,
} from '../types/cad2d';

interface Cad2DCanvasProps {
  entities: Cad2DEntity[];
  blocks: Cad2DBlock[];
  sheetConfig: DrawingSheetConfig;
  layers: CadLayer[];
  objects3d: SceneObjectData[];
  gridSnap: number;
  theme: ThemeMode;
  onChangeEntities: (next: Cad2DEntity[], label?: string) => void;
  onChangeBlocks: (next: Cad2DBlock[]) => void;
  onChangeSheetConfig: (patch: Partial<DrawingSheetConfig>) => void;
  onExtrudeTo3D: (created: SceneObjectData[]) => void;
  onToast: (msg: string) => void;
}

const DEFAULT_SNAP: Cad2DSnapSettings = {
  endpoint: true,
  midpoint: true,
  center: true,
  intersection: true,
  perpendicular: true,
  grid: true,
  polar: true,
  polarDeg: 15,
};

const PAPER_DIMS_M: Record<PaperSizeId, { w: number; h: number }> = {
  A4: { w: 0.297, h: 0.21 },
  A3: { w: 0.42, h: 0.297 },
  A1: { w: 0.841, h: 0.594 },
  ARCH_D: { w: 0.914, h: 0.61 },
};

export const Cad2DCanvas: React.FC<Cad2DCanvasProps> = ({
  entities,
  blocks,
  sheetConfig,
  layers,
  objects3d,
  gridSnap,
  theme,
  onChangeEntities,
  onChangeBlocks,
  onChangeSheetConfig,
  onExtrudeTo3D,
  onToast,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [tool, setTool] = useState<Cad2DActiveTool>('line');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeLayer, setActiveLayer] = useState<string>('A-WALL');
  const [lineWeight, setLineWeight] = useState<LineWeightMm>(0.25);
  const [lineType, setLineType] = useState<LineTypeId>('solid');
  const [hatchPattern, setHatchPattern] = useState<HatchPatternId>('ansi31');
  const [filletRadius, setFilletRadius] = useState(0.45);
  const [offsetDist, setOffsetDist] = useState(0.35);
  const [polygonSides, setPolygonSides] = useState(6);
  const [extrudeHeight, setExtrudeHeight] = useState(2.8);
  const [snapCfg, setSnapCfg] = useState<Cad2DSnapSettings>(DEFAULT_SNAP);

  const [coordInput, setCoordInput] = useState('');
  const [textModalOpen, setTextModalOpen] = useState(false);
  const [pendingTextPt, setPendingTextPt] = useState<Point2D | null>(null);
  const [textDraft, setTextDraft] = useState('NOTE 01');
  const [sheetEditorOpen, setSheetEditorOpen] = useState(false);

  // Camera state: world center & pixels per meter
  const [view, setView] = useState({ cx: 0, cy: 0, pxPerM: 28 });
  const [draftPts, setDraftPts] = useState<Point2D[]>([]);
  const [hoverWorld, setHoverWorld] = useState<Point2D | null>(null);
  const [hoverSnap, setHoverSnap] = useState<Cad2DSnapType | null>(null);
  const [boxSelect, setBoxSelect] = useState<{
    start: Point2D;
    end: Point2D;
  } | null>(null);
  const [filletFirstId, setFilletFirstId] = useState<string | null>(null);

  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origCx: number;
    origCy: number;
  }>({ active: false, startX: 0, startY: 0, origCx: 0, origCy: 0 });

  const planUnderlay = useMemo(
    () => (sheetConfig.show3dUnderlay ? project3DPlanUnderlay(objects3d) : []),
    [objects3d, sheetConfig.show3dUnderlay],
  );

  const layerColorMap = useMemo(() => {
    const m = new Map<string, string>();
    layers.forEach((l) => m.set(l.id, l.color));
    return m;
  }, [layers]);

  const screenToWorld = useCallback(
    (sx: number, sy: number, cw: number, ch: number): Point2D => ({
      x: view.cx + (sx - cw * 0.5) / view.pxPerM,
      y: view.cy + (sy - ch * 0.5) / view.pxPerM,
    }),
    [view],
  );

  const worldToScreen = useCallback(
    (pt: Point2D, cw: number, ch: number): Point2D => ({
      x: cw * 0.5 + (pt.x - view.cx) * view.pxPerM,
      y: ch * 0.5 + (pt.y - view.cy) * view.pxPerM,
    }),
    [view],
  );

  // Commit finished tool action for point
  const handlePointCommit = useCallback(
    (pt: Point2D) => {
      const baseProps = {
        id: nextId('c2d'),
        layer: activeLayer,
        color: layerColorMap.get(activeLayer),
        lineWeight,
        lineType,
        visible: true,
        locked: false,
      };

      if (tool === 'line' || tool === 'xline') {
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const p0 = draftPts[0];
          if (dist2D(p0, pt) > 0.01) {
            const ent: Cad2DEntity =
              tool === 'xline'
                ? { ...baseProps, kind: 'xline', x1: p0.x, y1: p0.y, x2: pt.x, y2: pt.y }
                : { ...baseProps, kind: 'line', x1: p0.x, y1: p0.y, x2: pt.x, y2: pt.y };
            onChangeEntities([...entities, ent], `2D ${tool.toUpperCase()}`);
          }
          setDraftPts(tool === 'line' ? [pt] : []);
        }
        return;
      }

      if (tool === 'polyline' || tool === 'spline') {
        setDraftPts((prev) => [...prev, pt]);
        return;
      }

      if (tool === 'rect') {
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const p0 = draftPts[0];
          const w = Math.abs(pt.x - p0.x);
          const h = Math.abs(pt.y - p0.y);
          if (w > 0.02 && h > 0.02) {
            onChangeEntities(
              [
                ...entities,
                {
                  ...baseProps,
                  kind: 'rect',
                  x: Math.min(p0.x, pt.x),
                  y: Math.min(p0.y, pt.y),
                  width: w,
                  height: h,
                  rotation: 0,
                },
              ],
              '2D Rectangle',
            );
          }
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'circle' || tool === 'polygon') {
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const c = draftPts[0];
          const r = dist2D(c, pt);
          if (r > 0.02) {
            const ent: Cad2DEntity =
              tool === 'circle'
                ? { ...baseProps, kind: 'circle', cx: c.x, cy: c.y, r }
                : {
                    ...baseProps,
                    kind: 'polygon',
                    cx: c.x,
                    cy: c.y,
                    r,
                    sides: polygonSides,
                    rotation: Math.atan2(pt.y - c.y, pt.x - c.x),
                  };
            onChangeEntities([...entities, ent], `2D ${tool}`);
          }
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'ellipse') {
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const c = draftPts[0];
          const rx = Math.max(0.05, Math.abs(pt.x - c.x));
          const ry = Math.max(0.05, Math.abs(pt.y - c.y));
          onChangeEntities(
            [
              ...entities,
              {
                ...baseProps,
                kind: 'ellipse',
                cx: c.x,
                cy: c.y,
                rx,
                ry,
                rotation: 0,
              },
            ],
            '2D Ellipse',
          );
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'arc') {
        if (draftPts.length < 2) {
          setDraftPts((prev) => [...prev, pt]);
        } else {
          const c = draftPts[0];
          const p1 = draftPts[1];
          const r = dist2D(c, p1);
          if (r > 0.02) {
            onChangeEntities(
              [
                ...entities,
                {
                  ...baseProps,
                  kind: 'arc',
                  cx: c.x,
                  cy: c.y,
                  r,
                  startAngle: Math.atan2(p1.y - c.y, p1.x - c.x),
                  endAngle: Math.atan2(pt.y - c.y, pt.x - c.x),
                },
              ],
              '2D Arc',
            );
          }
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'dimension') {
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const p0 = draftPts[0];
          if (dist2D(p0, pt) > 0.02) {
            onChangeEntities(
              [
                ...entities,
                {
                  ...baseProps,
                  kind: 'dimension',
                  layer: 'A-ANNO',
                  lineWeight: 0.13,
                  x1: p0.x,
                  y1: p0.y,
                  x2: pt.x,
                  y2: pt.y,
                  offset: 0.55,
                  dimKind: 'aligned',
                },
              ],
              '2D Dimension',
            );
          }
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'text') {
        setPendingTextPt(pt);
        setTextModalOpen(true);
        return;
      }

      // Edit tools operating on selected entities
      const selEnts = entities.filter((e) => selectedIds.includes(e.id));

      if (tool === 'move' || tool === 'copy') {
        if (selEnts.length === 0) {
          onToast('Select 2D entities first');
          return;
        }
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const dx = pt.x - draftPts[0].x;
          const dy = pt.y - draftPts[0].y;
          if (tool === 'move') {
            const next = entities.map((e) =>
              selectedIds.includes(e.id) ? translateEntity(e, dx, dy) : e,
            );
            onChangeEntities(next, '2D Move');
          } else {
            const clones = selEnts.map((e) =>
              translateEntity(e, dx, dy, nextId('c2d')),
            );
            onChangeEntities([...entities, ...clones], '2D Copy');
          }
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'rotate') {
        if (selEnts.length === 0) {
          onToast('Select 2D entities first');
          return;
        }
        if (draftPts.length < 2) {
          setDraftPts((prev) => [...prev, pt]);
        } else {
          const center = draftPts[0];
          const a0 = Math.atan2(draftPts[1].y - center.y, draftPts[1].x - center.x);
          const a1 = Math.atan2(pt.y - center.y, pt.x - center.x);
          const next = entities.map((e) =>
            selectedIds.includes(e.id) ? rotateEntityAround(e, center, a1 - a0) : e,
          );
          onChangeEntities(next, '2D Rotate');
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'scale') {
        if (selEnts.length === 0) {
          onToast('Select 2D entities first');
          return;
        }
        if (draftPts.length < 2) {
          setDraftPts((prev) => [...prev, pt]);
        } else {
          const center = draftPts[0];
          const d0 = Math.max(0.05, dist2D(center, draftPts[1]));
          const d1 = Math.max(0.05, dist2D(center, pt));
          const next = entities.map((e) =>
            selectedIds.includes(e.id) ? scaleEntityAround(e, center, d1 / d0) : e,
          );
          onChangeEntities(next, '2D Scale');
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'mirror') {
        if (selEnts.length === 0) {
          onToast('Select 2D entities first');
          return;
        }
        if (draftPts.length === 0) {
          setDraftPts([pt]);
        } else {
          const mirrored = selEnts.map((e) =>
            mirrorEntityAcrossLine(e, draftPts[0], pt, nextId('c2d')),
          );
          onChangeEntities([...entities, ...mirrored], '2D Mirror');
          setDraftPts([]);
        }
        return;
      }

      if (tool === 'array_polar') {
        if (selEnts.length === 0) {
          onToast('Select 2D entities first');
          return;
        }
        const arrayed = arrayPolarEntities(selEnts, pt, 6, 360);
        onChangeEntities([...entities, ...arrayed], '2D Polar Array (6×)');
      }
    },
    [
      activeLayer,
      draftPts,
      entities,
      layerColorMap,
      lineType,
      lineWeight,
      onChangeEntities,
      onToast,
      polygonSides,
      selectedIds,
      tool,
    ],
  );

  const finishMultiPoint = useCallback(
    (closed = false) => {
      if ((tool === 'polyline' || tool === 'spline') && draftPts.length >= 2) {
        const ent: Cad2DEntity = {
          id: nextId('c2d'),
          kind: tool,
          layer: activeLayer,
          color: layerColorMap.get(activeLayer),
          lineWeight,
          lineType,
          visible: true,
          locked: false,
          points: draftPts,
          closed: closed && draftPts.length >= 3,
        };
        onChangeEntities([...entities, ent], `2D ${tool}`);
      }
      setDraftPts([]);
    },
    [
      activeLayer,
      draftPts,
      entities,
      layerColorMap,
      lineType,
      lineWeight,
      onChangeEntities,
      tool,
    ],
  );

  // Canvas Drawing Effect
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = containerRef.current;
    if (!canvas || !wrap) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = wrap.clientWidth || 800;
    const ch = wrap.clientHeight || 500;
    if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
      canvas.width = cw * dpr;
      canvas.height = ch * dpr;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    const isLight = theme === 'light';
    ctx.fillStyle = isLight ? '#F2F1EE' : '#171717';
    ctx.fillRect(0, 0, cw, ch);

    // Grid
    const majorStep = Math.max(1, gridSnap * 4);
    const leftW = screenToWorld(0, 0, cw, ch).x;
    const rightW = screenToWorld(cw, 0, cw, ch).x;
    const topW = screenToWorld(0, 0, cw, ch).y;
    const botW = screenToWorld(0, ch, cw, ch).y;

    if (view.pxPerM * gridSnap >= 8) {
      ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.055)' : 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (
        let x = Math.floor(leftW / gridSnap) * gridSnap;
        x <= rightW;
        x += gridSnap
      ) {
        const sx = worldToScreen({ x, y: 0 }, cw, ch).x;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, ch);
      }
      for (
        let y = Math.floor(topW / gridSnap) * gridSnap;
        y <= botW;
        y += gridSnap
      ) {
        const sy = worldToScreen({ x: 0, y }, cw, ch).y;
        ctx.moveTo(0, sy);
        ctx.lineTo(cw, sy);
      }
      ctx.stroke();
    }

    // Major grid
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.11)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (
      let x = Math.floor(leftW / majorStep) * majorStep;
      x <= rightW;
      x += majorStep
    ) {
      const sx = worldToScreen({ x, y: 0 }, cw, ch).x;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, ch);
    }
    for (
      let y = Math.floor(topW / majorStep) * majorStep;
      y <= botW;
      y += majorStep
    ) {
      const sy = worldToScreen({ x: 0, y }, cw, ch).y;
      ctx.moveTo(0, sy);
      ctx.lineTo(cw, sy);
    }
    ctx.stroke();

    // Origin Axes
    const o = worldToScreen({ x: 0, y: 0 }, cw, ch);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = '#C95A5A';
    ctx.beginPath();
    ctx.moveTo(0, o.y);
    ctx.lineTo(cw, o.y);
    ctx.stroke();
    ctx.strokeStyle = '#5CB85C';
    ctx.beginPath();
    ctx.moveTo(o.x, 0);
    ctx.lineTo(o.x, ch);
    ctx.stroke();

    // 3D Floorplan Underlay Projection
    if (planUnderlay.length > 0) {
      ctx.save();
      ctx.strokeStyle = isLight
        ? 'rgba(130,90,40,0.28)'
        : 'rgba(232,125,36,0.28)';
      ctx.fillStyle = isLight
        ? 'rgba(130,90,40,0.06)'
        : 'rgba(232,125,36,0.06)';
      ctx.lineWidth = 1;
      for (const item of planUnderlay) {
        const sc = worldToScreen({ x: item.cx, y: item.cz }, cw, ch);
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate(-item.rotY);
        if (item.isRound) {
          const rx = Math.max(2, (item.width * 0.5) * view.pxPerM);
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          const pw = item.width * view.pxPerM;
          const pd = item.depth * view.pxPerM;
          ctx.fillRect(-pw * 0.5, -pd * 0.5, pw, pd);
          ctx.strokeRect(-pw * 0.5, -pd * 0.5, pw, pd);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // Drawing Sheet Frame & Title Block
    if (sheetConfig.enabled) {
      const paper = PAPER_DIMS_M[sheetConfig.paperSize];
      const pwM =
        (sheetConfig.orientation === 'landscape' ? paper.w : paper.h) *
        sheetConfig.scaleDenominator;
      const phM =
        (sheetConfig.orientation === 'landscape' ? paper.h : paper.w) *
        sheetConfig.scaleDenominator;
      const tl = worldToScreen({ x: -pwM * 0.5, y: -phM * 0.5 }, cw, ch);
      const br = worldToScreen({ x: pwM * 0.5, y: phM * 0.5 }, cw, ch);
      const sw = br.x - tl.x;
      const sh = br.y - tl.y;

      ctx.save();
      ctx.strokeStyle = isLight ? '#333333' : '#CCCCCC';
      ctx.lineWidth = 2;
      ctx.strokeRect(tl.x, tl.y, sw, sh);
      ctx.lineWidth = 0.8;
      ctx.strokeRect(tl.x + 8, tl.y + 8, Math.max(10, sw - 16), Math.max(10, sh - 16));

      // Title block corner
      const tbW = Math.min(sw - 16, 230);
      const tbH = Math.min(sh - 16, 62);
      const tbX = br.x - 8 - tbW;
      const tbY = br.y - 8 - tbH;
      ctx.fillStyle = isLight ? 'rgba(255,255,255,0.9)' : 'rgba(24,24,24,0.9)';
      ctx.fillRect(tbX, tbY, tbW, tbH);
      ctx.strokeRect(tbX, tbY, tbW, tbH);
      ctx.fillStyle = '#E87D24';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(sheetConfig.title.slice(0, 32), tbX + 8, tbY + 18);
      ctx.fillStyle = isLight ? '#444' : '#BBB';
      ctx.font = '10px monospace';
      ctx.fillText(
        `${sheetConfig.sheetNo} · 1:${sheetConfig.scaleDenominator} · ${sheetConfig.paperSize}`,
        tbX + 8,
        tbY + 36,
      );
      ctx.fillText(
        `${sheetConfig.projectNo} · ${sheetConfig.drawnBy}`,
        tbX + 8,
        tbY + 52,
      );
      ctx.restore();
    }

    // Draw 2D Entities
    const visibleLayerSet = new Set(
      layers.filter((l) => l.visible).map((l) => l.id),
    );
    for (const ent of entities) {
      if (!ent.visible || (layers.length > 0 && !visibleLayerSet.has(ent.layer) && ent.layer !== 'A-ANNO' && ent.layer !== 'A-GRID')) {
        continue;
      }
      const isSel = selectedIds.includes(ent.id) || filletFirstId === ent.id;
      const strokeColor = isSel
        ? '#E87D24'
        : ent.color ||
          layerColorMap.get(ent.layer) ||
          (isLight ? '#222222' : '#E5E5E5');

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = strokeColor;
      ctx.lineWidth = isSel
        ? Math.max(2, ent.lineWeight * 4.5)
        : Math.max(1, ent.lineWeight * 3.5);

      if (ent.lineType === 'dashed') ctx.setLineDash([7, 5]);
      else if (ent.lineType === 'center') ctx.setLineDash([12, 4, 3, 4]);
      else if (ent.lineType === 'dashdot') ctx.setLineDash([9, 3, 2, 3]);
      else if (ent.lineType === 'hidden') ctx.setLineDash([3, 3]);

      if (ent.kind === 'xline') {
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([10, 4, 2, 4]);
      }

      if (ent.kind === 'hatch') {
        if (ent.boundary.length >= 3) {
          ctx.beginPath();
          const p0 = worldToScreen(ent.boundary[0], cw, ch);
          ctx.moveTo(p0.x, p0.y);
          for (let i = 1; i < ent.boundary.length; i++) {
            const pi = worldToScreen(ent.boundary[i], cw, ch);
            ctx.lineTo(pi.x, pi.y);
          }
          ctx.closePath();
          ctx.globalAlpha = 0.16;
          ctx.fill();
          ctx.globalAlpha = 0.65;
          ctx.stroke();

          if (ent.pattern !== 'solid') {
            ctx.clip();
            const bMinX = Math.min(...ent.boundary.map((p) => p.x));
            const bMaxX = Math.max(...ent.boundary.map((p) => p.x));
            const bMinY = Math.min(...ent.boundary.map((p) => p.y));
            const bMaxY = Math.max(...ent.boundary.map((p) => p.y));
            const tl = worldToScreen({ x: bMinX, y: bMinY }, cw, ch);
            const br = worldToScreen({ x: bMaxX, y: bMaxY }, cw, ch);
            const step = Math.max(7, 11 * ent.scale);
            ctx.beginPath();
            ctx.lineWidth = 0.9;
            for (let x = tl.x - (br.y - tl.y); x <= br.x + (br.y - tl.y); x += step) {
              ctx.moveTo(x, br.y);
              ctx.lineTo(x + (br.y - tl.y), tl.y);
              if (ent.pattern === 'cross') {
                ctx.moveTo(x, tl.y);
                ctx.lineTo(x + (br.y - tl.y), br.y);
              }
            }
            ctx.stroke();
          }
        }
        ctx.restore();
        continue;
      }

      if (ent.kind === 'text') {
        const sp = worldToScreen({ x: ent.x, y: ent.y }, cw, ch);
        ctx.font = `600 ${Math.max(10, Math.round(ent.height * view.pxPerM))}px monospace`;
        ctx.fillText(ent.text, sp.x, sp.y);
        ctx.restore();
        continue;
      }

      if (ent.kind === 'dimension') {
        const p1 = worldToScreen({ x: ent.x1, y: ent.y1 }, cw, ch);
        const p2 = worldToScreen({ x: ent.x2, y: ent.y2 }, cw, ch);
        const dx = ent.x2 - ent.x1;
        const dy = ent.y2 - ent.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * ent.offset;
        const ny = (dx / len) * ent.offset;
        const d1 = worldToScreen({ x: ent.x1 + nx, y: ent.y1 + ny }, cw, ch);
        const d2 = worldToScreen({ x: ent.x2 + nx, y: ent.y2 + ny }, cw, ch);

        ctx.strokeStyle = isSel ? '#E87D24' : '#D4944A';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(d1.x, d1.y);
        ctx.moveTo(p2.x, p2.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.moveTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.stroke();

        const mx = (d1.x + d2.x) * 0.5;
        const my = (d1.y + d2.y) * 0.5 - 5;
        ctx.fillStyle = isSel ? '#E87D24' : '#E89B48';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ent.labelOverride || `${len.toFixed(2)} m`, mx, my);
        ctx.restore();
        continue;
      }

      const segs = sampleEntitySegments(ent, blocks, 28);
      ctx.beginPath();
      for (const [a, b] of segs) {
        const sa = worldToScreen(a, cw, ch);
        const sb = worldToScreen(b, cw, ch);
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
      }
      ctx.stroke();

      // Grip handles for selected item
      if (isSel) {
        ctx.setLineDash([]);
        ctx.fillStyle = '#E87D24';
        const pts: Point2D[] =
          ent.kind === 'line'
            ? [
                { x: ent.x1, y: ent.y1 },
                { x: ent.x2, y: ent.y2 },
              ]
            : ent.kind === 'rect'
              ? getRectCorners(ent)
              : ent.kind === 'polygon'
                ? getPolygonVertices(ent)
                : ent.kind === 'polyline' || ent.kind === 'spline'
                  ? ent.points
                  : ent.kind === 'circle'
                    ? [{ x: ent.cx, y: ent.cy }]
                    : [];
        for (const gp of pts) {
          const sp = worldToScreen(gp, cw, ch);
          ctx.fillRect(sp.x - 3, sp.y - 3, 6, 6);
        }
      }
      ctx.restore();
    }

    // Active Drafting Rubberband Preview
    if (draftPts.length > 0 && hoverWorld) {
      ctx.save();
      ctx.strokeStyle = '#E87D24';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      const p0 = worldToScreen(draftPts[0], cw, ch);
      const hp = worldToScreen(hoverWorld, cw, ch);

      if (
        tool === 'line' ||
        tool === 'xline' ||
        tool === 'dimension' ||
        tool === 'move' ||
        tool === 'copy' ||
        tool === 'mirror'
      ) {
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(hp.x, hp.y);
        ctx.stroke();
      } else if (tool === 'rect') {
        const x = Math.min(p0.x, hp.x);
        const y = Math.min(p0.y, hp.y);
        ctx.strokeRect(x, y, Math.abs(hp.x - p0.x), Math.abs(hp.y - p0.y));
      } else if (tool === 'circle' || tool === 'polygon') {
        const rPx = Math.hypot(hp.x - p0.x, hp.y - p0.y);
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tool === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(
          p0.x,
          p0.y,
          Math.max(1, Math.abs(hp.x - p0.x)),
          Math.max(1, Math.abs(hp.y - p0.y)),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      } else if (tool === 'polyline' || tool === 'spline') {
        const preview =
          tool === 'spline'
            ? evaluateSplinePoints([...draftPts, hoverWorld], false, 8)
            : [...draftPts, hoverWorld];
        ctx.beginPath();
        const s0 = worldToScreen(preview[0], cw, ch);
        ctx.moveTo(s0.x, s0.y);
        for (let i = 1; i < preview.length; i++) {
          const si = worldToScreen(preview[i], cw, ch);
          ctx.lineTo(si.x, si.y);
        }
        ctx.stroke();
      } else if (tool === 'arc' && draftPts.length >= 1) {
        const rPx = Math.hypot(
          worldToScreen(draftPts[1] || hoverWorld, cw, ch).x - p0.x,
          worldToScreen(draftPts[1] || hoverWorld, cw, ch).y - p0.y,
        );
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Live Distance / Angle readout next to cursor
      const last = draftPts[draftPts.length - 1];
      const segLen = dist2D(last, hoverWorld);
      const deg = (Math.atan2(hoverWorld.y - last.y, hoverWorld.x - last.x) * 180) / Math.PI;
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20,20,20,0.88)';
      ctx.fillRect(hp.x + 12, hp.y - 24, 118, 20);
      ctx.strokeStyle = '#E87D24';
      ctx.lineWidth = 1;
      ctx.strokeRect(hp.x + 12, hp.y - 24, 118, 20);
      ctx.fillStyle = '#E87D24';
      ctx.font = '11px monospace';
      ctx.fillText(`${segLen.toFixed(2)}m ∠${deg.toFixed(0)}°`, hp.x + 18, hp.y - 10);
      ctx.restore();
    }

    // Marquee Box Selection
    if (boxSelect) {
      const s1 = worldToScreen(boxSelect.start, cw, ch);
      const s2 = worldToScreen(boxSelect.end, cw, ch);
      const crossing = boxSelect.end.x < boxSelect.start.x;
      ctx.save();
      ctx.fillStyle = crossing
        ? 'rgba(132,179,104,0.12)'
        : 'rgba(232,125,36,0.12)';
      ctx.strokeStyle = crossing ? '#84B368' : '#E87D24';
      ctx.lineWidth = 1.2;
      if (crossing) ctx.setLineDash([4, 3]);
      ctx.fillRect(
        Math.min(s1.x, s2.x),
        Math.min(s1.y, s2.y),
        Math.abs(s2.x - s1.x),
        Math.abs(s2.y - s1.y),
      );
      ctx.strokeRect(
        Math.min(s1.x, s2.x),
        Math.min(s1.y, s2.y),
        Math.abs(s2.x - s1.x),
        Math.abs(s2.y - s1.y),
      );
      ctx.restore();
    }

    // OSNAP Reticle Indicator
    if (hoverWorld && hoverSnap && hoverSnap !== 'grid') {
      const sp = worldToScreen(hoverWorld, cw, ch);
      ctx.save();
      ctx.strokeStyle = '#E87D24';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(sp.x - 5, sp.y - 5, 10, 10);
      ctx.fillStyle = '#E87D24';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(hoverSnap.toUpperCase(), sp.x + 8, sp.y - 6);
      ctx.restore();
    }

    ctx.restore();
  }, [
    blocks,
    boxSelect,
    draftPts,
    entities,
    filletFirstId,
    gridSnap,
    hoverSnap,
    hoverWorld,
    layerColorMap,
    layers,
    planUnderlay,
    screenToWorld,
    selectedIds,
    sheetConfig,
    theme,
    tool,
    view,
    worldToScreen,
  ]);

  // Resize observer to trigger repaint when container resizes
  useEffect(() => {
    const wrap = containerRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      setView((v) => ({ ...v }));
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cw = rect.width;
    const ch = rect.height;

    // Middle/Right mouse button -> Pan
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      panStateRef.current = {
        active: true,
        startX: sx,
        startY: sy,
        origCx: view.cx,
        origCy: view.cy,
      };
      return;
    }

    const rawPt = screenToWorld(sx, sy, cw, ch);
    const snapRes = findSnapPoint(
      rawPt,
      entities,
      blocks,
      snapCfg,
      gridSnap,
      1 / view.pxPerM,
      draftPts[draftPts.length - 1] || null,
    );
    const pt = snapRes.point;

    if (tool === 'select') {
      const hit = hitTestEntities(rawPt, entities, blocks, 10 / view.pxPerM);
      if (hit) {
        if (e.shiftKey) {
          setSelectedIds((prev) =>
            prev.includes(hit.id)
              ? prev.filter((id) => id !== hit.id)
              : [...prev, hit.id],
          );
        } else {
          setSelectedIds([hit.id]);
        }
      } else {
        setBoxSelect({ start: rawPt, end: rawPt });
      }
      return;
    }

    if (tool === 'trim') {
      const hit = hitTestEntities(rawPt, entities, blocks, 12 / view.pxPerM);
      if (hit) {
        onChangeEntities(
          trimEntityAtPoint(hit.id, rawPt, entities, blocks),
          '2D Trim',
        );
      }
      return;
    }

    if (tool === 'extend') {
      const hit = hitTestEntities(rawPt, entities, blocks, 12 / view.pxPerM);
      if (hit) {
        onChangeEntities(
          extendEntityAtPoint(hit.id, rawPt, entities, blocks),
          '2D Extend',
        );
      }
      return;
    }

    if (tool === 'offset') {
      const hit = hitTestEntities(rawPt, entities, blocks, 12 / view.pxPerM);
      if (hit) {
        const res = offsetEntity(hit, offsetDist, rawPt);
        if (res) {
          onChangeEntities([...entities, res], `Offset ${offsetDist}m`);
        } else {
          onToast('Offset supports lines, polylines, rects, circles, arcs');
        }
      }
      return;
    }

    if (tool === 'fillet' || tool === 'chamfer') {
      const hit = hitTestEntities(rawPt, entities, blocks, 12 / view.pxPerM);
      if (!hit || hit.kind !== 'line') {
        onToast(`Tap 2 lines to ${tool}`);
        return;
      }
      if (!filletFirstId) {
        setFilletFirstId(hit.id);
      } else if (filletFirstId !== hit.id) {
        const lineA = entities.find((en) => en.id === filletFirstId);
        if (lineA && lineA.kind === 'line') {
          if (tool === 'fillet') {
            const res = filletTwoLines(lineA, hit, filletRadius);
            if (res) {
              const next = entities.map((en) =>
                en.id === lineA.id
                  ? res.nextA
                  : en.id === hit.id
                    ? res.nextB
                    : en,
              );
              if (res.arc) next.push(res.arc);
              onChangeEntities(next, `2D Fillet R${filletRadius}m`);
            }
          } else {
            const res = chamferTwoLines(lineA, hit, filletRadius);
            if (res) {
              const next = entities.map((en) =>
                en.id === lineA.id
                  ? res.nextA
                  : en.id === hit.id
                    ? res.nextB
                    : en,
              );
              next.push(res.chamfer);
              onChangeEntities(next, `2D Chamfer ${filletRadius}m`);
            }
          }
        }
        setFilletFirstId(null);
      }
      return;
    }

    if (tool === 'hatch') {
      const hit = hitTestEntities(rawPt, entities, blocks, 14 / view.pxPerM);
      if (hit) {
        const boundary = extractClosedBoundary(hit);
        if (boundary) {
          const hatch = createHatchEntity(boundary, 'A-ANNO', hatchPattern);
          onChangeEntities([...entities, hatch], '2D Hatch Fill');
        } else {
          onToast('Select a closed rect, circle, polygon, or closed polyline');
        }
      }
      return;
    }

    handlePointCommit(pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (panStateRef.current.active) {
      const dx = sx - panStateRef.current.startX;
      const dy = sy - panStateRef.current.startY;
      setView((v) => ({
        ...v,
        cx: panStateRef.current.origCx - dx / v.pxPerM,
        cy: panStateRef.current.origCy - dy / v.pxPerM,
      }));
      return;
    }

    const rawPt = screenToWorld(sx, sy, rect.width, rect.height);
    if (boxSelect) {
      setBoxSelect((prev) => (prev ? { ...prev, end: rawPt } : null));
      return;
    }

    const snapRes = findSnapPoint(
      rawPt,
      entities,
      blocks,
      snapCfg,
      gridSnap,
      1 / view.pxPerM,
      draftPts[draftPts.length - 1] || null,
    );
    setHoverWorld(snapRes.point);
    setHoverSnap(snapRes.snapType);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (panStateRef.current.active) {
      panStateRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      return;
    }
    if (boxSelect) {
      const crossing = boxSelect.end.x < boxSelect.start.x;
      const ids = selectEntitiesInBox(
        boxSelect.start,
        boxSelect.end,
        entities,
        blocks,
        crossing,
      );
      setSelectedIds(ids);
      setBoxSelect(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setView((v) => ({
      ...v,
      pxPerM: Math.max(6, Math.min(180, v.pxPerM * factor)),
    }));
  };

  const handleCoordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const refPt = draftPts[draftPts.length - 1] || { x: 0, y: 0 };
    const parsed = parseCoordinateInput(coordInput, refPt);
    if (!parsed) {
      onToast('Enter X,Y (e.g. 4,2), @dx,dy or L<deg (e.g. 5<45)');
      return;
    }
    handlePointCommit(parsed);
    setCoordInput('');
  };

  const handleJoinSelected = () => {
    const sel = entities.filter((e) => selectedIds.includes(e.id));
    if (sel.length < 2) {
      onToast('Select 2+ lines or polylines to join');
      return;
    }
    const others = entities.filter((e) => !selectedIds.includes(e.id));
    const joined = joinEntities(sel);
    onChangeEntities([...others, ...joined], '2D Join');
    setSelectedIds([]);
  };

  const handleExplodeSelected = () => {
    if (selectedIds.length === 0) return;
    const out: Cad2DEntity[] = [];
    for (const ent of entities) {
      if (selectedIds.includes(ent.id)) {
        out.push(...explodeEntity(ent, blocks));
      } else {
        out.push(ent);
      }
    }
    onChangeEntities(out, '2D Explode');
    setSelectedIds([]);
  };

  const handleCreateBlock = () => {
    const sel = entities.filter((e) => selectedIds.includes(e.id));
    if (sel.length === 0) {
      onToast('Select entities to save as reusable Block');
      return;
    }
    const basePoint = { x: 0, y: 0 };
    const blk: Cad2DBlock = {
      id: nextId('blk'),
      name: `Block_${blocks.length + 1}`,
      basePoint,
      entities: JSON.parse(JSON.stringify(sel)),
    };
    onChangeBlocks([...blocks, blk]);
    const ref: Cad2DEntity = {
      id: nextId('c2d'),
      kind: 'block_ref',
      layer: activeLayer,
      lineWeight: 0.25,
      lineType: 'solid',
      visible: true,
      locked: false,
      blockId: blk.id,
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
    };
    onChangeEntities(
      [...entities.filter((e) => !selectedIds.includes(e.id)), ref],
      `Create Block ${blk.name}`,
    );
    setSelectedIds([ref.id]);
    onToast(`Saved Block "${blk.name}"`);
  };

  const handleArrayLinear = () => {
    const sel = entities.filter((e) => selectedIds.includes(e.id));
    if (sel.length === 0) {
      onToast('Select entities first for Linear Array');
      return;
    }
    const clones = arrayLinearEntities(sel, 2, 3, 2.0, 2.0);
    onChangeEntities([...entities, ...clones], '2D Linear Array (2×3)');
  };

  const handleExtrude2D = () => {
    const src =
      selectedIds.length > 0
        ? entities.filter((e) => selectedIds.includes(e.id))
        : entities;
    const created = convert2DEntitiesTo3D(src, blocks, extrudeHeight);
    if (created.length === 0) {
      onToast('Draw lines, rects, circles, or closed polylines to extrude');
      return;
    }
    onExtrudeTo3D(created);
  };

  const drawBtns: Array<{
    id: Cad2DActiveTool;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'select', label: 'Select', icon: <MousePointer className="w-3.5 h-3.5" /> },
    { id: 'line', label: 'Line', icon: <Minus className="w-3.5 h-3.5 -rotate-45" /> },
    { id: 'polyline', label: 'Pline', icon: <PenTool className="w-3.5 h-3.5" /> },
    { id: 'rect', label: 'Rect', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'circle', label: 'Circle', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'ellipse', label: 'Ellipse', icon: <Circle className="w-3.5 h-3.5 scale-x-125" /> },
    { id: 'arc', label: 'Arc', icon: <CornerUpRight className="w-3.5 h-3.5" /> },
    { id: 'polygon', label: 'Poly', icon: <Hexagon className="w-3.5 h-3.5" /> },
    { id: 'spline', label: 'Spline', icon: <Spline className="w-3.5 h-3.5" /> },
    { id: 'xline', label: 'XLine', icon: <Slash className="w-3.5 h-3.5" /> },
    { id: 'hatch', label: 'Hatch', icon: <Grid className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'dimension', label: 'Dim', icon: <Ruler className="w-3.5 h-3.5" /> },
  ];

  const editBtns: Array<{
    id: Cad2DActiveTool;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'move', label: 'Move', icon: <Move className="w-3.5 h-3.5" /> },
    { id: 'copy', label: 'Copy', icon: <Copy className="w-3.5 h-3.5" /> },
    { id: 'rotate', label: 'Rot', icon: <RotateCw className="w-3.5 h-3.5" /> },
    { id: 'mirror', label: 'Mir', icon: <FlipHorizontal className="w-3.5 h-3.5" /> },
    { id: 'offset', label: 'Offs', icon: <Plus className="w-3.5 h-3.5" /> },
    { id: 'trim', label: 'Trim', icon: <Scissors className="w-3.5 h-3.5" /> },
    { id: 'extend', label: 'Ext', icon: <CornerUpRight className="w-3.5 h-3.5" /> },
    { id: 'fillet', label: 'Fillet', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'chamfer', label: 'Chamf', icon: <Slash className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="relative w-full h-full flex flex-col bg-[var(--cad-bg)] select-none">
      {/* Top 2D Drafting Ribbon */}
      <div className="px-2.5 py-1.5 bg-[var(--cad-panel)] border-b border-[var(--cad-border)] flex flex-wrap items-center gap-1.5 text-[11px] z-10">
        <div className="flex flex-wrap items-center gap-0.5 bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
          {drawBtns.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setTool(b.id);
                setDraftPts([]);
                setFilletFirstId(null);
              }}
              title={b.label}
              className={`px-2 py-1 rounded-[2px] flex items-center gap-1 transition-colors ${
                tool === b.id
                  ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
                  : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
              }`}
            >
              {b.icon}
              <span className="hidden xl:inline">{b.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-0.5 bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
          {editBtns.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setTool(b.id);
                setDraftPts([]);
                setFilletFirstId(null);
              }}
              title={b.label}
              className={`px-2 py-1 rounded-[2px] flex items-center gap-1 transition-colors ${
                tool === b.id
                  ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
                  : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
              }`}
            >
              {b.icon}
              <span className="hidden xl:inline">{b.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleJoinSelected}
            className="px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text)]"
          >
            Join
          </button>
          <button
            type="button"
            onClick={handleExplodeSelected}
            className="px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text)]"
          >
            Explode
          </button>
          <button
            type="button"
            onClick={handleArrayLinear}
            className="px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text)]"
          >
            Array
          </button>
          <button
            type="button"
            onClick={handleCreateBlock}
            className="px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text)]"
          >
            Block
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeEntities(
                  entities.filter((e) => !selectedIds.includes(e.id)),
                  'Delete 2D Entities',
                );
                setSelectedIds([]);
              }}
              className="p-1.5 rounded bg-[#3A2525] text-[#D66D6D] border border-[#D66D6D]/40"
              title="Delete Selected"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExtrude2D}
            className="px-2.5 py-1 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold flex items-center gap-1"
            title="Convert 2D Floorplan Entities into 3D Walls & Columns"
          >
            <Box className="w-3.5 h-3.5" />
            <span>Extrude → 3D ({extrudeHeight}m)</span>
          </button>
          <button
            type="button"
            onClick={() => export2DToDXF(entities, blocks)}
            className="px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text)] flex items-center gap-1"
          >
            <FileCode2 className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
            <span>.DXF</span>
          </button>
          <button
            type="button"
            onClick={() => export2DToSVG(entities, blocks, sheetConfig)}
            className="px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text)] flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
            <span>.SVG</span>
          </button>
        </div>
      </div>

      {/* Sub-bar: Layer, Line Type, Snap Options, Sheet Toggle, Coordinate CLI */}
      <div className="px-2.5 py-1 bg-[var(--cad-surface)] border-b border-[var(--cad-border)] flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular">
        <select
          value={activeLayer}
          onChange={(e) => setActiveLayer(e.target.value)}
          className="bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-1.5 py-0.5 text-[var(--cad-text)]"
        >
          {layers.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
          <option value="A-ANNO">A-ANNO</option>
          <option value="A-GRID">A-GRID</option>
        </select>

        <select
          value={lineType}
          onChange={(e) => setLineType(e.target.value as LineTypeId)}
          className="bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-1.5 py-0.5 text-[var(--cad-text)]"
        >
          <option value="solid">Solid</option>
          <option value="dashed">Dashed</option>
          <option value="center">Center</option>
          <option value="dashdot">DashDot</option>
        </select>

        <select
          value={lineWeight}
          onChange={(e) => setLineWeight(parseFloat(e.target.value) as LineWeightMm)}
          className="bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-1.5 py-0.5 text-[var(--cad-text)]"
        >
          {[0.13, 0.25, 0.35, 0.5, 0.7].map((w) => (
            <option key={w} value={w}>
              {w}mm
            </option>
          ))}
        </select>

        {tool === 'hatch' && (
          <select
            value={hatchPattern}
            onChange={(e) => setHatchPattern(e.target.value as HatchPatternId)}
            className="bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-1.5 py-0.5 text-[var(--cad-text)]"
          >
            <option value="ansi31">ANSI31</option>
            <option value="cross">Cross</option>
            <option value="solid">Solid</option>
          </select>
        )}

        {(tool === 'fillet' || tool === 'chamfer' || tool === 'offset') && (
          <label className="flex items-center gap-1 text-[var(--cad-text-muted)]">
            <span>{tool === 'offset' ? 'Dist:' : 'R:'}</span>
            <input
              type="number"
              step={0.05}
              min={0.05}
              value={tool === 'offset' ? offsetDist : filletRadius}
              onChange={(e) => {
                const v = Math.max(0.05, parseFloat(e.target.value) || 0.2);
                if (tool === 'offset') setOffsetDist(v);
                else setFilletRadius(v);
              }}
              className="w-12 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-1 py-0.5 text-[var(--cad-text)]"
            />
          </label>
        )}

        {tool === 'polygon' && (
          <label className="flex items-center gap-1 text-[var(--cad-text-muted)]">
            <span>Sides:</span>
            <input
              type="number"
              min={3}
              max={16}
              value={polygonSides}
              onChange={(e) =>
                setPolygonSides(Math.max(3, Math.min(16, parseInt(e.target.value, 10) || 6)))
              }
              className="w-10 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-1 py-0.5 text-[var(--cad-text)]"
            />
          </label>
        )}

        <div className="flex items-center gap-1">
          {(
            [
              ['endpoint', 'END'],
              ['midpoint', 'MID'],
              ['center', 'CEN'],
              ['intersection', 'INT'],
              ['polar', 'POL'],
            ] as Array<[keyof Cad2DSnapSettings, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() =>
                setSnapCfg((s) => ({ ...s, [k]: !s[k] }))
              }
              className={`px-1.5 py-0.5 rounded text-[10px] border ${
                snapCfg[k]
                  ? 'border-[var(--cad-accent)] bg-[var(--cad-accent)]/15 text-[var(--cad-accent)] font-semibold'
                  : 'border-[var(--cad-border)] text-[var(--cad-text-dim)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            onChangeSheetConfig({ show3dUnderlay: !sheetConfig.show3dUnderlay })
          }
          className={`px-2 py-0.5 rounded border text-[10px] flex items-center gap-1 ${
            sheetConfig.show3dUnderlay
              ? 'border-[var(--cad-accent)] text-[var(--cad-accent)]'
              : 'border-[var(--cad-border)] text-[var(--cad-text-muted)]'
          }`}
        >
          <Layers className="w-3 h-3" />
          <span>3D Plan</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSheetConfig({ enabled: !sheetConfig.enabled })}
          className={`px-2 py-0.5 rounded border text-[10px] ${
            sheetConfig.enabled
              ? 'border-[var(--cad-accent)] bg-[var(--cad-accent)]/15 text-[var(--cad-accent)]'
              : 'border-[var(--cad-border)] text-[var(--cad-text-muted)]'
          }`}
        >
          Sheet ({sheetConfig.paperSize})
        </button>

        <button
          type="button"
          onClick={() => setSheetEditorOpen((v) => !v)}
          className="px-2 py-0.5 rounded border border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] text-[10px]"
        >
          Title Block
        </button>

        <form onSubmit={handleCoordSubmit} className="ml-auto flex items-center gap-1">
          <input
            type="text"
            value={coordInput}
            onChange={(e) => setCoordInput(e.target.value)}
            placeholder="@4,0 or 5<45"
            className="w-32 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-2 py-0.5 text-[11px] text-[var(--cad-text)] placeholder:text-[var(--cad-text-dim)] focus:outline-none focus:border-[var(--cad-accent)]"
          />
          <button
            type="submit"
            className="px-2 py-0.5 rounded bg-[var(--cad-surface-alt)] border border-[var(--cad-border)] text-[var(--cad-text)]"
          >
            Pt
          </button>
        </form>
      </div>

      {/* Main 2D Vector Canvas */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          className="w-full h-full touch-none cursor-crosshair block"
        />

        {/* Multi-point Polyline / Spline Finish Controls */}
        {(tool === 'polyline' || tool === 'spline') && draftPts.length >= 2 && (
          <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded px-2.5 py-1 text-xs shadow-lg">
            <span className="text-[var(--cad-text-muted)] font-mono-tabular">
              {draftPts.length} pts
            </span>
            <button
              type="button"
              onClick={() => finishMultiPoint(false)}
              className="px-2 py-0.5 rounded bg-[var(--cad-surface-alt)] border border-[var(--cad-border)] text-[var(--cad-text)]"
            >
              Finish Open
            </button>
            {draftPts.length >= 3 && (
              <button
                type="button"
                onClick={() => finishMultiPoint(true)}
                className="px-2 py-0.5 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold"
              >
                Close Loop
              </button>
            )}
            <button
              type="button"
              onClick={() => setDraftPts([])}
              className="px-2 py-0.5 rounded text-[#D66D6D]"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Cursor Readout & Zoom Reset */}
        <div className="absolute bottom-3 left-3 flex items-center gap-2 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-2.5 py-1 text-[11px] font-mono-tabular text-[var(--cad-text-muted)]">
          <span>
            X:{hoverWorld ? hoverWorld.x.toFixed(2) : '0.00'} Y:
            {hoverWorld ? hoverWorld.y.toFixed(2) : '0.00'}
          </span>
          <button
            type="button"
            onClick={() => setView({ cx: 0, cy: 0, pxPerM: 28 })}
            className="text-[var(--cad-accent)] hover:underline"
          >
            Reset View
          </button>
          {blocks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const blk = blocks[blocks.length - 1];
                const ref: Cad2DEntity = {
                  id: nextId('c2d'),
                  kind: 'block_ref',
                  layer: activeLayer,
                  lineWeight: 0.25,
                  lineType: 'solid',
                  visible: true,
                  locked: false,
                  blockId: blk.id,
                  x: 2,
                  y: 2,
                  scaleX: 1,
                  scaleY: 1,
                  rotation: 0,
                };
                onChangeEntities([...entities, ref], `Insert ${blk.name}`);
              }}
              className="text-[var(--cad-text)] hover:text-[var(--cad-accent)]"
            >
              + Insert {blocks[blocks.length - 1].name}
            </button>
          )}
        </div>

        {/* Title Block & Sheet Settings Popover */}
        {sheetEditorOpen && (
          <div className="absolute top-3 right-3 w-64 bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded p-3 shadow-2xl space-y-2 text-xs z-20">
            <div className="flex items-center justify-between font-semibold">
              <span>Drawing Sheet &amp; Title Block</span>
              <button
                type="button"
                onClick={() => setSheetEditorOpen(false)}
                className="text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
              >
                ✕
              </button>
            </div>
            <label className="block space-y-0.5">
              <span className="text-[10px] text-[var(--cad-text-muted)]">Sheet Title</span>
              <input
                type="text"
                value={sheetConfig.title}
                onChange={(e) => onChangeSheetConfig({ title: e.target.value })}
                className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-xs"
              />
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[var(--cad-text-muted)]">Paper</span>
                <select
                  value={sheetConfig.paperSize}
                  onChange={(e) =>
                    onChangeSheetConfig({ paperSize: e.target.value as PaperSizeId })
                  }
                  className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-1.5 py-1 text-xs"
                >
                  <option value="A4">A4</option>
                  <option value="A3">A3</option>
                  <option value="A1">A1</option>
                  <option value="ARCH_D">ARCH D</option>
                </select>
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[var(--cad-text-muted)]">Scale 1:N</span>
                <select
                  value={sheetConfig.scaleDenominator}
                  onChange={(e) =>
                    onChangeSheetConfig({
                      scaleDenominator: parseInt(e.target.value, 10) || 100,
                    })
                  }
                  className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-1.5 py-1 text-xs"
                >
                  <option value={50}>1:50</option>
                  <option value={100}>1:100</option>
                  <option value={200}>1:200</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[var(--cad-text-muted)]">Sheet #</span>
                <input
                  type="text"
                  value={sheetConfig.sheetNo}
                  onChange={(e) => onChangeSheetConfig({ sheetNo: e.target.value })}
                  className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-xs font-mono-tabular"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[10px] text-[var(--cad-text-muted)]">Extrude H (m)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.3}
                  value={extrudeHeight}
                  onChange={(e) =>
                    setExtrudeHeight(Math.max(0.3, parseFloat(e.target.value) || 2.8))
                  }
                  className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-xs font-mono-tabular"
                />
              </label>
            </div>
          </div>
        )}

        {/* Text Annotation Prompt */}
        {textModalOpen && pendingTextPt && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-30 p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (textDraft.trim()) {
                  onChangeEntities(
                    [
                      ...entities,
                      {
                        id: nextId('c2d'),
                        kind: 'text',
                        layer: 'A-ANNO',
                        lineWeight: 0.25,
                        lineType: 'solid',
                        visible: true,
                        locked: false,
                        x: pendingTextPt.x,
                        y: pendingTextPt.y,
                        text: textDraft.trim(),
                        height: 0.35,
                        rotation: 0,
                      },
                    ],
                    '2D Text Annotation',
                  );
                }
                setTextModalOpen(false);
                setPendingTextPt(null);
              }}
              className="w-full max-w-xs bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] rounded p-3 space-y-2.5 shadow-2xl"
            >
              <span className="text-xs font-semibold block">Place Annotation Text</span>
              <input
                autoFocus
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2.5 py-1.5 text-xs"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTextModalOpen(false);
                    setPendingTextPt(null);
                  }}
                  className="px-2.5 py-1 rounded text-xs text-[var(--cad-text-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] text-xs font-semibold"
                >
                  Place
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
