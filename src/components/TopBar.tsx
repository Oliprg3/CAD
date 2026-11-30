import React, { useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  Download,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  PenTool,
  Printer,
  Ruler,
  SlidersHorizontal,
  Upload,
  Waves,
} from 'lucide-react';
import { ScenePresetId, WorkspaceMode } from '../types/cad';

interface TopBarProps {
  workspaceMode: WorkspaceMode;
  hasSelection: boolean;
  inspectorOpen: boolean;
  onChangeMode: (mode: WorkspaceMode) => void;
  onToggleInspector: () => void;
  onLoadPreset: (preset: ScenePresetId) => void;
  onExportOBJ: () => void;
  onExportSTL: () => void;
  onExportGLB: () => void;
  onExportJSON: () => void;
  onExportPNG: () => void;
  onImportFile: (file: File) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  workspaceMode,
  hasSelection,
  inspectorOpen,
  onChangeMode,
  onToggleInspector,
  onLoadPreset,
  onExportOBJ,
  onExportSTL,
  onExportGLB,
  onExportJSON,
  onExportPNG,
  onImportFile,
}) => {
  const [menuOpen, setMenuOpen] = useState<'presets' | 'export' | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
  ];

  return (
    <header className="relative z-30 h-10 px-3 bg-[#242424] border-b border-[#383838] flex items-center justify-between gap-2 shrink-0 select-none">
      {/* Brand Wordmark */}
      <div className="flex items-center shrink-0">
        <span className="text-[13px] font-semibold tracking-tight text-[#E5E5E5] whitespace-nowrap">
          FormaCAD
        </span>
      </div>

      {/* Workspace Mode Segmented Switcher (Blender Header Style) */}
      <nav
        aria-label="Workspace modes"
        className="flex items-center gap-px p-0.5 rounded bg-[#1A1A1A] border border-[#343434] overflow-x-auto max-w-[58vw] sm:max-w-none"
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
              className={`flex items-center gap-1.5 px-2.5 py-1 min-h-[28px] rounded-[3px] text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#E87D24] text-[#141414] font-semibold'
                  : m.disabled
                    ? 'text-[#555555] cursor-not-allowed'
                    : 'text-[#B8B8B8] hover:text-[#F0F0F0] hover:bg-[#2E2E2E]'
              }`}
            >
              {m.icon}
              <span className="hidden lg:inline">{m.label}</span>
              <span className="lg:hidden">{m.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Scene Presets, 3D Import/Export & Inspector Toggle */}
      <div className="flex items-center gap-1.5 shrink-0 relative">
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setMenuOpen(menuOpen === 'presets' ? null : 'presets')
            }
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 min-h-[28px] rounded bg-[#2E2E2E] hover:bg-[#383838] text-[12px] font-medium text-[#DCDCDC] border border-[#3E3E3E] transition-colors whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#E87D24]" />
            <span>File</span>
            <ChevronDown className="w-3 h-3 text-[#8E8E8E]" />
          </button>

          {menuOpen === 'presets' && (
            <div className="absolute right-0 mt-1 w-60 rounded bg-[#262626] border border-[#3E3E3E] shadow-xl py-1 z-50">
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('complex');
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center justify-between"
              >
                <span>Grand 3-Story Atrium</span>
                <span className="text-[11px] text-[#E87D24]">Arch</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('interior');
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center justify-between"
              >
                <span>Penthouse Interior Suite</span>
                <span className="text-[11px] text-[#8E8E8E]">Interior</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('tower');
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center justify-between"
              >
                <span>Atrium Timber Hall</span>
                <span className="text-[11px] text-[#8E8E8E]">Arch</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('pavilion');
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center justify-between"
              >
                <span>Courtyard Pavilion</span>
                <span className="text-[11px] text-[#8E8E8E]">Arch</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('gears');
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center justify-between"
              >
                <span>Planetary Gear Rig</span>
                <span className="text-[11px] text-[#8E8E8E]">CAD</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('blank');
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center justify-between"
              >
                <span>Blank Drafting Sheet</span>
                <span className="text-[11px] text-[#8E8E8E]">New</span>
              </button>
              <div className="my-1 border-t border-[#383838]" />
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E87D24] hover:bg-[#333333] flex items-center gap-2"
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

        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setMenuOpen(menuOpen === 'export' ? null : 'export')
            }
            className="flex items-center gap-1.5 px-2.5 py-1 min-h-[28px] rounded text-[12px] font-medium bg-[#2E2E2E] hover:bg-[#383838] text-[#E5E5E5] border border-[#3E3E3E] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#E87D24]" />
            <span className="hidden sm:inline">Export</span>
          </button>

          {menuOpen === 'export' && (
            <div className="absolute right-0 mt-1 w-52 rounded bg-[#262626] border border-[#3E3E3E] shadow-xl py-1 z-50">
              <button
                type="button"
                onClick={() => {
                  onExportGLB();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center gap-2"
              >
                <Box className="w-3.5 h-3.5 text-[#E87D24]" />
                <span>Export 3D Scene (.glb)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportOBJ();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center gap-2"
              >
                <Layers className="w-3.5 h-3.5 text-[#B8B8B8]" />
                <span>Export Wavefront (.obj)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportSTL();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center gap-2"
              >
                <Printer className="w-3.5 h-3.5 text-[#B8B8B8]" />
                <span>Export 3D Print (.stl)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportPNG();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center gap-2"
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#B8B8B8]" />
                <span>Render Image (.png)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportJSON();
                  setMenuOpen(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[12px] text-[#E5E5E5] hover:bg-[#333333] flex items-center gap-2"
              >
                <FileJson className="w-3.5 h-3.5 text-[#8E8E8E]" />
                <span>Save Project (.json)</span>
              </button>

              {/* Mobile File / Preset Shortcuts */}
              <div className="sm:hidden border-t border-[#383838] my-1" />
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[12px] text-[#E87D24] hover:bg-[#333333]"
              >
                Import .GLB / .OBJ / .STL
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('complex');
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[12px] text-[#CCCCCC] hover:bg-[#333333]"
              >
                Preset: Grand 3-Story Atrium
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('interior');
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[12px] text-[#CCCCCC] hover:bg-[#333333]"
              >
                Preset: Penthouse Interior Suite
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('tower');
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[12px] text-[#CCCCCC] hover:bg-[#333333]"
              >
                Preset: Atrium Timber Hall
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('gears');
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[12px] text-[#CCCCCC] hover:bg-[#333333]"
              >
                Preset: Planetary Gear Rig
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoadPreset('blank');
                  setMenuOpen(null);
                }}
                className="sm:hidden w-full text-left px-3 py-1.5 text-[12px] text-[#CCCCCC] hover:bg-[#333333]"
              >
                Preset: Blank Sheet
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          title="Toggle Properties & Simulations Panel"
          className={`hidden md:flex items-center justify-center w-8 h-[28px] rounded border transition-colors ${
            inspectorOpen
              ? 'bg-[#E87D24]/18 border-[#E87D24]/60 text-[#E87D24]'
              : 'bg-[#2E2E2E] border-[#3E3E3E] text-[#A0A0A0] hover:text-[#E5E5E5] hover:bg-[#383838]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
