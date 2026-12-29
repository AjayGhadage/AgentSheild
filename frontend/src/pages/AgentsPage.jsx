import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bot, Plus, Pause, Play, Copy, Trash2, KeyRound, MessageSquare } from 'lucide-react';
import api from '../services/api';
import { useWorkspace } from '../context/WorkspaceContext';
import { SecurityBadge } from '../components/security/SecurityBadge';

export default function AgentsPage() {
  const { agents, refreshWorkspaceData, setSelectedAgentId } = useWorkspace();
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState([]);
  const [providers, setProviders] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [issuedKey, setIssuedKey] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    purpose: '',
    description: '',
    profileType: 'coding',
    agentSource: 'builtin',
    providerKey: 'ollama',
    modelName: '',
    instructions: '',
    securityPolicyId: '',
  });

  const loadMeta = useCallback(async () => {
    try {
      const [profRes, provRes, polRes] = await Promise.all([
        api.get('/agents/profiles'),
        api.get('/models/providers'),
        api.get('/security/policies'),
      ]);
      setProfiles(profRes.data.data || []);
      setProviders(provRes.data.data || []);
      setPolicies(polRes.data.data || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const applyProfile = (profileType) => {
    const p = profiles.find((x) => x.profileType === profileType);
    if (!p) return;
    setForm((prev) => ({
      ...prev,
      profileType,
      name: prev.name || p.name,
      purpose: p.purpose,
      description: p.description,
      instructions: p.instructions,
    }));
  };

  const submitAgent = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...form,
        securityPolicyId: form.securityPolicyId || null,
        modelName: form.modelName || null,
      };
      if (editingId) {
        await api.patch(`/agents/${editingId}`, payload);
      } else {
        await api.post('/agents', payload);
      }
      setShowForm(false);
      setEditingId(null);
      setForm({ name: '', purpose: '', description: '', profileType: 'coding', agentSource: 'builtin', providerKey: 'ollama', modelName: '', instructions: '', securityPolicyId: '' });
      await refreshWorkspaceData();
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleStatus = async (agent) => {
    await api.patch(`/agents/${agent.id}`, { status: agent.status === 'active' ? 'paused' : 'active' });
    refreshWorkspaceData();
  };

  const duplicateAgent = async (agent) => {
    await api.post(`/agents/${agent.id}/duplicate`);
    refreshWorkspaceData();
  };

  const deleteAgent = async (agent) => {
    await api.delete(`/agents/${agent.id}`);
    refreshWorkspaceData();
  };

  const issueSdkKey = async (agent) => {
    const { data } = await api.post(`/agents/${agent.id}/credentials`, { name: `${agent.name} SDK key` });
    setIssuedKey({ agentName: agent.name, apiKey: data.data.apiKey });
  };

  const startChat = (agent) => {
    setSelectedAgentId(agent.id);
    navigate('/chats/new');
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold">Agents</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">Create and configure built-in or external protected AI agents.</p>
        </div>
        <button
          onClick={() => { setShowForm((v) => !v); setEditingId(null); }}
          className="btn-primary inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New agent
        </button>
      </div>

      {issuedKey && (
        <div className="mb-5 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4 text-xs">
          <div className="font-semibold text-[var(--accent-text)] mb-1">External Agent API Key created for {issuedKey.agentName}</div>
          <p className="text-[var(--text-secondary)] mb-2">Copy this key now — it is hashed at rest and will not be shown again.</p>
          <code className="block rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-2.5 font-mono select-all">{issuedKey.apiKey}</code>
          <button onClick={() => setIssuedKey(null)} className="mt-2 text-[var(--accent-text)] hover:underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {showForm && (
        <form onSubmit={submitAgent} className="surface rounded-xl p-5 mb-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {profiles.map((p) => (
              <button
                type="button"
                key={p.profileType}
                onClick={() => applyProfile(p.profileType)}
                className={`rounded-full px-3 py-1 text-xs border cursor-pointer ${form.profileType === p.profileType ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]' : 'border-[var(--border-color)] text-[var(--text-secondary)]'}`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-clean w-full px-3 py-2 text-sm" placeholder="My Coding Agent" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Source</label>
              <select value={form.agentSource} onChange={(e) => setForm({ ...form, agentSource: e.target.value })} className="input-clean w-full px-3 py-2 text-sm">
                <option value="builtin">Built-in AgentShield runtime</option>
                <option value="external">External agent (SDK / Gateway)</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Model provider</label>
              <select value={form.providerKey} onChange={(e) => setForm({ ...form, providerKey: e.target.value })} className="input-clean w-full px-3 py-2 text-sm">
                {providers.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
                {providers.length === 0 && <option value="ollama">Ollama (Local)</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Model (optional override)</label>
              <input value={form.modelName} onChange={(e) => setForm({ ...form, modelName: e.target.value })} className="input-clean w-full px-3 py-2 text-sm" placeholder="Auto-select discovered model" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Security policy</label>
              <select value={form.securityPolicyId} onChange={(e) => setForm({ ...form, securityPolicyId: e.target.value })} className="input-clean w-full px-3 py-2 text-sm">
                <option value="">Organization default</option>
                {policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Purpose</label>
            <input value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="input-clean w-full px-3 py-2 text-sm" />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Instructions</label>
            <textarea rows={3} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} className="input-clean w-full px-3 py-2 text-sm" />
          </div>

          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-ghost rounded-lg px-3 py-1.5 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="btn-primary rounded-lg px-4 py-1.5 text-sm font-medium cursor-pointer">
              {editingId ? 'Save changes' : 'Create agent'}
            </button>
          </div>
        </form>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {agents.map((a) => (
          <div key={a.id} className="surface rounded-xl p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-medium text-sm">{a.name}</div>
                  <div className="text-[11px] text-[var(--text-muted)] capitalize">{a.profileType.replace('_', ' ')} · {a.providerKey || 'ollama'}</div>
                </div>
              </div>
              <SecurityBadge status={a.status === 'active' ? 'safe' : 'warning'} compact />
            </div>

            <p className="text-xs text-[var(--text-secondary)] line-clamp-2 flex-1">{a.purpose || a.description || 'Configured autonomous agent.'}</p>

            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
              <button onClick={() => startChat(a)} className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer">
                <MessageSquare className="h-3.5 w-3.5" /> Chat
              </button>
              <div className="flex items-center gap-1">
                <button onClick={() => issueSdkKey(a)} className="btn-ghost p-1.5 rounded cursor-pointer" title="Generate external SDK API key">
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => duplicateAgent(a)} className="btn-ghost p-1.5 rounded cursor-pointer" title="Duplicate">
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => toggleStatus(a)} className="btn-ghost p-1.5 rounded cursor-pointer" title={a.status === 'active' ? 'Pause' : 'Activate'}>
                  {a.status === 'active' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                </button>
                <button onClick={() => deleteAgent(a)} className="btn-ghost p-1.5 rounded hover:text-[var(--danger)] cursor-pointer" title="Delete">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
