import React, { useEffect, useState } from 'react';
import {
  Camera,
  Copy,
  Folder,
  FolderPlus,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ProjectFolder,
  ProjectRecord,
  ScenePresetId,
} from '../types/cad';

interface ProjectManagerModalProps {
  open: boolean;
  folders: ProjectFolder[];
  projects: ProjectRecord[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, folderId: string, preset: ScenePresetId) => void;
  onDuplicateProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDeleteProject: (id: string) => void;
  onCreateFolder: (name: string) => void;
  onSaveSnapshot: (label: string) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onClose: () => void;
}

export const ProjectManagerModal: React.FC<ProjectManagerModalProps> = ({
  open,
  folders,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
  onCreateFolder,
  onSaveSnapshot,
  onRestoreSnapshot,
  onClose,
}) => {
  const [activeFolderId, setActiveFolderId] = useState<string>('all');
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectPreset, setNewProjectPreset] =
    useState<ScenePresetId>('empty_land');
  const [newFolderName, setNewFolderName] = useState('');
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (renamingId) setRenamingId(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, renamingId, onClose]);

  if (!open) return null;

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0];
  const visibleProjects =
    activeFolderId === 'all'
      ? projects
      : projects.filter((p) => p.folderId === activeFolderId);

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-md bg-[var(--cad-panel)] border border-[var(--cad-border-strong)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-2.5 border-b border-[var(--cad-border)] bg-[var(--cad-surface)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Folder className="w-4 h-4 text-[var(--cad-accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--cad-text)]">
              Workspace Projects &amp; Version Snapshots
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Project Manager"
            className="p-1 rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left Folders Sidebar */}
          <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-[var(--cad-border)] bg-[var(--cad-surface)] p-3 flex flex-col gap-2 overflow-y-auto">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
              Folders
            </span>
            <button
              type="button"
              onClick={() => setActiveFolderId('all')}
              className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between ${
                activeFolderId === 'all'
                  ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
                  : 'text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
              }`}
            >
              <span>All Projects</span>
              <span className="font-mono-tabular text-[11px]">
                {projects.length}
              </span>
            </button>

            {folders.map((f) => {
              const count = projects.filter((p) => p.folderId === f.id).length;
              const selected = activeFolderId === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFolderId(f.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs flex items-center justify-between ${
                    selected
                      ? 'bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] font-semibold'
                      : 'text-[var(--cad-text)] hover:bg-[var(--cad-hover)]'
                  }`}
                >
                  <span className="truncate">{f.name}</span>
                  <span className="font-mono-tabular text-[11px]">{count}</span>
                </button>
              );
            })}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFolderName.trim()) return;
                onCreateFolder(newFolderName.trim());
                setNewFolderName('');
              }}
              className="mt-2 pt-2 border-t border-[var(--cad-border)] flex gap-1"
            >
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder..."
                className="flex-1 min-w-0 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px] text-[var(--cad-text)] focus:outline-none focus:border-[var(--cad-accent)]"
              />
              <button
                type="submit"
                title="Create Folder"
                className="px-2 py-1 rounded bg-[var(--cad-panel)] border border-[var(--cad-border)] text-[var(--cad-accent)] hover:bg-[var(--cad-hover)]"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Center Projects List */}
          <div className="md:col-span-5 p-3 border-b md:border-b-0 md:border-r border-[var(--cad-border)] flex flex-col gap-3 overflow-y-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const targetFolder =
                  activeFolderId === 'all'
                    ? folders[0]?.id || 'folder_arch'
                    : activeFolderId;
                onCreateProject(
                  newProjectName.trim() || 'Untitled Design',
                  targetFolder,
                  newProjectPreset,
                );
                setNewProjectName('');
              }}
              className="p-2.5 rounded border border-[var(--cad-border)] bg-[var(--cad-surface)] space-y-2"
            >
              <span className="text-[11px] font-semibold text-[var(--cad-text)] block">
                New Project
              </span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Project name..."
                  className="flex-1 min-w-0 bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-2 py-1 text-xs text-[var(--cad-text)] focus:outline-none focus:border-[var(--cad-accent)]"
                />
                <select
                  value={newProjectPreset}
                  onChange={(e) =>
                    setNewProjectPreset(e.target.value as ScenePresetId)
                  }
                  className="bg-[var(--cad-panel)] border border-[var(--cad-border)] rounded px-2 py-1 text-[11px] text-[var(--cad-text)]"
                >
                  <option value="empty_land">Empty Green Land</option>
                  <option value="complex">Atrium Complex</option>
                  <option value="interior">Interior Suite</option>
                  <option value="tower">Timber Hall</option>
                  <option value="pavilion">Pavilion</option>
                  <option value="gears">Gear Rig</option>
                  <option value="blank">Blank Sheet</option>
                </select>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create</span>
                </button>
              </div>
            </form>

            <div className="space-y-1.5">
              {visibleProjects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    className={`p-2.5 rounded border transition-colors ${
                      isActive
                        ? 'bg-[var(--cad-surface-alt)] border-[var(--cad-accent)]'
                        : 'bg-[var(--cad-surface)] border-[var(--cad-border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {renamingId === proj.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (renameValue.trim()) {
                                onRenameProject(proj.id, renameValue.trim());
                              }
                              setRenamingId(null);
                            }}
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={() => {
                                if (renameValue.trim()) {
                                  onRenameProject(proj.id, renameValue.trim());
                                }
                                setRenamingId(null);
                              }}
                              className="w-full bg-[var(--cad-panel)] border border-[var(--cad-accent)] rounded px-1.5 py-0.5 text-xs text-[var(--cad-text)] focus:outline-none"
                            />
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProject(proj.id);
                              onClose();
                            }}
                            className="text-left w-full"
                          >
                            <div className="text-xs font-semibold text-[var(--cad-text)] truncate">
                              {proj.name}
                            </div>
                            <div className="text-[10px] font-mono-tabular text-[var(--cad-text-muted)] mt-0.5">
                              {proj.objects.length} obj ·{' '}
                              {proj.snapshots.length} snaps ·{' '}
                              {formatTime(proj.updatedAt)}
                            </div>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProject(proj.id);
                              onClose();
                            }}
                            className="px-2 py-1 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] text-[10px] font-semibold"
                          >
                            Open
                          </button>
                        )}
                        <button
                          type="button"
                          title="Rename Project"
                          onClick={() => {
                            setRenamingId(proj.id);
                            setRenameValue(proj.name);
                          }}
                          className="p-1 rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Duplicate Project"
                          onClick={() => onDuplicateProject(proj.id)}
                          className="p-1 rounded text-[var(--cad-text-muted)] hover:text-[var(--cad-text)] hover:bg-[var(--cad-hover)]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {projects.length > 1 && (
                          <button
                            type="button"
                            title="Delete Project"
                            onClick={() => onDeleteProject(proj.id)}
                            className="p-1 rounded text-[var(--cad-text-muted)] hover:text-[#D66D6D] hover:bg-[var(--cad-hover)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Active Project Snapshots */}
          <div className="md:col-span-4 p-3 flex flex-col gap-3 overflow-y-auto bg-[var(--cad-panel)]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cad-text)]">
              <History className="w-3.5 h-3.5 text-[var(--cad-accent)]" />
              <span>Version Snapshots</span>
            </div>
            {activeProject && (
              <>
                <div className="text-[11px] text-[var(--cad-text-muted)] truncate">
                  Active: {activeProject.name}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onSaveSnapshot(snapshotLabel.trim());
                    setSnapshotLabel('');
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Milestone label..."
                    className="flex-1 min-w-0 bg-[var(--cad-surface)] border border-[var(--cad-border)] rounded px-2 py-1 text-xs text-[var(--cad-text)] focus:outline-none focus:border-[var(--cad-accent)]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-[var(--cad-accent)] text-[var(--cad-accent-ink)] text-xs font-semibold flex items-center gap-1 shrink-0"
                  >
                    <Camera className="w-3 h-3" />
                    <span>Save</span>
                  </button>
                </form>

                <div className="space-y-1.5">
                  {activeProject.snapshots.length === 0 ? (
                    <p className="text-[11px] text-[var(--cad-text-dim)] py-4 text-center border border-dashed border-[var(--cad-border)] rounded">
                      No saved snapshots yet. Press Ctrl+S or Save above to
                      capture a restore point.
                    </p>
                  ) : (
                    activeProject.snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="p-2 rounded bg-[var(--cad-surface)] border border-[var(--cad-border)] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--cad-text)] truncate">
                            {snap.label}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-[var(--cad-text-muted)]">
                            {snap.objects.length} obj ·{' '}
                            {formatTime(snap.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreSnapshot(snap.id);
                            onClose();
                          }}
                          className="px-2 py-1 rounded border border-[var(--cad-border-strong)] bg-[var(--cad-panel)] hover:bg-[var(--cad-accent)] hover:text-[var(--cad-accent-ink)] text-[10px] font-medium flex items-center gap-1 shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
