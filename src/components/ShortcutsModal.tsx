import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import { DEFAULT_SHORTCUTS, normalizeKeyCombo } from '../engine/shortcuts';
import { ShortcutBinding } from '../types/cad';

interface ShortcutsModalProps {
  open: boolean;
  shortcuts: ShortcutBinding[];
  onUpdateShortcuts: (next: ShortcutBinding[]) => void;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  shortcuts,
  onUpdateShortcuts,
  onClose,
}) => {
  const [capturingId, setCapturingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !capturingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingId(null);
        return;
      }
      const combo = normalizeKeyCombo(e);
      if (!combo) return;
      onUpdateShortcuts(
        shortcuts.map((s) =>
          s.id === capturingId ? { ...s, keyCombo: combo } : s,
        ),
      );
      setCapturingId(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, capturingId, shortcuts, onUpdateShortcuts]);

  useEffect(() => {
    if (!open || capturingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, capturingId, onClose]);

  if (!open) return null;

  const categories: Array<ShortcutBinding['category']> = [
    'Transform',
    'Edit',
    'View',
    'Project',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-md bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-2.5 border-b border-[var(--cad-border)] bg-[var(--cad-surface)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[var(--cad-accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--cad-text)]">
              Keyboard Shortcuts
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCapturingId(null);
                onUpdateShortcuts(DEFAULT_SHORTCUTS.map((d) => ({ ...d })));
              }}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[var(--cad-border)] bg-[var(--cad-panel)] hover:bg-[var(--cad-hover)] text-[11px] text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Shortcuts"
              className="p-1 rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          {categories.map((cat) => (
            <div key={cat} className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
                {cat}
              </h3>
              <div className="border border-[var(--cad-border)] rounded overflow-hidden divide-y divide-[var(--cad-border)]">
                {shortcuts
                  .filter((s) => s.category === cat)
                  .map((binding) => {
                    const isCapturing = capturingId === binding.id;
                    return (
                      <div
                        key={binding.id}
                        className="px-3 py-2 bg-[var(--cad-surface)] flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[var(--cad-text)]">
                          {binding.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCapturingId(isCapturing ? null : binding.id)
                          }
                          className={`min-w-[96px] px-2.5 py-1 rounded-[3px] text-[11px] font-mono-tabular border transition-colors ${
                            isCapturing
                              ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] border-[var(--cad-accent)] font-semibold'
                              : 'bg-[var(--cad-panel)] text-[var(--cad-text)] border-[var(--cad-border-strong)] hover:border-[var(--cad-accent)]'
                          }`}
                        >
                          {isCapturing ? 'Press key...' : binding.keyCombo}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
