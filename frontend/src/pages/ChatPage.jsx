import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Square,
  Bot,
  FolderKanban,
  Trash2,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  ShieldBan,
  XCircle,
  Loader2,
  Plus,
  Cpu,
} from 'lucide-react';
import api, { getToken } from '../services/api';
import { useWorkspace } from '../context/WorkspaceContext';
import { SecurityBadge } from '../components/security/SecurityBadge';
import MarkdownView from '../components/chat/MarkdownView';
import { FileChangesCard, CommandsRunCard, BlockedActionsCard } from '../components/chat/DiffCard';

export default function ChatPage() {
  const { conversationId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    agents,
    projects,
    selectedAgentId,
    setSelectedAgentId,
    selectedProjectId,
    setSelectedProjectId,
    setActiveTaskSteps,
    refreshWorkspaceData,
  } = useWorkspace();

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [runningTaskId, setRunningTaskId] = useState(null);
  const [phaseLabel, setPhaseLabel] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [streamingText, setStreamingText] = useState('');
  const [steps, setSteps] = useState([]);
  const [liveFileChanges, setLiveFileChanges] = useState([]);
  const [plan, setPlan] = useState([]);
  const [stepsExpanded, setStepsExpanded] = useState(true);
  const [availableModels, setAvailableModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const eventSourceRef = useRef(null);
  const timerRef = useRef(null);

  const loadConversations = useCallback(async () => {
    try {
      const { data } = await api.get('/execution/conversations');
      setConversations(data.data || []);
    } catch {
      // ignore
    }
  }, []);

  const loadModels = useCallback(async () => {
    try {
      const list = [];
      const [ollamaRes, provRes] = await Promise.allSettled([
        api.get('/models/discover/ollama'),
        api.get('/models/providers'),
      ]);
      if (ollamaRes.status === 'fulfilled') {
        for (const m of ollamaRes.value.data.data?.models || []) {
          list.push({ providerKey: 'ollama', modelId: m.modelId, label: `${m.modelId} (local)` });
        }
      }
      if (provRes.status === 'fulfilled') {
        for (const p of provRes.value.data.data || []) {
          if (p.key === 'ollama') continue;
          const isConnected = (p.connections || []).some((c) => c.status === 'connected' && c.isActive);
          if (!isConnected) continue;
          const sortedModels = [...(p.models || [])]
            .filter((x) => !/whisper|tts|guard|embed|image|audio|live|computer|robotics|transcribe|orpheus|allam|safeguard|aqa|gemini-2\.5-flash$|gemini-2\.0|gemini-1\./i.test(x.modelId))
            .sort((a, b) => {
              const score = (id) => {
                const s = String(id || '').toLowerCase();
                if (s === 'openai/gpt-oss-20b') return 0;
                if (s === 'gemini-3.1-flash-lite') return 1;
                if (s === 'gemini-3-flash-preview' || s === 'gemini-3.5-flash') return 2;
                if (s === 'openai/gpt-oss-120b') return 3;
                if (s.includes('qwen3') || s.includes('llama-3.3')) return 4;
                if (s.includes('gemini-3.5-flash-lite') || s.includes('gemini-3.6-flash') || s.includes('gemini-3.7-flash') || s.includes('gemini-3.8-flash')) return 5;
                return 20;
              };
              return score(a.modelId) - score(b.modelId);
            });
          for (const m of sortedModels.slice(0, 10)) {
            list.push({ providerKey: p.key, modelId: m.modelId, label: `${m.displayName || m.modelId} (${p.name})` });
          }
        }
      }
      setAvailableModels(list);
      if (!selectedModel && list.length > 0) {
        setSelectedModel(list.find((m) => m.providerKey !== 'ollama')?.modelId || list.find((m) => m.modelId.includes('llama3'))?.modelId || list[0].modelId);
      }
    } catch {
      // ignore
    }
  }, [selectedModel]);

  const loadConversation = useCallback(async (id) => {
    if (!id || id === 'new') {
      setMessages([]);
      setSteps([]);
      setPlan([]);
      setLiveFileChanges([]);
      return;
    }
    try {
      const { data } = await api.get(`/execution/conversations/${id}`);
      setMessages(data.data.messages || []);
      if (data.data.agentId) setSelectedAgentId(data.data.agentId);
      if (data.data.projectId) setSelectedProjectId(data.data.projectId);
    } catch (err) {
      setError(err.message);
    }
  }, [setSelectedAgentId, setSelectedProjectId]);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const attachStream = useCallback((taskId, convId) => {
    if (eventSourceRef.current) eventSourceRef.current.close();
    stopTimer();
    setRunningTaskId(taskId);
    setPhaseLabel('Starting task…');
    setElapsedSec(0);
    setStreamingText('');
    setSteps([]);
    setLiveFileChanges([]);
    setPlan([]);

    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    const token = getToken();
    const es = new EventSource(`/api/v1/execution/tasks/${taskId}/stream?token=${encodeURIComponent(token)}`);
    eventSourceRef.current = es;

    es.addEventListener('plan', (e) => {
      const data = JSON.parse(e.data);
      setPlan(data.plan || []);
    });

    es.addEventListener('phase', (e) => {
      const data = JSON.parse(e.data);
      if (data.label) setPhaseLabel(data.label);
    });

    es.addEventListener('stream_reset', () => {
      setStreamingText('');
    });

    es.addEventListener('file_change', (e) => {
      const fc = JSON.parse(e.data);
      setLiveFileChanges((prev) => [...prev, fc]);
    });

    es.addEventListener('step', (e) => {
      const step = JSON.parse(e.data);
      setSteps((prev) => {
        if (prev.some((s) => s.id === step.id)) return prev;
        const next = [...prev, step];
        setActiveTaskSteps(next);
        return next;
      });
    });

    es.addEventListener('token', (e) => {
      const data = JSON.parse(e.data);
      setStreamingText((prev) => prev + (data.chunk || ''));
    });

    es.addEventListener('final', () => {
      es.close();
      eventSourceRef.current = null;
      stopTimer();
      setRunningTaskId(null);
      setPhaseLabel('');
      setStreamingText('');
      setLiveFileChanges([]);
      loadConversation(convId);
      loadConversations();
      refreshWorkspaceData();
    });

    es.onerror = () => {
      es.close();
      eventSourceRef.current = null;
      stopTimer();
      setRunningTaskId(null);
      setPhaseLabel('');
    };
  }, [loadConversation, loadConversations, refreshWorkspaceData, setActiveTaskSteps]);

  useEffect(() => {
    loadConversations();
    loadModels();
    return () => stopTimer();
  }, [loadConversations, loadModels]);

  useEffect(() => {
    loadConversation(conversationId);
    const taskId = searchParams.get('taskId');
    if (taskId && conversationId && conversationId !== 'new') {
      attachStream(taskId, conversationId);
      setSearchParams({}, { replace: true });
    }
    return () => {
      if (eventSourceRef.current) eventSourceRef.current.close();
    };
  }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, steps, liveFileChanges]);

  const sendMessage = async () => {
    const text = prompt.trim();
    if (!text || runningTaskId) return;
    setPrompt('');
    setError('');
    setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: 'user', content: text, securityStatus: 'safe' }]);

    try {
      const picked = availableModels.find((m) => m.modelId === selectedModel);
      const { data } = await api.post('/execution/tasks', {
        prompt: text,
        conversationId: conversationId && conversationId !== 'new' ? conversationId : null,
        agentId: selectedAgentId || null,
        projectId: selectedProjectId || null,
        providerKey: picked?.providerKey || null,
        modelName: selectedModel || null,
      });
      const newConvId = data.data.conversationId;
      if (!conversationId || conversationId === 'new' || conversationId !== newConvId) {
        navigate(`/chats/${newConvId}`, { replace: true });
      }
      attachStream(data.data.task.id, newConvId);
      loadConversations();
    } catch (err) {
      setError(err.message);
    }
  };

  const stopTask = async () => {
    if (!runningTaskId) return;
    await api.post(`/execution/tasks/${runningTaskId}/cancel`).catch(() => {});
  };

  const archiveConversation = async (id, e) => {
    e.stopPropagation();
    await api.delete(`/execution/conversations/${id}`);
    loadConversations();
    if (conversationId === id) navigate('/chats/new');
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Conversation list */}
      <div className="hidden md:flex w-[240px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]/60">
        <div className="flex items-center justify-between px-3 py-3 border-b border-[var(--border-subtle)]">
          <span className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">History</span>
          <button onClick={() => navigate('/chats/new')} className="btn-ghost rounded p-1 cursor-pointer" title="New conversation">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs text-[var(--text-muted)]">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                onClick={() => navigate(`/chats/${c.id}`)}
                className={`group flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                  conversationId === c.id
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="truncate flex-1">{c.title}</span>
                <button
                  onClick={(e) => archiveConversation(c.id, e)}
                  className="opacity-0 group-hover:opacity-100 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex flex-1 flex-col min-w-0">
        <div className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.length === 0 && !runningTaskId && (
              <div className="py-16 text-center">
                <p className="text-sm text-[var(--text-muted)]">
                  Start a conversation or assign a coding task to your selected project.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {m.role === 'user' ? (
                  <div className="max-w-[80%] rounded-2xl bg-[var(--bg-subtle)] px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">
                    {m.content}
                  </div>
                ) : (
                  <div className="w-full max-w-[92%] space-y-1">
                    <div className="surface rounded-2xl px-5 py-4">
                      <MarkdownView content={m.content} />
                      <FileChangesCard fileChanges={m.metadata?.fileChanges} />
                      <CommandsRunCard commandsRun={m.metadata?.commandsRun} />
                      <BlockedActionsCard blockedActions={m.metadata?.blockedActions} />
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <SecurityBadge status={m.securityStatus || 'safe'} score={m.metadata?.riskScore} />
                        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                          {m.metadata?.fileChanges?.length > 0 && (
                            <span className="font-medium text-[var(--accent-text)]">
                              {m.metadata.fileChanges.length} file(s) updated
                            </span>
                          )}
                          {m.metadata?.modelName && (
                            <span className="font-mono">{m.metadata.providerKey} · {m.metadata.modelName}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Live execution progress & streaming output */}
            {(runningTaskId || steps.length > 0) && (
              <div className="surface rounded-2xl overflow-hidden">
                <button
                  onClick={() => setStepsExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {runningTaskId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)] shrink-0" />
                    ) : steps.some((s) => s.status === 'failed') ? (
                      <XCircle className="h-3.5 w-3.5 text-[var(--danger)] shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                    )}
                    <span className="truncate">
                      {runningTaskId ? phaseLabel || 'Agent working…' : `Execution trace (${steps.length} steps)`}
                    </span>
                    {runningTaskId && (
                      <span className="ml-1 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                        {elapsedSec}s
                      </span>
                    )}
                  </div>
                  {stepsExpanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                </button>
                {stepsExpanded && (
                  <div className="border-t border-[var(--border-subtle)] px-4 py-3 space-y-2.5 bg-[var(--bg-canvas)]/50">
                    {plan.length > 0 && steps.length <= 2 && (
                      <ul className="space-y-1 text-xs text-[var(--text-muted)] list-disc pl-4">
                        {plan.map((p, i) => <li key={i}>{p}</li>)}
                      </ul>
                    )}
                    {steps.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {s.status === 'blocked' ? (
                            <ShieldBan className="h-3.5 w-3.5 text-[var(--danger)] shrink-0" />
                          ) : s.status === 'failed' ? (
                            <XCircle className="h-3.5 w-3.5 text-[var(--danger)] shrink-0" />
                          ) : s.status === 'awaiting_approval' ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-[var(--warning)] shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                          )}
                          <span className="font-medium truncate">{s.title}</span>
                          {s.toolName && (
                            <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                              {s.toolName}
                            </code>
                          )}
                        </div>
                        {s.decision && <SecurityBadge status={s.decision} score={s.riskScore} />}
                      </div>
                    ))}
                    {liveFileChanges.length > 0 && <FileChangesCard fileChanges={liveFileChanges} />}
                  </div>
                )}
              </div>
            )}

            {streamingText && (
              <div className="surface max-w-[92%] rounded-2xl px-5 py-4">
                <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                  Generating live output…
                </div>
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[var(--text-secondary)] max-h-72 overflow-y-auto">
                  {streamingText}
                </pre>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                {error}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Input bar */}
        <div className="border-t border-[var(--border-color)] bg-[var(--bg-surface)] px-6 py-3">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-canvas)] p-2">
              <textarea
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={runningTaskId ? 'Agent is working — click stop to cancel…' : 'Send a message or coding task…'}
                className="flex-1 resize-none bg-transparent px-2 py-1.5 text-sm focus:outline-none max-h-36"
              />
              {runningTaskId ? (
                <button
                  onClick={stopTask}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--danger)] text-white cursor-pointer"
                  title="Stop execution"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  disabled={!prompt.trim()}
                  onClick={sendMessage}
                  className="btn-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer"
                  title="Send"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] px-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1">
                  <Bot className="h-3 w-3" />
                  <select value={selectedAgentId || ''} onChange={(e) => setSelectedAgentId(e.target.value || null)} className="bg-transparent focus:outline-none cursor-pointer">
                    {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </label>
                <label className="inline-flex items-center gap-1">
                  <FolderKanban className="h-3 w-3" />
                  <select value={selectedProjectId || ''} onChange={(e) => setSelectedProjectId(e.target.value || null)} className="bg-transparent focus:outline-none cursor-pointer">
                    <option value="">No project</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                {availableModels.length > 0 && (
                  <label className="inline-flex items-center gap-1">
                    <Cpu className="h-3 w-3" />
                    <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} className="bg-transparent font-mono focus:outline-none cursor-pointer">
                      {availableModels.map((m) => <option key={`${m.providerKey}:${m.modelId}`} value={m.modelId}>{m.label}</option>)}
                    </select>
                  </label>
                )}
              </div>
              {availableModels.find((m) => m.modelId === selectedModel)?.providerKey === 'ollama' && (
                <button
                  onClick={() => navigate('/settings')}
                  className="text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Want faster edits? Connect Groq or Gemini →
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
