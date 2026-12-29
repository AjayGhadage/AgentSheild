import React from 'react';
import { ShieldCheck, ShieldAlert, ShieldBan, Clock } from 'lucide-react';

export function SecurityBadge({ status = 'safe', score = null, compact = false }) {
  const configs = {
    safe: {
      icon: ShieldCheck,
      label: 'Protected',
      className: 'text-[var(--accent-text)] bg-[var(--accent-soft)] border-[var(--accent)]/20',
    },
    ALLOW: {
      icon: ShieldCheck,
      label: 'Allowed',
      className: 'text-[var(--accent-text)] bg-[var(--accent-soft)] border-[var(--accent)]/20',
    },
    warning: {
      icon: ShieldAlert,
      label: 'Warning',
      className: 'text-[var(--warning)] bg-[var(--warning-soft)] border-[var(--warning)]/25',
    },
    redacted: {
      icon: ShieldAlert,
      label: 'Redacted',
      className: 'text-[var(--warning)] bg-[var(--warning-soft)] border-[var(--warning)]/25',
    },
    ESCALATE: {
      icon: Clock,
      label: 'Needs review',
      className: 'text-[var(--warning)] bg-[var(--warning-soft)] border-[var(--warning)]/25',
    },
    escalated: {
      icon: Clock,
      label: 'Needs review',
      className: 'text-[var(--warning)] bg-[var(--warning-soft)] border-[var(--warning)]/25',
    },
    BLOCK: {
      icon: ShieldBan,
      label: 'Blocked',
      className: 'text-[var(--danger)] bg-[var(--danger-soft)] border-[var(--danger)]/25',
    },
    blocked: {
      icon: ShieldBan,
      label: 'Blocked',
      className: 'text-[var(--danger)] bg-[var(--danger-soft)] border-[var(--danger)]/25',
    },
  };

  const cfg = configs[status] || configs.safe;
  const Icon = cfg.icon;

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.className}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {!compact && <span>{cfg.label}</span>}
      {typeof score === 'number' && score > 0 && <span className="opacity-75">{Math.round(score)}</span>}
    </span>
  );
}
