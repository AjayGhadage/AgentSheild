import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';

function renderInline(text) {
  const parts = String(text).split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-primary)]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i} className="font-semibold text-[var(--text-primary)]">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i} className="italic">{part.slice(1, -1)}</em>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-canvas)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
        <span className="font-mono">{lang || 'code'}</span>
        <button onClick={copy} className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer">
          {copied ? <Check className="h-3 w-3 text-[var(--accent)]" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-[var(--text-primary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function isTableRow(line) {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.split('|').length >= 3;
}

function isTableSeparator(line) {
  return /^\|[\s:-]+(\|[\s:-]+)+\|$/.test(line.trim());
}

function splitTableRow(line) {
  return line.trim().slice(1, -1).split('|').map((c) => c.trim());
}

function TableBlock({ header, rows }) {
  return (
    <div className="my-2.5 overflow-x-auto rounded-xl border border-[var(--border-color)]">
      <table className="w-full border-collapse text-xs">
        <thead className="bg-[var(--bg-subtle)]/70">
          <tr>
            {header.map((cell, i) => (
              <th key={i} className="border-b border-[var(--border-color)] px-3 py-2 text-left font-semibold text-[var(--text-primary)]">
                {renderInline(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {rows.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-[var(--bg-hover)]/50">
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="px-3 py-2 text-[var(--text-secondary)]">
                  {renderInline(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Lightweight XSS-safe Markdown renderer with tables, code blocks, lists, and headings.
export default function MarkdownView({ content = '' }) {
  const blocks = String(content).split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-sm leading-relaxed text-[var(--text-primary)]">
      {blocks.map((block, bIdx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3);
          const firstNl = inner.indexOf('\n');
          const lang = firstNl === -1 ? '' : inner.slice(0, firstNl).trim();
          const code = firstNl === -1 ? inner : inner.slice(firstNl + 1);
          return <CodeBlock key={bIdx} lang={lang} code={code.replace(/\n$/, '')} />;
        }

        const lines = block.split(/\r?\n/);
        const elements = [];
        let listItems = [];

        const flushList = (key) => {
          if (listItems.length > 0) {
            elements.push(
              <ul key={key} className="list-disc pl-5 space-y-1 text-[var(--text-secondary)]">
                {listItems.map((li, i) => <li key={i}>{renderInline(li)}</li>)}
              </ul>
            );
            listItems = [];
          }
        };

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const trimmed = line.trim();
          const key = `${bIdx}-${i}`;

          // Markdown table support
          if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            flushList(`ul-${key}`);
            const header = splitTableRow(line);
            const rows = [];
            i += 2;
            while (i < lines.length && isTableRow(lines[i])) {
              rows.push(splitTableRow(lines[i]));
              i++;
            }
            i--;
            elements.push(<TableBlock key={`tbl-${key}`} header={header} rows={rows} />);
            continue;
          }

          if (!trimmed) {
            flushList(`ul-${key}`);
            continue;
          }
          if (trimmed === '---') {
            flushList(`ul-${key}`);
            elements.push(<hr key={key} className="my-2 border-[var(--border-subtle)]" />);
            continue;
          }
          const h3 = trimmed.match(/^###\s+(.+)$/);
          const h2 = trimmed.match(/^##\s+(.+)$/);
          const h1 = trimmed.match(/^#\s+(.+)$/);
          if (h3 || h2 || h1) {
            flushList(`ul-${key}`);
            const text = (h3 || h2 || h1)[1];
            elements.push(
              <h3 key={key} className={`${h1 ? 'text-base' : 'text-[14px]'} font-semibold tracking-tight pt-1.5 text-[var(--text-primary)]`}>
                {renderInline(text)}
              </h3>
            );
            continue;
          }
          const bullet = trimmed.match(/^[-*•]\s+(.+)$/) || trimmed.match(/^\d+\.\s+(.+)$/);
          if (bullet) {
            listItems.push(bullet[1]);
            continue;
          }
          flushList(`ul-${key}`);
          elements.push(<p key={key} className="text-[var(--text-primary)]">{renderInline(trimmed)}</p>);
        }

        flushList(`ul-end-${bIdx}`);
        return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
      })}
    </div>
  );
}
