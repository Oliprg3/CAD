import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  BoxSelect,
  Circle,
  Columns3,
  Copy,
  Eraser,
  Globe,
  Grid2x2Plus,
  Hand,
  Maximize2,
  MousePointer,
  Move,
  PenTool,
  Plus,
  RotateCw,
  Spline,
  Square,
  SquareDot,
  SquareStack,
  Trash2,
  Waves,
  Wind,
} from 'lucide-react';
import {
  DraftTool,
  EditSubMode,
  ObjectKind,
  SculptBrush,
  TransformSpace,
  TransformTool,
  WorkspaceMode,
} from '../types/cad';

interface LeftToolRailProps {
  workspaceMode: WorkspaceMode;
  transformTool: TransformTool;
  transformSpace: TransformSpace;
  editSubMode: EditSubMode;
  sculptBrush: SculptBrush;
  draftTool: DraftTool;
  hasSelection: boolean;
  hasSelectedFace: boolean;
  onSelectTransformTool: (tool: TransformTool) => void;
  onToggleTransformSpace: () => void;
  onSelectEditSubMode: (sub: EditSubMode) => void;
  onSelectSculptBrush: (brush: SculptBrush) => void;
  onSelectDraftTool: (tool: DraftTool) => void;
  onAddObject: (kind: ObjectKind) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onGroundSelected: () => void;
  onSubdivideSelected: () => void;
  onSmoothSelected: () => void;
  onExtrudeFace: () => void;
  onInsetFace: () => void;
  onDeleteFace: () => void;
}

const PRIMITIVE_ITEMS: Array<{ kind: ObjectKind; label: string }> = [
  { kind: 'box', label: 'Cube' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'sphere', label: 'Sphere' },
  { kind: 'cone', label: 'Cone' },
  { kind: 'torus', label: 'Torus' },
  { kind: 'plane', label: 'Slab Plane' },
];

const ARCH_ITEMS: Array<{ kind: ObjectKind; label: string }> = [
  { kind: 'wall', label: 'Arch Wall' },
  { kind: 'door_wall', label: 'Doorway Wall' },
  { kind: 'window_wall', label: 'Curtain Wall' },
  { kind: 'column', label: 'Column' },
  { kind: 'archway', label: 'Archway' },
  { kind: 'staircase', label: 'Staircase' },
  { kind: 'spiral_stair', label: 'Spiral Stair' },
  { kind: 'pavilion_roof', label: 'Flat Canopy' },
  { kind: 'gable_roof', label: 'Gable Roof' },
  { kind: 'truss', label: 'Space Truss' },
  { kind: 'gear', label: 'Spur Gear' },
];

const INTERIOR_ITEMS: Array<{ kind: ObjectKind; label: string }> = [
  { kind: 'sofa', label: 'Lounge Sofa' },
  { kind: 'dining_table', label: 'Dining / Conf' },
  { kind: 'kitchen_island', label: 'Kitchen Island' },
  { kind: 'bed', label: 'Platform Bed' },
  { kind: 'bookshelf', label: 'Bookshelf' },
  { kind: 'pendant_light', label: 'Pendant Light' },
  { kind: 'floor_lamp', label: 'Floor Lamp' },
  { kind: 'rug', label: 'Woven Rug' },
  { kind: 'indoor_plant', label: 'Indoor Tree' },
];

const CONSTRUCTION_ITEMS: Array<{ kind: ObjectKind; label: string }> = [
  { kind: 'total_station', label: 'Total Station' },
  { kind: 'laser_level', label: 'Rotary Laser' },
  { kind: 'tower_crane', label: 'Tower Crane' },
  { kind: 'scaffolding', label: 'Scaffold Bay' },
  { kind: 'rebar_footing', label: 'Rebar Footing' },
  { kind: 'steel_ibeam', label: 'Steel I-Beam' },
  { kind: 'mep_duct', label: 'MEP HVAC Duct' },
  { kind: 'railing', label: 'Guardrail' },
  { kind: 'studio_light', label: 'Site Floodlight' },
];

const SITE_ITEMS: Array<{ kind: ObjectKind; label: string }> = [
  { kind: 'road_segment', label: 'Asphalt Road' },
  { kind: 'road_intersection', label: 'Crosswalk Junction' },
  { kind: 'tree', label: 'Landscape Tree' },
  { kind: 'person', label: 'Scale Person' },
  { kind: 'car', label: 'Urban Sedan EV' },
  { kind: 'street_lamp', label: 'Street Lamp' },
  { kind: 'park_bench', label: 'Plaza Bench' },
];

export const LeftToolRail: React.FC<LeftToolRailProps> = ({
  workspaceMode,
  transformTool,
  transformSpace,
  editSubMode,
  sculptBrush,
  draftTool,
  hasSelection,
  hasSelectedFace,
  onSelectTransformTool,
  onToggleTransformSpace,
  onSelectEditSubMode,
  onSelectSculptBrush,
  onSelectDraftTool,
  onAddObject,
  onDuplicateSelected,
  onDeleteSelected,
  onGroundSelected,
  onSubdivideSelected,
  onSmoothSelected,
  onExtrudeFace,
  onInsetFace,
  onDeleteFace,
}) => {
  const [addOpen, setAddOpen] = useState(false);
  const addWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!addOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        addWrapperRef.current &&
        !addWrapperRef.current.contains(e.target as Node)
      ) {
        setAddOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [addOpen]);

  return (
    <aside className="hidden md:flex flex-col items-center py-1.5 px-1 gap-1 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded-md shadow-lg z-20 relative">
      {/* Add Mesh / Arch Element */}
      <div ref={addWrapperRef} className="relative">
        <button
          type="button"
          onClick={() => setAddOpen((v) => !v)}
          title="Add Architecture, Construction, Interior or 3D Mesh"
          className={`w-9 h-9 rounded flex items-center justify-center transition-colors ${
            addOpen
              ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)]'
              : 'bg-[var(--cad-surface-alt)] text-[var(--cad-accent)] hover:bg-[var(--cad-hover)]'
          }`}
        >
          <Plus className="w-4 h-4" />
        </button>

        {addOpen && (
          <div className="absolute left-11 top-0 w-72 rounded-md bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl p-2.5 z-50 max-h-[75vh] overflow-y-auto">
            <p className="text-[11px] font-medium text-[var(--cad-text-muted)] px-1.5 pb-1">
              Architecture &amp; Engineering
            </p>
            <div className="grid grid-cols-2 gap-1 mb-2.5">
              {ARCH_ITEMS.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    onAddObject(item.kind);
                    setAddOpen(false);
                  }}
                  className="text-left px-2 py-1 rounded text-[12px] text-[var(--cad-text)] hover:bg-[var(--cad-hover)] transition-colors truncate"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="border-t border-[var(--cad-border)] pt-2 mb-2.5">
              <p className="text-[11px] font-medium text-[var(--cad-accent)] px-1.5 pb-1">
                Construction &amp; Survey Instruments
              </p>
              <div className="grid grid-cols-2 gap-1">
                {CONSTRUCTION_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      onAddObject(item.kind);
                      setAddOpen(false);
                    }}
                    className="text-left px-2 py-1 rounded text-[12px] text-[var(--cad-text)] hover:bg-[var(--cad-hover)] transition-colors truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-[var(--cad-border)] pt-2 mb-2.5">
              <p className="text-[11px] font-medium text-[var(--cad-text-muted)] px-1.5 pb-1">
                Site, Roads, People &amp; Landscape
              </p>
              <div className="grid grid-cols-2 gap-1">
                {SITE_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      onAddObject(item.kind);
                      setAddOpen(false);
                    }}
                    className="text-left px-2 py-1 rounded text-[12px] text-[var(--cad-text)] hover:bg-[var(--cad-hover)] transition-colors truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-[var(--cad-border)] pt-2 mb-2.5">
              <p className="text-[11px] font-medium text-[var(--cad-text-muted)] px-1.5 pb-1">
                Interior Design &amp; Lighting
              </p>
              <div className="grid grid-cols-2 gap-1">
                {INTERIOR_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      onAddObject(item.kind);
                      setAddOpen(false);
                    }}
                    className="text-left px-2 py-1 rounded text-[12px] text-[var(--cad-text)] hover:bg-[var(--cad-hover)] transition-colors truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-[var(--cad-border)] pt-2">
              <p className="text-[11px] font-medium text-[var(--cad-text-muted)] px-1.5 pb-1">
                3D Primitives
              </p>
              <div className="grid grid-cols-2 gap-1">
                {PRIMITIVE_ITEMS.map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => {
                      onAddObject(item.kind);
                      setAddOpen(false);
                    }}
                    className="text-left px-2 py-1 rounded text-[12px] text-[var(--cad-text)] hover:bg-[var(--cad-hover)] transition-colors truncate"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="w-5 h-px bg-[var(--cad-border)] my-0.5" />

      {workspaceMode === 'object' && (
        <>
          <ToolBtn
            active={transformTool === 'select'}
            label="Select (Q)"
            onClick={() => onSelectTransformTool('select')}
            icon={<MousePointer className="w-4 h-4" />}
          />
          <ToolBtn
            active={transformTool === 'translate'}
            label="Move (G)"
            onClick={() => onSelectTransformTool('translate')}
            icon={<Move className="w-4 h-4" />}
          />
          <ToolBtn
            active={transformTool === 'rotate'}
            label="Rotate (R)"
            onClick={() => onSelectTransformTool('rotate')}
            icon={<RotateCw className="w-4 h-4" />}
          />
          <ToolBtn
            active={transformTool === 'scale'}
            label="Scale (S)"
            onClick={() => onSelectTransformTool('scale')}
            icon={<Maximize2 className="w-4 h-4" />}
          />
          <ToolBtn
            active={transformSpace === 'local'}
            label={`Transform Space: ${transformSpace.toUpperCase()} (Toggle)`}
            onClick={onToggleTransformSpace}
            icon={<Globe className="w-4 h-4" />}
          />
        </>
      )}

      {workspaceMode === 'edit' && (
        <>
          <ToolBtn
            active={editSubMode === 'vertex'}
            label="Vertex Select Mode (1)"
            onClick={() => onSelectEditSubMode('vertex')}
            icon={<SquareDot className="w-4 h-4" />}
          />
          <ToolBtn
            active={editSubMode === 'face'}
            label="Face Select Mode (3)"
            onClick={() => onSelectEditSubMode('face')}
            icon={<BoxSelect className="w-4 h-4" />}
          />
          <div className="w-5 h-px bg-[var(--cad-border)] my-0.5" />
          {editSubMode === 'face' && (
            <>
              <ToolBtn
                active={false}
                disabled={!hasSelectedFace}
                label="Extrude Selected Face (E)"
                onClick={onExtrudeFace}
                icon={<SquareStack className="w-4 h-4" />}
              />
              <ToolBtn
                active={false}
                disabled={!hasSelectedFace}
                label="Inset Selected Face (I)"
                onClick={onInsetFace}
                icon={<Square className="w-4 h-4" />}
              />
              <ToolBtn
                active={false}
                disabled={!hasSelectedFace}
                label="Delete Selected Face (X)"
                onClick={onDeleteFace}
                icon={<Trash2 className="w-4 h-4" />}
              />
            </>
          )}
          <ToolBtn
            active={false}
            label="Subdivide Mesh (1→4)"
            onClick={onSubdivideSelected}
            icon={<Grid2x2Plus className="w-4 h-4" />}
          />
          <ToolBtn
            active={false}
            label="Laplacian Smooth Mesh"
            onClick={onSmoothSelected}
            icon={<Wind className="w-4 h-4" />}
          />
        </>
      )}

      {workspaceMode === 'sculpt' && (
        <>
          <ToolBtn
            active={sculptBrush === 'draw'}
            label="Draw / Inflate Brush"
            onClick={() => onSelectSculptBrush('draw')}
            icon={<Waves className="w-4 h-4" />}
          />
          <ToolBtn
            active={sculptBrush === 'carve'}
            label="Carve / Crease Brush"
            onClick={() => onSelectSculptBrush('carve')}
            icon={<Eraser className="w-4 h-4" />}
          />
          <ToolBtn
            active={sculptBrush === 'smooth'}
            label="Smooth Relax Brush"
            onClick={() => onSelectSculptBrush('smooth')}
            icon={<Wind className="w-4 h-4" />}
          />
          <ToolBtn
            active={sculptBrush === 'grab'}
            label="Grab / Pull Brush"
            onClick={() => onSelectSculptBrush('grab')}
            icon={<Hand className="w-4 h-4" />}
          />
          <div className="w-5 h-px bg-[var(--cad-border)] my-0.5" />
          <ToolBtn
            active={false}
            label="Subdivide for Higher Sculpt Detail"
            onClick={onSubdivideSelected}
            icon={<Grid2x2Plus className="w-4 h-4" />}
          />
        </>
      )}

      {workspaceMode === 'draft' && (
        <>
          <ToolBtn
            active={draftTool === 'wall'}
            label="Draft Arch Wall"
            onClick={() => onSelectDraftTool('wall')}
            icon={<Columns3 className="w-4 h-4" />}
          />
          <ToolBtn
            active={draftTool === 'window_wall'}
            label="Draft Curtain Glazing Wall"
            onClick={() => onSelectDraftTool('window_wall')}
            icon={<BoxSelect className="w-4 h-4" />}
          />
          <ToolBtn
            active={draftTool === 'polyline'}
            label="Draft Extruded Polygon"
            onClick={() => onSelectDraftTool('polyline')}
            icon={<PenTool className="w-4 h-4" />}
          />
          <ToolBtn
            active={draftTool === 'rect'}
            label="Draft Rectangle Slab"
            onClick={() => onSelectDraftTool('rect')}
            icon={<Square className="w-4 h-4" />}
          />
          <ToolBtn
            active={draftTool === 'circle'}
            label="Draft Circular Pad"
            onClick={() => onSelectDraftTool('circle')}
            icon={<Circle className="w-4 h-4" />}
          />
          <ToolBtn
            active={draftTool === 'arc'}
            label="Draft 3-Point Curved Wall"
            onClick={() => onSelectDraftTool('arc')}
            icon={<Spline className="w-4 h-4" />}
          />
        </>
      )}

      {hasSelection && workspaceMode === 'object' && (
        <>
          <div className="w-5 h-px bg-[var(--cad-border)] my-0.5" />
          <ToolBtn
            active={false}
            label="Snap Base to Floor (Y=0)"
            onClick={onGroundSelected}
            icon={<ArrowDownToLine className="w-4 h-4" />}
          />
          <ToolBtn
            active={false}
            label="Duplicate (Shift+D)"
            onClick={onDuplicateSelected}
            icon={<Copy className="w-4 h-4" />}
          />
          <ToolBtn
            active={false}
            label="Delete (Del)"
            onClick={onDeleteSelected}
            icon={<Trash2 className="w-4 h-4 text-[#D66D6D]" />}
          />
        </>
      )}
    </aside>
  );
};

function ToolBtn({
  active,
  disabled,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={label}
      onClick={onClick}
      className={`w-9 h-9 rounded flex items-center justify-center transition-colors ${
        disabled
          ? 'text-[var(--cad-text-dim)] opacity-40 cursor-not-allowed'
          : active
            ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)]'
            : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
      }`}
    >
      {icon}
    </button>
  );
}
