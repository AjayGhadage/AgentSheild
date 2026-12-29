import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileCode2, FilePlus2, Trash2, ChevronDown, ChevronRight, RotateCcw, ExternalLink, Terminal, ShieldBan } from 'lucide-react';
import api from '../../services/api';

function UnifiedDiff({ diff }) {
  const lines = String(diff || '').split(/\r?\n/);
  return (
    <pre className="overflow-x-auto bg-[var(--bg-canvas)] p-2.5 font-mono text-[11px] leading-relaxed max-h-64">
      {lines.map((line, i) => {
        let cls = 'text-[var(--text-secondary)]';
        if (line.startsWith('+') && !line.startsWith('+++')) cls = 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400';
        else if (line.startsWith('-') && !line.startsWith('---')) cls = 'bg-red-500/12 text-red-700 dark:text-red-400';
        else if (line.startsWith('@@')) cls = 'text-[var(--text-muted)]';
        return (
          <div key={i} className={`px-2 ${cls}`}>
            {line || ' '}
          </div>
        );
      })}
    </pre>
  );
}

export function FileChangesCard({ fileChanges = [], onOpenFile = null }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState({});
  const [rolledBack, setRolledBack] = useState({});

  if (!fileChanges || fileChanges.length === 0) return null;

  const totalAdded = fileChanges.reduce((a, f) => a + (f.added || 0), 0);
  const totalRemoved = fileChanges.reduce((a, f) => a + (f.removed || 0), 0);

  const handleRollback = async (snapId) => {
    try {
      await api.post(`/projects/snapshots/${snapId}/rollback`);
      setRolledBack((p) => ({ ...p, [snapId]: true }));
    } catch {
      // ignore
    }
  };

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-2 text-xs">
        <span className="font-semibold text-[var(--text-primary)]">
          Files changed ({fileChanges.length})
        </span>
        <span className="font-mono text-[11px] flex items-center gap-2">
          <span className="text-emerald-600 dark:text-emerald-400">+{totalAdded}</span>
          <span className="text-red-600 dark:text-red-400">-{totalRemoved}</span>
        </span>
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {fileChanges.map((fc, idx) => {
          const key = fc.snapshotId || `${fc.path}-${idx}`;
          const isOpen = Boolean(expanded[key]);
          const Icon = fc.operation === 'create' ? FilePlus2 : fc.operation === 'delete' ? Trash2 : FileCode2;
          return (
            <div key={key}>
              <div
                onClick={() => setExpanded((p) => ({ ...p, [key]: !p[key] }))}
                className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
                  <Icon className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                  <span className="font-mono font-medium truncate">{fc.path}</span>
                  <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] capitalize text-[var(--text-muted)]">
                    {rolledBack[fc.snapshotId] ? 'rolled back' : fc.operation}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="font-mono text-[11px]">
                    <span className="text-emerald-600 dark:text-emerald-400">+{fc.added || 0}</span>{' '}
                    <span className="text-red-600 dark:text-red-400">-{fc.removed || 0}</span>
                  </span>
                  {(fc.projectId || onOpenFile) && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onOpenFile) onOpenFile(fc.path);
                        else navigate(`/projects/${fc.projectId}?file=${encodeURIComponent(fc.path)}`);
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      title="Open in editor"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {fc.snapshotId && !rolledBack[fc.snapshotId] && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleRollback(fc.snapshotId); }}
                      className="text-[var(--text-muted)] hover:text-[var(--warning)] cursor-pointer"
                      title="Rollback change"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {isOpen && fc.unifiedDiff && <UnifiedDiff diff={fc.unifiedDiff} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CommandsRunCard({ commandsRun = [] }) {
  if (!commandsRun || commandsRun.length === 0) return null;
  return (
    <div className="mt-2.5 overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)]">
      {commandsRun.map((c, i) => (
        <div key={i} className="p-3 text-xs border-b last:border-b-0 border-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 font-mono font-medium">
              <Terminal className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              {c.command}
            </span>
            <span className={`text-[11px] font-mono ${c.exitCode === 0 ? 'text-[var(--accent-text)]' : 'text-[var(--danger)]'}`}>
              exit {c.exitCode} · {c.sandboxMode} · {c.durationMs}ms
            </span>
          </div>
          {(c.stdout || c.stderr) && (
            <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-[var(--text-secondary)]">
              {c.stdout || c.stderr}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}

export function BlockedActionsCard({ blockedActions = [] }) {
  if (!blockedActions || blockedActions.length === 0) return null;
  return (
    <div className="mt-2.5 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-3 space-y-1.5 text-xs">
      <div className="font-semibold text-[var(--danger)] flex items-center gap-1.5">
        <ShieldBan className="h-3.5 w-3.5" />
        AgentShield blocked {blockedActions.length} unsafe action(s)
      </div>
      {blockedActions.map((b, i) => (
        <div key={i} className="text-[var(--text-secondary)]">
          <code className="font-mono">{b.action} {b.target}</code> — {b.reason}
        </div>
      ))}
    </div>
  );
}
