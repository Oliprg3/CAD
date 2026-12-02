import React, { useEffect } from 'react';
import {
  ArrowDownToLine,
  Box,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CameraPreset, ObjectKind, SceneObjectData } from '../types/cad';

export interface ContextMenuState {
  x: number;
  y: number;
  objectId: string | null;
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  targetObject: SceneObjectData | null;
  onClose: () => void;
  onFocusObject: (id: string) => void;
  onGroundObject: (id: string) => void;
  onDuplicateObject: (id: string) => void;
  onEnterEditMode: (id: string) => void;
  onToggleLock: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onDeleteObject: (id: string) => void;
  onAddObject: (kind: ObjectKind) => void;
  onSelectCamera: (preset: CameraPreset) => void;
  onToggleGrid: () => void;
  onToggleOrtho: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  menu,
  targetObject,
  onClose,
  onFocusObject,
  onGroundObject,
  onDuplicateObject,
  onEnterEditMode,
  onToggleLock,
  onToggleVisible,
  onDeleteObject,
  onAddObject,
  onSelectCamera,
  onToggleGrid,
  onToggleOrtho,
}) => {
  useEffect(() => {
    if (!menu) return;
    const handleDismiss = () => onClose();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', handleDismiss);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleDismiss);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.min(menu.x, vw - 216);
  const top = Math.min(menu.y, vh - 310);

  return (
    <div
      style={{ left, top }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 w-52 rounded bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl py-1 text-xs text-[var(--cad-text)] select-none"
    >
      {targetObject ? (
        <>
          <div className="px-3 py-1 border-b border-[var(--cad-border)] text-[11px] font-semibold text-[var(--cad-accent)] truncate">
            {targetObject.name}
          </div>
          <MenuBtn
            icon={<Crosshair className="w-3.5 h-3.5" />}
            label="Focus Camera"
            shortcut="F"
            onClick={() => {
              onFocusObject(targetObject.id);
              onClose();
            }}
          />
          <MenuBtn
            icon={<ArrowDownToLine className="w-3.5 h-3.5" />}
            label="Snap Base to Ground"
            onClick={() => {
              onGroundObject(targetObject.id);
              onClose();
            }}
          />
          <MenuBtn
            icon={<Copy className="w-3.5 h-3.5" />}
            label="Duplicate"
            shortcut="Shift+D"
            onClick={() => {
              onDuplicateObject(targetObject.id);
              onClose();
            }}
          />
          <MenuBtn
            icon={<Layers className="w-3.5 h-3.5" />}
            label="Edit Mesh (Vertices/Faces)"
            shortcut="Tab"
            onClick={() => {
              onEnterEditMode(targetObject.id);
              onClose();
            }}
          />
          <div className="my-1 border-t border-[var(--cad-border)]" />
          <MenuBtn
            icon={
              targetObject.visible ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )
            }
            label={targetObject.visible ? 'Hide Object' : 'Show Object'}
            onClick={() => {
              onToggleVisible(targetObject.id);
              onClose();
            }}
          />
          <MenuBtn
            icon={
              targetObject.locked ? (
                <Unlock className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )
            }
            label={targetObject.locked ? 'Unlock Object' : 'Lock Object'}
            onClick={() => {
              onToggleLock(targetObject.id);
              onClose();
            }}
          />
          <div className="my-1 border-t border-[var(--cad-border)]" />
          <MenuBtn
            icon={<Trash2 className="w-3.5 h-3.5 text-[#D66D6D]" />}
            label="Delete"
            shortcut="Del"
            danger
            onClick={() => {
              onDeleteObject(targetObject.id);
              onClose();
            }}
          />
        </>
      ) : (
        <>
          <div className="px-3 py-1 border-b border-[var(--cad-border)] text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
            Quick Add Element
          </div>
          <MenuBtn
            icon={<Plus className="w-3.5 h-3.5 text-[var(--cad-accent)]" />}
            label="Add Arch Wall"
            onClick={() => {
              onAddObject('wall');
              onClose();
            }}
          />
          <MenuBtn
            icon={<Plus className="w-3.5 h-3.5 text-[var(--cad-accent)]" />}
            label="Add Curtain Wall"
            onClick={() => {
              onAddObject('window_wall');
              onClose();
            }}
          />
          <MenuBtn
            icon={<Box className="w-3.5 h-3.5" />}
            label="Add Cube Primitive"
            onClick={() => {
              onAddObject('box');
              onClose();
            }}
          />
          <MenuBtn
            icon={<Plus className="w-3.5 h-3.5" />}
            label="Add Lounge Sofa"
            onClick={() => {
              onAddObject('sofa');
              onClose();
            }}
          />
          <div className="my-1 border-t border-[var(--cad-border)]" />
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
            Camera &amp; Display
          </div>
          <MenuBtn
            label="Perspective Reset"
            onClick={() => {
              onSelectCamera('persp');
              onClose();
            }}
          />
          <MenuBtn
            label="Top View (7)"
            onClick={() => {
              onSelectCamera('top');
              onClose();
            }}
          />
          <MenuBtn
            label="Front View (1)"
            onClick={() => {
              onSelectCamera('front');
              onClose();
            }}
          />
          <MenuBtn
            label="Toggle Perspective / Ortho"
            shortcut="O"
            onClick={() => {
              onToggleOrtho();
              onClose();
            }}
          />
          <MenuBtn
            label="Toggle Drafting Grid"
            onClick={() => {
              onToggleGrid();
              onClose();
            }}
          />
        </>
      )}
    </div>
  );
};

function MenuBtn({
  icon,
  label,
  shortcut,
  danger,
  onClick,
}: {
  icon?: React.ReactNode;
  label: string;
  shortcut?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-[var(--cad-hover)] ${
        danger ? 'text-[#D66D6D]' : ''
      }`}
    >
      <span className="flex items-center gap-2 min-w-0 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      {shortcut && (
        <span className="text-[10px] font-mono-tabular text-[var(--cad-text-dim)] shrink-0">
          {shortcut}
        </span>
      )}
    </button>
  );
}
