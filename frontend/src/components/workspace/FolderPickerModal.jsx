import React, { useEffect, useState, useCallback } from 'react';
import { Folder, FolderOpen, ArrowUp, X, Loader2 } from 'lucide-react';
import api from '../../services/api';

export default function FolderPickerModal({ open, onClose, onSelect }) {
  const [currentPath, setCurrentPath] = useState('');
  const [parentPath, setParentPath] = useState(null);
  const [shortcuts, setShortcuts] = useState([]);
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');

  const loadDir = useCallback(async (targetPath = '') => {
    setLoading(true);
    setError('');
    try {
      const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
      const { data } = await api.get(`/projects/browse-dirs${qs}`);
      setCurrentPath(data.data.currentPath);
      setParentPath(data.data.parentPath);
      setShortcuts(data.data.shortcuts || []);
      setFolders(data.data.folders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) loadDir('');
  }, [open, loadDir]);

  if (!open) return null;

  const confirmOpen = async (target) => {
    const folderPath = target || currentPath;
    if (!folderPath) return;
    setOpening(true);
    setError('');
    try {
      const { data } = await api.post('/projects/open-folder', { rootPath: folderPath });
      onSelect(data.data.project);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="surface flex h-[520px] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-color)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
            <span className="text-sm font-semibold">Open Project Folder</span>
          </div>
          <button onClick={onClose} className="btn-ghost rounded-md p-1 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: Shortcuts + Directory list */}
        <div className="flex flex-1 min-h-0">
          {/* Quick access shortcuts */}
          <div className="w-[170px] shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-2 space-y-0.5 overflow-y-auto">
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Quick access</div>
            {shortcuts.map((s) => (
              <button
                key={s.path}
                onClick={() => loadDir(s.path)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer transition-colors ${
                  currentPath.toLowerCase() === s.path.toLowerCase()
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Folder className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{s.label}</span>
              </button>
            ))}
          </div>

          {/* Folder list */}
          <div className="flex flex-1 min-w-0 flex-col">
            <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
              <button
                disabled={!parentPath}
                onClick={() => parentPath && loadDir(parentPath)}
                className="btn-ghost rounded-md p-1.5 disabled:opacity-40 cursor-pointer"
                title="Go up"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <div className="flex-1 truncate rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)]" title={currentPath}>
                {currentPath}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {loading ? (
                <div className="flex h-full items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading folders…
                </div>
              ) : folders.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                  No subfolders here — click &ldquo;Open this folder&rdquo; below to use it.
                </div>
              ) : (
                folders.map((f) => (
                  <div
                    key={f.path}
                    onClick={() => loadDir(f.path)}
                    onDoubleClick={() => confirmOpen(f.path)}
                    className="group flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="h-4 w-4 text-[var(--accent)] shrink-0" />
                      <span className="truncate font-medium">{f.name}</span>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); confirmOpen(f.path); }}
                      className="opacity-0 group-hover:opacity-100 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)] cursor-pointer transition-opacity"
                    >
                      Open
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-color)] bg-[var(--bg-surface)] px-5 py-3">
          <div className="min-w-0 flex-1 text-xs text-[var(--danger)] truncate">{error}</div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={onClose} className="btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer">
              Cancel
            </button>
            <button
              disabled={opening || !currentPath}
              onClick={() => confirmOpen(currentPath)}
              className="btn-primary rounded-lg px-4 py-1.5 text-xs font-medium cursor-pointer"
            >
              {opening ? 'Opening…' : 'Open this folder'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
