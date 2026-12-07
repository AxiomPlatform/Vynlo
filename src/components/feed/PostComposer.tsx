import {
  BarChart2,
  FileText,
  HelpCircle,
  Link2,
  MessageSquarePlus,
} from 'lucide-react';
import type { ComposerPostType } from '../../lib/feedService';
import type { StudentProfile } from '../../lib/profileService';
import { StudentAvatar } from '../StudentAvatar';

type PostComposerProps = {
  profile: StudentProfile;
  draftCount: number;
  onOpenComposer: (initialType: ComposerPostType, openDrafts?: boolean) => void;
};

const QUICK_ACTIONS: {
  id: ComposerPostType;
  label: string;
  icon: typeof MessageSquarePlus;
  accent: string;
}[] = [
  {
    id: 'general',
    label: 'General post',
    icon: MessageSquarePlus,
    accent: 'text-slate-600 dark:text-slate-300',
  },
  {
    id: 'question',
    label: 'Question',
    icon: HelpCircle,
    accent: 'text-cobalt-600 dark:text-cobalt-400',
  },
  {
    id: 'poll',
    label: 'Poll',
    icon: BarChart2,
    accent: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'resource',
    label: 'Resource',
    icon: Link2,
    accent: 'text-emerald-600 dark:text-emerald-400',
  },
];

export function PostComposer({
  profile,
  draftCount,
  onOpenComposer,
}: PostComposerProps) {
  return (
    <div
      id="feed-composer-trigger"
      className="rounded-2xl border border-slate-200/90 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1321] dark:hover:border-slate-700 sm:p-5"
    >
      <div className="flex items-center gap-3">
        <StudentAvatar
          username={profile.username}
          color={profile.avatarColor}
          preset={profile.avatarPreset}
          imageUrl={profile.avatarUrl}
          imageTransform={profile.avatarTransform}
          frame={profile.avatarFrame}
          accentColor={profile.accentColor}
          size="sm"
          className="shrink-0"
        />

        <button
          type="button"
          onClick={() => onOpenComposer('general')}
          className="flex min-h-[42px] flex-1 items-center rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-left text-sm text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-900 dark:hover:text-slate-200"
        >
          <span className="truncate">
            Share a thought, ask a question, or start a poll...
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenComposer('general')}
          className="hidden min-h-[42px] shrink-0 items-center justify-center rounded-xl bg-cobalt-600 px-4 text-xs font-medium text-white shadow-xs transition-colors hover:bg-cobalt-700 sm:inline-flex"
        >
          Create post
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-1">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onOpenComposer(action.id)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Icon className={`h-3.5 w-3.5 ${action.accent}`} />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onOpenComposer('general', true)}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <FileText className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
          <span>Drafts</span>
          {draftCount > 0 && (
            <span className="font-mono text-[11px] font-semibold tabular-nums text-cobalt-700 dark:text-cobalt-400">
              {draftCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
