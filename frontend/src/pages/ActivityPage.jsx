import React, { useEffect, useState } from 'react';
import { Clock, Bot } from 'lucide-react';
import api from '../services/api';
import { SecurityBadge } from '../components/security/SecurityBadge';

export default function ActivityPage() {
  const [tasks, setTasks] = useState([]);
  const [audit, setAudit] = useState([]);
  const [tab, setTab] = useState('tasks');

  useEffect(() => {
    api.get('/execution/tasks').then((r) => setTasks(r.data.data || [])).catch(() => {});
    api.get('/security/audit?limit=60').then((r) => setAudit(r.data.data || [])).catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold">Activity</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">Recent agent executions and audit records.</p>
        </div>
        <div className="flex rounded-lg bg-[var(--bg-subtle)] p-1 text-xs">
          <button onClick={() => setTab('tasks')} className={`px-3 py-1 rounded-md font-medium cursor-pointer ${tab === 'tasks' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>Tasks</button>
          <button onClick={() => setTab('audit')} className={`px-3 py-1 rounded-md font-medium cursor-pointer ${tab === 'audit' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>Audit Log</button>
        </div>
      </div>

      <div className="surface rounded-xl divide-y divide-[var(--border-subtle)] overflow-hidden">
        {tab === 'tasks' ? (
          tasks.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">No tasks executed yet.</p>
          ) : (
            tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{t.inputPrompt}</div>
                  <div className="mt-1 flex items-center gap-3 text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1"><Bot className="h-3 w-3" />{t.agent?.name || 'Assistant'}</span>
                    <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(t.createdAt).toLocaleString()}</span>
                    <span className="capitalize">{t.status}</span>
                  </div>
                </div>
                <SecurityBadge status={t.securitySummary?.status || 'safe'} score={t.securitySummary?.highestRisk} />
              </div>
            ))
          )
        ) : audit.length === 0 ? (
          <p className="p-8 text-center text-sm text-[var(--text-muted)]">No audit events recorded.</p>
        ) : (
          audit.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-4 px-5 py-3 text-xs">
              <div className="min-w-0">
                <div className="font-mono font-medium">{a.action}</div>
                <div className="text-[var(--text-muted)] mt-0.5">{a.actorType} · {a.resourceType || '—'} · {new Date(a.createdAt).toLocaleString()}</div>
              </div>
              <SecurityBadge status={a.status?.toUpperCase() === 'BLOCK' ? 'BLOCK' : a.status?.toUpperCase() === 'ESCALATE' ? 'ESCALATE' : 'ALLOW'} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
