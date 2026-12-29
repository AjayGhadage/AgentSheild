import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import {
  FolderPlus,
  Folder,
  FileCode2,
  Save,
  Play,
  RotateCcw,
  Plus,
  Trash2,
  History,
  Terminal,
  RefreshCw,
  X,
  PanelLeft,
  PanelRight,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import api from '../services/api';
import { useWorkspace } from '../context/WorkspaceContext';
import { useTheme } from '../context/ThemeContext';
import { SecurityBadge } from '../components/security/SecurityBadge';
import AgentChatPane from '../components/workspace/AgentChatPane';
import FolderPickerModal from '../components/workspace/FolderPickerModal';

function getFileBadge(filePath = '') {
  const name = filePath.toLowerCase();
  if (name.endsWith('.js') || name.endsWith('.mjs') || name.endsWith('.cjs') || name.endsWith('.jsx')) return { label: 'JS', color: 'text-amber-500' };
  if (name.endsWith('.ts') || name.endsWith('.tsx')) return { label: 'TS', color: 'text-sky-500' };
  if (name.endsWith('.json')) return { label: '{}', color: 'text-yellow-500' };
  if (name.endsWith('.html')) return { label: '<>', color: 'text-orange-500' };
  if (name.endsWith('.css')) return { label: '#', color: 'text-blue-500' };
  if (name.endsWith('.py')) return { label: 'PY', color: 'text-emerald-500' };
  if (name.endsWith('.md')) return { label: 'MD', color: 'text-[var(--text-muted)]' };
  return null;
}

function guessLanguage(filePath = '') {
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs') || filePath.endsWith('.cjs') || filePath.endsWith('.jsx')) return 'javascript';
  if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) return 'typescript';
  if (filePath.endsWith('.json')) return 'json';
  if (filePath.endsWith('.py')) return 'python';
  if (filePath.endsWith('.md')) return 'markdown';
  if (filePath.endsWith('.css')) return 'css';
  if (filePath.endsWith('.html')) return 'html';
  return 'plaintext';
}

export default function ProjectsPage() {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { projects, refreshWorkspaceData, setSelectedProjectId } = useWorkspace();
  const { isDark } = useTheme();
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  const [showAdd, setShowAdd] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newProject, setNewProject] = useState({ name: '', rootPath: '', description: '' });
  const [activeProject, setActiveProject] = useState(null);
  const [tree, setTree] = useState([]);
  const [collapsedDirs, setCollapsedDirs] = useState({});
  const [openTabs, setOpenTabs] = useState([]); // [{ path, content, dirty }]
  const [activeTabPath, setActiveTabPath] = useState(null);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [command, setCommand] = useState('node --test');
  const [cmdOutput, setCmdOutput] = useState(null);
  const [showTerminal, setShowTerminal] = useState(false);
  const [snapshots, setSnapshots] = useState([]);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  const openProject = useCallback(async (id) => {
    if (!id) {
      setActiveProject(null);
      return;
    }
    try {
      const [projRes, treeRes, snapRes] = await Promise.all([
        api.get(`/projects/${id}`),
        api.get(`/projects/${id}/tree?maxDepth=5`),
        api.get(`/projects/${id}/snapshots`),
      ]);
      setActiveProject(projRes.data.data);
      setSelectedProjectId(id);
      setTree(treeRes.data.data?.tree || []);
      setSnapshots(snapRes.data.data || []);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [setSelectedProjectId]);

  useEffect(() => {
    if (projectId) openProject(projectId);
    else {
      setActiveProject(null);
      setOpenTabs([]);
      setActiveTabPath(null);
    }
  }, [projectId, openProject]);

  const openFile = useCallback(async (relPath, forceReload = false) => {
    if (!projectId || !relPath) return;
    if (!forceReload && openTabs.some((t) => t.path === relPath)) {
      setActiveTabPath(relPath);
      return;
    }
    setError('');
    try {
      const { data } = await api.get(`/projects/${projectId}/file?path=${encodeURIComponent(relPath)}`);
      const content = data.data.content || '';
      setOpenTabs((prev) => {
        const exists = prev.find((t) => t.path === relPath);
        if (exists) return prev.map((t) => (t.path === relPath ? { ...t, content, dirty: false } : t));
        return [...prev, { path: relPath, content, dirty: false }];
      });
      setActiveTabPath(relPath);
    } catch (err) {
      setError(err.message);
    }
  }, [projectId, openTabs]);

  useEffect(() => {
    const fileParam = searchParams.get('file');
    if (fileParam && projectId) openFile(fileParam, true);
  }, [searchParams, projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open first file when opening a project so the middle editor feels alive immediately (like Antigravity!)
  useEffect(() => {
    if (!projectId || activeTabPath || tree.length === 0) return;
    const findFirstFile = (nodes) => {
      for (const n of nodes) {
        if (n.type === 'file' && !n.protected) return n.path;
        if (n.children) {
          const hit = findFirstFile(n.children);
          if (hit) return hit;
        }
      }
      return null;
    };
    const first = findFirstFile(tree);
    if (first) openFile(first, true);
  }, [projectId, tree, activeTabPath]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live reload tree + changed file the instant the right-side Agent edits a file!
  const handleAgentFileChanged = useCallback(async (fc) => {
    if (!projectId) return;
    await openProject(projectId);
    if (fc?.path) {
      openFile(fc.path, true);
    }
  }, [projectId, openProject, openFile]);

  const activeTab = openTabs.find((t) => t.path === activeTabPath) || null;

  const updateActiveContent = (value) => {
    setOpenTabs((prev) => prev.map((t) => (t.path === activeTabPath ? { ...t, content: value ?? '', dirty: true } : t)));
  };

  const closeTab = (relPath, e) => {
    e.stopPropagation();
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t.path !== relPath);
      if (activeTabPath === relPath) {
        setActiveTabPath(next[next.length - 1]?.path || null);
      }
      return next;
    });
  };

  const saveFile = useCallback(async () => {
    if (!activeProject || !activeTab) return;
    setError('');
    try {
      await api.put(`/projects/${activeProject.id}/file`, { path: activeTab.path, content: activeTab.content });
      setOpenTabs((prev) => prev.map((t) => (t.path === activeTab.path ? { ...t, dirty: false } : t)));
      setStatusMsg(`Saved`);
      setTimeout(() => setStatusMsg(''), 1800);
      openProject(activeProject.id);
    } catch (err) {
      setError(err.message);
    }
  }, [activeProject, activeTab, openProject]);

  // Ctrl+S / Cmd+S save shortcut inside IDE
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && activeTab) {
        e.preventDefault();
        saveFile();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, saveFile]);

  const createFile = async (e) => {
    e?.preventDefault();
    if (!activeProject || !newFileName.trim()) return;
    setError('');
    try {
      const target = newFileName.trim();
      await api.put(`/projects/${activeProject.id}/file`, { path: target, content: '' });
      setNewFileName('');
      setShowNewFile(false);
      await openProject(activeProject.id);
      await openFile(target, true);
    } catch (err) {
      setError(err.message);
    }
  };

  const runCommand = async () => {
    if (!activeProject || !command.trim()) return;
    setError('');
    setShowTerminal(true);
    setCmdOutput({ running: true });
    try {
      const { data } = await api.post(`/projects/${activeProject.id}/exec`, { command });
      setCmdOutput(data.data.result);
    } catch (err) {
      setCmdOutput({ blocked: true, error: err.message });
    }
  };

  const rollback = async (snapshotId) => {
    setError('');
    try {
      const snap = snapshots.find((s) => s.id === snapshotId);
      await api.post(`/projects/snapshots/${snapshotId}/rollback`);
      setStatusMsg('Rolled back');
      setTimeout(() => setStatusMsg(''), 1800);
      await openProject(activeProject.id);
      if (snap?.relativePath) openFile(snap.relativePath, true);
    } catch (err) {
      setError(err.message);
    }
  };

  const openFolderDialog = () => setPickerOpen(true);

  const handleFolderPicked = async (proj) => {
    if (!proj?.id) return;
    await refreshWorkspaceData();
    navigate(`/projects/${proj.id}`);
  };

  const addProject = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post('/projects', newProject);
      setShowAdd(false);
      setNewProject({ name: '', rootPath: '', description: '' });
      await refreshWorkspaceData();
      navigate(`/projects/${data.data.id}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const removeProject = async (id, e) => {
    e.stopPropagation();
    await api.delete(`/projects/${id}`);
    await refreshWorkspaceData();
    if (projectId === id) navigate('/projects');
  };

  const renderTree = (nodes, depth = 0) =>
    nodes.map((node) => {
      const isDir = node.type === 'directory';
      const collapsed = Boolean(collapsedDirs[node.path]);
      return (
        <div key={node.path}>
          <div
            onClick={() => {
              if (isDir) setCollapsedDirs((p) => ({ ...p, [node.path]: !p[node.path] }));
              else openFile(node.path);
            }}
            className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs cursor-pointer transition-colors ${
              activeTabPath === node.path
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
          >
            {isDir ? (
              <>
                {collapsed ? <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" /> : <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />}
                <Folder className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
              </>
            ) : (
              (() => {
                const badge = getFileBadge(node.name);
                return badge ? (
                  <span className={`ml-3.5 w-4 shrink-0 text-center font-mono text-[9px] font-bold ${badge.color}`}>{badge.label}</span>
                ) : (
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 ml-3.5" />
                );
              })()
            )}
            <span className="truncate flex-1">{node.name}</span>
            {node.protected && <span className="text-[9px] text-[var(--warning)]">lock</span>}
          </div>
          {isDir && !collapsed && node.children && renderTree(node.children, depth + 1)}
        </div>
      );
    });

  // Project directory picker list when no projectId selected
  if (!projectId) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-xl font-semibold">Projects</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">Open any folder on your computer to launch the 3-pane IDE directly.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={openFolderDialog}
              className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
            >
              <FolderPlus className="h-4 w-4" />
              Open folder
            </button>
            <button
              onClick={() => setShowAdd((v) => !v)}
              className="btn-ghost rounded-lg border border-[var(--border-color)] px-3 py-2 text-xs font-medium cursor-pointer"
            >
              Enter path manually
            </button>
          </div>
        </div>
        {error && !showAdd && (
          <div className="mb-4 rounded-lg border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {showAdd && (
          <form onSubmit={addProject} className="surface rounded-xl p-5 mb-6 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Project name</label>
                <input required value={newProject.name} onChange={(e) => setNewProject({ ...newProject, name: e.target.value })} className="input-clean w-full px-3 py-2 text-sm" placeholder="Demo Auth Service" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Local folder path</label>
                <input required value={newProject.rootPath} onChange={(e) => setNewProject({ ...newProject, rootPath: e.target.value })} className="input-clean w-full px-3 py-2 text-sm font-mono" placeholder="C:\path\to\project" />
              </div>
            </div>
            {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="btn-ghost rounded-lg px-3 py-1.5 text-sm cursor-pointer">Cancel</button>
              <button type="submit" className="btn-primary rounded-lg px-4 py-1.5 text-sm font-medium cursor-pointer">Authorize folder</button>
            </div>
          </form>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          {projects.length === 0 ? (
            <div className="surface col-span-full rounded-xl p-10 text-center text-sm text-[var(--text-muted)]">
              No authorized projects yet. Click "Open folder" to pick one.
            </div>
          ) : (
            projects.map((p) => (
              <div
                key={p.id}
                onClick={() => navigate(`/projects/${p.id}`)}
                className="surface rounded-xl p-5 cursor-pointer hover:border-[var(--accent)]/50 transition-colors flex flex-col gap-2"
              >
                <div className="flex items-start justify-between">
                  <div className="font-medium text-sm">{p.name}</div>
                  <button onClick={(e) => removeProject(p.id, e)} className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="font-mono text-[11px] text-[var(--text-muted)] truncate">{p.rootPath}</div>
                <div className="mt-1 flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="capitalize">{p.projectType}</span>
                  <SecurityBadge status="safe" />
                </div>
              </div>
            ))
          )}
        </div>
        <FolderPickerModal open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={handleFolderPicked} />
      </div>
    );
  }

  // FULL 3-PANE ANTIGRAVITY IDE: [Left: Explorer] | [Center: Monaco Editor + Tabs + Terminal] | [Right: Live Agent Chat]
  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* LEFT PANE — Project File Structure */}
      {leftOpen && (
        <aside className="flex w-[225px] shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)]">
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-color)] px-2.5">
            <select
              value={projectId}
              onChange={(e) => navigate(`/projects/${e.target.value}`)}
              className="bg-transparent text-xs font-semibold truncate max-w-[130px] focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <div className="flex items-center gap-0.5">
              <button onClick={openFolderDialog} className="btn-ghost p-1 rounded cursor-pointer" title="Open another folder">
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => setShowNewFile((v) => !v)} className="btn-ghost p-1 rounded cursor-pointer" title="New file">
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => openProject(projectId)} className="btn-ghost p-1 rounded cursor-pointer" title="Refresh files">
                <RefreshCw className="h-3 w-3" />
              </button>
              <button onClick={() => setShowSnapshots((v) => !v)} className={`btn-ghost p-1 rounded cursor-pointer ${showSnapshots ? 'bg-[var(--bg-hover)] text-[var(--accent)]' : ''}`} title="History & rollback">
                <History className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {showNewFile && (
            <form onSubmit={createFile} className="p-2 border-b border-[var(--border-subtle)] flex gap-1">
              <input
                autoFocus
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="src/index.js"
                className="input-clean flex-1 px-2 py-1 text-xs font-mono"
              />
              <button type="submit" className="btn-primary rounded px-2 py-1 text-[11px] cursor-pointer">Add</button>
            </form>
          )}

          <div className="flex-1 overflow-y-auto p-1.5">
            {showSnapshots ? (
              <div className="space-y-2 p-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Change History</div>
                {snapshots.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">No edits recorded yet.</p>
                ) : (
                  snapshots.slice(0, 20).map((s) => (
                    <div key={s.id} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-[11px] space-y-1">
                      <div onClick={() => openFile(s.relativePath, true)} className="font-mono font-medium truncate cursor-pointer hover:text-[var(--accent-text)]">
                        {s.relativePath}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                        <span className="capitalize">{s.operation}</span>
                        {!s.rolledBack && s.operation !== 'rollback' && (
                          <button onClick={() => rollback(s.id)} className="inline-flex items-center gap-0.5 text-[var(--accent-text)] hover:underline cursor-pointer">
                            <RotateCcw className="h-2.5 w-2.5" /> Undo
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              renderTree(tree)
            )}
          </div>
        </aside>
      )}

      {/* CENTER PANE — Code Editor + Open Tabs + Collapsible Terminal */}
      <div className="flex flex-1 min-w-0 flex-col bg-[var(--bg-canvas)]">
        {/* Tabs & Controls */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface)] pr-2">
          <div className="flex items-center min-w-0 flex-1 overflow-x-auto h-full">
            <button onClick={() => setLeftOpen((v) => !v)} className="btn-ghost h-full px-2.5 border-r border-[var(--border-subtle)] cursor-pointer shrink-0" title="Toggle explorer">
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            {openTabs.length === 0 ? (
              <span className="px-3 text-xs text-[var(--text-muted)]">No file open</span>
            ) : (
              openTabs.map((tab) => {
                const name = tab.path.split('/').pop();
                const isActive = tab.path === activeTabPath;
                return (
                  <div
                    key={tab.path}
                    onClick={() => setActiveTabPath(tab.path)}
                    title={tab.path}
                    className={`group flex h-full shrink-0 items-center gap-2 border-r border-[var(--border-subtle)] px-3 text-xs cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] font-medium border-b-2 border-b-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <FileCode2 className="h-3 w-3 shrink-0" />
                    <span className="font-mono text-[11px]">{name}{tab.dirty ? ' •' : ''}</span>
                    <button onClick={(e) => closeTab(tab.path, e)} className="opacity-50 hover:opacity-100 cursor-pointer">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-1.5 pl-2 shrink-0">
            {statusMsg && <span className="text-[11px] text-[var(--accent-text)]">{statusMsg}</span>}
            {error && <span className="text-[11px] text-[var(--danger)] truncate max-w-[140px]" title={error}>{error}</span>}
            {activeTab && (
              <button onClick={saveFile} disabled={!activeTab.dirty} className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer" title="Save (Ctrl+S)">
                <Save className="h-3 w-3" /> Save
              </button>
            )}
            <button onClick={() => setShowTerminal((v) => !v)} className={`btn-ghost rounded-md p-1.5 cursor-pointer ${showTerminal ? 'bg-[var(--bg-hover)] text-[var(--accent)]' : ''}`} title="Toggle terminal">
              <Terminal className="h-3.5 w-3.5" />
            </button>
            <button onClick={() => setRightOpen((v) => !v)} className={`btn-ghost rounded-md p-1.5 cursor-pointer ${rightOpen ? 'bg-[var(--bg-hover)] text-[var(--accent)]' : ''}`} title="Toggle Agent Chat">
              <PanelRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* File Breadcrumb */}
        {activeTab && (
          <div className="flex h-7 shrink-0 items-center px-3 text-[11px] font-mono text-[var(--text-muted)] border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/60">
            {activeTab.path}
          </div>
        )}

        {/* Monaco Code Editor */}
        <div className="flex-1 min-h-0">
          {activeTab ? (
            <Editor
              height="100%"
              language={guessLanguage(activeTab.path)}
              theme={isDark ? 'vs-dark' : 'light'}
              value={activeTab.content}
              onChange={updateActiveContent}
              onMount={(editor) => {
                editor.onDidChangeCursorPosition((e) => {
                  setCursorPos({ line: e.position.lineNumber, col: e.position.column });
                });
              }}
              options={{
                minimap: { enabled: true },
                fontSize: 13,
                fontFamily: 'JetBrains Mono, monospace',
                scrollBeyondLastLine: false,
                smoothScrolling: true,
                automaticLayout: true,
                padding: { top: 8 },
              }}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <FileCode2 className="h-6 w-6 opacity-40" />
              <span>Select a file from the left explorer to view and edit code</span>
            </div>
          )}
        </div>

        {/* Antigravity IDE Bottom Status Bar */}
        <div className="flex h-6 shrink-0 items-center justify-between border-t border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-[10px] font-mono text-[var(--text-muted)]">
          <div className="flex items-center gap-3">
            <span className="text-[var(--accent-text)] font-medium">● Protected</span>
            <span>{activeProject?.name}</span>
          </div>
          <div className="flex items-center gap-3">
            {activeTab && (
              <>
                <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
                <span>UTF-8</span>
                <span className="uppercase">{guessLanguage(activeTab.path)}</span>
              </>
            )}
          </div>
        </div>

        {/* Collapsible Sandboxed Terminal */}
        {showTerminal && (
          <div className="h-[180px] shrink-0 border-t border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-col">
            <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
              <Terminal className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runCommand()}
                className="input-clean flex-1 px-2.5 py-1 text-xs font-mono"
                placeholder="Approved command (e.g. node --test, npm test)"
              />
              <button onClick={runCommand} className="btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer">
                <Play className="h-3 w-3" /> Run
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px]">
              {!cmdOutput ? (
                <span className="text-[var(--text-muted)]">Sandbox ready (restricted-allowlist). Press Run to execute tests.</span>
              ) : cmdOutput.running ? (
                <span className="text-[var(--text-muted)]">Running in sandbox…</span>
              ) : cmdOutput.blocked ? (
                <span className="text-[var(--danger)]">Blocked: {cmdOutput.error}</span>
              ) : (
                <>
                  <div className="mb-1 text-[var(--text-muted)]">exit={cmdOutput.exitCode} · {cmdOutput.sandboxMode} · {cmdOutput.durationMs}ms</div>
                  <pre className="whitespace-pre-wrap text-[var(--text-secondary)]">{cmdOutput.stdout || cmdOutput.stderr || '(no output)'}</pre>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT PANE — Live Antigravity Agent Chat */}
      {rightOpen && (
        <aside className="w-[380px] shrink-0 border-l border-[var(--border-color)] flex flex-col overflow-hidden">
          <AgentChatPane
            project={activeProject}
            activeFilePath={activeTabPath}
            onOpenFile={(p) => openFile(p, true)}
            onFileChanged={handleAgentFileChanged}
          />
        </aside>
      )}
      <FolderPickerModal open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={handleFolderPicked} />
    </div>
  );
}
