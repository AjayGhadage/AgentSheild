import React, { useEffect, useState, useCallback } from 'react';
import { Wrench } from 'lucide-react';
import api from '../services/api';
import { SecurityBadge } from '../components/security/SecurityBadge';

export default function ToolsPage() {
  const [tools, setTools] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/tools');
      setTools(data.data || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setRule = async (toolId, effect) => {
    setError('');
    try {
      await api.post('/tools/permissions', { toolId, effect });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const getCurrentEffect = (tool) => {
    const orgPerm = (tool.permissions || []).find((p) => !p.agentId && p.isActive);
    if (orgPerm) return orgPerm.effect;
    return tool.requiresApprovalByDefault ? 'require_approval' : 'allow';
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-xl font-semibold">Tools</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">Manage registered agent tools and organization-wide permission gates.</p>
      </div>

      {error && <div className="mb-4 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">{error}</div>}

      <div className="surface rounded-xl divide-y divide-[var(--border-subtle)] overflow-hidden">
        {tools.map((t) => {
          const effect = getCurrentEffect(t);
          return (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  <Wrench className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{t.name}</span>
                    <code className="text-[11px] font-mono text-[var(--text-muted)]">{t.key}</code>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{t.description}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <SecurityBadge status={effect === 'deny' ? 'BLOCK' : effect === 'require_approval' ? 'ESCALATE' : 'ALLOW'} />
                <select
                  value={effect}
                  onChange={(e) => setRule(t.id, e.target.value)}
                  className="input-clean px-2.5 py-1.5 text-xs cursor-pointer"
                >
                  <option value="allow">Allow</option>
                  <option value="require_approval">Require approval</option>
                  <option value="deny">Deny</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
