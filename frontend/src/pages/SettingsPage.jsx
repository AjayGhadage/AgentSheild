import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

export default function SettingsPage() {
  const { preference, setPreference } = useTheme();
  const { organization } = useAuth();
  const [tab, setTab] = useState('models');
  const [providers, setProviders] = useState([]);
  const [usage, setUsage] = useState(null);
  const [form, setForm] = useState({ providerKey: 'ollama', label: 'Local Ollama', apiKey: '', baseUrl: '' });
  const [discovered, setDiscovered] = useState({});
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [pRes, uRes] = await Promise.all([
        api.get('/models/providers'),
        api.get('/models/usage'),
      ]);
      setProviders(pRes.data.data || []);
      setUsage(uRes.data.data);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addConnection = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (form.providerKey !== 'ollama' && !form.apiKey.trim()) {
      setError(`Please enter your ${form.label || form.providerKey} API key.`);
      return;
    }
    try {
      const { data } = await api.post('/models/connections', {
        providerKey: form.providerKey,
        label: form.label,
        apiKey: form.apiKey || null,
        baseUrl: form.baseUrl || null,
        usageMode: form.providerKey === 'ollama' ? 'local' : 'byok',
      });
      if (data.data.status === 'connected') {
        setMsg(data.data.testResult?.message || 'Connected!');
        setForm({ ...form, apiKey: '' });
      } else {
        setError(data.data.testResult?.message || 'Connection test failed.');
      }
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const discover = async (providerKey) => {
    setError('');
    try {
      const { data } = await api.get(`/models/discover/${providerKey}`);
      setDiscovered((prev) => ({ ...prev, [providerKey]: data.data.models || [] }));
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteConn = async (id) => {
    await api.delete(`/models/connections/${id}`);
    load();
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-5">
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">Manage model providers, encrypted credentials, and appearance.</p>
      </div>

      <div className="mb-6 flex gap-1 border-b border-[var(--border-color)]">
        <button onClick={() => setTab('models')} className={`px-3.5 py-2 text-sm font-medium border-b-2 -mb-px cursor-pointer ${tab === 'models' ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-muted)]'}`}>Models</button>
        <button onClick={() => setTab('general')} className={`px-3.5 py-2 text-sm font-medium border-b-2 -mb-px cursor-pointer ${tab === 'general' ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-muted)]'}`}>General</button>
      </div>

      {tab === 'models' ? (
        <div className="space-y-6">
          <form onSubmit={addConnection} className="surface rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold">Connect LLM provider</div>
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
                Tip: Groq &amp; Google Gemini have free tiers and run 20–50× faster than local Ollama
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Provider</label>
                <select
                  value={form.providerKey}
                  onChange={(e) => setForm({ ...form, providerKey: e.target.value, label: e.target.options[e.target.selectedIndex].text })}
                  className="input-clean w-full px-3 py-2 text-sm"
                >
                  {providers.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Label</label>
                <input required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className="input-clean w-full px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              {form.providerKey !== 'ollama' && (
                <div>
                  <label className="block text-xs text-[var(--text-secondary)] mb-1">API Key (encrypted at rest)</label>
                  <input type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} className="input-clean w-full px-3 py-2 text-sm font-mono" placeholder="sk-..." />
                </div>
              )}
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">Base URL (optional)</label>
                <input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} className="input-clean w-full px-3 py-2 text-sm font-mono" placeholder={form.providerKey === 'ollama' ? 'http://127.0.0.1:11434' : 'Default provider URL'} />
              </div>
            </div>
            {msg && <p className="text-xs text-[var(--accent-text)]">{msg}</p>}
            {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
            <button type="submit" className="btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">Test & save connection</button>
          </form>

          <div className="surface rounded-xl divide-y divide-[var(--border-subtle)]">
            {providers.map((p) => (
              <div key={p.key} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium">{p.name} <span className="ml-1.5 text-[10px] text-[var(--text-muted)] uppercase">{p.providerType}</span></div>
                    <div className="text-xs text-[var(--text-muted)]">{p.metadata?.description}</div>
                  </div>
                  <button onClick={() => discover(p.key)} className="btn-ghost inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer">
                    <RefreshCw className="h-3.5 w-3.5" /> Discover models
                  </button>
                </div>
                {p.connections?.map((c) => (
                  <div key={c.id} className="flex items-center justify-between rounded-lg bg-[var(--bg-canvas)] px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      {c.status === 'connected' ? <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" /> : <XCircle className="h-3.5 w-3.5 text-[var(--danger)]" />}
                      <span className="font-medium">{c.label}</span>
                      {c.apiKeyMasked && <code className="text-[var(--text-muted)]">{c.apiKeyMasked}</code>}
                    </div>
                    <button onClick={() => deleteConn(c.id)} className="text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {discovered[p.key] && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {discovered[p.key].slice(0, 12).map((m) => (
                      <span key={m.modelId} className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-mono text-[var(--text-secondary)]">
                        {m.modelId}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {usage?.summary && (
            <div className="grid grid-cols-3 gap-4">
              <div className="surface rounded-xl p-4">
                <div className="text-xs text-[var(--text-muted)]">Model calls</div>
                <div className="mt-1 text-xl font-semibold">{usage.summary.totalRequests}</div>
              </div>
              <div className="surface rounded-xl p-4">
                <div className="text-xs text-[var(--text-muted)]">Tokens used</div>
                <div className="mt-1 text-xl font-semibold">{usage.summary.totalTokens.toLocaleString()}</div>
              </div>
              <div className="surface rounded-xl p-4">
                <div className="text-xs text-[var(--text-muted)]">Est. cost (USD)</div>
                <div className="mt-1 text-xl font-semibold">${usage.summary.estimatedCostUsd}</div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="surface rounded-xl p-5 space-y-5">
          <div>
            <div className="text-sm font-medium mb-2">Appearance</div>
            <div className="flex gap-2">
              {['light', 'dark', 'system'].map((t) => (
                <button
                  key={t}
                  onClick={() => setPreference(t)}
                  className={`rounded-lg border px-4 py-2 text-sm capitalize cursor-pointer ${preference === t ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium' : 'border-[var(--border-color)] text-[var(--text-secondary)]'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-[var(--border-subtle)] pt-4">
            <div className="text-sm font-medium">Active organization</div>
            <div className="text-xs text-[var(--text-muted)] mt-1">{organization?.name} · Role: {organization?.role}</div>
          </div>
        </div>
      )}
    </div>
  );
}
