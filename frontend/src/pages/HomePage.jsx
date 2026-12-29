import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, Bot, FolderKanban, FolderOpen, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import FolderPickerModal from '../components/workspace/FolderPickerModal';

const QUICK_PROMPTS = [
  'Analyze my project and fix the authentication bug.',
  'Summarize the structure of this workspace.',
  'Review our code for accidental secrets or unsafe patterns.',
];

export default function HomePage() {
  const { user } = useAuth();
  const { agents, projects, selectedAgentId, setSelectedAgentId, selectedProjectId, setSelectedProjectId, refreshWorkspaceData } = useWorkspace();
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleFolderPicked = async (proj) => {
    if (!proj?.id) return;
    await refreshWorkspaceData();
    navigate(`/projects/${proj.id}`);
  };

  const startTask = async (text) => {
    const content = (text ?? prompt).trim();
    if (!content) return;
    setSending(true);
    setError('');
    try {
      const { data } = await api.post('/execution/tasks', {
        prompt: content,
        agentId: selectedAgentId || null,
        projectId: selectedProjectId || null,
      });
      navigate(`/chats/${data.data.conversationId}?taskId=${data.data.task.id}`);
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col justify-center px-6 py-12">
      <div className="text-center mb-8">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-text)] mb-4">
          <ShieldCheck className="h-3.5 w-3.5" />
          Protected execution active
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">
          What should we work on, {user?.fullName?.split(' ')[0] || 'there'}?
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Run AI agents against your projects with continuous background security.
        </p>
      </div>

      {/* Minimal Claude/Antigravity-style task composer */}
      <div className="surface rounded-2xl p-3 shadow-xs">
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              startTask();
            }
          }}
          placeholder="Ask an agent to analyze code, fix a bug, or draft documentation…"
          className="w-full resize-none bg-transparent px-2 py-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 px-1">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
              <Bot className="h-3.5 w-3.5 text-[var(--accent)]" />
              <select
                value={selectedAgentId || ''}
                onChange={(e) => setSelectedAgentId(e.target.value || null)}
                className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
              >
                {agents.length === 0 && <option value="">Default Assistant</option>}
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
              <FolderKanban className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <select
                value={selectedProjectId || ''}
                onChange={(e) => setSelectedProjectId(e.target.value || null)}
                className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
          </div>

          <button
            disabled={sending || !prompt.trim()}
            onClick={() => startTask()}
            className="btn-primary flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer"
            title="Send task"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button
          onClick={() => setPickerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:opacity-90 cursor-pointer transition-opacity"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          Open folder
        </button>
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            onClick={() => setPrompt(qp)}
            className="rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            {qp}
          </button>
        ))}
      </div>
      <FolderPickerModal open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={handleFolderPicked} />
    </div>
  );
}
