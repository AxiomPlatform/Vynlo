import React from 'react';

type InlineToken = { kind: 'text' | 'bold' | 'code'; value: string };

function tokenizeInline(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: line.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ kind: 'text', value: line.slice(lastIndex) });
  }
  return tokens;
}

function renderInline(line: string): React.ReactNode {
  return tokenizeInline(line).map((tok, i) => {
    if (tok.kind === 'bold') {
      return (
        <strong key={i} className="font-semibold text-slate-900 dark:text-white">
          {tok.value}
        </strong>
      );
    }
    if (tok.kind === 'code') {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.82em] text-cobalt-700 dark:bg-slate-800 dark:text-cobalt-300"
        >
          {tok.value}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok.value}</React.Fragment>;
  });
}

type SafeMarkdownPreviewProps = {
  content: string;
  emptyText?: string;
  className?: string;
};

/**
 * Safe React-only Markdown renderer (no raw HTML injection).
 * Supports headings, bullet/numbered lists, task checkboxes, blockquotes, dividers, bold, and inline code.
 */
export function SafeMarkdownPreview({
  content,
  emptyText = 'No notes yet.',
  className = '',
}: SafeMarkdownPreviewProps) {
  const trimmed = content.trim();
  if (!trimmed) {
    return (
      <p className={`text-sm italic text-slate-400 dark:text-slate-500 ${className}`}>
        {emptyText}
      </p>
    );
  }

  const lines = content.split(/\r?\n/);

  return (
    <div className={`space-y-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200 ${className}`}>
      {lines.map((line, idx) => {
        const s = line.trim();
        if (!s) {
          return <div key={idx} className="h-2" />;
        }
        if (/^---+$/.test(s)) {
          return <hr key={idx} className="my-3 border-slate-200 dark:border-slate-800" />;
        }
        if (s.startsWith('### ')) {
          return (
            <h3
              key={idx}
              className="pt-2 font-display text-sm font-semibold text-slate-900 dark:text-white"
            >
              {renderInline(s.slice(4))}
            </h3>
          );
        }
        if (s.startsWith('## ')) {
          return (
            <h2
              key={idx}
              className="border-b border-slate-200/80 pb-1 pt-3 font-display text-base font-semibold text-slate-900 dark:border-slate-800 dark:text-white"
            >
              {renderInline(s.slice(3))}
            </h2>
          );
        }
        if (s.startsWith('# ')) {
          return (
            <h1
              key={idx}
              className="pt-1 font-display text-lg font-bold tracking-tight text-slate-950 dark:text-white"
            >
              {renderInline(s.slice(2))}
            </h1>
          );
        }
        if (s.startsWith('> ')) {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-cobalt-500 pl-3 text-slate-600 italic dark:text-slate-300"
            >
              {renderInline(s.slice(2))}
            </blockquote>
          );
        }
        const taskMatch = /^-\s+\[([ xX])\]\s*(.*)$/.exec(s);
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === 'x';
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span
                aria-hidden="true"
                className={`mt-1 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[10px] ${
                  checked
                    ? 'border-cobalt-600 bg-cobalt-600 text-white'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {checked ? '✓' : ''}
              </span>
              <span className={checked ? 'line-through text-slate-400 dark:text-slate-500' : ''}>
                {renderInline(taskMatch[2])}
              </span>
            </div>
          );
        }
        if (/^[-*]\s+/.test(s)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1.5">
              <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt-500/80" />
              <span>{renderInline(s.replace(/^[-*]\s+/, ''))}</span>
            </div>
          );
        }
        const numMatch = /^(\d+)\.\s+(.*)$/.exec(s);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="min-w-[1.25rem] font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {numMatch[1]}.
              </span>
              <span>{renderInline(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}
