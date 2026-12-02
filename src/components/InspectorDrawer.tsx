import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  BarChart3,
  Building2,
  ChevronDown,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Grid2x2Plus,
  History as HistoryIcon,
  Layers,
  Lock,
  Minus,
  Mountain,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Sun,
  Terminal,
  Trash2,
  Unlock,
  Wind,
  X,
} from 'lucide-react';
import {
  computeObjectQuantities,
  computeProjectBOQ,
  DEFAULT_BUILDING_LEVELS,
  detectConstructionClashes,
} from '../engine/constructionEngine';
import { MATERIAL_PRESETS } from '../engine/proceduralTextures';
import { computeSolarState } from '../engine/terrainEngine';
import {
  CadLayer,
  CadSettings,
  HistoryEntry,
  MaterialPresetId,
  PerformanceMode,
  SceneObjectData,
  SculptBrush,
  SectionAxis,
  SunSimulationConfig,
  TerrainConfig,
  UnitSystem,
  WorkspaceMode,
} from '../types/cad';

export type InspectorTab =
  | 'properties'
  | 'outliner'
  | 'simulations'
  | 'bim'
  | 'history';

interface InspectorDrawerProps {
  open: boolean;
  width: number;
  activeTab: InspectorTab;
  objects: SceneObjectData[];
  layers: CadLayer[];
  selectedObject: SceneObjectData | null;
  workspaceMode: WorkspaceMode;
  sculptBrush: SculptBrush;
  sculptRadius: number;
  sculptStrength: number;
  cadSettings: CadSettings;
  terrainConfig: TerrainConfig;
  sunConfig: SunSimulationConfig;
  measurementCount: number;
  history: HistoryEntry[];
  historyIndex: number;
  onChangeWidth: (w: number) => void;
  onChangeTab: (t: InspectorTab) => void;
  onClose: () => void;
  onSelectObject: (id: string) => void;
  onFocusObject: (id: string) => void;
  onUpdateObject: (
    id: string,
    updater: (obj: SceneObjectData) => SceneObjectData,
  ) => void;
  onDuplicateObject: (id: string) => void;
  onDeleteObject: (id: string) => void;
  onSubdivideObject: (id: string) => void;
  onSmoothObject: (id: string) => void;
  onToggleLayerProp: (layerId: string, prop: 'visible' | 'locked') => void;
  onAddLayer: (name: string) => void;
  onUpdateSculpt: (patch: {
    brush?: SculptBrush;
    radius?: number;
    strength?: number;
  }) => void;
  onUpdateCadSettings: (patch: Partial<CadSettings>) => void;
  onUpdateTerrainConfig: (patch: Partial<TerrainConfig>) => void;
  onUpdateSunConfig: (patch: Partial<SunSimulationConfig>) => void;
  onDropObjectsToTerrain: () => void;
  onClearMeasurements: () => void;
  onJumpHistory: (index: number) => void;
  onRunCommand: (cmd: string) => string;
  onExportBOQ?: () => void;
  onContextMenuObject?: (x: number, y: number, id: string) => void;
}

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

export function formatSolarTime(hours: number): string {
  const clamped = ((hours % 24) + 24) % 24;
  const hh = Math.floor(clamped);
  const mm = Math.floor((clamped - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export const InspectorDrawer: React.FC<InspectorDrawerProps> = ({
  open,
  width,
  activeTab: tab,
  objects,
  layers,
  selectedObject,
  workspaceMode,
  sculptBrush,
  sculptRadius,
  sculptStrength,
  cadSettings,
  terrainConfig,
  sunConfig,
  measurementCount,
  history,
  historyIndex,
  onChangeWidth,
  onChangeTab: setTab,
  onClose,
  onSelectObject,
  onFocusObject,
  onUpdateObject,
  onDuplicateObject,
  onDeleteObject,
  onSubdivideObject,
  onSmoothObject,
  onToggleLayerProp,
  onAddLayer,
  onUpdateSculpt,
  onUpdateCadSettings,
  onUpdateTerrainConfig,
  onUpdateSunConfig,
  onDropObjectsToTerrain,
  onClearMeasurements,
  onJumpHistory,
  onRunCommand,
  onExportBOQ,
  onContextMenuObject,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [newLayerName, setNewLayerName] = useState('');
  const [cmdInput, setCmdInput] = useState('');
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const cleanupResizeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupResizeRef.current?.();
    };
  }, []);

  const selectedQuantities = useMemo(
    () => (selectedObject ? computeObjectQuantities(selectedObject) : null),
    [selectedObject],
  );

  const projectBOQ = useMemo(
    () => (open && tab === 'bim' ? computeProjectBOQ(objects) : null),
    [open, tab, objects],
  );

  const projectClashes = useMemo(
    () => (open && tab === 'bim' ? detectConstructionClashes(objects) : []),
    [open, tab, objects],
  );

  if (!open) return null;

  const unitFactor =
    cadSettings.units === 'mm' ? 1000 : cadSettings.units === 'cm' ? 100 : 1;
  const unitLabel = cadSettings.units;

  const filteredObjects = objects.filter((o) =>
    o.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const solarComputed = computeSolarState(sunConfig);

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    const result = onRunCommand(cmdInput.trim());
    setCmdFeedback(result);
    setCmdInput('');
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    cleanupResizeRef.current?.();
    const startX = e.clientX;
    const startW = width;
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(270, Math.min(440, startW + (startX - ev.clientX)));
      onChangeWidth(next);
    };
    const cleanup = () => {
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
    <>
      <div
        onClick={onClose}
        className="lg:hidden fixed inset-0 bg-black/50 z-30"
        aria-hidden="true"
      />

      <aside
        style={{ '--insp-w': `${width}px` } as React.CSSProperties}
        className="fixed lg:relative inset-x-0 bottom-0 lg:inset-auto z-40 w-full lg:w-[var(--insp-w)] max-h-[70vh] lg:max-h-none lg:h-full bg-[var(--cad-panel)] border-t lg:border-t-0 lg:border-l border-[var(--cad-border)] rounded-t-xl lg:rounded-none flex flex-col shrink-0 shadow-2xl lg:shadow-none"
      >
        {/* Left Edge Resize Handle on Desktop */}
        <div
          onMouseDown={startResize}
          title="Drag to resize inspector"
          className="hidden lg:block absolute top-0 left-0 bottom-0 w-1 cursor-col-resize hover:bg-[var(--cad-accent)]/60 transition-colors z-10"
        />

        {/* Mobile drag handle */}
        <div className="lg:hidden flex items-center justify-between px-4 pt-2 pb-1">
          <div className="w-8" />
          <div className="w-10 h-1 rounded-sm bg-[var(--cad-border-strong)]" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Inspector"
            className="w-8 h-8 flex items-center justify-center rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        {/* Blender Panel Tab Bar */}
        <div className="flex items-center justify-between px-2.5 py-2 border-b border-[var(--cad-border)]">
          <div className="grid grid-cols-5 gap-px w-full bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
            {(
              [
                { id: 'properties', label: 'Props' },
                { id: 'outliner', label: 'Scene' },
                { id: 'simulations', label: 'Sim' },
                { id: 'bim', label: 'BOQ' },
                { id: 'history', label: 'Hist' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`py-1 px-1 rounded-[2px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                  tab === t.id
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
            title="Collapse Panel"
            className="hidden lg:flex ml-2 w-7 h-7 items-center justify-center rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scrollable Panel Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4 pb-safe text-[var(--cad-text)]">
          {tab === 'history' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold flex items-center gap-1.5">
                  <HistoryIcon className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                  <span>Operation Timeline ({history.length})</span>
                </span>
                <span className="text-[10px] font-mono-tabular text-[var(--cad-text-muted)]">
                  Step {historyIndex + 1}/{history.length}
                </span>
              </div>

              <div className="space-y-1">
                {history
                  .slice()
                  .reverse()
                  .map((entry, revIdx) => {
                    const actualIdx = history.length - 1 - revIdx;
                    const isCurrent = actualIdx === historyIndex;
                    const isFuture = actualIdx > historyIndex;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => onJumpHistory(actualIdx)}
                        className={`w-full text-left px-2.5 py-1.5 rounded border text-xs flex items-center justify-between gap-2 transition-colors ${
                          isCurrent
                            ? 'bg-[var(--cad-accent)]/16 border-[var(--cad-accent)] text-[var(--cad-text)] font-semibold'
                            : isFuture
                              ? 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text-dim)] opacity-60 hover:opacity-100'
                              : 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:border-[var(--cad-border-strong)]'
                        }`}
                      >
                        <span className="truncate">
                          #{actualIdx + 1} · {entry.label}
                        </span>
                        <span className="text-[10px] font-mono-tabular shrink-0">
                          {new Date(entry.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
          {tab === 'outliner' && (
            <div className="space-y-4">
              {/* CAD Layer Manager */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--cad-text)] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#E87D24]" />
                    <span>CAD Layers ({layers.length})</span>
                  </span>
                </div>
                <div className="space-y-1">
                  {layers.map((layer) => (
                    <div
                      key={layer.id}
                      className="flex items-center justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                          style={{ backgroundColor: layer.color }}
                        />
                        <span className="truncate text-[var(--cad-text)] font-mono-tabular text-[11px]">
                          {layer.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleLayerProp(layer.id, 'visible')}
                          className="w-6 h-6 rounded flex items-center justify-center text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
                        >
                          {layer.visible ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3 text-[#5A5A5A]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLayerProp(layer.id, 'locked')}
                          className="w-6 h-6 rounded flex items-center justify-center text-[var(--cad-text-muted)] hover:text-[#E87D24]"
                        >
                          {layer.locked ? (
                            <Lock className="w-3 h-3 text-[#E87D24]" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newLayerName.trim()) {
                      onAddLayer(newLayerName.trim().toUpperCase());
                      setNewLayerName('');
                    }
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={newLayerName}
                    onChange={(e) => setNewLayerName(e.target.value)}
                    placeholder="New layer (e.g. A-FURN)"
                    className="flex-1 min-w-0 bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px] font-mono-tabular text-[var(--cad-text)] placeholder:text-[#666666] focus:outline-none focus:border-[#E87D24]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[11px] text-[var(--cad-text)]"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Scene Outliner */}
              <div className="space-y-2 pt-3 border-t border-[var(--cad-border)]">
                <div className="flex items-center gap-2 bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1">
                  <Search className="w-3.5 h-3.5 text-[#777777]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Filter ${objects.length} objects...`}
                    className="w-full bg-transparent text-xs text-[var(--cad-text)] placeholder:text-[#666666] focus:outline-none"
                  />
                </div>

                {filteredObjects.length === 0 ? (
                  <p className="text-xs text-[#777777] py-4 text-center">
                    No matching objects.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {filteredObjects.map((obj) => {
                      const isSel = selectedObject?.id === obj.id;
                      return (
                        <div
                          key={obj.id}
                          onClick={() => onSelectObject(obj.id)}
                          onContextMenu={(e) => {
                            if (!onContextMenuObject) return;
                            e.preventDefault();
                            onSelectObject(obj.id);
                            onContextMenuObject(e.clientX, e.clientY, obj.id);
                          }}
                          className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded cursor-pointer border transition-colors ${
                            isSel
                              ? 'bg-[var(--cad-accent)]/15 border-[var(--cad-accent)]/60 text-[var(--cad-text)]'
                              : 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:border-[var(--cad-border-strong)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium truncate">
                              {obj.name}
                            </p>
                            <p className="text-[10px] text-[var(--cad-text-muted)] truncate font-mono-tabular">
                              {obj.layer} · {obj.material.preset}
                            </p>
                          </div>
                          <div
                            className="flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              title="Focus Camera"
                              onClick={() => {
                                onSelectObject(obj.id);
                                onFocusObject(obj.id);
                              }}
                              className="w-6 h-6 rounded flex items-center justify-center text-[var(--cad-text-muted)] hover:text-[#E87D24] hover:bg-[var(--cad-surface-alt)]"
                            >
                              <Crosshair className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={obj.visible ? 'Hide' : 'Show'}
                              onClick={() =>
                                onUpdateObject(obj.id, (o) => ({
                                  ...o,
                                  visible: !o.visible,
                                }))
                              }
                              className="w-6 h-6 rounded flex items-center justify-center text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-surface-alt)]"
                            >
                              {obj.visible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-[#5A5A5A]" />
                              )}
                            </button>
                            <button
                              type="button"
                              title={obj.locked ? 'Unlock' : 'Lock'}
                              onClick={() =>
                                onUpdateObject(obj.id, (o) => ({
                                  ...o,
                                  locked: !o.locked,
                                }))
                              }
                              className="w-6 h-6 rounded flex items-center justify-center text-[var(--cad-text-muted)] hover:text-[#E87D24] hover:bg-[var(--cad-surface-alt)]"
                            >
                              {obj.locked ? (
                                <Lock className="w-3.5 h-3.5 text-[#E87D24]" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'properties' && (
            <div className="space-y-4">
              {workspaceMode === 'sculpt' && (
                <div className="p-2.5 rounded bg-[var(--cad-surface)] border border-[#E87D24]/40 space-y-2.5">
                  <span className="text-[11px] font-semibold text-[#E87D24] block">
                    Sculpt Brush Settings
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {(['draw', 'carve', 'smooth', 'grab'] as SculptBrush[]).map(
                      (b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => onUpdateSculpt({ brush: b })}
                          className={`py-1 rounded text-[11px] capitalize ${
                            sculptBrush === b
                              ? 'bg-[#E87D24] text-[#141414] font-semibold'
                              : 'bg-[var(--cad-surface-alt)] text-[var(--cad-text)] border border-[var(--cad-border)]'
                          }`}
                        >
                          {b}
                        </button>
                      ),
                    )}
                  </div>
                  <SliderField
                    label="Brush Radius (m)"
                    value={sculptRadius}
                    min={0.15}
                    max={1.8}
                    step={0.05}
                    onChange={(v) => onUpdateSculpt({ radius: v })}
                  />
                  <SliderField
                    label="Brush Strength"
                    value={sculptStrength}
                    min={0.1}
                    max={1.5}
                    step={0.05}
                    onChange={(v) => onUpdateSculpt({ strength: v })}
                  />
                </div>
              )}

              {selectedObject ? (
                <>
                  {/* Identity & Layer */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={selectedObject.name}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, (o) => ({
                            ...o,
                            name: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-0 bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2.5 py-1 text-xs font-medium text-[var(--cad-text)] focus:outline-none focus:border-[#E87D24]"
                      />
                      <button
                        type="button"
                        title="Duplicate"
                        onClick={() => onDuplicateObject(selectedObject.id)}
                        className="w-7 h-7 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] flex items-center justify-center text-[var(--cad-text)]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => onDeleteObject(selectedObject.id)}
                        className="w-7 h-7 rounded bg-[var(--cad-surface-alt)] hover:bg-[#3F2929] flex items-center justify-center text-[#D66D6D]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[var(--cad-text-muted)]">Layer</span>
                      <select
                        value={selectedObject.layer}
                        onChange={(e) =>
                          onUpdateObject(selectedObject.id, (o) => ({
                            ...o,
                            layer: e.target.value,
                          }))
                        }
                        className="bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px] font-mono-tabular text-[var(--cad-text)] focus:outline-none"
                      >
                        {layers.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Parametric Dimensions */}
                  {selectedObject.params &&
                    Object.keys(selectedObject.params).length > 0 && (
                      <div className="space-y-2 pt-2.5 border-t border-[var(--cad-border)]">
                        <span className="text-[11px] font-semibold text-[var(--cad-text)] block">
                          Parametric Dimensions
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {Object.entries(selectedObject.params).map(
                            ([k, val]) => {
                              const isInt = k === 'steps' || k === 'teeth';
                              const minVal =
                                k === 'steps'
                                  ? selectedObject.kind === 'road_segment'
                                    ? 0
                                    : selectedObject.kind === 'scaffolding'
                                      ? 1
                                      : 3
                                  : k === 'teeth'
                                    ? 6
                                    : 0.05;
                              return (
                                <label
                                  key={k}
                                  className="flex items-center justify-between bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px]"
                                >
                                  <span className="text-[var(--cad-text-muted)] capitalize mr-1">
                                    {k}
                                  </span>
                                  <CadNumberInput
                                    step={isInt ? 1 : 0.1}
                                    min={minVal}
                                    value={Number(val.toFixed(2))}
                                    onCommit={(num) =>
                                      onUpdateObject(selectedObject.id, (o) => ({
                                        ...o,
                                        params: {
                                          ...(o.params || {}),
                                          [k]: Math.max(minVal, num),
                                        },
                                      }))
                                    }
                                    className="w-14 text-right bg-transparent font-mono-tabular text-[var(--cad-text)] focus:outline-none"
                                  />
                                </label>
                              );
                            },
                          )}
                        </div>
                      </div>
                    )}

                  {/* Selected Object Engineering Quantities */}
                  {selectedQuantities && (
                    <div className="space-y-1.5 pt-2.5 border-t border-[var(--cad-border)]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[var(--cad-text)]">
                          Engineering Quantities
                        </span>
                        <span className="text-[10px] font-mono-tabular text-[var(--cad-accent)]">
                          {selectedQuantities.discipline}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[10px] font-mono-tabular">
                        <div className="flex justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                          <span className="text-[var(--cad-text-muted)]">Vol</span>
                          <span>{selectedQuantities.volumeM3.toFixed(2)} m³</span>
                        </div>
                        <div className="flex justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                          <span className="text-[var(--cad-text-muted)]">Area</span>
                          <span>{selectedQuantities.footprintM2.toFixed(2)} m²</span>
                        </div>
                        {selectedQuantities.concreteM3 > 0 && (
                          <div className="flex justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                            <span className="text-[var(--cad-text-muted)]">Conc</span>
                            <span>{selectedQuantities.concreteM3.toFixed(2)} m³</span>
                          </div>
                        )}
                        {selectedQuantities.steelKg > 0 && (
                          <div className="flex justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                            <span className="text-[var(--cad-text-muted)]">Steel</span>
                            <span>{Math.round(selectedQuantities.steelKg)} kg</span>
                          </div>
                        )}
                        {selectedQuantities.glazingM2 > 0 && (
                          <div className="flex justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                            <span className="text-[var(--cad-text-muted)]">Glass</span>
                            <span>{selectedQuantities.glazingM2.toFixed(1)} m²</span>
                          </div>
                        )}
                        <div className="flex justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                          <span className="text-[var(--cad-text-muted)]">Est</span>
                          <span>${Math.round(selectedQuantities.estimatedCostUsd).toLocaleString()}</span>
                        </div>
                      </div>
                      <div className="text-[10px] text-[var(--cad-text-dim)] font-mono-tabular flex justify-between px-0.5">
                        <span>Story: {selectedQuantities.levelName}</span>
                        <span>
                          {selectedQuantities.widthM.toFixed(2)}×
                          {selectedQuantities.heightM.toFixed(2)}×
                          {selectedQuantities.depthM.toFixed(2)}m
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Transform Coordinates */}
                  <div className="space-y-2.5 pt-2.5 border-t border-[var(--cad-border)]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[var(--cad-text)]">
                        Transform ({unitLabel} / deg)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateObject(selectedObject.id, (o) => ({
                            ...o,
                            position: { x: 0, y: 0, z: 0 },
                            rotation: { x: 0, y: 0, z: 0 },
                            scale: { x: 1, y: 1, z: 1 },
                          }))
                        }
                        className="text-[11px] text-[#E87D24] hover:underline"
                      >
                        Reset
                      </button>
                    </div>

                    <TransformRow
                      label="Location"
                      values={[
                        Number(
                          (selectedObject.position.x * unitFactor).toFixed(2),
                        ),
                        Number(
                          (selectedObject.position.y * unitFactor).toFixed(2),
                        ),
                        Number(
                          (selectedObject.position.z * unitFactor).toFixed(2),
                        ),
                      ]}
                      step={cadSettings.gridSnap * unitFactor}
                      onChange={(axis, val) => {
                        const meters = val / unitFactor;
                        onUpdateObject(selectedObject.id, (o) => ({
                          ...o,
                          position: { ...o.position, [axis]: meters },
                        }));
                      }}
                    />

                    <TransformRow
                      label="Rotation (°)"
                      values={[
                        Math.round(selectedObject.rotation.x * RAD_TO_DEG),
                        Math.round(selectedObject.rotation.y * RAD_TO_DEG),
                        Math.round(selectedObject.rotation.z * RAD_TO_DEG),
                      ]}
                      step={cadSettings.angleSnapDeg}
                      onChange={(axis, deg) => {
                        onUpdateObject(selectedObject.id, (o) => ({
                          ...o,
                          rotation: {
                            ...o.rotation,
                            [axis]: deg * DEG_TO_RAD,
                          },
                        }));
                      }}
                    />

                    <TransformRow
                      label="Scale"
                      values={[
                        Number(selectedObject.scale.x.toFixed(2)),
                        Number(selectedObject.scale.y.toFixed(2)),
                        Number(selectedObject.scale.z.toFixed(2)),
                      ]}
                      step={0.1}
                      min={0.05}
                      onChange={(axis, val) => {
                        onUpdateObject(selectedObject.id, (o) => ({
                          ...o,
                          scale: {
                            ...o.scale,
                            [axis]: Math.max(0.05, val),
                          },
                        }));
                      }}
                    />
                  </div>

                  {/* Surface Material */}
                  <div className="space-y-2.5 pt-2.5 border-t border-[var(--cad-border)]">
                    <span className="text-[11px] font-semibold text-[var(--cad-text)] block">
                      Surface Material
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        Object.keys(MATERIAL_PRESETS) as MaterialPresetId[]
                      ).map((pid) => {
                        const meta = MATERIAL_PRESETS[pid];
                        const active = selectedObject.material.preset === pid;
                        return (
                          <button
                            key={pid}
                            type="button"
                            title={meta.label}
                            onClick={() =>
                              onUpdateObject(selectedObject.id, (o) => ({
                                ...o,
                                material: {
                                  preset: pid,
                                  color: meta.defaultColor,
                                  roughness: meta.roughness,
                                  metalness: meta.metalness,
                                  opacity: meta.opacity,
                                },
                              }))
                            }
                            className={`flex flex-col items-center gap-1 p-1.5 rounded border text-[10px] transition-colors ${
                              active
                                ? 'border-[#E87D24] bg-[#E87D24]/15 text-[var(--cad-text)]'
                                : 'border-[var(--cad-border)] bg-[var(--cad-surface)] text-[var(--cad-text-muted)] hover:border-[var(--cad-border-strong)]'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-[2px] border border-white/15"
                              style={{ backgroundColor: meta.swatch }}
                            />
                            <span className="truncate w-full text-center capitalize">
                              {pid}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <label className="flex items-center justify-between bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px]">
                        <span className="text-[var(--cad-text-muted)]">Tint</span>
                        <input
                          type="color"
                          value={selectedObject.material.color}
                          onChange={(e) =>
                            onUpdateObject(selectedObject.id, (o) => ({
                              ...o,
                              material: {
                                ...o.material,
                                color: e.target.value,
                              },
                            }))
                          }
                          className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px]">
                        <span className="text-[var(--cad-text-muted)]">Flat</span>
                        <input
                          type="checkbox"
                          checked={selectedObject.modifiers.flatShading}
                          onChange={(e) =>
                            onUpdateObject(selectedObject.id, (o) => ({
                              ...o,
                              modifiers: {
                                ...o.modifiers,
                                flatShading: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#E87D24]"
                        />
                      </label>
                    </div>

                    <SliderField
                      label="Roughness"
                      value={selectedObject.material.roughness}
                      onChange={(v) =>
                        onUpdateObject(selectedObject.id, (o) => ({
                          ...o,
                          material: { ...o.material, roughness: v },
                        }))
                      }
                    />
                    <SliderField
                      label="Metalness"
                      value={selectedObject.material.metalness}
                      onChange={(v) =>
                        onUpdateObject(selectedObject.id, (o) => ({
                          ...o,
                          material: { ...o.material, metalness: v },
                        }))
                      }
                    />
                  </div>

                  {/* Modifiers & Mesh Ops */}
                  <div className="space-y-2 pt-2.5 border-t border-[var(--cad-border)]">
                    <span className="text-[11px] font-semibold text-[var(--cad-text)] block">
                      Modifiers &amp; Mesh Ops
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateObject(selectedObject.id, (o) => ({
                            ...o,
                            modifiers: {
                              ...o.modifiers,
                              mirrorX: !o.modifiers.mirrorX,
                            },
                          }))
                        }
                        className={`py-1.5 px-2 rounded text-xs border transition-colors ${
                          selectedObject.modifiers.mirrorX
                            ? 'bg-[#E87D24]/18 border-[#E87D24] text-[#E87D24]'
                            : 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text)]'
                        }`}
                      >
                        Mirror X
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateObject(selectedObject.id, (o) => ({
                            ...o,
                            modifiers: {
                              ...o.modifiers,
                              mirrorZ: !o.modifiers.mirrorZ,
                            },
                          }))
                        }
                        className={`py-1.5 px-2 rounded text-xs border transition-colors ${
                          selectedObject.modifiers.mirrorZ
                            ? 'bg-[#E87D24]/18 border-[#E87D24] text-[#E87D24]'
                            : 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text)]'
                        }`}
                      >
                        Mirror Z
                      </button>
                    </div>

                    <div className="flex items-center justify-between bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2.5 py-1">
                      <span className="text-xs text-[var(--cad-text)]">
                        Linear Array
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateObject(selectedObject.id, (o) => ({
                              ...o,
                              modifiers: {
                                ...o.modifiers,
                                arrayCount: Math.max(
                                  1,
                                  o.modifiers.arrayCount - 1,
                                ),
                              },
                            }))
                          }
                          className="w-6 h-6 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] flex items-center justify-center text-[var(--cad-text)]"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-5 text-center text-xs font-mono-tabular text-[var(--cad-text)]">
                          {selectedObject.modifiers.arrayCount}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateObject(selectedObject.id, (o) => ({
                              ...o,
                              modifiers: {
                                ...o.modifiers,
                                arrayCount: Math.min(
                                  8,
                                  o.modifiers.arrayCount + 1,
                                ),
                              },
                            }))
                          }
                          className="w-6 h-6 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] flex items-center justify-center text-[var(--cad-text)]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSubdivideObject(selectedObject.id)}
                        className="py-1.5 px-2 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] text-xs font-medium text-[var(--cad-text)] flex items-center justify-center gap-1.5 border border-[var(--cad-border-strong)]"
                      >
                        <Grid2x2Plus className="w-3.5 h-3.5 text-[#E87D24]" />
                        <span>Subdivide</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSmoothObject(selectedObject.id)}
                        className="py-1.5 px-2 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] text-xs font-medium text-[var(--cad-text)] flex items-center justify-center gap-1.5 border border-[var(--cad-border-strong)]"
                      >
                        <Wind className="w-3.5 h-3.5 text-[var(--cad-text)]" />
                        <span>Smooth</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center space-y-1.5">
                  <p className="text-xs font-medium text-[var(--cad-text)]">
                    No Object Selected
                  </p>
                  <p className="text-[11px] text-[var(--cad-text-dim)]">
                    Select a mesh in the viewport or Outliner to inspect
                    geometry and surface properties.
                  </p>
                </div>
              )}
            </div>
          )}

          {tab === 'simulations' && (
            <div className="space-y-4">
              {/* Sun & Lighting Rig Controls */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--cad-text)] flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-[#E87D24]" />
                    <span>Sun &amp; Lighting Rig</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSunConfig({ playing: !sunConfig.playing })
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                      sunConfig.playing
                        ? 'bg-[#E87D24] text-[#141414] font-semibold'
                        : 'bg-[var(--cad-surface-alt)] text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
                    }`}
                  >
                    {sunConfig.playing ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 text-[#E87D24]" />
                        <span>Simulate</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Quick Lighting Mood Presets */}
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      {
                        label: 'Morning',
                        patch: {
                          timeOfDay: 8.2,
                          sunIntensity: 1.15,
                          ambientIntensity: 1.0,
                          exposure: 1.04,
                          interiorLightIntensity: 0.75,
                          skyAtmosphere: true,
                        },
                      },
                      {
                        label: 'Noon',
                        patch: {
                          timeOfDay: 12.8,
                          sunIntensity: 1.2,
                          ambientIntensity: 1.0,
                          exposure: 1.0,
                          interiorLightIntensity: 0.35,
                          skyAtmosphere: true,
                        },
                      },
                      {
                        label: 'Golden',
                        patch: {
                          timeOfDay: 17.8,
                          sunIntensity: 1.35,
                          ambientIntensity: 0.9,
                          exposure: 1.1,
                          interiorLightIntensity: 1.35,
                          skyAtmosphere: true,
                        },
                      },
                      {
                        label: 'Night',
                        patch: {
                          timeOfDay: 20.8,
                          sunIntensity: 0.65,
                          ambientIntensity: 0.65,
                          exposure: 1.12,
                          interiorLightIntensity: 2.2,
                          skyAtmosphere: true,
                        },
                      },
                      {
                        label: 'Studio',
                        patch: {
                          timeOfDay: 10.5,
                          sunIntensity: 1.0,
                          ambientIntensity: 1.15,
                          exposure: 1.06,
                          interiorLightIntensity: 1.0,
                          skyAtmosphere: false,
                        },
                      },
                    ] as const
                  ).map((mood) => (
                    <button
                      key={mood.label}
                      type="button"
                      onClick={() => onUpdateSunConfig(mood.patch)}
                      className="py-1 px-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-surface-alt)] border border-[var(--cad-border)] text-[10px] text-[var(--cad-text)]"
                    >
                      {mood.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[var(--cad-text-muted)] bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2.5 py-1.5">
                  <span>{formatSolarTime(sunConfig.timeOfDay)}</span>
                  <span>Alt {solarComputed.altitudeDeg.toFixed(1)}°</span>
                  <span>Az {solarComputed.azimuthDeg.toFixed(0)}°</span>
                </div>

                <SliderField
                  label="Time of Day (hr)"
                  value={sunConfig.timeOfDay}
                  min={5.5}
                  max={21.5}
                  step={0.1}
                  displayValue={formatSolarTime(sunConfig.timeOfDay)}
                  onChange={(v) => onUpdateSunConfig({ timeOfDay: v })}
                />

                <SliderField
                  label="Sun Brightness"
                  value={sunConfig.sunIntensity}
                  min={0}
                  max={2.4}
                  step={0.05}
                  onChange={(v) => onUpdateSunConfig({ sunIntensity: v })}
                />
                <SliderField
                  label="Sky / Ambient Fill"
                  value={sunConfig.ambientIntensity}
                  min={0.1}
                  max={2.2}
                  step={0.05}
                  onChange={(v) => onUpdateSunConfig({ ambientIntensity: v })}
                />
                <SliderField
                  label="Indoor Lamps Glow"
                  value={sunConfig.interiorLightIntensity}
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(v) =>
                    onUpdateSunConfig({ interiorLightIntensity: v })
                  }
                />
                <SliderField
                  label="Exposure (ACES)"
                  value={sunConfig.exposure}
                  min={0.5}
                  max={2.0}
                  step={0.02}
                  onChange={(v) => onUpdateSunConfig({ exposure: v })}
                />
                <SliderField
                  label="IBL Reflections"
                  value={sunConfig.envIntensity}
                  min={0}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onUpdateSunConfig({ envIntensity: v })}
                />

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--cad-text-muted)]">Time-Lapse Speed</span>
                  <div className="flex items-center gap-1">
                    {[0.6, 1.2, 2.5].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onUpdateSunConfig({ speed: spd })}
                        className={`px-2 py-0.5 rounded font-mono-tabular ${
                          sunConfig.speed === spd
                            ? 'bg-[#E87D24] text-[#141414] font-semibold'
                            : 'bg-[var(--cad-surface)] text-[var(--cad-text-muted)] border border-[var(--cad-border)]'
                        }`}
                      >
                        {spd === 0.6 ? '0.5x' : spd === 1.2 ? '1x' : '2x'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <SliderField
                    label="Latitude (°)"
                    value={sunConfig.latitude}
                    min={-60}
                    max={60}
                    step={1}
                    onChange={(v) => onUpdateSunConfig({ latitude: v })}
                  />
                  <SliderField
                    label="North (°)"
                    value={sunConfig.northOffsetDeg}
                    min={0}
                    max={360}
                    step={5}
                    onChange={(v) => onUpdateSunConfig({ northOffsetDeg: v })}
                  />
                </div>

                <SliderField
                  label="Shadow Softness"
                  value={sunConfig.shadowSoftness}
                  min={1}
                  max={6}
                  step={0.5}
                  onChange={(v) => onUpdateSunConfig({ shadowSoftness: v })}
                />

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>3D Sun Orb &amp; Solar Arc</span>
                  <input
                    type="checkbox"
                    checked={sunConfig.showSunGizmo}
                    onChange={(e) =>
                      onUpdateSunConfig({ showSunGizmo: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Atmospheric Sky Dome</span>
                  <input
                    type="checkbox"
                    checked={sunConfig.skyAtmosphere}
                    onChange={(e) =>
                      onUpdateSunConfig({ skyAtmosphere: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Cast Sun Shadows</span>
                  <input
                    type="checkbox"
                    checked={sunConfig.shadowsEnabled}
                    onChange={(e) =>
                      onUpdateSunConfig({ shadowsEnabled: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>
              </div>

              {/* Procedural Terrain & Water Simulation */}
              <div className="space-y-2.5 pt-3 border-t border-[var(--cad-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[var(--cad-text)] flex items-center gap-1.5">
                    <Mountain className="w-3.5 h-3.5 text-[#E87D24]" />
                    <span>Terrain &amp; Water Simulation</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={terrainConfig.enabled}
                    onChange={(e) =>
                      onUpdateTerrainConfig({ enabled: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </div>

                {terrainConfig.enabled && (
                  <div className="space-y-2">
                    <SliderField
                      label="Relief Amplitude (m)"
                      value={terrainConfig.amplitude}
                      min={0.5}
                      max={10}
                      step={0.25}
                      onChange={(v) => onUpdateTerrainConfig({ amplitude: v })}
                    />
                    <SliderField
                      label="Slope Frequency"
                      value={terrainConfig.frequency}
                      min={0.02}
                      max={0.14}
                      step={0.01}
                      onChange={(v) => onUpdateTerrainConfig({ frequency: v })}
                    />
                    <SliderField
                      label="Flat Site Pad (m)"
                      value={terrainConfig.padRadius}
                      min={0}
                      max={30}
                      step={0.5}
                      onChange={(v) => onUpdateTerrainConfig({ padRadius: v })}
                    />
                    <SliderField
                      label="Contour Terraces"
                      value={terrainConfig.terraces}
                      min={0}
                      max={12}
                      step={1}
                      onChange={(v) => onUpdateTerrainConfig({ terraces: v })}
                    />

                    <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                      <span>Topographic Contour Lines</span>
                      <input
                        type="checkbox"
                        checked={terrainConfig.contoursEnabled}
                        onChange={(e) =>
                          onUpdateTerrainConfig({
                            contoursEnabled: e.target.checked,
                          })
                        }
                        className="accent-[#E87D24]"
                      />
                    </label>

                    <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                      <span>Live Water Basin</span>
                      <input
                        type="checkbox"
                        checked={terrainConfig.waterEnabled}
                        onChange={(e) =>
                          onUpdateTerrainConfig({
                            waterEnabled: e.target.checked,
                          })
                        }
                        className="accent-[#E87D24]"
                      />
                    </label>

                    {terrainConfig.waterEnabled && (
                      <SliderField
                        label="Water Level (m)"
                        value={terrainConfig.waterLevel}
                        min={-3.5}
                        max={4.0}
                        step={0.1}
                        onChange={(v) =>
                          onUpdateTerrainConfig({ waterLevel: v })
                        }
                      />
                    )}

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTerrainConfig({
                            seed: Math.floor(Math.random() * 900) + 10,
                          })
                        }
                        className="py-1.5 px-2 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border-strong)] text-[11px] text-[var(--cad-text)] flex items-center justify-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3 text-[#E87D24]" />
                        <span>New Seed</span>
                      </button>
                      <button
                        type="button"
                        onClick={onDropObjectsToTerrain}
                        className="py-1.5 px-2 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border-strong)] text-[11px] text-[var(--cad-text)] flex items-center justify-center gap-1"
                      >
                        <ArrowDownToLine className="w-3 h-3 text-[#E87D24]" />
                        <span>Drop to Ground</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Architectural Section Cut Plane */}
              <div className="space-y-2 pt-3 border-t border-[var(--cad-border)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--cad-text)]">
                  <Scissors className="w-3.5 h-3.5 text-[#E87D24]" />
                  <span>Live Section Cut Plane</span>
                </div>
                <div className="grid grid-cols-4 gap-px bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
                  {(
                    [
                      ['none', 'Off'],
                      ['y', 'Plan Y'],
                      ['x', 'Sect X'],
                      ['z', 'Sect Z'],
                    ] as Array<[SectionAxis, string]>
                  ).map(([axis, label]) => (
                    <button
                      key={axis}
                      type="button"
                      onClick={() =>
                        onUpdateCadSettings({ sectionAxis: axis })
                      }
                      className={`py-1 rounded-[2px] text-[11px] ${
                        cadSettings.sectionAxis === axis
                          ? 'bg-[#E87D24] text-[#141414] font-semibold'
                          : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {cadSettings.sectionAxis !== 'none' && (
                  <SliderField
                    label="Cut Offset (m)"
                    value={cadSettings.sectionOffset}
                    min={-10}
                    max={12}
                    step={0.1}
                    onChange={(v) => onUpdateCadSettings({ sectionOffset: v })}
                  />
                )}
              </div>

              {/* AutoCAD Precision Command Console */}
              <div className="space-y-2 pt-3 border-t border-[var(--cad-border)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--cad-text)]">
                  <Terminal className="w-3.5 h-3.5 text-[#E87D24]" />
                  <span>CAD Command Line</span>
                </div>
                <form onSubmit={handleCommandSubmit} className="flex gap-1.5">
                  <input
                    type="text"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                    placeholder="arch 3.5 3 0.4 | time 17.5"
                    className="flex-1 min-w-0 bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2.5 py-1 text-xs font-mono-tabular text-[var(--cad-text)] placeholder:text-[#666666] focus:outline-none focus:border-[#E87D24]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1 rounded bg-[#E87D24] text-[#141414] text-xs font-semibold"
                  >
                    Run
                  </button>
                </form>
                {cmdFeedback && (
                  <p className="text-[11px] font-mono-tabular text-[#E87D24]">
                    {cmdFeedback}
                  </p>
                )}
                <p className="text-[10px] text-[var(--cad-text-dim)] leading-relaxed">
                  Commands: box, wall, arch, truss, spiral, gear, move, rot,
                  terrain on/off, time 18
                </p>
              </div>

              {/* Drafting Units & Snapping */}
              <div className="space-y-2 pt-3 border-t border-[var(--cad-border)]">
                <span className="text-[11px] font-semibold text-[var(--cad-text)] block">
                  Units &amp; Drafting Snaps
                </span>
                <div className="grid grid-cols-3 gap-px bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
                  {(['m', 'cm', 'mm'] as UnitSystem[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => onUpdateCadSettings({ units: u })}
                      className={`py-1 rounded-[2px] text-xs font-mono-tabular ${
                        cadSettings.units === u
                          ? 'bg-[#E87D24] text-[#141414] font-semibold'
                          : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Grid Snap</span>
                  <input
                    type="checkbox"
                    checked={cadSettings.snapEnabled}
                    onChange={(e) =>
                      onUpdateCadSettings({ snapEnabled: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Object Snap (OSNAP Corners)</span>
                  <input
                    type="checkbox"
                    checked={cadSettings.osnapEnabled}
                    onChange={(e) =>
                      onUpdateCadSettings({ osnapEnabled: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <div className="grid grid-cols-4 gap-1">
                  {[0.1, 0.25, 0.5, 1.0].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onUpdateCadSettings({
                          snapEnabled: true,
                          gridSnap: val,
                        })
                      }
                      className={`py-1 rounded text-[11px] font-mono-tabular border ${
                        cadSettings.gridSnap === val
                          ? 'border-[#E87D24] bg-[#E87D24]/15 text-[#E87D24]'
                          : 'border-[var(--cad-border)] bg-[var(--cad-surface)] text-[var(--cad-text-muted)]'
                      }`}
                    >
                      {val}m
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Show Drafting Grid</span>
                  <input
                    type="checkbox"
                    checked={cadSettings.showGrid}
                    onChange={(e) =>
                      onUpdateCadSettings({ showGrid: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Show XYZ Axes</span>
                  <input
                    type="checkbox"
                    checked={cadSettings.showAxes}
                    onChange={(e) =>
                      onUpdateCadSettings({ showAxes: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-[var(--cad-text)] py-0.5">
                  <span>Show 2D Plan Underlay (Y=0)</span>
                  <input
                    type="checkbox"
                    checked={cadSettings.show2dUnderlay}
                    onChange={(e) =>
                      onUpdateCadSettings({ show2dUnderlay: e.target.checked })
                    }
                    className="accent-[#E87D24]"
                  />
                </label>

                {measurementCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearMeasurements}
                    className="w-full py-1.5 rounded bg-[#D66D6D]/15 hover:bg-[#D66D6D]/25 border border-[#D66D6D]/50 text-xs text-[#D66D6D]"
                  >
                    Clear {measurementCount} Dimension(s)
                  </button>
                )}
              </div>

              {/* Hardware Performance Profile */}
              <div className="space-y-2 pt-3 border-t border-[var(--cad-border)]">
                <span className="text-[11px] font-semibold block">
                  Hardware Performance Profile
                </span>
                <div className="grid grid-cols-3 gap-px bg-[var(--cad-surface)] p-0.5 rounded border border-[var(--cad-border)]">
                  {(
                    [
                      ['auto', 'Auto'],
                      ['balanced', 'Balanced'],
                      ['low', 'Low-End'],
                    ] as Array<[PerformanceMode, string]>
                  ).map(([pm, label]) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={() =>
                        onUpdateCadSettings({ performanceMode: pm })
                      }
                      className={`py-1 rounded-[2px] text-[11px] ${
                        (cadSettings.performanceMode ?? 'auto') === pm
                          ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
                          : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--cad-text-dim)] leading-relaxed">
                  Low-End forces 1.0x pixel ratio and disables dynamic sun
                  shadows for smooth FPS on Chromebooks, phones, and older GPUs.
                </p>
              </div>
            </div>
          )}

          {tab === 'bim' && projectBOQ && (
            <div className="space-y-4">
              {/* Project Quantity Takeoff & Cost Summary */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold flex items-center gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5 text-[#E87D24]" />
                    <span>Construction Takeoff &amp; BOQ</span>
                  </span>
                  {onExportBOQ && (
                    <button
                      type="button"
                      onClick={onExportBOQ}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border-strong)] text-[10px] font-medium text-[var(--cad-accent)]"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>Export CSV</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5 font-mono-tabular">
                  <div className="p-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                    <div className="text-[9px] uppercase text-[var(--cad-text-dim)]">
                      Gross Cost Est.
                    </div>
                    <div className="text-xs font-semibold text-[var(--cad-accent)]">
                      $
                      {Math.round(
                        projectBOQ.totalEstimatedCostUsd,
                      ).toLocaleString()}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                    <div className="text-[9px] uppercase text-[var(--cad-text-dim)]">
                      Concrete Vol.
                    </div>
                    <div className="text-xs font-semibold">
                      {projectBOQ.totalConcreteM3.toFixed(1)} m³
                    </div>
                  </div>
                  <div className="p-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                    <div className="text-[9px] uppercase text-[var(--cad-text-dim)]">
                      Steel &amp; Rebar
                    </div>
                    <div className="text-xs font-semibold">
                      {Math.round(projectBOQ.totalSteelKg).toLocaleString()} kg
                    </div>
                  </div>
                  <div className="p-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)]">
                    <div className="text-[9px] uppercase text-[var(--cad-text-dim)]">
                      Glazing / Walls
                    </div>
                    <div className="text-xs font-semibold">
                      {projectBOQ.totalGlazingM2.toFixed(0)} /{' '}
                      {projectBOQ.totalWallAreaM2.toFixed(0)} m²
                    </div>
                  </div>
                </div>
              </div>

              {/* Discipline Breakdown */}
              <div className="space-y-1.5 pt-2.5 border-t border-[var(--cad-border)]">
                <span className="text-[11px] font-semibold block">
                  Discipline Breakdown ({projectBOQ.totalObjects} items)
                </span>
                <div className="space-y-1.5">
                  {Object.entries(projectBOQ.byDiscipline)
                    .filter(([, d]) => d.count > 0)
                    .sort((a, b) => b[1].costUsd - a[1].costUsd)
                    .map(([disc, d]) => {
                      const pct =
                        projectBOQ.totalEstimatedCostUsd > 0
                          ? (d.costUsd / projectBOQ.totalEstimatedCostUsd) * 100
                          : 0;
                      return (
                        <div key={disc} className="space-y-0.5 text-[10px]">
                          <div className="flex justify-between font-mono-tabular">
                            <span className="text-[var(--cad-text)]">
                              {disc} ({d.count})
                            </span>
                            <span className="text-[var(--cad-text-muted)]">
                              ${Math.round(d.costUsd).toLocaleString()}
                            </span>
                          </div>
                          <div className="h-1 w-full bg-[var(--cad-surface)] rounded-[1px] overflow-hidden">
                            <div
                              className="h-full bg-[#E87D24]"
                              style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Building Story Levels */}
              <div className="space-y-1.5 pt-2.5 border-t border-[var(--cad-border)]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  <Building2 className="w-3.5 h-3.5 text-[#E87D24]" />
                  <span>Building Level Elevations</span>
                </div>
                <div className="space-y-1">
                  {DEFAULT_BUILDING_LEVELS.map((lvl) => {
                    const count = projectBOQ.rows.filter(
                      (r) => r.levelName === lvl.name,
                    ).length;
                    return (
                      <div
                        key={lvl.id}
                        className="flex items-center justify-between px-2 py-1 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] text-[10px] font-mono-tabular"
                      >
                        <span className="truncate">{lvl.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[var(--cad-text-dim)]">
                            {count} el
                          </span>
                          {selectedObject && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateObject(
                                  selectedObject.id,
                                  (o) => ({
                                    ...o,
                                    position: {
                                      ...o.position,
                                      y: lvl.elevation,
                                    },
                                  }),
                                )
                              }
                              title={`Move "${selectedObject.name}" to ${lvl.name}`}
                              className="px-1.5 py-0.5 rounded-[2px] bg-[var(--cad-surface-alt)] hover:bg-[var(--cad-hover)] text-[#E87D24]"
                            >
                              Set Y
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3D Clash & Clearance Detection */}
              <div className="space-y-2 pt-2.5 border-t border-[var(--cad-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#E87D24]" />
                    <span>3D Clash Detection ({projectClashes.length})</span>
                  </span>
                </div>
                {projectClashes.length === 0 ? (
                  <p className="text-[11px] text-[var(--cad-text-dim)] bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2.5 py-2">
                    Zero structural, MEP, or equipment clashes detected.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-56 overflow-y-auto">
                    {projectClashes.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onSelectObject(c.objectAId);
                          onFocusObject(c.objectAId);
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded border text-[10px] transition-colors ${
                          c.severity === 'critical'
                            ? 'bg-[#D66D6D]/10 border-[#D66D6D]/50 hover:border-[#D66D6D]'
                            : 'bg-[var(--cad-surface)] border-[var(--cad-border)] hover:border-[#E87D24]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span className="truncate pr-2">
                            {c.objectAName} ↔ {c.objectBName}
                          </span>
                          <span
                            className={`uppercase font-mono-tabular shrink-0 ${
                              c.severity === 'critical'
                                ? 'text-[#D66D6D]'
                                : 'text-[#E87D24]'
                            }`}
                          >
                            {c.severity}
                          </span>
                        </div>
                        <div className="font-mono-tabular text-[var(--cad-text-dim)] mt-0.5">
                          Pen: {(c.maxPenetrationM * 100).toFixed(0)}cm · Vol:{' '}
                          {c.overlapVolumeM3.toFixed(3)}m³
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

function TransformRow({
  label,
  values,
  step,
  min,
  onChange,
}: {
  label: string;
  values: [number, number, number];
  step: number;
  min?: number;
  onChange: (axis: 'x' | 'y' | 'z', value: number) => void;
}) {
  const axes: Array<{ key: 'x' | 'y' | 'z'; color: string; idx: number }> = [
    { key: 'x', color: 'text-[#D66D6D]', idx: 0 },
    { key: 'y', color: 'text-[#84B368]', idx: 1 },
    { key: 'z', color: 'text-[var(--cad-text-muted)]', idx: 2 },
  ];
  return (
    <div className="space-y-1">
      <span className="text-[11px] text-[var(--cad-text-muted)] block">{label}</span>
      <div className="grid grid-cols-3 gap-1">
        {axes.map((a) => (
          <div
            key={a.key}
            className="flex items-center bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-1.5 py-1"
          >
            <span
              className={`text-[10px] font-mono-tabular font-semibold mr-1 ${a.color}`}
            >
              {a.key.toUpperCase()}
            </span>
            <CadNumberInput
              step={step}
              min={min}
              value={values[a.idx]}
              onCommit={(parsed) => onChange(a.key, parsed)}
              className="w-full min-w-0 bg-transparent text-[11px] font-mono-tabular text-[var(--cad-text)] focus:outline-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function CadNumberInput({
  value,
  step,
  min,
  onCommit,
  className,
}: {
  value: number;
  step: number;
  min?: number;
  onCommit: (v: number) => void;
  className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const commitDraft = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      const clamped = min !== undefined ? Math.max(min, parsed) : parsed;
      onCommit(clamped);
    }
  };

  return (
    <input
      type="number"
      step={step}
      min={min}
      value={focused ? draft : value}
      onFocus={() => {
        setFocused(true);
        setDraft(String(value));
      }}
      onChange={(e) => {
        setDraft(e.target.value);
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          setFocused(false);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}

function SliderField({
  label,
  value,
  min = 0.04,
  max = 1,
  step = 0.02,
  displayValue,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  displayValue?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--cad-text-muted)]">{label}</span>
        <span className="font-mono-tabular text-[var(--cad-text)]">
          {displayValue ?? value.toFixed(step >= 1 ? 0 : 2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#E87D24] h-1.5 bg-[var(--cad-surface)] rounded cursor-pointer"
      />
    </label>
  );
}
