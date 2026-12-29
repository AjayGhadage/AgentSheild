import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  ArrowUp,
  Square,
  Bot,
  Cpu,
  Plus,
  Loader2,
  CheckCircle2,
  XCircle,
  ShieldBan,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import api, { getToken } from '../../services/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { SecurityBadge } from '../security/SecurityBadge';
import MarkdownView from '../chat/MarkdownView';
import { FileChangesCard, CommandsRunCard, BlockedActionsCard } from '../chat/DiffCard';

export default function AgentChatPane({ project, activeFilePath = null, onOpenFile, onFileChanged }) {
  const { agents, selectedAgentId, setSelectedAgentId, refreshWorkspaceData } = useWorkspace();

  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [runningTaskId, setRunningTaskId] = useState(null);
  const [phaseLabel, setPhaseLabel] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [steps, setSteps] = useState([]);
  const [liveFileChanges, setLiveFileChanges] = useState([]);
  const [streamingText, setStreamingText] = useState('');
  const [stepsOpen, setStepsOpen] = useState(true);
  const [availableModels, setAvailableModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const esRef = useRef(null);
  const timerRef = useRef(null);

  const loadModels = useCallback(async () => {
    try {
      const list = [];
      const [provRes, ollamaRes] = await Promise.allSettled([
        api.get('/models/providers'),
        api.get('/models/discover/ollama'),
      ]);
      if (provRes.status === 'fulfilled') {
        for (const p of provRes.value.data.data || []) {
          if (p.key === 'ollama') continue;
          const ok = (p.connections || []).some((c) => c.status === 'connected' && c.isActive);
          if (!ok) continue;
          const filtered = [...(p.models || [])]
            .filter((x) => !/whisper|tts|guard|embed|image|audio|live|computer|robotics|transcribe|orpheus|allam|safeguard|aqa|gemini-2\.5-flash$|gemini-2\.0|gemini-1\./i.test(x.modelId))
            .sort((a, b) => {
              const rank = (id) => {
                const s = String(id || '').toLowerCase();
                if (s === 'openai/gpt-oss-20b') return 0;
                if (s === 'gemini-3.1-flash-lite') return 1;
                if (s === 'gemini-3-flash-preview' || s === 'gemini-3.5-flash') return 2;
                if (s === 'openai/gpt-oss-120b') return 3;
                if (s.includes('qwen3') || s.includes('llama-3.3')) return 4;
                if (s.includes('gemini-3.')) return 5;
                return 20;
              };
              return rank(a.modelId) - rank(b.modelId);
            });
          for (const m of filtered.slice(0, 8)) {
            list.push({ providerKey: p.key, modelId: m.modelId, label: `${m.modelId} · ${p.key}` });
          }
        }
      }
      if (ollamaRes.status === 'fulfilled') {
        for (const m of ollamaRes.value.data.data?.models || []) {
          list.push({ providerKey: 'ollama', modelId: m.modelId, label: `${m.modelId} · local` });
        }
      }
      setAvailableModels(list);
      if (!selectedModel && list.length > 0) {
        setSelectedModel(list[0].modelId);
      }
    } catch {
      // ignore
    }
  }, [selectedModel]);

  useEffect(() => {
    loadModels();
    return () => {
      if (esRef.current) esRef.current.close();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loadModels]);

  // Reset chat when switching projects or load most recent conversation for this project
  useEffect(() => {
    if (!project?.id) return;
    api
      .get('/execution/conversations')
      .then(async (res) => {
        const match = (res.data.data || []).find((c) => c.projectId === project.id);
        if (match) {
          setConversationId(match.id);
          const conv = await api.get(`/execution/conversations/${match.id}`);
          setMessages(conv.data.data.messages || []);
        } else {
          setConversationId(null);
          setMessages([]);
        }
      })
      .catch(() => {});
  }, [project?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, steps, liveFileChanges, streamingText]);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const loadConversation = async (id) => {
    if (!id) return;
    try {
      const { data } = await api.get(`/execution/conversations/${id}`);
      setMessages(data.data.messages || []);
    } catch {
      // ignore
    }
  };

  const attachStream = (taskId, convId) => {
    if (esRef.current) esRef.current.close();
    stopTimer();
    setRunningTaskId(taskId);
    setPhaseLabel('Inspecting prompt…');
    setElapsedSec(0);
    setSteps([]);
    setLiveFileChanges([]);
    setStreamingText('');

    const startedAt = Date.now();
    timerRef.current = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    const token = getToken();
    const es = new EventSource(`/api/v1/execution/tasks/${taskId}/stream?token=${encodeURIComponent(token)}`);
    esRef.current = es;

    es.addEventListener('phase', (e) => {
      const d = JSON.parse(e.data);
      if (d.label) setPhaseLabel(d.label);
    });
    es.addEventListener('stream_reset', () => setStreamingText(''));
    es.addEventListener('token', (e) => {
      const d = JSON.parse(e.data);
      setStreamingText((prev) => prev + (d.chunk || ''));
    });
    es.addEventListener('file_change', (e) => {
      const fc = JSON.parse(e.data);
      setLiveFileChanges((prev) => [...prev, fc]);
      if (onFileChanged) onFileChanged(fc);
    });
    es.addEventListener('step', (e) => {
      const s = JSON.parse(e.data);
      setSteps((prev) => (prev.some((x) => x.id === s.id) ? prev : [...prev, s]));
    });
    es.addEventListener('final', () => {
      es.close();
      esRef.current = null;
      stopTimer();
      setRunningTaskId(null);
      setPhaseLabel('');
      setStreamingText('');
      setLiveFileChanges([]);
      loadConversation(convId);
      refreshWorkspaceData();
      if (onFileChanged) onFileChanged(null); // trigger final tree/snapshot sync
    });
    es.onerror = () => {
      es.close();
      esRef.current = null;
      stopTimer();
      setRunningTaskId(null);
      setPhaseLabel('');
    };
  };

  const sendMessage = async () => {
    const raw = prompt.trim();
    if (!raw || runningTaskId || !project?.id) return;
    setPrompt('');
    setError('');
    setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: 'user', content: raw, securityStatus: 'safe' }]);

    // Subtle helpful context hint: tell the agent which file the user currently has open in the center editor.
    const enrichedPrompt = activeFilePath ? `[Open file in editor: ${activeFilePath}]\n${raw}` : raw;
    const picked = availableModels.find((m) => m.modelId === selectedModel);

    try {
      const { data } = await api.post('/execution/tasks', {
        prompt: enrichedPrompt,
        conversationId,
        agentId: selectedAgentId || null,
        projectId: project.id,
        providerKey: picked?.providerKey || null,
        modelName: selectedModel || null,
      });
      const convId = data.data.conversationId;
      setConversationId(convId);
      attachStream(data.data.task.id, convId);
    } catch (err) {
      setError(err.message);
    }
  };

  const stopTask = async () => {
    if (runningTaskId) await api.post(`/execution/tasks/${runningTaskId}/cancel`).catch(() => {});
  };

  const newChat = () => {
    if (runningTaskId) return;
    setConversationId(null);
    setMessages([]);
    setSteps([]);
    setLiveFileChanges([]);
    setError('');
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-surface)]">
      {/* Compact IDE Chat Header */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-color)] px-3">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
          <span className="text-xs font-semibold truncate">Agent Chat</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SecurityBadge status="safe" compact />
          <button onClick={newChat} className="btn-ghost rounded p-1 cursor-pointer" title="New chat">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {messages.length === 0 && !runningTaskId && (
          <div className="px-2 py-8 text-center space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              Ask the agent to edit <span className="font-mono text-[var(--text-secondary)]">{activeFilePath || project?.name}</span>, create features, or run tests.
            </p>
            <div className="flex flex-col gap-1.5">
              {['Fix the auth bug and run tests', 'Explain the currently open file', 'Add a clean UI page to this project'].map((q) => (
                <button
                  key={q}
                  onClick={() => setPrompt(q)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className="space-y-1">
            {m.role === 'user' ? (
              <div className="ml-6 rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap">
                {String(m.content || '').replace(/^\[Open file in editor:[^\]]+\]\n/, '')}
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 px-3 py-2.5 text-xs">
                  <MarkdownView content={m.content} />
                  <FileChangesCard fileChanges={m.metadata?.fileChanges} onOpenFile={onOpenFile} />
                  <CommandsRunCard commandsRun={m.metadata?.commandsRun} />
                  <BlockedActionsCard blockedActions={m.metadata?.blockedActions} />
                </div>
                <div className="flex items-center justify-between px-1 text-[10px] text-[var(--text-muted)]">
                  <SecurityBadge status={m.securityStatus || 'safe'} score={m.metadata?.riskScore} />
                  {m.metadata?.modelName && <span className="font-mono truncate max-w-[160px]">{m.metadata.modelName}</span>}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Live execution trace */}
        {(runningTaskId || steps.length > 0) && (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)]/60 overflow-hidden">
            <button
              onClick={() => setStepsOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {runningTaskId ? (
                  <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)] shrink-0" />
                ) : steps.some((s) => s.status === 'failed') ? (
                  <XCircle className="h-3 w-3 text-[var(--danger)] shrink-0" />
                ) : (
                  <CheckCircle2 className="h-3 w-3 text-[var(--accent)] shrink-0" />
                )}
                <span className="truncate">{runningTaskId ? phaseLabel || 'Working…' : `${steps.length} steps`}</span>
                {runningTaskId && <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">{elapsedSec}s</span>}
              </div>
              {stepsOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
            {stepsOpen && (
              <div className="border-t border-[var(--border-subtle)] px-3 py-2 space-y-1.5">
                {steps.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {s.status === 'blocked' ? (
                        <ShieldBan className="h-3 w-3 text-[var(--danger)] shrink-0" />
                      ) : s.status === 'failed' ? (
                        <XCircle className="h-3 w-3 text-[var(--danger)] shrink-0" />
                      ) : s.status === 'awaiting_approval' ? (
                        <AlertTriangle className="h-3 w-3 text-[var(--warning)] shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3 text-[var(--accent)] shrink-0" />
                      )}
                      <span className="truncate text-[var(--text-secondary)]">{s.title}</span>
                    </div>
                  </div>
                ))}
                {liveFileChanges.length > 0 && <FileChangesCard fileChanges={liveFileChanges} onOpenFile={onOpenFile} />}
              </div>
            )}
          </div>
        )}

        {streamingText && (
          <pre className="whitespace-pre-wrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11px] text-[var(--text-secondary)] max-h-48 overflow-y-auto">
            {streamingText}
          </pre>
        )}

        {error && (
          <div className="rounded-lg border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-2.5 py-2 text-[11px] text-[var(--danger)]">
            {error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-[var(--border-color)] p-2.5 space-y-2">
        <div className="flex items-end gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)] p-1.5">
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder={runningTaskId ? 'Working…' : 'Ask AgentShield to edit code…'}
            className="flex-1 resize-none bg-transparent px-1.5 py-1 text-xs focus:outline-none max-h-28"
          />
          {runningTaskId ? (
            <button onClick={stopTask} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--danger)] text-white cursor-pointer" title="Stop">
              <Square className="h-3 w-3" />
            </button>
          ) : (
            <button disabled={!prompt.trim()} onClick={sendMessage} className="btn-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-lg cursor-pointer" title="Send">
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)] px-0.5">
          <label className="inline-flex items-center gap-1 min-w-0">
            <Bot className="h-3 w-3 shrink-0" />
            <select value={selectedAgentId || ''} onChange={(e) => setSelectedAgentId(e.target.value || null)} className="bg-transparent focus:outline-none cursor-pointer truncate max-w-[115px]">
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          {availableModels.length > 0 && (
            <label className="inline-flex items-center gap-1 min-w-0">
              <Cpu className="h-3 w-3 shrink-0" />
              <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} className="bg-transparent font-mono focus:outline-none cursor-pointer truncate max-w-[165px]">
                {availableModels.map((m) => <option key={`${m.providerKey}:${m.modelId}`} value={m.modelId}>{m.label}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
