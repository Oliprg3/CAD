import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  Compass,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  PenTool,
  Plus,
  Printer,
  Ruler,
  Search,
  SlidersHorizontal,
  Sun,
  Upload,
  Waves,
} from 'lucide-react';
import {
  ScenePresetId,
  ThemeMode,
  WorkspaceLayoutPreset,
  WorkspaceMode,
} from '../types/cad';

interface TopBarProps {
  projectName: string;
  workspaceMode: WorkspaceMode;
  layoutPreset: WorkspaceLayoutPreset;
  theme: ThemeMode;
  hasSelection: boolean;
  leftDockOpen: boolean;
  inspectorOpen: boolean;
  isFullscreen: boolean;
  onChangeMode: (mode: WorkspaceMode) => void;
  onChangeLayoutPreset: (preset: WorkspaceLayoutPreset) => void;
  onToggleLeftDock: () => void;
  onToggleInspector: () => void;
  onToggleTheme: () => void;
  onToggleFullscreen: () => void;
  onOpenCommandPalette: () => void;
  onOpenProjects: () => void;
  onNewEmptyLand: () => void;
  onSaveSnapshot: () => void;
  onOpenShortcuts: () => void;
  onLoadPreset: (preset: ScenePresetId) => void;
  onExportOBJ: () => void;
  onExportSTL: () => void;
  onExportGLB: () => void;
  onExportJSON: () => void;
  onExportPNG: () => void;
  onExportDXF?: () => void;
  onExportSVG?: () => void;
  onExportBOQ?: () => void;
  onImportFile: (file: File) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  workspaceMode,
  layoutPreset,
  theme,
  hasSelection,
  leftDockOpen,
  inspectorOpen,
  isFullscreen,
  onChangeMode,
  onChangeLayoutPreset,
  onToggleLeftDock,
  onToggleInspector,
  onToggleTheme,
  onToggleFullscreen,
  onOpenCommandPalette,
  onOpenProjects,
  onNewEmptyLand,
  onSaveSnapshot,
  onOpenShortcuts,
  onLoadPreset,
  onExportOBJ,
  onExportSTL,
  onExportGLB,
  onExportJSON,
  onExportPNG,
  onExportDXF,
  onExportSVG,
  onExportBOQ,
  onImportFile,
}) => {
  const [menuOpen, setMenuOpen] = useState<'file' | 'export' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menusRef.current && !menusRef.current.contains(e.target as Node)) {
        setMenuOpen(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const modes: Array<{
    id: WorkspaceMode;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    disabled?: boolean;
  }> = [
    {
      id: 'object',
      label: 'Object',
      shortLabel: 'Object',
      icon: <Box className="w-3.5 h-3.5" />,
    },
    {
      id: 'edit',
      label: 'Edit Mesh',
      shortLabel: 'Edit',
      icon: <Layers className="w-3.5 h-3.5" />,
      disabled: !hasSelection,
    },
    {
      id: 'sculpt',
      label: 'Sculpt',
      shortLabel: 'Sculpt',
      icon: <Waves className="w-3.5 h-3.5" />,
      disabled: !hasSelection,
    },
    {
      id: 'draft',
      label: 'Draft',
      shortLabel: 'Draft',
      icon: <PenTool className="w-3.5 h-3.5" />,
    },
    {
      id: 'measure',
      label: 'Measure',
      shortLabel: 'Meas',
      icon: <Ruler className="w-3.5 h-3.5" />,
    },
    {
      id: 'cad2d',
      label: '2D Sheet',
      shortLabel: '2D',
      icon: <Compass className="w-3.5 h-3.5" />,
    },
  ];

  const layoutPresets: Array<{ id: WorkspaceLayoutPreset; label: string }> = [
    { id: 'modeling', label: 'Modeling' },
    { id: 'drafting', label: 'Drafting' },
    { id: 'bim', label: 'BIM' },
    { id: 'rendering', label: 'Sun & Render' },
    { id: 'minimal', label: 'Minimal' },
  ];

  return (
    <header className="relative z-30 h-10 px-2.5 bg-[var(--cad-panel)] border-b border-[var(--cad-border)] flex items-center justify-between gap-2 shrink-0 select-none">
      {/* Left: Brand, Project Selector & Left Dock Toggle */}
      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onToggleLeftDock}
          title="Toggle Asset Browser & Scene Outliner"
          className={`hidden md:flex items-center justify-center w-7 h-7 rounded border transition-colors ${
            leftDockOpen
              ? 'bg-[var(--cad-accent)]/18 border-[var(--cad-accent)]/60 text-[var(--cad-accent)]'
              : 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        <span className="text-[13px] font-semibold tracking-tight text-[var(--cad-text)] whitespace-nowrap">
          FormaCAD
        </span>

        <button
          type="button"
          onClick={onOpenProjects}
          title="Open Workspace Projects & Version History"
          className="hidden xl:flex items-center gap-1 px-2 py-1 rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[11px] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] max-w-[165px]"
        >
          <FolderOpen className="w-3 h-3 text-[var(--cad-accent)] shrink-0" />
          <span className="truncate">{projectName}</span>
        </button>
      </div>

      {/* Center: Workspace Modes & Layout Presets */}
      <div className="flex items-center gap-1.5 min-w-0">
        <nav
          aria-label="Workspace modes"
          className="flex items-center gap-px p-0.5 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] overflow-x-auto max-w-[54vw] sm:max-w-none"
        >
          {modes.map((m) => {
            const active = workspaceMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={m.disabled}
                onClick={() => onChangeMode(m.id)}
                title={
                  m.disabled
                    ? `Select an object first to enter ${m.label}`
                    : m.label
                }
                className={`flex items-center gap-1.5 px-2 py-1 min-h-[26px] rounded-[3px] text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
                    : m.disabled
                      ? 'text-[var(--cad-text-dim)] opacity-45 cursor-not-allowed'
                      : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
                }`}
              >
                {m.icon}
                <span className="hidden lg:inline">{m.label}</span>
                <span className="lg:hidden">{m.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Workspace Layout Selector */}
        <select
          aria-label="Workspace layout preset"
          value={layoutPreset}
          onChange={(e) =>
            onChangeLayoutPreset(e.target.value as WorkspaceLayoutPreset)
          }
          title="Switch Workspace Layout Configuration"
          className="hidden lg:block h-[28px] px-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] text-[11px] font-medium text-[var(--cad-text)] focus:outline-none focus:border-[var(--cad-accent)]"
        >
          {layoutPresets.map((lp) => (
            <option key={lp.id} value={lp.id}>
              Layout: {lp.label}
            </option>
          ))}
        </select>
      </div>

      {/* Right: Command Search, File, Export, Theme, Fullscreen, Inspector */}
      <div ref={menusRef} className="flex items-center gap-1 shrink-0 relative">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Command Search (Ctrl+K)"
          className="hidden sm:flex items-center gap-1.5 px-2 py-1 min-h-[28px] rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[11px] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
        >
          <Search className="w-3 h-3 text-[var(--cad-accent)]" />
          <span className="hidden xl:inline">Search</span>
          <kbd className="text-[10px] font-mono-tabular px-1 rounded bg-[var(--cad-panel)] border border-[var(--cad-border)]">
            Ctrl+K
          </kbd>
        </button>

        {/* File & Presets Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen(menuOpen === 'file' ? null : 'file')}
            className="hidden sm:flex items-center gap-1 px-2 py-1 min-h-[28px] rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] text-[12px] font-medium text-[var(--cad-text)] border border-[var(--cad-border)] transition-colors whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
            <span>File</span>
            <ChevronDown className="w-3 h-3 text-[var(--cad-text-muted)]" />
          </button>

          {menuOpen === 'file' && (
            <div className="absolute right-0 mt-1 w-64 rounded bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl py-1 z-50 text-[12px] text-[var(--cad-text)]">
              <button
                type="button"
                onClick={() => {
                  onNewEmptyLand();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center justify-between font-medium"
              >
                <span className="flex items-center gap-2">
                  <Plus className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                  <span>New Empty Green Land</span>
                </span>
                <span className="text-[10px] text-[var(--cad-accent)] font-semibold">
                  New
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenProjects();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                  <span>Projects &amp; Versions...</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveSnapshot();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center justify-between"
              >
                <span className="flex items-center gap-2">
                  <Camera className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                  <span>Save Project &amp; Snapshot</span>
                </span>
                <span className="text-[10px] font-mono-tabular text-[var(--cad-text-muted)]">
                  Ctrl+S
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenShortcuts();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <Keyboard className="w-3.5 h-3.5 text-[var(--cad-text-muted)]" />
                <span>Keyboard Shortcuts...</span>
              </button>

              <div className="my-1 border-t border-[var(--cad-border)]" />
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
                Template Scenes
              </div>
              {(
                [
                  ['empty_land', 'Empty Green Land Site', 'New'],
                  ['complex', 'Grand 3-Story Atrium', 'Arch'],
                  ['interior', 'Penthouse Interior Suite', 'Interior'],
                  ['tower', 'Atrium Timber Hall', 'Arch'],
                  ['pavilion', 'Courtyard Pavilion', 'Arch'],
                  ['gears', 'Planetary Gear Rig', 'CAD'],
                  ['blank', 'Blank Drafting Sheet', 'Flat'],
                ] as Array<[ScenePresetId, string, string]>
              ).map(([presetId, title, tag]) => (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => {
                    onLoadPreset(presetId);
                    setMenuOpen(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center justify-between"
                >
                  <span>{title}</span>
                  <span className="text-[11px] text-[var(--cad-text-muted)]">
                    {tag}
                  </span>
                </button>
              ))}

              <div className="my-1 border-t border-[var(--cad-border)]" />
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[var(--cad-accent)] hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import .GLB / .OBJ / .STL / .JSON</span>
              </button>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.glb,.gltf,.obj,.stl,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportFile(file);
            e.target.value = '';
          }}
        />

        {/* Export Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setMenuOpen(menuOpen === 'export' ? null : 'export')
            }
            className="flex items-center gap-1 px-2 py-1 min-h-[28px] rounded text-[12px] font-medium bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] text-[var(--cad-text)] border border-[var(--cad-border)] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
            <span className="hidden sm:inline">Export</span>
          </button>

          {menuOpen === 'export' && (
            <div className="absolute right-0 mt-1 w-56 rounded bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl py-1 z-50 text-[12px] text-[var(--cad-text)]">
              <button
                type="button"
                onClick={() => {
                  onExportGLB();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <Box className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                <span>Export 3D Scene (.glb)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportOBJ();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <Layers className="w-3.5 h-3.5 text-[var(--cad-text-muted)]" />
                <span>Export Wavefront (.obj)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportSTL();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <Printer className="w-3.5 h-3.5 text-[var(--cad-text-muted)]" />
                <span>Export 3D Print (.stl)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportPNG();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[var(--cad-text-muted)]" />
                <span>Render Image (.png)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportJSON();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
              >
                <FileJson className="w-3.5 h-3.5 text-[var(--cad-text-muted)]" />
                <span>Save Project (.json)</span>
              </button>
              {(onExportDXF || onExportSVG || onExportBOQ) && (
                <div className="my-1 border-t border-[var(--cad-border)]" />
              )}
              {onExportDXF && (
                <button
                  type="button"
                  onClick={() => {
                    onExportDXF();
                    setMenuOpen(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
                >
                  <Compass className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                  <span>Export 2D Plan (.dxf)</span>
                </button>
              )}
              {onExportSVG && (
                <button
                  type="button"
                  onClick={() => {
                    onExportSVG();
                    setMenuOpen(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
                >
                  <PenTool className="w-3.5 h-3.5 text-[var(--cad-text-muted)]" />
                  <span>Export Drawing Sheet (.svg)</span>
                </button>
              )}
              {onExportBOQ && (
                <button
                  type="button"
                  onClick={() => {
                    onExportBOQ();
                    setMenuOpen(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[var(--cad-hover)] flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
                  <span>Export Quantity BOQ (.csv)</span>
                </button>
              )}

              {/* Mobile Quick Actions */}
              <div className="sm:hidden border-t border-[var(--cad-border)] my-1" />
              <button
                type="button"
                onClick={() => {
                  onOpenProjects();
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[var(--cad-accent)] hover:bg-[var(--cad-hover)]"
              >
                Projects &amp; Snapshots...
              </button>
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[var(--cad-accent)] hover:bg-[var(--cad-hover)]"
              >
                Import .GLB / .OBJ / .STL
              </button>
            </div>
          )}
        </div>

        {/* Theme Switcher */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
          className="flex items-center justify-center w-7 h-[28px] rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5" />
          ) : (
            <Moon className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Fullscreen Viewport Toggle */}
        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen Viewport (Alt+F)"
          className="hidden sm:flex items-center justify-center w-7 h-[28px] rounded bg-[var(--cad-surface)] hover:bg-[var(--cad-hover)] border border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Right Inspector Toggle */}
        <button
          type="button"
          onClick={onToggleInspector}
          title="Toggle Properties, History & Simulations Panel"
          className={`hidden md:flex items-center justify-center w-7 h-[28px] rounded border transition-colors ${
            inspectorOpen
              ? 'bg-[var(--cad-accent)]/18 border-[var(--cad-accent)]/60 text-[var(--cad-accent)]'
              : 'bg-[var(--cad-surface)] border-[var(--cad-border)] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
