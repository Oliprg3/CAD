export interface Point2D {
  x: number;
  y: number;
}

export type LineWeightMm = 0.13 | 0.25 | 0.35 | 0.5 | 0.7 | 1.0;

export type LineTypeId = 'solid' | 'dashed' | 'dashdot' | 'center' | 'hidden';

export type HatchPatternId = 'ansi31' | 'cross' | 'dots' | 'brick' | 'solid';

export type Cad2DDrawTool =
  | 'select'
  | 'line'
  | 'polyline'
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'arc'
  | 'polygon'
  | 'spline'
  | 'xline'
  | 'hatch'
  | 'text'
  | 'dimension';

export type Cad2DEditTool =
  | 'move'
  | 'copy'
  | 'rotate'
  | 'scale'
  | 'mirror'
  | 'offset'
  | 'trim'
  | 'extend'
  | 'fillet'
  | 'chamfer'
  | 'array_linear'
  | 'array_polar';

export type Cad2DActiveTool = Cad2DDrawTool | Cad2DEditTool;

export type Cad2DSnapType =
  | 'end'
  | 'mid'
  | 'cen'
  | 'int'
  | 'perp'
  | 'polar'
  | 'grid';

export interface Cad2DSnapSettings {
  endpoint: boolean;
  midpoint: boolean;
  center: boolean;
  intersection: boolean;
  perpendicular: boolean;
  grid: boolean;
  polar: boolean;
  polarDeg: number;
}

export interface Cad2DBaseEntity {
  id: string;
  layer: string;
  color?: string;
  lineWeight: LineWeightMm;
  lineType: LineTypeId;
  visible: boolean;
  locked: boolean;
}

export interface Cad2DLine extends Cad2DBaseEntity {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Cad2DXLine extends Cad2DBaseEntity {
  kind: 'xline';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Cad2DPolyline extends Cad2DBaseEntity {
  kind: 'polyline';
  points: Point2D[];
  closed: boolean;
}

export interface Cad2DSpline extends Cad2DBaseEntity {
  kind: 'spline';
  points: Point2D[];
  closed: boolean;
}

export interface Cad2DRect extends Cad2DBaseEntity {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number; // radians
}

export interface Cad2DCircle extends Cad2DBaseEntity {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
}

export interface Cad2DEllipse extends Cad2DBaseEntity {
  kind: 'ellipse';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation: number; // radians
}

export interface Cad2DArc extends Cad2DBaseEntity {
  kind: 'arc';
  cx: number;
  cy: number;
  r: number;
  startAngle: number; // radians
  endAngle: number; // radians
}

export interface Cad2DPolygon extends Cad2DBaseEntity {
  kind: 'polygon';
  cx: number;
  cy: number;
  r: number;
  sides: number;
  rotation: number; // radians
}

export interface Cad2DHatch extends Cad2DBaseEntity {
  kind: 'hatch';
  boundary: Point2D[];
  pattern: HatchPatternId;
  scale: number;
  angleDeg: number;
}

export interface Cad2DText extends Cad2DBaseEntity {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  height: number; // model meters
  rotation: number; // radians
}

export interface Cad2DDimension extends Cad2DBaseEntity {
  kind: 'dimension';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  offset: number;
  dimKind: 'linear' | 'aligned' | 'radius';
  labelOverride?: string;
}

export interface Cad2DBlockRef extends Cad2DBaseEntity {
  kind: 'block_ref';
  blockId: string;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number; // radians
}

export type Cad2DEntity =
  | Cad2DLine
  | Cad2DXLine
  | Cad2DPolyline
  | Cad2DSpline
  | Cad2DRect
  | Cad2DCircle
  | Cad2DEllipse
  | Cad2DArc
  | Cad2DPolygon
  | Cad2DHatch
  | Cad2DText
  | Cad2DDimension
  | Cad2DBlockRef;

export interface Cad2DBlock {
  id: string;
  name: string;
  basePoint: Point2D;
  entities: Cad2DEntity[];
}

export type PaperSizeId = 'A4' | 'A3' | 'A1' | 'ARCH_D';

export interface DrawingSheetConfig {
  enabled: boolean;
  paperSize: PaperSizeId;
  orientation: 'landscape' | 'portrait';
  scaleDenominator: number; // e.g., 50 for 1:50, 100 for 1:100
  title: string;
  projectNo: string;
  sheetNo: string;
  drawnBy: string;
  checkedBy: string;
  date: string;
  show3dUnderlay: boolean;
}
