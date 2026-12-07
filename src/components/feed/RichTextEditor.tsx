import { useRef, useState, type KeyboardEvent } from 'react';
import {
  Bold,
  Check,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Redo2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { stripFormattingToPlainText, validateHttpsUrl } from '../../lib/richText';
import { MentionSuggestionsPopover, useMentionAutocomplete } from '../MentionAutocomplete';

type RichTextEditorProps = {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder: string;
  maxPlainLength: number;
  maxRawLength?: number;
  minRows?: number;
  ariaLabel?: string;
  autoFocus?: boolean;
};

const MAX_HISTORY = 40;

export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder,
  maxPlainLength,
  maxRawLength = 4500,
  minRows = 5,
  ariaLabel = 'Post content',
  autoFocus = false,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  const plainLength = stripFormattingToPlainText(value).length;
  const remaining = maxPlainLength - plainLength;

  const commitChange = (next: string, focusSelection?: { start: number; end: number }) => {
    if (next.length > maxRawLength) return;
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), value]);
    setRedoStack([]);
    onChange(next);

    if (focusSelection) {
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(focusSelection.start, focusSelection.end);
      });
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevValue = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), value]);
    onChange(prevValue);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextValue = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), value]);
    onChange(nextValue);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const wrapSelection = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const selected = value.slice(start, end);

    // Toggle off if already wrapped directly inside selection markers
    const prevSlice = value.slice(Math.max(0, start - before.length), start);
    const nextSlice = value.slice(end, end + after.length);
    if (selected && prevSlice === before && nextSlice === after) {
      const unwrapped =
        value.slice(0, start - before.length) + selected + value.slice(end + after.length);
      commitChange(unwrapped, {
        start: start - before.length,
        end: end - before.length,
      });
      return;
    }

    const inner = selected || fallbackText;
    const next = value.slice(0, start) + before + inner + after + value.slice(end);
    commitChange(next, {
      start: start + before.length,
      end: start + before.length + inner.length,
    });
  };

  const prefixLines = (mode: 'heading' | 'ul' | 'ol') => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;

    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextNewline = value.indexOf('\n', end);
    const lineEnd = nextNewline === -1 ? value.length : nextNewline;

    const block = value.slice(lineStart, lineEnd);
    const lines = block.split('\n');

    const transformed = lines
      .map((line, idx) => {
        if (mode === 'heading') {
          if (/^##\s+/.test(line)) return line.replace(/^##\s+/, '');
          return `## ${line.replace(/^#{1,3}\s+/, '') || 'Heading'}`;
        }
        if (mode === 'ul') {
          if (/^-\s+/.test(line)) return line.replace(/^-\s+/, '');
          return `- ${line.replace(/^\d+\.\s+/, '')}`;
        }
        if (/^\d+\.\s+/.test(line)) return line.replace(/^\d+\.\s+/, '');
        return `${idx + 1}. ${line.replace(/^[-*]\s+/, '')}`;
      })
      .join('\n');

    const next = value.slice(0, lineStart) + transformed + value.slice(lineEnd);
    commitChange(next, {
      start: lineStart,
      end: lineStart + transformed.length,
    });
  };

  const openLinkPopover = () => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    selectionRef.current = { start, end };
    const selected = value.slice(start, end).trim();
    setLinkLabel(selected);
    setLinkUrl('https://');
    setLinkError(null);
    setLinkPopoverOpen(true);
  };

  const handleInsertLink = () => {
    const checked = validateHttpsUrl(linkUrl);
    if (!checked.valid) {
      setLinkError(checked.error);
      return;
    }
    const label = (linkLabel.trim() || checked.domain).replace(/[[\]]/g, '');
    const token = `[${label}](${checked.url})`;
    const { start, end } = selectionRef.current;
    const next = value.slice(0, start) + token + value.slice(end);
    setLinkPopoverOpen(false);
    setLinkError(null);
    commitChange(next, { start: start + token.length, end: start + token.length });
  };

  const mention = useMentionAutocomplete({
    text: value,
    caret,
    excludeUid: auth.currentUser?.uid,
    onInsert: (nextText, nextCaret) => {
      if (nextText.length > maxRawLength) return;
      setCaret(nextCaret);
      commitChange(nextText, { start: nextCaret, end: nextCaret });
    },
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention.handleKeyDown(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;

    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      wrapSelection('**', '**', 'bold text');
    } else if (key === 'i') {
      e.preventDefault();
      wrapSelection('*', '*', 'italic text');
    } else if (key === 'u') {
      e.preventDefault();
      wrapSelection('__', '__', 'underlined text');
    } else if (key === 'k') {
      e.preventDefault();
      openLinkPopover();
    } else if (key === 'z' && !e.shiftKey) {
      if (undoStack.length > 0) {
        e.preventDefault();
        handleUndo();
      }
    } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
      if (redoStack.length > 0) {
        e.preventDefault();
        handleRedo();
      }
    }
  };

  const toolBtnClass =
    'inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100';

  return (
    <div className="rounded-xl border border-slate-200 bg-white transition-colors focus-within:border-cobalt-600 dark:border-slate-700/90 dark:bg-slate-900 dark:focus-within:border-cobalt-500">
      {/* Formatting toolbar */}
      <div
        role="toolbar"
        aria-label="Text formatting"
        className="flex flex-wrap items-center justify-between gap-1 rounded-t-xl border-b border-slate-100 bg-slate-50/90 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/90"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            onClick={() => wrapSelection('**', '**', 'bold text')}
            title="Bold (Ctrl+B)"
            aria-label="Bold"
            className={toolBtnClass}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => wrapSelection('*', '*', 'italic text')}
            title="Italic (Ctrl+I)"
            aria-label="Italic"
            className={toolBtnClass}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => wrapSelection('__', '__', 'underlined text')}
            title="Underline (Ctrl+U)"
            aria-label="Underline"
            className={toolBtnClass}
          >
            <Underline className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

          <button
            type="button"
            onClick={() => prefixLines('heading')}
            title="Heading"
            aria-label="Heading"
            className={toolBtnClass}
          >
            <Heading2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => prefixLines('ul')}
            title="Bulleted list"
            aria-label="Bulleted list"
            className={toolBtnClass}
          >
            <List className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => prefixLines('ol')}
            title="Numbered list"
            aria-label="Numbered list"
            className={toolBtnClass}
          >
            <ListOrdered className="h-3.5 w-3.5" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

          <button
            type="button"
            onClick={openLinkPopover}
            title="Insert HTTPS link (Ctrl+K)"
            aria-label="Insert link"
            aria-expanded={linkPopoverOpen}
            className={`${toolBtnClass} ${linkPopoverOpen ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/20 dark:text-cobalt-300' : ''}`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className={toolBtnClass}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className={toolBtnClass}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Inline HTTPS link insertion bar */}
      {linkPopoverOpen && (
        <div className="border-b border-slate-200/80 bg-cobalt-50/40 px-3 py-2.5 dark:border-slate-800 dark:bg-cobalt-950/20">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Link text (optional)"
              aria-label="Link display text"
              maxLength={100}
              className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                if (linkError) setLinkError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleInsertLink();
                } else if (e.key === 'Escape') {
                  setLinkPopoverOpen(false);
                }
              }}
              placeholder="https://example.org"
              aria-label="HTTPS link URL"
              className="h-8 flex-[1.4] rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleInsertLink}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-cobalt-600 px-2.5 text-xs font-medium text-white hover:bg-cobalt-700"
              >
                <Check className="h-3.5 w-3.5" />
                Insert
              </button>
              <button
                type="button"
                onClick={() => setLinkPopoverOpen(false)}
                aria-label="Cancel link insertion"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {linkError && (
            <p className="mt-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-400">
              {linkError}
            </p>
          )}
        </div>
      )}

      {/* Textarea */}
      <div className="relative">
        <textarea
          ref={textareaRef}
          id={id}
          rows={minRows}
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          maxLength={maxRawLength}
          value={value}
          onKeyDown={handleKeyDown}
          onClick={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyUp={(e) => setCaret(e.currentTarget.selectionStart)}
          onBlur={() => {
            window.setTimeout(() => mention.dismiss(), 120);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setCaret(e.target.selectionStart);
            setUndoStack((prev) => {
              // Avoid pushing every single keystroke separately when typing fast; snapshot on whitespace/paste/large delta
              const last = prev[prev.length - 1];
              if (last !== undefined && Math.abs(next.length - value.length) === 1 && !/\s/.test(next.slice(-1))) {
                return prev;
              }
              return [...prev.slice(-(MAX_HISTORY - 1)), value];
            });
            setRedoStack([]);
            onChange(next);
          }}
          placeholder={placeholder}
          className="block min-h-[120px] w-full resize-y bg-transparent px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
        />
        <MentionSuggestionsPopover
          open={mention.isOpen}
          query={mention.query}
          candidates={mention.candidates}
          loading={mention.loading}
          activeIndex={mention.activeIndex}
          onHoverIndex={mention.setActiveIndex}
          onSelect={mention.selectCandidate}
          placement="below"
        />
      </div>

      {/* Bottom subtle status bar */}
      <div className="flex items-center justify-between rounded-b-xl border-t border-slate-100 bg-slate-50/50 px-3.5 py-1.5 text-[11px] text-slate-400 dark:border-slate-800/80 dark:bg-slate-900/50 dark:text-slate-500">
        <span>Supports **bold**, *italic*, __underline__, ## heading, lists, @mentions &amp; HTTPS links</span>
        <span
          className={`font-mono tabular-nums ${
            remaining < 0
              ? 'font-semibold text-rose-600 dark:text-rose-400'
              : remaining < 150
                ? 'font-medium text-amber-700 dark:text-amber-400'
                : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          {plainLength}/{maxPlainLength}
        </span>
      </div>
    </div>
  );
}
