import { ShortcutBinding } from '../types/cad';

const SHORTCUTS_STORAGE_KEY = 'formacad_shortcuts_v1';

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  {
    id: 'select',
    label: 'Select Tool',
    category: 'Transform',
    keyCombo: 'Q',
    defaultCombo: 'Q',
  },
  {
    id: 'translate',
    label: 'Move / Grab Tool',
    category: 'Transform',
    keyCombo: 'G',
    defaultCombo: 'G',
  },
  {
    id: 'rotate',
    label: 'Rotate Tool',
    category: 'Transform',
    keyCombo: 'R',
    defaultCombo: 'R',
  },
  {
    id: 'scale',
    label: 'Scale Tool',
    category: 'Transform',
    keyCombo: 'S',
    defaultCombo: 'S',
  },
  {
    id: 'toggle_edit',
    label: 'Toggle Object / Edit Mode',
    category: 'Edit',
    keyCombo: 'Tab',
    defaultCombo: 'Tab',
  },
  {
    id: 'duplicate',
    label: 'Duplicate Selected',
    category: 'Edit',
    keyCombo: 'Shift+D',
    defaultCombo: 'Shift+D',
  },
  {
    id: 'delete',
    label: 'Delete Selected',
    category: 'Edit',
    keyCombo: 'Delete',
    defaultCombo: 'Delete',
  },
  {
    id: 'undo',
    label: 'Undo Operation',
    category: 'Edit',
    keyCombo: 'Ctrl+Z',
    defaultCombo: 'Ctrl+Z',
  },
  {
    id: 'redo',
    label: 'Redo Operation',
    category: 'Edit',
    keyCombo: 'Ctrl+Y',
    defaultCombo: 'Ctrl+Y',
  },
  {
    id: 'focus',
    label: 'Focus Camera on Selected',
    category: 'View',
    keyCombo: 'F',
    defaultCombo: 'F',
  },
  {
    id: 'toggle_hud',
    label: 'Toggle Zen / Hide HUD',
    category: 'View',
    keyCombo: 'H',
    defaultCombo: 'H',
  },
  {
    id: 'toggle_ortho',
    label: 'Toggle Perspective / Ortho',
    category: 'View',
    keyCombo: 'O',
    defaultCombo: 'O',
  },
  {
    id: 'view_top',
    label: 'Top Orthographic View',
    category: 'View',
    keyCombo: '7',
    defaultCombo: '7',
  },
  {
    id: 'view_front',
    label: 'Front Orthographic View',
    category: 'View',
    keyCombo: '1',
    defaultCombo: '1',
  },
  {
    id: 'view_right',
    label: 'Right Orthographic View',
    category: 'View',
    keyCombo: '3',
    defaultCombo: '3',
  },
  {
    id: 'fullscreen',
    label: 'Fullscreen Viewport',
    category: 'View',
    keyCombo: 'Alt+F',
    defaultCombo: 'Alt+F',
  },
  {
    id: 'command_palette',
    label: 'Open Command Search',
    category: 'Project',
    keyCombo: 'Ctrl+K',
    defaultCombo: 'Ctrl+K',
  },
  {
    id: 'save_project',
    label: 'Save Project Snapshot',
    category: 'Project',
    keyCombo: 'Ctrl+S',
    defaultCombo: 'Ctrl+S',
  },
];

export function loadShortcuts(): ShortcutBinding[] {
  try {
    const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return DEFAULT_SHORTCUTS;
    const saved = JSON.parse(raw) as Record<string, string>;
    return DEFAULT_SHORTCUTS.map((def) => ({
      ...def,
      keyCombo: saved[def.id] || def.defaultCombo,
    }));
  } catch {
    return DEFAULT_SHORTCUTS;
  }
}

export function saveShortcuts(bindings: ShortcutBinding[]): void {
  try {
    const map: Record<string, string> = {};
    for (const b of bindings) {
      map[b.id] = b.keyCombo;
    }
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function normalizeKeyCombo(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  else if (key === 'Backspace') key = 'Backspace';

  if (
    key !== 'Control' &&
    key !== 'Shift' &&
    key !== 'Alt' &&
    key !== 'Meta'
  ) {
    parts.push(key);
  }
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const pressed = normalizeKeyCombo(e).toLowerCase();
  const target = combo.toLowerCase();
  if (target === 'delete' && (pressed === 'delete' || pressed === 'backspace')) {
    return true;
  }
  return pressed === target;
}
