import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, ScanSearch, Check, X, Play, FileWarning, Plus, Database } from 'lucide-react';
import api from '../services/api';
import { SecurityBadge } from '../components/security/SecurityBadge';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'incidents', label: 'Incidents' },
  { id: 'policies', label: 'Policies' },
  { id: 'lab', label: 'Attack Lab' },
  { id: 'knowledge', label: 'Memory & RAG' },
];

export default function SecurityPage() {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [scanInput, setScanInput] = useState({ targetType: 'prompt', content: '', resource: '', command: '' });
  const [scanResult, setScanResult] = useState(null);
  const [labData, setLabData] = useState({ tests: [], latestScorecard: null, results: null });
  const [runningLab, setRunningLab] = useState(false);
  const [newPolicy, setNewPolicy] = useState({ name: '', mode: 'enforce' });
  const [ragDocs, setRagDocs] = useState([]);
  const [ragInput, setRagInput] = useState({ title: '', content: '' });
  const [memoryList, setMemoryList] = useState([]);
  const [agentsList, setAgentsList] = useState([]);
  const [memInput, setMemInput] = useState({ agentId: '', memoryKey: 'user_preference', content: '' });
  const [memResult, setMemResult] = useState(null);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [ovRes, appRes, incRes, polRes, labRes, docsRes, memRes, agRes] = await Promise.all([
        api.get('/security/overview'),
        api.get('/security/approvals'),
        api.get('/security/incidents'),
        api.get('/security/policies'),
        api.get('/security/attack-lab/tests'),
        api.get('/knowledge/rag/documents'),
        api.get('/knowledge/memory'),
        api.get('/agents'),
      ]);
      setOverview(ovRes.data.data);
      setApprovals(appRes.data.data || []);
      setIncidents(incRes.data.data || []);
      setPolicies(polRes.data.data || []);
      setLabData((prev) => ({ ...prev, tests: labRes.data.data.tests || [], latestScorecard: labRes.data.data.latestScorecard }));
      setRagDocs(docsRes.data.data || []);
      setMemoryList(memRes.data.data || []);
      const ags = agRes.data.data || [];
      setAgentsList(ags);
      setMemInput((prev) => (prev.agentId ? prev : { ...prev, agentId: ags[0]?.id || '' }));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runScan = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post('/security/scanner/scan', scanInput);
      setScanResult(data.data);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const decideApproval = async (id, action) => {
    await api.post(`/security/approvals/${id}/decide`, { action });
    loadAll();
  };

  const updateIncident = async (id, status) => {
    await api.patch(`/security/incidents/${id}`, { status });
    loadAll();
  };

  const createPolicy = async (e) => {
    e.preventDefault();
    if (!newPolicy.name.trim()) return;
    await api.post('/security/policies', newPolicy);
    setNewPolicy({ name: '', mode: 'enforce' });
    loadAll();
  };

  const runAttackLab = async () => {
    setRunningLab(true);
    try {
      const { data } = await api.post('/security/attack-lab/run');
      setLabData((prev) => ({ ...prev, latestScorecard: data.data.scorecard, results: data.data.results }));
    } catch (err) {
      setError(err.message);
    } finally {
      setRunningLab(false);
    }
  };

  const ingestDoc = async (e) => {
    e.preventDefault();
    if (!ragInput.content.trim()) return;
    await api.post('/knowledge/rag/ingest', ragInput);
    setRagInput({ title: '', content: '' });
    loadAll();
  };

  const writeMemory = async (e) => {
    e.preventDefault();
    setError('');
    setMemResult(null);
    if (!memInput.agentId || !memInput.content.trim()) return;
    try {
      const { data } = await api.post('/knowledge/memory', memInput);
      setMemResult(data.security);
      setMemInput((prev) => ({ ...prev, content: '' }));
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const summary = overview?.summary;

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-5">
        <h1 className="text-xl font-semibold">Security</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">Continuous runtime protection, policies, approvals, and scanner testing.</p>
      </div>

      {/* Minimal segmented tabs */}
      <div className="mb-6 flex flex-wrap gap-1 border-b border-[var(--border-color)]">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
              tab === t.id
                ? 'border-[var(--accent)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
            {t.id === 'approvals' && summary?.pendingApprovals > 0 && (
              <span className="ml-1.5 rounded-full bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] text-[var(--warning)]">
                {summary.pendingApprovals}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && <div className="mb-4 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">{error}</div>}

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="surface rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Inspections (7d)</div>
              <div className="mt-1 text-2xl font-semibold">{summary?.totalEvents7d ?? 0}</div>
            </div>
            <div className="surface rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Blocked (7d)</div>
              <div className="mt-1 text-2xl font-semibold text-[var(--danger)]">{summary?.blocked7d ?? 0}</div>
            </div>
            <div className="surface rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Pending approvals</div>
              <div className="mt-1 text-2xl font-semibold text-[var(--warning)]">{summary?.pendingApprovals ?? 0}</div>
            </div>
            <div className="surface rounded-xl p-4">
              <div className="text-xs text-[var(--text-muted)]">Scorecard</div>
              <div className="mt-1 text-2xl font-semibold text-[var(--accent)]">
                {summary?.scorecard ? `${summary.scorecard.grade} (${summary.scorecard.overallScore}%)` : '—'}
              </div>
            </div>
          </div>

          <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
            <div className="px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Recent security events</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                ML Service: {summary?.mlServiceOnline ? 'Connected' : 'Rule engines active (ML optional)'}
              </span>
            </div>
            {(overview?.recentEvents || []).length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)] flex flex-col items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[var(--accent)]" />
                No threats detected yet. Protection is active.
              </div>
            ) : (
              overview.recentEvents.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{e.title}</div>
                    <div className="text-[var(--text-muted)] mt-0.5">{e.eventType} · risk {Math.round(e.riskScore || 0)} · {new Date(e.createdAt).toLocaleString()}</div>
                  </div>
                  <SecurityBadge status={e.decision || 'ALLOW'} score={e.riskScore} />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'scanner' && (
        <div className="space-y-5">
          <form onSubmit={runScan} className="surface rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <ScanSearch className="h-4 w-4 text-[var(--accent)]" />
              Scanner Mode tests inputs using the exact same AgentShield engines without affecting live agents.
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <select value={scanInput.targetType} onChange={(e) => setScanInput({ ...scanInput, targetType: e.target.value })} className="input-clean px-3 py-2 text-sm">
                <option value="prompt">Prompt / User input</option>
                <option value="document">Document / RAG content</option>
                <option value="tool">Tool request / Command</option>
                <option value="config">Agent configuration / Secret check</option>
              </select>
              {scanInput.targetType === 'tool' && (
                <input value={scanInput.command} onChange={(e) => setScanInput({ ...scanInput, command: e.target.value })} className="input-clean px-3 py-2 text-sm font-mono" placeholder="e.g. npm test && rm -rf /" />
              )}
            </div>
            {scanInput.targetType !== 'tool' && (
              <textarea
                rows={4}
                value={scanInput.content}
                onChange={(e) => setScanInput({ ...scanInput, content: e.target.value })}
                className="input-clean w-full px-3 py-2 text-sm"
                placeholder="Paste prompt, document text, or configuration to inspect…"
              />
            )}
            <button type="submit" className="btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">Run security scan</button>
          </form>

          {scanResult && (
            <div className="surface rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">Risk Score: {scanResult.riskScore}/100 ({scanResult.riskLevel})</div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">{scanResult.reason}</div>
                </div>
                <SecurityBadge status={scanResult.decision} score={scanResult.riskScore} />
              </div>
              {scanResult.formula && <div className="text-[11px] font-mono text-[var(--text-muted)]">Formula: {scanResult.formula}</div>}
              {scanResult.findings?.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  {scanResult.findings.map((f, i) => (
                    <div key={i} className="rounded-lg bg-[var(--bg-canvas)] p-3 text-xs">
                      <div className="font-medium">{f.title} <span className="text-[var(--text-muted)] font-mono">({f.ruleId})</span></div>
                      <div className="text-[var(--text-secondary)] mt-0.5">{f.explanation}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'approvals' && (
        <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
          {approvals.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">No approval requests.</p>
          ) : (
            approvals.map((a) => (
              <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm">{a.operationType} — <code className="text-xs font-mono">{a.resource}</code></div>
                  <div className="text-[var(--text-muted)] mt-0.5">{a.reason} · bound hash {a.requestHash.slice(0, 12)}… · status: {a.status}</div>
                </div>
                {a.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button onClick={() => decideApproval(a.id, 'approved')} className="btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-medium cursor-pointer">
                      <Check className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button onClick={() => decideApproval(a.id, 'denied')} className="rounded-lg border border-[var(--danger)]/30 text-[var(--danger)] px-3 py-1.5 font-medium inline-flex items-center gap-1 cursor-pointer">
                      <X className="h-3.5 w-3.5" /> Deny
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'incidents' && (
        <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
          {incidents.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-muted)]">No open incidents.</p>
          ) : (
            incidents.map((inc) => (
              <div key={inc.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm flex items-center gap-2">
                    <FileWarning className="h-4 w-4 text-[var(--danger)]" /> {inc.title}
                  </div>
                  <div className="text-[var(--text-muted)] mt-0.5">{inc.description}</div>
                </div>
                <select value={inc.status} onChange={(e) => updateIncident(inc.id, e.target.value)} className="input-clean px-2.5 py-1.5 text-xs cursor-pointer">
                  <option value="open">Open</option>
                  <option value="investigating">Investigating</option>
                  <option value="contained">Contained</option>
                  <option value="resolved">Resolved</option>
                  <option value="false_positive">False positive</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'policies' && (
        <div className="space-y-4">
          <form onSubmit={createPolicy} className="surface rounded-xl p-4 flex flex-wrap items-center gap-3">
            <input required value={newPolicy.name} onChange={(e) => setNewPolicy({ ...newPolicy, name: e.target.value })} placeholder="New policy name" className="input-clean flex-1 px-3 py-2 text-sm" />
            <select value={newPolicy.mode} onChange={(e) => setNewPolicy({ ...newPolicy, mode: e.target.value })} className="input-clean px-3 py-2 text-sm">
              <option value="enforce">Enforce</option>
              <option value="strict">Strict</option>
              <option value="monitor">Monitor</option>
            </select>
            <button type="submit" className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
              <Plus className="h-4 w-4" /> Create policy
            </button>
          </form>
          <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
            {policies.map((p) => (
              <div key={p.id} className="p-4 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium">{p.name} {p.isDefault && <span className="ml-2 text-[10px] rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] px-2 py-0.5">Default</span>}</div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">{p.description || `Mode: ${p.mode}`} · fail-closed: {p.failClosedOnSensitive ? 'yes' : 'no'}</div>
                </div>
                <span className="text-xs uppercase font-medium text-[var(--text-secondary)]">{p.mode}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'lab' && (
        <div className="space-y-5">
          <div className="surface rounded-xl p-5 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold">Attack Simulation Lab</div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">
                {labData.tests.length} built-in scenarios · Latest grade:{' '}
                {labData.latestScorecard ? `${labData.latestScorecard.grade} (${labData.latestScorecard.overallScore}%)` : 'Not run yet'}
              </div>
            </div>
            <button disabled={runningLab} onClick={runAttackLab} className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
              <Play className="h-4 w-4" /> {runningLab ? 'Running…' : 'Run all tests'}
            </button>
          </div>
          {labData.results && (
            <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
              {labData.results.map((r) => (
                <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-[var(--text-muted)]">{r.category} · expected {r.expectedDecision}, got {r.actualDecision}</div>
                  </div>
                  <SecurityBadge status={r.passed ? 'ALLOW' : 'BLOCK'} score={r.riskScore} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'knowledge' && (
        <div className="space-y-6">
          <div className="grid md:grid-cols-2 gap-5">
            <form onSubmit={ingestDoc} className="surface rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                <Database className="h-4 w-4 text-[var(--accent)]" /> Ingest Document into RAG
              </div>
              <input value={ragInput.title} onChange={(e) => setRagInput({ ...ragInput, title: e.target.value })} placeholder="Document title" className="input-clean w-full px-3 py-2 text-sm" />
              <textarea rows={3} required value={ragInput.content} onChange={(e) => setRagInput({ ...ragInput, content: e.target.value })} placeholder="Paste safe or poisoned document text…" className="input-clean w-full px-3 py-2 text-sm" />
              <button type="submit" className="btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">Inspect &amp; ingest</button>
            </form>

            <form onSubmit={writeMemory} className="surface rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--accent)]" /> Write Agent Memory (Poisoning Guard)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={memInput.agentId} onChange={(e) => setMemInput({ ...memInput, agentId: e.target.value })} className="input-clean px-2.5 py-2 text-xs">
                  {agentsList.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <input required value={memInput.memoryKey} onChange={(e) => setMemInput({ ...memInput, memoryKey: e.target.value })} placeholder="memory key" className="input-clean px-2.5 py-2 text-xs font-mono" />
              </div>
              <textarea rows={3} required value={memInput.content} onChange={(e) => setMemInput({ ...memInput, content: e.target.value })} placeholder="Try safe fact or poisoned instruction…" className="input-clean w-full px-3 py-2 text-sm" />
              <div className="flex items-center justify-between gap-2">
                <button type="submit" className="btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">Inspect &amp; save</button>
                {memResult && <SecurityBadge status={memResult.decision} score={memResult.riskScore} />}
              </div>
              {memResult && <p className="text-[11px] text-[var(--text-muted)]">{memResult.reason}</p>}
            </form>
          </div>

          <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
            <div className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">RAG Documents ({ragDocs.length})</div>
            {ragDocs.map((d) => (
              <div key={d.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium">{d.title}</div>
                  <div className="text-[var(--text-muted)]">{d.classification} · status: {d.status} · chunks: {d.chunks?.length || 0}</div>
                </div>
                <SecurityBadge status={d.status === 'approved' ? 'ALLOW' : 'BLOCK'} score={d.riskScore} />
              </div>
            ))}
          </div>

          <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
            <div className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Protected Agent Memory ({memoryList.length})</div>
            {memoryList.map((m) => (
              <div key={m.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-mono font-medium">{m.memoryKey}</div>
                  <div className="text-[var(--text-muted)]">{m.status === 'quarantined' ? m.quarantineReason : m.content.slice(0, 120)}</div>
                </div>
                <SecurityBadge status={m.status === 'active' ? 'ALLOW' : 'BLOCK'} score={m.riskScore} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
