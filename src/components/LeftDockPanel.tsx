import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import {
  CadLayer,
  CadSettings,
  DraftTool,
  EditSubMode,
  ObjectKind,
  SceneObjectData,
  SculptBrush,
  TransformTool,
  WorkspaceMode,
} from '../types/cad';

export type LeftDockTab = 'assets' | 'outliner' | 'tool';

interface LeftDockPanelProps {
  open: boolean;
  width: number;
  activeTab: LeftDockTab;
  objects: SceneObjectData[];
  layers: CadLayer[];
  selectedId: string | null;
  workspaceMode: WorkspaceMode;
  transformTool: TransformTool;
  editSubMode: EditSubMode;
  sculptBrush: SculptBrush;
  sculptRadius: number;
  sculptStrength: number;
  draftTool: DraftTool;
  cadSettings: CadSettings;
  onChangeWidth: (w: number) => void;
  onChangeTab: (t: LeftDockTab) => void;
  onClose: () => void;
  onAddObject: (kind: ObjectKind) => void;
  onSelectObject: (id: string) => void;
  onFocusObject: (id: string) => void;
  onUpdateObject: (
    id: string,
    updater: (obj: SceneObjectData) => SceneObjectData,
  ) => void;
  onDeleteObject: (id: string) => void;
  onContextMenuObject: (x: number, y: number, id: string) => void;
  onSelectTransformTool: (t: TransformTool) => void;
  onUpdateCadSettings: (patch: Partial<CadSettings>) => void;
  onSelectEditSubMode: (sub: EditSubMode) => void;
  onSubdivideSelected: () => void;
  onSmoothSelected: () => void;
  onUpdateSculpt: (patch: {
    brush?: SculptBrush;
    radius?: number;
    strength?: number;
  }) => void;
  onSelectDraftTool: (tool: DraftTool) => void;
}

const ASSET_CATALOG: Array<{
  kind: ObjectKind;
  label: string;
  category:
    | 'Architecture'
    | 'Site & Urban'
    | 'Construction'
    | 'Interior'
    | 'Engineering'
    | 'Primitives';
}> = [
  { kind: 'wall', label: 'Arch Wall', category: 'Architecture' },
  { kind: 'door_wall', label: 'Doorway Wall', category: 'Architecture' },
  { kind: 'window_wall', label: 'Curtain Wall', category: 'Architecture' },
  { kind: 'column', label: 'Column', category: 'Architecture' },
  { kind: 'archway', label: 'Archway', category: 'Architecture' },
  { kind: 'staircase', label: 'Staircase', category: 'Architecture' },
  { kind: 'spiral_stair', label: 'Spiral Stair', category: 'Architecture' },
  { kind: 'pavilion_roof', label: 'Flat Canopy', category: 'Architecture' },
  { kind: 'gable_roof', label: 'Gable Roof', category: 'Architecture' },
  { kind: 'road_segment', label: 'Asphalt Road', category: 'Site & Urban' },
  { kind: 'road_intersection', label: 'Crosswalk Junction', category: 'Site & Urban' },
  { kind: 'tree', label: 'Landscape Tree', category: 'Site & Urban' },
  { kind: 'person', label: 'Scale Person', category: 'Site & Urban' },
  { kind: 'car', label: 'Urban Sedan EV', category: 'Site & Urban' },
  { kind: 'street_lamp', label: 'Street Lamp', category: 'Site & Urban' },
  { kind: 'park_bench', label: 'Plaza Bench', category: 'Site & Urban' },
  { kind: 'total_station', label: 'Total Station', category: 'Construction' },
  { kind: 'laser_level', label: 'Rotary Laser Level', category: 'Construction' },
  { kind: 'tower_crane', label: 'Tower Crane', category: 'Construction' },
  { kind: 'scaffolding', label: 'Scaffold Bay', category: 'Construction' },
  { kind: 'rebar_footing', label: 'Rebar Pad Footing', category: 'Construction' },
  { kind: 'steel_ibeam', label: 'Steel I-Beam', category: 'Construction' },
  { kind: 'mep_duct', label: 'MEP HVAC Duct', category: 'Construction' },
  { kind: 'railing', label: 'Safety Guardrail', category: 'Construction' },
  { kind: 'studio_light', label: 'Site Floodlight', category: 'Construction' },
  { kind: 'truss', label: 'Space Truss', category: 'Engineering' },
  { kind: 'gear', label: 'Spur Gear', category: 'Engineering' },
  { kind: 'sofa', label: 'Lounge Sofa', category: 'Interior' },
  { kind: 'dining_table', label: 'Dining Set', category: 'Interior' },
  { kind: 'kitchen_island', label: 'Kitchen Island', category: 'Interior' },
  { kind: 'bed', label: 'Platform Bed', category: 'Interior' },
  { kind: 'bookshelf', label: 'Bookshelf', category: 'Interior' },
  { kind: 'pendant_light', label: 'Pendant Light', category: 'Interior' },
  { kind: 'floor_lamp', label: 'Floor Lamp', category: 'Interior' },
  { kind: 'rug', label: 'Woven Rug', category: 'Interior' },
  { kind: 'indoor_plant', label: 'Indoor Tree', category: 'Interior' },
  { kind: 'box', label: 'Cube', category: 'Primitives' },
  { kind: 'cylinder', label: 'Cylinder', category: 'Primitives' },
  { kind: 'sphere', label: 'Sphere', category: 'Primitives' },
  { kind: 'cone', label: 'Cone', category: 'Primitives' },
  { kind: 'torus', label: 'Torus', category: 'Primitives' },
  { kind: 'plane', label: 'Slab Plane', category: 'Primitives' },
];

export const LeftDockPanel: React.FC<LeftDockPanelProps> = ({
  open,
  width,
  activeTab,
  objects,
  layers,
  selectedId,
  workspaceMode,
  transformTool,
  editSubMode,
  sculptBrush,
  sculptRadius,
  sculptStrength,
  draftTool,
  cadSettings,
  onChangeWidth,
  onChangeTab,
  onClose,
  onAddObject,
  onSelectObject,
  onFocusObject,
  onUpdateObject,
  onDeleteObject,
  onContextMenuObject,
  onSelectTransformTool,
  onUpdateCadSettings,
  onSelectEditSubMode,
  onSubdivideSelected,
  onSmoothSelected,
  onUpdateSculpt,
  onSelectDraftTool,
}) => {
  const [assetQuery, setAssetQuery] = useState('');
  const [assetCat, setAssetCat] = useState<string>('All');
  const [outlinerQuery, setOutlinerQuery] = useState('');
  const resizingRef = useRef(false);
  const cleanupResizeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupResizeRef.current?.();
    };
  }, []);

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    return ASSET_CATALOG.filter((item) => {
      if (assetCat !== 'All' && item.category !== assetCat) return false;
      if (q && !item.label.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assetQuery, assetCat]);

  const filteredObjects = useMemo(() => {
    const q = outlinerQuery.trim().toLowerCase();
    if (!q) return objects;
    return objects.filter((o) => o.name.toLowerCase().includes(q));
  }, [objects, outlinerQuery]);

  if (!open) return null;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    cleanupResizeRef.current?.();
    resizingRef.current = true;
    const startX = e.clientX;
    const startW = width;
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      const next = Math.max(220, Math.min(380, startW + (ev.clientX - startX)));
      onChangeWidth(next);
    };
    const cleanup = () => {
      resizingRef.current = false;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', cleanup);
      cleanupResizeRef.current = null;
    };
    cleanupResizeRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', cleanup);
  };

  return (
    <aside
      style={{ width }}
      className="hidden md:flex relative h-full bg-[var(--cad-panel)] border-r border-[var(--cad-border)] flex-col shrink-0 select-none z-20"
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--cad-border)] gap-1">
        <div className="grid grid-cols-3 gap-px flex-1 bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
          {(
            [
              { id: 'assets', label: 'Assets' },
              { id: 'outliner', label: 'Scene' },
              { id: 'tool', label: 'Tool' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`py-1 px-1.5 rounded-[2px] text-[11px] font-medium transition-colors ${
                activeTab === t.id
                  ? 'bg-[var(--cad-surface-alt)] text-[var(--cad-accent)] font-semibold'
                  : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Collapse Left Browser"
          className="w-6 h-6 flex items-center justify-center rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {activeTab === 'assets' && (
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--cad-text-dim)] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={assetQuery}
                onChange={(e) => setAssetQuery(e.target.value)}
                placeholder="Search library..."
                className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded pl-7 pr-2 py-1 text-xs text-[var(--cad-text)] placeholder:text-[var(--cad-text-dim)] focus:outline-none focus:border-[var(--cad-accent)]"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {[
                'All',
                'Architecture',
                'Site & Urban',
                'Construction',
                'Interior',
                'Engineering',
                'Primitives',
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAssetCat(cat)}
                  className={`px-2 py-0.5 rounded-[2px] text-[10px] font-medium border ${
                    assetCat === cat
                      ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                      : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border-[var(--cad-border)] hover:text-[var(--cad-text)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {filteredAssets.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => onAddObject(item.kind)}
                  className="p-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] hover:border-[var(--cad-accent)] text-left transition-colors group"
                >
                  <div className="flex items-center justify-between">
                    <Box className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                    <Plus className="w-3 h-3 text-[var(--cad-text-dim)] group-hover:text-[var(--cad-accent)]" />
                  </div>
                  <div className="mt-1.5 text-[11px] font-medium text-[var(--cad-text)] truncate">
                    {item.label}
                  </div>
                  <div className="text-[9px] text-[var(--cad-text-dim)]">
                    {item.category}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {activeTab === 'outliner' && (
          <>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--cad-text-dim)] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={outlinerQuery}
                onChange={(e) => setOutlinerQuery(e.target.value)}
                placeholder="Filter scene hierarchy..."
                className="w-full bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded pl-7 pr-2 py-1 text-xs text-[var(--cad-text)] placeholder:text-[var(--cad-text-dim)] focus:outline-none focus:border-[var(--cad-accent)]"
              />
            </div>

            <div className="space-y-2">
              {layers.map((layer) => {
                const layerObjs = filteredObjects.filter(
                  (o) => o.layer === layer.id,
                );
                if (layerObjs.length === 0) return null;
                return (
                  <div key={layer.id} className="space-y-0.5">
                    <div className="flex items-center gap-1.5 px-1 py-0.5 text-[10px] font-mono-tabular uppercase text-[var(--cad-text-muted)]">
                      <span
                        className="w-2 h-2 rounded-[1px]"
                        style={{ backgroundColor: layer.color }}
                      />
                      <span>{layer.name}</span>
                      <span className="text-[var(--cad-text-dim)]">
                        ({layerObjs.length})
                      </span>
                    </div>
                    {layerObjs.map((obj) => {
                      const selected = obj.id === selectedId;
                      return (
                        <div
                          key={obj.id}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onSelectObject(obj.id);
                            onContextMenuObject(e.clientX, e.clientY, obj.id);
                          }}
                          className={`group flex items-center justify-between px-2 py-1 rounded text-xs cursor-pointer ${
                            selected
                              ? 'bg-[var(--cad-accent)]/15 border border-[var(--cad-accent)]/60 text-[var(--cad-text)]'
                              : 'border border-transparent hover:bg-[var(--cad-hover)] text-[var(--cad-text-muted)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectObject(obj.id)}
                            onDoubleClick={() => onFocusObject(obj.id)}
                            className="flex-1 min-w-0 text-left truncate"
                          >
                            {obj.name}
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onFocusObject(obj.id)}
                              title="Focus Camera"
                              className="p-0.5 rounded hover:text-[var(--cad-accent)] opacity-0 group-hover:opacity-100"
                            >
                              <Crosshair className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateObject(obj.id, (o) => ({
                                  ...o,
                                  visible: !o.visible,
                                }))
                              }
                              title="Toggle Visibility"
                              className="p-0.5 rounded hover:text-[var(--cad-text)]"
                            >
                              {obj.visible ? (
                                <Eye className="w-3 h-3" />
                              ) : (
                                <EyeOff className="w-3 h-3 text-[var(--cad-text-dim)]" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateObject(obj.id, (o) => ({
                                  ...o,
                                  locked: !o.locked,
                                }))
                              }
                              title="Toggle Lock"
                              className="p-0.5 rounded hover:text-[var(--cad-accent)]"
                            >
                              {obj.locked ? (
                                <Lock className="w-3 h-3 text-[var(--cad-accent)]" />
                              ) : (
                                <Unlock className="w-3 h-3 opacity-60" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteObject(obj.id)}
                              title="Delete"
                              className="p-0.5 rounded hover:text-[#D66D6D] opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'tool' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--cad-text)]">
              <Wrench className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
              <span className="capitalize">{workspaceMode} Tool Settings</span>
            </div>

            {workspaceMode === 'object' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['select', 'Select'],
                      ['translate', 'Move'],
                      ['rotate', 'Rotate'],
                      ['scale', 'Scale'],
                    ] as Array<[TransformTool, string]>
                  ).map(([t, label]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onSelectTransformTool(t)}
                      className={`py-1.5 rounded border text-[11px] font-medium ${
                        transformTool === t
                          ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                          : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border-[var(--cad-border)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1 pt-2 border-t border-[var(--cad-border)]">
                  <span className="text-[11px] text-[var(--cad-text-muted)] block">
                    Transform Orientation
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {(['world', 'local'] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() =>
                          onUpdateCadSettings({ transformSpace: sp })
                        }
                        className={`py-1 rounded border text-[11px] uppercase ${
                          cadSettings.transformSpace === sp
                            ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                            : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border-[var(--cad-border)]'
                        }`}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between pt-2 border-t border-[var(--cad-border)]">
                  <span className="text-[var(--cad-text-muted)]">
                    Snap Increment ({cadSettings.gridSnap}m)
                  </span>
                  <input
                    type="checkbox"
                    checked={cadSettings.snapEnabled}
                    onChange={(e) =>
                      onUpdateCadSettings({ snapEnabled: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <label className="flex items-center justify-between">
                  <span className="text-[var(--cad-text-muted)]">
                    Angle Snap ({cadSettings.angleSnapDeg}°)
                  </span>
                  <select
                    value={cadSettings.angleSnapDeg}
                    onChange={(e) =>
                      onUpdateCadSettings({
                        angleSnapDeg: parseFloat(e.target.value),
                      })
                    }
                    className="bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-1.5 py-0.5 text-[11px] text-[var(--cad-text)]"
                  >
                    <option value={5}>5°</option>
                    <option value={15}>15°</option>
                    <option value={30}>30°</option>
                    <option value={45}>45°</option>
                    <option value={90}>90°</option>
                  </select>
                </label>
              </div>
            )}

            {workspaceMode === 'edit' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1">
                  {(['vertex', 'face'] as const).map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => onSelectEditSubMode(sub)}
                      className={`py-1.5 rounded border text-[11px] capitalize ${
                        editSubMode === sub
                          ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                          : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border-[var(--cad-border)]'
                      }`}
                    >
                      {sub} Select
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[var(--cad-border)]">
                  <button
                    type="button"
                    onClick={onSubdivideSelected}
                    className="py-1.5 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] hover:border-[var(--cad-accent)] text-[11px]"
                  >
                    Subdivide 1→4
                  </button>
                  <button
                    type="button"
                    onClick={onSmoothSelected}
                    className="py-1.5 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] hover:border-[var(--cad-accent)] text-[11px]"
                  >
                    Smooth Mesh
                  </button>
                </div>
              </div>
            )}

            {workspaceMode === 'sculpt' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-1">
                  {(['draw', 'carve', 'smooth', 'grab'] as SculptBrush[]).map(
                    (b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => onUpdateSculpt({ brush: b })}
                        className={`py-1.5 rounded border text-[11px] capitalize ${
                          sculptBrush === b
                            ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                            : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border-[var(--cad-border)]'
                        }`}
                      >
                        {b}
                      </button>
                    ),
                  )}
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--cad-text-muted)]">Radius</span>
                    <span className="font-mono-tabular">
                      {sculptRadius.toFixed(2)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={2.2}
                    step={0.05}
                    value={sculptRadius}
                    onChange={(e) =>
                      onUpdateSculpt({ radius: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#E87D24]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--cad-text-muted)]">
                      Strength
                    </span>
                    <span className="font-mono-tabular">
                      {sculptStrength.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1.5}
                    step={0.05}
                    value={sculptStrength}
                    onChange={(e) =>
                      onUpdateSculpt({ strength: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#E87D24]"
                  />
                </label>
              </div>
            )}

            {workspaceMode === 'draft' && (
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    ['wall', 'Arch Wall'],
                    ['window_wall', 'Curtain Wall'],
                    ['rect', 'Rect Slab'],
                    ['circle', 'Cylinder'],
                    ['polyline', 'Polyline'],
                    ['arc', 'Curved Wall'],
                  ] as Array<[DraftTool, string]>
                ).map(([dt, label]) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => onSelectDraftTool(dt)}
                    className={`py-1.5 rounded border text-[11px] ${
                      draftTool === dt
                        ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                        : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border-[var(--cad-border)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {workspaceMode === 'measure' && (
              <p className="text-[11px] text-[var(--cad-text-muted)] leading-relaxed">
                Click any two surfaces, vertices, or grid points in the
                viewport to drop persistent CAD dimension, elevation &amp; slope
                grade callouts.
              </p>
            )}

            {workspaceMode === 'cad2d' && (
              <p className="text-[11px] text-[var(--cad-text-muted)] leading-relaxed">
                Use the 2D CAD Drafting &amp; Title Sheet toolbar to draw plans,
                run Trim/Offset/Fillet/Array, inspect 3D underlay, extrude
                closed walls to 3D, or export DXF/SVG.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right Edge Resize Handle */}
      <div
        onMouseDown={startResize}
        title="Drag to resize panel"
        className="absolute top-0 right-0 bottom-0 w-1 cursor-col-resize hover:bg-[var(--cad-accent)]/60 transition-colors"
      />
    </aside>
  );
};
