import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { CameraPreset } from '../types/cad';

export interface NavCubeHandle {
  applyCameraQuaternion: (q: [number, number, number, number]) => void;
}

interface NavCubeProps {
  orthographic: boolean;
  onSelectPreset: (preset: CameraPreset) => void;
  onToggleOrtho: () => void;
  onOrbitDelta: (dx: number, dy: number) => void;
}

const _qInv = new THREE.Quaternion();
const _mat = new THREE.Matrix4();

export const NavCube = forwardRef<NavCubeHandle, NavCubeProps>(function NavCube(
  { orthographic, onSelectPreset, onToggleOrtho, onOrbitDelta },
  ref,
) {
  const cubeRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    lastX: number;
    lastY: number;
    pendingPreset: CameraPreset | null;
  }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    pendingPreset: null,
  });
  const [dragging, setDragging] = useState(false);

  useImperativeHandle(ref, () => ({
    applyCameraQuaternion: (qTuple) => {
      const el = cubeRef.current;
      if (!el) return;
      _qInv.set(qTuple[0], qTuple[1], qTuple[2], qTuple[3]).conjugate();
      _mat.makeRotationFromQuaternion(_qInv);
      const e = _mat.elements;
      // Conjugate 3x3 view rotation by diag(1, -1, 1) to align Three.js (+Y up) with CSS 3D (+Y down)
      const m11 = e[0];
      const m12 = -e[1];
      const m13 = e[2];
      const m21 = -e[4];
      const m22 = e[5];
      const m23 = -e[6];
      const m31 = e[8];
      const m32 = -e[9];
      const m33 = e[10];

      el.style.transform = `matrix3d(${m11},${m12},${m13},0,${m21},${m22},${m23},0,${m31},${m32},${m33},0,0,0,0,1)`;
    },
  }));

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    preset?: CameraPreset,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    stageRef.current?.setPointerCapture?.(e.pointerId);
    dragStateRef.current = {
      active: true,
      moved: false,
      lastX: e.clientX,
      lastY: e.clientY,
      pendingPreset: preset ?? null,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      st.moved = true;
    }
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    if (st.moved) {
      onOrbitDelta(dx, dy);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    e.stopPropagation();
    if (stageRef.current?.hasPointerCapture?.(e.pointerId)) {
      stageRef.current.releasePointerCapture(e.pointerId);
    }
    const shouldClick = !st.moved && st.pendingPreset;
    const preset = st.pendingPreset;
    st.active = false;
    st.moved = false;
    st.pendingPreset = null;
    setDragging(false);
    if (shouldClick && preset) {
      onSelectPreset(preset);
    }
  };

  const faces: Array<{
    preset: CameraPreset;
    label: string;
    transform: string;
    accent?: boolean;
  }> = [
    { preset: 'front', label: 'FRONT', transform: 'translateZ(26px)' },
    {
      preset: 'back',
      label: 'BACK',
      transform: 'rotateY(180deg) translateZ(26px)',
    },
    {
      preset: 'right',
      label: 'RIGHT',
      transform: 'rotateY(90deg) translateZ(26px)',
    },
    {
      preset: 'left',
      label: 'LEFT',
      transform: 'rotateY(-90deg) translateZ(26px)',
    },
    {
      preset: 'top',
      label: 'TOP',
      transform: 'rotateX(90deg) translateZ(26px)',
      accent: true,
    },
    {
      preset: 'bottom',
      label: 'BOT',
      transform: 'rotateX(-90deg) translateZ(26px)',
    },
  ];

  return (
    <div
      className="select-none flex flex-col items-center gap-1.5"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={stageRef}
        className={`navcube-stage w-[76px] h-[76px] flex items-center justify-center rounded border border-[var(--cad-border)] bg-[var(--cad-panel)]/95 shadow-lg touch-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onPointerDown={(e) => handlePointerDown(e)}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="Drag to Orbit · Click Face to Snap View"
      >
        <div
          ref={cubeRef}
          className="navcube-cube relative w-[52px] h-[52px]"
          style={{
            transform: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)',
          }}
        >
          {faces.map((f) => (
            <div
              key={f.preset}
              onPointerDown={(e) => handlePointerDown(e, f.preset)}
              style={{ transform: f.transform }}
              className={`navcube-face absolute inset-0 flex items-center justify-center border text-[9px] font-mono-tabular font-semibold tracking-wider transition-colors ${
                f.accent
                  ? 'bg-[var(--cad-surface-alt)] border-[var(--cad-accent)]/70 text-[var(--cad-accent)] hover:bg-[var(--cad-accent)] hover:text-[var(--cad-accent-ink)]'
                  : 'bg-[var(--cad-surface)] border-[var(--cad-border-strong)] text-[var(--cad-text)] hover:bg-[var(--cad-accent)] hover:text-[var(--cad-accent-ink)]'
              }`}
            >
              {f.label}
            </div>
          ))}
        </div>
      </div>

      {/* Quick ISO & Projection Bar */}
      <div className="flex items-center gap-px bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded p-0.5 shadow-md">
        <button
          type="button"
          onClick={() => onSelectPreset('iso')}
          title="Isometric 3D View"
          className="px-1.5 py-0.5 text-[10px] font-mono-tabular text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)] rounded-[2px]"
        >
          ISO
        </button>
        <button
          type="button"
          onClick={onToggleOrtho}
          title="Toggle Perspective / Orthographic (O)"
          className={`px-1.5 py-0.5 text-[10px] font-mono-tabular rounded-[2px] ${
            orthographic
              ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
              : 'text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
          }`}
        >
          {orthographic ? 'ORTHO' : 'PERSP'}
        </button>
      </div>
    </div>
  );
});
