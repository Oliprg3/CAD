import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  LayoutGrid,
  Magnet,
  Maximize2,
  MousePointer,
  Move,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCw,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import {
  CameraPreset,
  DraftTool,
  EditSubMode,
  ObjectKind,
  SculptBrush,
  ShadingMode,
  TransformTool,
  WorkspaceMode,
} from '../types/cad';

interface BottomDockProps {
  hudHidden: boolean;
  canUndo: boolean;
  canRedo: boolean;
  shadingMode: ShadingMode;
  snapEnabled: boolean;
  orthographic: boolean;
  quadView: boolean;
  sunPlaying: boolean;
  sunTimeLabel: string;
  workspaceMode: WorkspaceMode;
  transformTool: TransformTool;
  editSubMode: EditSubMode;
  sculptBrush: SculptBrush;
  draftTool: DraftTool;
  hasSelectedFace: boolean;
  onToggleHud: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onChangeShading: (mode: ShadingMode) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onToggleSnap: () => void;
  onToggleOrtho: () => void;
  onToggleQuadView: () => void;
  onToggleSunPlay: () => void;
  onSelectTransformTool: (tool: TransformTool) => void;
  onSelectEditSubMode: (sub: EditSubMode) => void;
  onSelectSculptBrush: (brush: SculptBrush) => void;
  onSelectDraftTool: (tool: DraftTool) => void;
  onExtrudeFace: () => void;
  onSubdivideSelected: () => void;
  onAddObject: (kind: ObjectKind) => void;
  onOpenInspector: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  hudHidden,
  canUndo,
  canRedo,
  shadingMode,
  snapEnabled,
  orthographic,
  quadView,
  sunPlaying,
  sunTimeLabel,
  workspaceMode,
  transformTool,
  editSubMode,
  sculptBrush,
  draftTool,
  hasSelectedFace,
  onToggleHud,
  onUndo,
  onRedo,
  onChangeShading,
  onSelectCameraPreset,
  onToggleSnap,
  onToggleOrtho,
  onToggleQuadView,
  onToggleSunPlay,
  onSelectTransformTool,
  onSelectEditSubMode,
  onSelectSculptBrush,
  onSelectDraftTool,
  onExtrudeFace,
  onSubdivideSelected,
  onAddObject,
  onOpenInspector,
}) => {
  const [mobileAddOpen, setMobileAddOpen] = useState(false);

  if (hudHidden) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30">
        <button
          type="button"
          onClick={onToggleHud}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#262626] border border-[#3E3E3E] text-[12px] font-medium text-[#DCDCDC] hover:text-white shadow-xl"
        >
          <ChevronUp className="w-3.5 h-3.5 text-[#E87D24]" />
          <span>Show HUD (H)</span>
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Mobile Add Object Quick Menu */}
      {mobileAddOpen && (
        <div className="md:hidden fixed bottom-16 left-3 right-3 z-40 rounded-lg bg-[#262626] border border-[#3E3E3E] p-3 shadow-2xl max-h-[55vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[12px] font-semibold text-[#E5E5E5]">
              Add 3D / Architectural Element
            </span>
            <button
              type="button"
              onClick={() => setMobileAddOpen(false)}
              className="text-[12px] text-[#9A9A9A] px-2 py-1"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['wall', 'Arch Wall'],
                ['door_wall', 'Door Wall'],
                ['window_wall', 'Curtain Wall'],
                ['column', 'Column'],
                ['archway', 'Archway'],
                ['staircase', 'Staircase'],
                ['spiral_stair', 'Spiral Stair'],
                ['pavilion_roof', 'Flat Canopy'],
                ['gable_roof', 'Gable Roof'],
                ['truss', 'Space Truss'],
                ['sofa', 'Lounge Sofa'],
                ['dining_table', 'Dining Set'],
                ['kitchen_island', 'Island Bar'],
                ['bed', 'Bed Suite'],
                ['bookshelf', 'Bookshelf'],
                ['pendant_light', 'Pendant'],
                ['floor_lamp', 'Floor Lamp'],
                ['rug', 'Woven Rug'],
                ['indoor_plant', 'Indoor Tree'],
                ['gear', 'Spur Gear'],
                ['box', 'Cube'],
              ] as Array<[ObjectKind, string]>
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  onAddObject(kind);
                  setMobileAddOpen(false);
                }}
                className="min-h-[42px] px-2 py-1.5 rounded bg-[#1C1C1C] border border-[#383838] text-[12px] text-[#E5E5E5] active:bg-[#E87D24] active:text-[#141414]"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Desktop & Tablet Blender Minimalist Bottom Dock */}
      <div className="hidden md:flex fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex-col items-center max-w-[94vw]">
        <button
          type="button"
          onClick={onToggleHud}
          title="Hide HUD / Zen Mode (H)"
          className="px-2.5 py-0.5 rounded-t bg-[#262626] border border-b-0 border-[#3A3A3A] text-[10px] text-[#9A9A9A] hover:text-[#E5E5E5] flex items-center gap-1"
        >
          <ChevronDown className="w-3 h-3" />
          <span>Hide HUD</span>
        </button>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#262626] border border-[#3A3A3A] shadow-2xl overflow-x-auto max-w-full">
          {/* Undo / Redo */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-[#383838] shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              className="w-7 h-7 rounded flex items-center justify-center text-[#C4C4C4] hover:text-white hover:bg-[#353535] disabled:opacity-30"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Y)"
              className="w-7 h-7 rounded flex items-center justify-center text-[#C4C4C4] hover:text-white hover:bg-[#353535] disabled:opacity-30"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Viewport Shading */}
          <div className="flex items-center gap-px bg-[#1B1B1B] p-0.5 rounded border border-[#343434] shrink-0">
            {(
              [
                { id: 'pbr', label: 'Rendered' },
                { id: 'solid', label: 'Solid' },
                { id: 'wireframe', label: 'Wire' },
                { id: 'technical', label: 'Tech' },
              ] as Array<{ id: ShadingMode; label: string }>
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeShading(s.id)}
                className={`px-2 py-0.5 rounded-[2px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                  shadingMode === s.id
                    ? 'bg-[#3A3A3A] text-[#E87D24]'
                    : 'text-[#9A9A9A] hover:text-[#E5E5E5]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="w-px h-4 bg-[#383838] shrink-0" />

          {/* Camera Views & Quad View */}
          <div className="flex items-center gap-0.5 shrink-0">
            {(
              [
                { id: 'persp', label: 'Persp' },
                { id: 'top', label: 'Top' },
                { id: 'front', label: 'Front' },
                { id: 'right', label: 'Right' },
                { id: 'iso', label: 'Iso' },
              ] as Array<{ id: CameraPreset; label: string }>
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCameraPreset(c.id)}
                className="px-2 py-1 rounded text-[11px] text-[#C4C4C4] hover:text-white hover:bg-[#353535] whitespace-nowrap"
              >
                {c.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleOrtho}
              title="Toggle Orthographic / Perspective"
              className={`px-2 py-1 rounded text-[11px] font-mono-tabular whitespace-nowrap ${
                orthographic
                  ? 'bg-[#E87D24] text-[#141414] font-semibold'
                  : 'text-[#9A9A9A] hover:text-white hover:bg-[#353535]'
              }`}
            >
              {orthographic ? 'Ortho' : '3D'}
            </button>
            <button
              type="button"
              onClick={onToggleQuadView}
              title="Quad CAD View (Top / Front / Right / 3D)"
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap ${
                quadView
                  ? 'bg-[#E87D24] text-[#141414] font-semibold'
                  : 'text-[#9A9A9A] hover:text-white hover:bg-[#353535]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Quad</span>
            </button>
          </div>

          <div className="w-px h-4 bg-[#383838] shrink-0" />

          {/* Snap & Solar Sim Playback */}
          <button
            type="button"
            onClick={onToggleSnap}
            title="Toggle Grid & Angle Snap"
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 ${
              snapEnabled
                ? 'bg-[#383838] text-[#E87D24] border border-[#E87D24]/45'
                : 'text-[#9A9A9A] hover:text-white hover:bg-[#353535]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
            <span>Snap</span>
          </button>

          <button
            type="button"
            onClick={onToggleSunPlay}
            title="Play / Pause Solar Time-Lapse Simulation"
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono-tabular whitespace-nowrap shrink-0 ${
              sunPlaying
                ? 'bg-[#E87D24] text-[#141414] font-semibold'
                : 'bg-[#1D1D1D] text-[#CCCCCC] hover:text-white border border-[#383838]'
            }`}
          >
            {sunPlaying ? (
              <Pause className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3 text-[#E87D24]" />
            )}
            <span>{sunTimeLabel}</span>
          </button>
        </div>
      </div>

      {/* Mobile Ergonomic Thumb Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#242424] border-t border-[#383838] px-2 py-1.5 pb-safe flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => setMobileAddOpen((v) => !v)}
          className="min-w-[44px] min-h-[44px] rounded-lg bg-[#E87D24] text-[#141414] flex flex-col items-center justify-center px-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span className="text-[10px] font-semibold leading-tight">Add</span>
        </button>

        {workspaceMode === 'draft' && (
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                ['wall', 'Wall'],
                ['window_wall', 'Glass'],
                ['polyline', 'Poly'],
                ['rect', 'Rect'],
                ['circle', 'Circ'],
                ['arc', 'Arc'],
              ] as Array<[DraftTool, string]>
            ).map(([dt, lbl]) => (
              <button
                key={dt}
                type="button"
                onClick={() => onSelectDraftTool(dt)}
                className={`min-w-[44px] min-h-[44px] px-2 rounded-lg text-[11px] font-medium shrink-0 ${
                  draftTool === dt
                    ? 'bg-[#E87D24] text-[#141414] font-semibold'
                    : 'text-[#CCCCCC] bg-[#1A1A1A] border border-[#343434]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        {workspaceMode === 'edit' && (
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => onSelectEditSubMode('vertex')}
              className={`min-w-[44px] min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium ${
                editSubMode === 'vertex'
                  ? 'bg-[#E87D24] text-[#141414] font-semibold'
                  : 'bg-[#1A1A1A] text-[#CCCCCC] border border-[#343434]'
              }`}
            >
              Vert
            </button>
            <button
              type="button"
              onClick={() => onSelectEditSubMode('face')}
              className={`min-w-[44px] min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium ${
                editSubMode === 'face'
                  ? 'bg-[#E87D24] text-[#141414] font-semibold'
                  : 'bg-[#1A1A1A] text-[#CCCCCC] border border-[#343434]'
              }`}
            >
              Face
            </button>
            <button
              type="button"
              disabled={!hasSelectedFace}
              onClick={onExtrudeFace}
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium bg-[#1A1A1A] border border-[#343434] text-[#E87D24] disabled:opacity-30"
            >
              Extrude
            </button>
            <button
              type="button"
              onClick={onSubdivideSelected}
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium bg-[#1A1A1A] border border-[#343434] text-[#E5E5E5]"
            >
              Subdiv
            </button>
          </div>
        )}

        {workspaceMode === 'sculpt' && (
          <div className="flex items-center gap-1 overflow-x-auto">
            {(['draw', 'carve', 'smooth', 'grab'] as SculptBrush[]).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => onSelectSculptBrush(b)}
                className={`min-w-[44px] min-h-[44px] px-2.5 rounded-lg text-[11px] font-medium capitalize ${
                  sculptBrush === b
                    ? 'bg-[#E87D24] text-[#141414] font-semibold'
                    : 'bg-[#1A1A1A] text-[#CCCCCC] border border-[#343434]'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        )}

        {(workspaceMode === 'object' || workspaceMode === 'measure') && (
          <div className="flex items-center gap-1">
            <MobileToolBtn
              active={transformTool === 'select'}
              icon={<MousePointer className="w-4 h-4" />}
              label="Pick"
              onClick={() => onSelectTransformTool('select')}
            />
            <MobileToolBtn
              active={transformTool === 'translate'}
              icon={<Move className="w-4 h-4" />}
              label="Move"
              onClick={() => onSelectTransformTool('translate')}
            />
            <MobileToolBtn
              active={transformTool === 'rotate'}
              icon={<RotateCw className="w-4 h-4" />}
              label="Rot"
              onClick={() => onSelectTransformTool('rotate')}
            />
            <MobileToolBtn
              active={transformTool === 'scale'}
              icon={<Maximize2 className="w-4 h-4" />}
              label="Scale"
              onClick={() => onSelectTransformTool('scale')}
            />
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            className="min-w-[44px] min-h-[44px] rounded-lg bg-[#1A1A1A] border border-[#343434] text-[#CCCCCC] disabled:opacity-30 flex items-center justify-center"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next: Record<ShadingMode, ShadingMode> = {
                pbr: 'solid',
                solid: 'technical',
                technical: 'wireframe',
                wireframe: 'pbr',
              };
              onChangeShading(next[shadingMode]);
            }}
            aria-label="Cycle Shading"
            className="min-w-[44px] min-h-[44px] rounded-lg bg-[#1A1A1A] border border-[#343434] text-[#E5E5E5] flex flex-col items-center justify-center"
          >
            <Eye className="w-4 h-4" />
            <span className="text-[9px] uppercase">
              {shadingMode.slice(0, 4)}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenInspector}
            aria-label="Open Inspector"
            className="min-w-[44px] min-h-[44px] rounded-lg bg-[#333333] border border-[#444444] text-[#E87D24] flex flex-col items-center justify-center"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="text-[9px]">Props</span>
          </button>
        </div>
      </div>
    </>
  );
};

function MobileToolBtn({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-w-[44px] min-h-[44px] rounded-lg flex flex-col items-center justify-center px-1.5 transition-colors ${
        active
          ? 'bg-[#E87D24] text-[#141414] font-semibold'
          : 'bg-[#1A1A1A] border border-[#343434] text-[#CCCCCC]'
      }`}
    >
      {icon}
      <span className="text-[9px] leading-tight mt-0.5">{label}</span>
    </button>
  );
}
