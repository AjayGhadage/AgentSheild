import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  MessageSquare,
  FolderKanban,
  Bot,
  Wrench,
  Activity,
  Shield,
  Settings,
  PanelRight,
  Sun,
  Moon,
  LogOut,
  Plus,
  FileCode2,
  Folder,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { SecurityBadge } from '../components/security/SecurityBadge';
import api from '../services/api';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/chats', label: 'Chats', icon: MessageSquare },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/agents', label: 'Agents', icon: Bot },
  { to: '/tools', label: 'Tools', icon: Wrench },
  { to: '/activity', label: 'Activity', icon: Activity },
  { to: '/security', label: 'Security', icon: Shield },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export default function AppLayout() {
  const { user, organization, logout } = useAuth();
  const { preference, isDark, toggleTheme } = useTheme();
  const {
    selectedProject,
    contextOpen,
    setContextOpen,
    contextEvents,
    activeTaskSteps,
    pendingApprovalsCount,
  } = useWorkspace();
  const [tree, setTree] = useState([]);
  const location = useLocation();
  const navigate = useNavigate();

  const isIdeRoute = /^\/projects\/[^/]+/.test(location.pathname);

  useEffect(() => {
    if (isIdeRoute && contextOpen) setContextOpen(false);
  }, [isIdeRoute, contextOpen, setContextOpen]);

  useEffect(() => {
    if (!contextOpen || !selectedProject) return;
    api
      .get(`/projects/${selectedProject.id}/tree?maxDepth=2`)
      .then((res) => setTree(res.data.data?.tree || []))
      .catch(() => setTree([]));
  }, [contextOpen, selectedProject]);

  const renderTree = (nodes, depth = 0) =>
    nodes.slice(0, 24).map((node) => (
      <div key={node.path}>
        <div
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          onClick={() => navigate(`/projects/${selectedProject.id}?file=${encodeURIComponent(node.path)}`)}
        >
          {node.type === 'directory' ? (
            <Folder className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
          ) : (
            <FileCode2 className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
          )}
          <span className="truncate">{node.name}</span>
          {node.protected && <span className="ml-auto text-[10px] text-[var(--warning)]">locked</span>}
        </div>
        {node.children && node.children.length > 0 && renderTree(node.children, depth + 1)}
      </div>
    ));

  const pageTitle = NAV_ITEMS.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))?.label || 'Workspace';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Sidebar — Slim 48px VS Code / Antigravity Activity Bar inside IDE mode */}
      {isIdeRoute ? (
        <aside className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-[var(--border-color)] bg-[var(--bg-surface)] py-2.5">
          <div className="flex flex-col items-center gap-1.5 w-full">
            <button
              onClick={() => navigate('/')}
              className="mb-1 flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer"
              title="AgentShield AI"
            >
              <Shield className="h-4 w-4" />
            </button>
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={label}
                className={({ isActive }) =>
                  `relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`
                }
              >
                <Icon className="h-[18px] w-[18px]" />
                {label === 'Security' && pendingApprovalsCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--warning)]" />
                )}
              </NavLink>
            ))}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button onClick={toggleTheme} className="btn-ghost flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer" title={`Switch to ${isDark ? 'light' : 'dark'} theme`}>
              {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
            <button onClick={logout} className="btn-ghost flex h-9 w-9 items-center justify-center rounded-lg cursor-pointer" title="Sign out">
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          </div>
        </aside>
      ) : (
        <aside className="flex w-[228px] shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)]">
          <div className="flex h-13 items-center gap-2.5 px-4 border-b border-[var(--border-subtle)]">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
              <Shield className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight">AgentShield AI</div>
              <div className="truncate text-[11px] text-[var(--text-muted)]">{organization?.name || 'Workspace'}</div>
            </div>
          </div>

          <div className="px-3 pt-3 pb-2">
            <button
              onClick={() => navigate('/chats/new')}
              className="btn-primary flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              New chat
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
                {label === 'Security' && pendingApprovalsCount > 0 && (
                  <span className="ml-auto rounded-full bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                    {pendingApprovalsCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="border-t border-[var(--border-subtle)] p-3 flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
              {user?.fullName?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium">{user?.fullName}</div>
              <div className="truncate text-[11px] text-[var(--text-muted)]">{user?.email}</div>
            </div>
            <button onClick={toggleTheme} className="btn-ghost rounded-md p-1.5 cursor-pointer" title={`Theme (${preference})`}>
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button onClick={logout} className="btn-ghost rounded-md p-1.5 cursor-pointer" title="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </aside>
      )}

      {/* Center Workspace */}
      <div className="flex flex-1 min-w-0 flex-col">
        {!isIdeRoute && (
          <header className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface)] px-5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-sm font-medium text-[var(--text-primary)]">{pageTitle}</span>
              {selectedProject && (
                <button
                  onClick={() => navigate(`/projects/${selectedProject.id}`)}
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-[var(--text-muted)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] rounded-md px-2 py-1 cursor-pointer"
                  title="Open 3-pane IDE"
                >
                  <ChevronRight className="h-3 w-3" />
                  {selectedProject.name}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={toggleTheme} className="btn-ghost rounded-lg p-2 cursor-pointer" title={`Switch to ${isDark ? 'light' : 'dark'} theme`}>
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <SecurityBadge status={pendingApprovalsCount > 0 ? 'warning' : 'safe'} />
              <button
                onClick={() => setContextOpen((v) => !v)}
                className={`btn-ghost rounded-lg p-2 cursor-pointer ${contextOpen ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : ''}`}
                title="Toggle context panel"
              >
                <PanelRight className="h-4 w-4" />
              </button>
            </div>
          </header>
        )}

        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      {/* Optional Collapsible Right Context Panel (non-IDE routes only) */}
      {!isIdeRoute && contextOpen && (
        <aside className="w-[300px] shrink-0 border-l border-[var(--border-color)] bg-[var(--bg-surface)] flex flex-col overflow-hidden">
          <div className="flex h-13 items-center justify-between border-b border-[var(--border-subtle)] px-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Context</span>
            <button onClick={() => setContextOpen(false)} className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
              Hide
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-5">
            <section>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Project files</div>
              {selectedProject ? (
                tree.length > 0 ? renderTree(tree) : <p className="text-xs text-[var(--text-muted)] px-2">No files visible.</p>
              ) : (
                <p className="text-xs text-[var(--text-muted)] px-2">Select a project in Projects or Chat to inspect files.</p>
              )}
            </section>

            {activeTaskSteps.length > 0 && (
              <section>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Execution steps</div>
                <div className="space-y-1.5">
                  {activeTaskSteps.slice(-8).map((s, i) => (
                    <div key={s.id || i} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs">
                      <div className="font-medium truncate">{s.title}</div>
                      {s.decision && (
                        <div className="mt-1">
                          <SecurityBadge status={s.decision} score={s.riskScore} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Recent security</span>
                <button onClick={() => navigate('/security')} className="text-[11px] text-[var(--accent-text)] hover:underline cursor-pointer">
                  View all
                </button>
              </div>
              <div className="space-y-1.5">
                {contextEvents.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] px-2">No security events yet.</p>
                ) : (
                  contextEvents.map((e) => (
                    <div key={e.id} className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{e.title}</span>
                        <SecurityBadge status={e.decision || 'ALLOW'} compact />
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate">{e.eventType} · risk {Math.round(e.riskScore || 0)}</div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </aside>
      )}
    </div>
  );
}
