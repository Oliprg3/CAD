import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, CornerDownLeft, Search, X } from 'lucide-react';

export interface CommandPaletteItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string;
  action: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  items,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.keywords && item.keywords.toLowerCase().includes(q)),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].action();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/55"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-md bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[var(--cad-border)] bg-[var(--cad-surface)]">
          <Search className="w-4 h-4 text-[var(--cad-accent)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, objects, cameras, layouts, commands..."
            className="flex-1 bg-transparent text-[13px] text-[var(--cad-text)] placeholder:text-[var(--cad-text-dim)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Search"
            className="p-1 rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-[54vh] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--cad-text-muted)]">
              No matching commands found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                    selected
                      ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)]'
                      : 'text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`text-[10px] font-mono-tabular uppercase px-1.5 py-0.5 rounded-[2px] border shrink-0 ${
                        selected
                          ? 'border-[var(--cad-accent-ink)]/30 bg-black/10 text-[var(--cad-accent-ink)]'
                          : 'border-[var(--cad-border)] bg-[var(--cad-surface)] text-[var(--cad-text-muted)]'
                      }`}
                    >
                      {item.category}
                    </span>
                    <span className="text-[12px] font-medium truncate">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.shortcut && (
                      <kbd
                        className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-[2px] border ${
                          selected
                            ? 'border-[var(--cad-accent-ink)]/35 bg-black/10'
                            : 'border-[var(--cad-border)] bg-[var(--cad-surface)] text-[var(--cad-text-muted)]'
                        }`}
                      >
                        {item.shortcut}
                      </kbd>
                    )}
                    {selected && <CornerDownLeft className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3 py-1.5 border-t border-[var(--cad-border)] bg-[var(--cad-surface)] flex items-center justify-between text-[10px] text-[var(--cad-text-dim)] font-mono-tabular">
          <span className="flex items-center gap-1">
            <Command className="w-3 h-3" />
            <span>Up/Down to navigate · Enter to execute · Esc to close</span>
          </span>
          <span>{filtered.length} actions</span>
        </div>
      </div>
    </div>
  );
};
