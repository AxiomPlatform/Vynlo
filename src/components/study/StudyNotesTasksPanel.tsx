import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Eye,
  FileText,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  NOTE_TEMPLATES,
  type RoomMemberProfile,
  type StudyTaskItem,
} from '../../lib/studyGroupTypes';
import { SafeMarkdownPreview } from './SafeMarkdownPreview';

type StudyNotesTasksPanelProps = {
  view: 'notes' | 'tasks';
  notesContent: string;
  notesRevision: number;
  notesLastEditedBy: string;
  notesUpdatedAt: string;
  tasks: StudyTaskItem[];
  members: RoomMemberProfile[];
  onNotesChange: (content: string) => void;
  onAddTask: (text: string, assignee?: string) => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onClearCompletedTasks: () => void;
};

export function StudyNotesTasksPanel({
  view,
  notesContent,
  notesRevision,
  notesLastEditedBy,
  notesUpdatedAt,
  tasks,
  members,
  onNotesChange,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onClearCompletedTasks,
}: StudyNotesTasksPanelProps) {
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [draft, setDraft] = useState(notesContent);
  const [pendingTemplate, setPendingTemplate] = useState<string | null>(null);
  const [taskText, setTaskText] = useState('');
  const [assignee, setAssignee] = useState('');
  const [syncState, setSyncState] = useState<'synced' | 'syncing'>('synced');

  const isRemoteUpdateRef = useRef(false);
  const debounceRef = useRef<number | null>(null);
  const lastSentRef = useRef(notesContent);

  useEffect(() => {
    if (notesContent === lastSentRef.current) {
      setSyncState('synced');
      return;
    }
    isRemoteUpdateRef.current = true;
    setDraft(notesContent);
    lastSentRef.current = notesContent;
    setSyncState('synced');
  }, [notesContent, notesRevision]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const handleDraftChange = (next: string) => {
    setDraft(next);
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      return;
    }
    setSyncState('syncing');
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      lastSentRef.current = next;
      onNotesChange(next);
      setSyncState('synced');
    }, 350);
  };

  const applyTemplate = (templateKey: string) => {
    const tpl = NOTE_TEMPLATES[templateKey];
    if (!tpl) return;
    if (draft.trim().length > 0 && pendingTemplate !== templateKey) {
      setPendingTemplate(templateKey);
      return;
    }
    setPendingTemplate(null);
    setDraft(tpl.content);
    lastSentRef.current = tpl.content;
    onNotesChange(tpl.content);
    setMode('edit');
  };

  const handleSubmitTask = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = taskText.trim();
    if (!cleaned) return;
    onAddTask(cleaned, assignee || undefined);
    setTaskText('');
    setAssignee('');
  };

  if (view === 'notes') {
    const updatedLabel = notesUpdatedAt
      ? new Date(notesUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '';

    return (
      <section className="flex h-full min-h-0 flex-col bg-white dark:bg-[#0D1321]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <FileText className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
            <span className="truncate">
              {syncState === 'syncing'
                ? 'Syncing…'
                : notesLastEditedBy
                  ? `Last edit by @${notesLastEditedBy}${updatedLabel ? ` · ${updatedLabel}` : ''}`
                  : 'Live Markdown notes'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="note-template-select" className="sr-only">
              Note template
            </label>
            <select
              id="note-template-select"
              value=""
              onChange={(e) => {
                if (e.target.value) applyTemplate(e.target.value);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-cobalt-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="">Template…</option>
              {Object.entries(NOTE_TEMPLATES).map(([key, tpl]) => (
                <option key={key} value={key}>
                  {tpl.label}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  mode === 'edit'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  mode === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>Preview</span>
              </button>
            </div>
          </div>
        </div>

        {pendingTemplate && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              Replace current shared notes with{' '}
              <strong>{NOTE_TEMPLATES[pendingTemplate]?.label}</strong>?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingTemplate(null)}
                className="rounded-md px-2 py-0.5 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => applyTemplate(pendingTemplate)}
                className="rounded-md bg-amber-600 px-2.5 py-0.5 font-semibold text-white hover:bg-amber-700"
              >
                Replace
              </button>
            </div>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {mode === 'edit' ? (
            <textarea
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              maxLength={25000}
              placeholder="# Session Notes&#10;&#10;Write together in real time. Supports **bold**, `code`, - bullets, and - [ ] checkboxes."
              className="mx-auto block h-full min-h-[300px] w-full max-w-3xl resize-none bg-transparent p-4 font-mono text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none sm:p-6 sm:text-[13px] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          ) : (
            <div className="mx-auto max-w-3xl p-4 sm:p-6">
              <SafeMarkdownPreview
                content={draft}
                emptyText="Nothing written yet. Switch to Edit or pick a template to start."
              />
            </div>
          )}
        </div>
      </section>
    );
  }

  // Focused Tasks view
  const completedCount = tasks.filter((t) => t.completed).length;
  const totalCount = tasks.length;
  const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <section className="flex h-full min-h-0 flex-col bg-white dark:bg-[#0D1321]">
      <div className="border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <CheckSquare className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
            <span className="font-medium text-slate-900 dark:text-white">Shared Checklist</span>
            <span className="font-mono text-slate-500 tabular-nums">
              {completedCount}/{totalCount} done
            </span>
          </div>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={onClearCompletedTasks}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Clear completed
            </button>
          )}
        </div>
        {totalCount > 0 && (
          <div className="mx-auto mt-2 h-1.5 max-w-2xl overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-cobalt-600 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-2xl space-y-4">
          <form onSubmit={handleSubmitTask} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={taskText}
              onChange={(e) => setTaskText(e.target.value)}
              maxLength={180}
              placeholder="Add a task for the group…"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cobalt-500 focus:bg-white focus:outline-none sm:text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-2">
              {members.length > 0 && (
                <select
                  aria-label="Assign task"
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700 focus:border-cobalt-500 focus:outline-none sm:w-32 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="">Anyone</option>
                  {members.map((m) => (
                    <option key={m.uid} value={m.username}>
                      @{m.username}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="submit"
                disabled={!taskText.trim()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cobalt-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          {tasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Break your study goal into small tasks to check off together.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
              {tasks.map((task) => (
                <li
                  key={task.id}
                  className="group flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-900/70"
                >
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    aria-label={task.completed ? 'Mark incomplete' : 'Mark complete'}
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      task.completed
                        ? 'border-cobalt-600 bg-cobalt-600 text-white'
                        : 'border-slate-300 hover:border-cobalt-500 dark:border-slate-600'
                    }`}
                  >
                    {task.completed && <Check className="h-3 w-3 stroke-[3]" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`break-words text-sm leading-snug sm:text-xs ${
                        task.completed
                          ? 'text-slate-400 line-through dark:text-slate-500'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {task.text}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                      {task.assignee ? `@${task.assignee}` : `by @${task.createdBy}`}
                      {task.completed && task.completedBy ? ` · done by @${task.completedBy}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label="Delete task"
                    className="rounded p-1 text-slate-400 transition-opacity hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
