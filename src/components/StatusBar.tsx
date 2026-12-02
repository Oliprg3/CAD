import React from 'react';
import {
  CadSettings,
  PerformanceMode,
  SceneObjectData,
  SceneStats,
  TransformTool,
  UnitSystem,
  WorkspaceMode,
} from '../types/cad';

interface StatusBarProps {
  workspaceMode: WorkspaceMode;
  transformTool: TransformTool;
  selectedObject: SceneObjectData | null;
  cadSettings: CadSettings;
  stats: SceneStats;
  onCycleUnits: () => void;
  onToggleSnap: () => void;
  onToggleOsnap: () => void;
  onChangePerformanceMode: (mode: PerformanceMode) => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  workspaceMode,
  transformTool,
  selectedObject,
  cadSettings,
  stats,
  onCycleUnits,
  onToggleSnap,
  onToggleOsnap,
  onChangePerformanceMode,
}) => {
  const unitFactor =
    cadSettings.units === 'mm' ? 1000 : cadSettings.units === 'cm' ? 100 : 1;
  const fmt = (m: number) =>
    `${(m * unitFactor).toFixed(cadSettings.units === 'mm' ? 0 : 2)}${cadSettings.units}`;

  const modeHint: Record<WorkspaceMode, string> = {
    object: `Object · ${transformTool.toUpperCase()} (${cadSettings.transformSpace.toUpperCase()}) · LMB Select · RMB Context`,
    edit: 'Edit Mesh · Select Vertices or Faces · Tab to Exit',
    sculpt: 'Sculpt · Drag Mesh to Deform · Drag Outside to Orbit',
    draft: 'Drafting · Click Floor to Place Wall / Slab / Curve · Esc Cancel',
    measure: 'Measure · Click Any Two Points for Distance, Rise ΔY & Grade Slope',
    cad2d: '2D CAD Sheet · @dx,dy or L<deg Input · OSNAP · Extrude to 3D or Export DXF/SVG',
  };

  const nextPerf: Record<PerformanceMode, PerformanceMode> = {
    auto: 'balanced',
    balanced: 'low',
    low: 'auto',
  };

  const perfLabels: Record<PerformanceMode, string> = {
    auto: 'Perf: Auto',
    balanced: 'Perf: Balanced',
    low: 'Perf: Low-End',
  };

  const unitLabels: Record<UnitSystem, string> = {
    m: 'Units: m',
    cm: 'Units: cm',
    mm: 'Units: mm',
  };

  const perfMode: PerformanceMode = cadSettings.performanceMode ?? 'auto';

  return (
    <footer className="hidden md:flex h-7 px-3 bg-[var(--cad-panel)] border-t border-[var(--cad-border)] items-center justify-between gap-4 text-[11px] text-[var(--cad-text-muted)] shrink-0 select-none">
      {/* Left Hint & Selection Coordinates */}
      <div className="flex items-center gap-3 min-w-0">
        <span className="truncate font-medium text-[var(--cad-text)]">
          {modeHint[workspaceMode]}
        </span>
        {selectedObject && (
          <span className="hidden xl:inline font-mono-tabular text-[var(--cad-text-muted)] border-l border-[var(--cad-border)] pl-3 whitespace-nowrap">
            {selectedObject.name} · X:{fmt(selectedObject.position.x)} Y:
            {fmt(selectedObject.position.y)} Z:{fmt(selectedObject.position.z)}
          </span>
        )}
      </div>

      {/* Right Precision, Snap, Perf & Telemetry Controls */}
      <div className="flex items-center gap-1.5 shrink-0 font-mono-tabular">
        <button
          type="button"
          onClick={onCycleUnits}
          title="Click to Cycle Units (m / cm / mm)"
          className="px-1.5 py-0.5 rounded-[2px] hover:bg-[var(--cad-hover)] text-[var(--cad-text)]"
        >
          {unitLabels[cadSettings.units]}
        </button>

        <button
          type="button"
          onClick={onToggleSnap}
          title="Toggle Grid Snap"
          className={`px-1.5 py-0.5 rounded-[2px] ${
            cadSettings.snapEnabled
              ? 'text-[var(--cad-accent)] bg-[var(--cad-surface)] border border-[var(--cad-border)]'
              : 'text-[var(--cad-text-dim)] hover:text-[var(--cad-text)]'
          }`}
        >
          GRID:{cadSettings.snapEnabled ? `${cadSettings.gridSnap}m` : 'OFF'}
        </button>

        <button
          type="button"
          onClick={onToggleOsnap}
          title="Toggle Object Corner Snap"
          className={`px-1.5 py-0.5 rounded-[2px] ${
            cadSettings.osnapEnabled
              ? 'text-[var(--cad-accent)] bg-[var(--cad-surface)] border border-[var(--cad-border)]'
              : 'text-[var(--cad-text-dim)] hover:text-[var(--cad-text)]'
          }`}
        >
          OSNAP:{cadSettings.osnapEnabled ? 'ON' : 'OFF'}
        </button>

        <button
          type="button"
          onClick={() => onChangePerformanceMode(nextPerf[perfMode])}
          title="Cycle Graphics Performance Profile (Auto / Balanced / Low-End Hardware)"
          className={`px-1.5 py-0.5 rounded-[2px] border ${
            perfMode === 'low'
              ? 'text-[var(--cad-accent)] border-[var(--cad-accent)]/60 bg-[var(--cad-surface)]'
              : 'text-[var(--cad-text-muted)] border-[var(--cad-border)] hover:text-[var(--cad-text)]'
          }`}
        >
          {perfLabels[perfMode]}
        </button>

        <span className="hidden lg:inline border-l border-[var(--cad-border)] pl-2 text-[var(--cad-text-muted)] whitespace-nowrap">
          {stats.objects} obj · {stats.vertices.toLocaleString()} v ·{' '}
          {stats.triangles.toLocaleString()} tris · {stats.drawCalls} dc
        </span>
      </div>
    </footer>
  );
};
