import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Info,
  Loader2,
  MessageSquarePlus,
  Pin,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CommunityApiError,
  completeCommunityOnboardingApi,
} from '../../lib/communityApi';
import {
  getCommunityCategoryLabel,
  type CommunityCategoryId,
  type CommunityDetail,
  type CommunityOnboardingConfig,
  type CommunityRule,
  type CommunityStarterActionType,
} from '../../lib/communityTypes';
import type { ImageTransform } from '../../lib/imageTransform';
import { CommunityAvatar, CommunityBanner } from './CommunityAvatar';

type OnboardingCommunityPreview = {
  id: string;
  name: string;
  username: string;
  category: CommunityCategoryId;
  avatarUrl?: string;
  avatarTransform?: ImageTransform | null;
  bannerUrl?: string;
  bannerTransform?: ImageTransform | null;
  memberCount: number;
  postCount: number;
  rules: CommunityRule[];
  onboarding: CommunityOnboardingConfig;
  viewerOnboardingAnswers?: Record<string, string[]>;
  viewerOnboardingCompleted?: boolean;
};

type StepDescriptor =
  | { kind: 'welcome' }
  | { kind: 'prompt'; promptIndex: number }
  | { kind: 'finish' };

function starterActionIcon(actionType: CommunityStarterActionType) {
  switch (actionType) {
    case 'compose_post':
      return MessageSquarePlus;
    case 'view_pinned':
      return Pin;
    case 'view_resources':
      return BookOpen;
    case 'view_about':
      return Info;
    default:
      return Compass;
  }
}

export function CommunityOnboardingModal({
  open,
  community,
  previewMode = false,
  isEditingAnswers = false,
  onClose,
  onCompleted,
  onStarterAction,
}: {
  open: boolean;
  community: OnboardingCommunityPreview;
  /** When true (used in Manage page preview), never hits the server */
  previewMode?: boolean;
  /** True when an existing member re-opens onboarding to update their tags */
  isEditingAnswers?: boolean;
  onClose: () => void;
  onCompleted?: (updated: CommunityDetail) => void;
  onStarterAction?: (actionType: CommunityStarterActionType) => void;
}) {
  const config = community.onboarding;

  const steps = useMemo<StepDescriptor[]>(() => {
    const list: StepDescriptor[] = [];
    if (!isEditingAnswers) {
      list.push({ kind: 'welcome' });
    }
    config.prompts.forEach((_, idx) => {
      list.push({ kind: 'prompt', promptIndex: idx });
    });
    const needsFinishStep =
      (config.requireRulesAgreement && community.rules.length > 0 && !isEditingAnswers) ||
      (config.starterActions.length > 0 && !isEditingAnswers) ||
      list.length === 0;
    if (needsFinishStep) {
      list.push({ kind: 'finish' });
    }
    return list;
  }, [
    isEditingAnswers,
    config.prompts,
    config.requireRulesAgreement,
    config.starterActions.length,
    community.rules.length,
  ]);

  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [selectedAction, setSelectedAction] = useState<CommunityStarterActionType | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize state ONLY when modal opens (prevents parent re-renders from wiping selections)
  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    setAnswers(community.viewerOnboardingAnswers ? { ...community.viewerOnboardingAnswers } : {});
    setRulesAccepted(Boolean(community.viewerOnboardingCompleted || isEditingAnswers));
    setSelectedAction(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, community.id]);

  // Body scroll lock & Escape handler
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, saving]);

  if (!open) return null;

  const safeStepIdx = Math.min(stepIdx, Math.max(0, steps.length - 1));
  const current = steps[safeStepIdx] ?? { kind: 'welcome' };
  const isFirst = safeStepIdx === 0;
  const isLast = safeStepIdx === steps.length - 1;

  const selectedTagsPreview = (() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const p of config.prompts) {
      const picked = new Set(answers[p.id] ?? []);
      for (const opt of p.options) {
        if (picked.has(opt.id) && opt.assignsTag) {
          const key = opt.assignsTag.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            out.push(opt.assignsTag);
          }
        }
      }
    }
    return out;
  })();

  const toggleOption = (promptId: string, optionId: string, multiple: boolean) => {
    setError(null);
    setAnswers((prev) => {
      const cur = prev[promptId] ?? [];
      if (multiple) {
        return {
          ...prev,
          [promptId]: cur.includes(optionId)
            ? cur.filter((id) => id !== optionId)
            : [...cur, optionId],
        };
      }
      return {
        ...prev,
        [promptId]: cur.includes(optionId) ? [] : [optionId],
      };
    });
  };

  const canAdvanceCurrent = (() => {
    if (current.kind === 'prompt') {
      const prompt = config.prompts[current.promptIndex];
      if (prompt?.required) {
        return (answers[prompt.id]?.length ?? 0) > 0;
      }
    }
    if (current.kind === 'finish') {
      if (
        config.requireRulesAgreement &&
        community.rules.length > 0 &&
        !isEditingAnswers &&
        !rulesAccepted
      ) {
        return false;
      }
    }
    return true;
  })();

  const handleFinish = async (skipped = false, triggerAction?: CommunityStarterActionType) => {
    if (saving) return;
    if (previewMode) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { community: updated } = await completeCommunityOnboardingApi(community.id, {
        answers,
        rulesAccepted: rulesAccepted || isEditingAnswers,
        skipped,
      });
      onCompleted?.(updated);
      onClose();
      const actionToRun = triggerAction ?? selectedAction;
      if (actionToRun && actionToRun !== 'none') {
        onStarterAction?.(actionToRun);
      }
    } catch (err) {
      setError(
        err instanceof CommunityApiError
          ? err.message
          : 'Could not save your onboarding preferences.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleNext = () => {
    setError(null);
    if (!canAdvanceCurrent) {
      if (current.kind === 'prompt') {
        setError('Please pick at least one option to continue.');
      } else if (current.kind === 'finish') {
        setError('Please accept the community rules to enter.');
      }
      return;
    }
    if (isLast) {
      void handleFinish(false);
    } else {
      setStepIdx((i) => Math.min(steps.length - 1, i + 1));
    }
  };

  const mustAcceptRules =
    config.requireRulesAgreement && community.rules.length > 0 && !isEditingAnswers;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
    >
      <div
        onClick={() => {
          if (saving) return;
          if (previewMode || isEditingAnswers) {
            onClose();
          } else {
            void handleFinish(true);
          }
        }}
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-[3px]"
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_28px_64px_-18px_rgba(15,23,42,0.35)] dark:border-slate-800 dark:bg-[#0D1321] dark:shadow-[0_28px_64px_-18px_rgba(0,0,0,0.85)]">
        {/* Progress bar at very top */}
        <div className="flex gap-1 bg-slate-100 px-3 pt-2.5 pb-2 dark:bg-slate-900">
          {steps.map((_, idx) => (
            <div
              key={idx}
              className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
                idx <= safeStepIdx
                  ? 'bg-cobalt-600 dark:bg-cobalt-400'
                  : 'bg-slate-200 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>

        {/* Close / Preview tag */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800/80">
          <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CommunityAvatar
              name={community.name}
              category={community.category}
              avatarUrl={community.avatarUrl}
              avatarTransform={community.avatarTransform}
              size="xs"
            />
            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
              {community.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums">
              Step {safeStepIdx + 1} of {steps.length}
            </span>
            {previewMode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 font-medium text-amber-700 dark:text-amber-400">
                  Preview
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (previewMode || isEditingAnswers) {
                onClose();
              } else {
                void handleFinish(true);
              }
            }}
            aria-label="Close onboarding"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {current.kind === 'welcome' && (
            <div>
              <CommunityBanner
                name={community.name}
                category={community.category}
                bannerUrl={community.bannerUrl}
                bannerTransform={community.bannerTransform}
                heightClass="h-32 sm:h-36"
              />
              <div className="px-6 pb-6">
                <div className="-mt-9 relative inline-block">
                  <CommunityAvatar
                    name={community.name}
                    category={community.category}
                    avatarUrl={community.avatarUrl}
                    avatarTransform={community.avatarTransform}
                    size="xl"
                    className="ring-4 ring-white dark:ring-[#0D1321]"
                  />
                </div>
                <h2
                  id="onboarding-modal-title"
                  className="mt-3 font-display text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50"
                >
                  {config.welcomeTitle || `Welcome to ${community.name}`}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{getCommunityCategoryLabel(community.category)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {community.memberCount}{' '}
                    {community.memberCount === 1 ? 'member' : 'members'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {community.postCount} {community.postCount === 1 ? 'post' : 'posts'}
                  </span>
                </div>
                {config.welcomeMessage && (
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {config.welcomeMessage}
                  </p>
                )}

                <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    What takes less than 20 seconds:
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {config.prompts.length > 0 && (
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                        <span>
                          Answer {config.prompts.length}{' '}
                          {config.prompts.length === 1 ? 'quick question' : 'quick questions'} to
                          personalize your member tags
                        </span>
                      </li>
                    )}
                    {mustAcceptRules && (
                      <li className="flex items-center gap-2">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                        <span>Review and agree to {community.rules.length} community rules</span>
                      </li>
                    )}
                    {config.starterActions.length > 0 && (
                      <li className="flex items-center gap-2">
                        <Compass className="h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                        <span>Pick where you want to jump in first</span>
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {current.kind === 'prompt' && (() => {
            const prompt = config.prompts[current.promptIndex];
            if (!prompt) return null;
            const picked = new Set(answers[prompt.id] ?? []);
            return (
              <div className="p-6">
                <p className="text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
                  {isEditingAnswers ? 'Personalize your tags' : `Question ${current.promptIndex + 1} of ${config.prompts.length}`}
                  {' · '}
                  {prompt.multiple ? 'Select all that apply' : 'Choose one'}
                  {prompt.required ? ' · Required' : ' · Optional'}
                </p>
                <h2
                  id="onboarding-modal-title"
                  className="mt-1.5 font-display text-xl font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50"
                >
                  {prompt.question}
                </h2>

                <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                  {prompt.options.map((opt) => {
                    const active = picked.has(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleOption(prompt.id, opt.id, prompt.multiple)}
                        className={`group flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${
                          active
                            ? 'border-cobalt-600 bg-cobalt-50/70 shadow-xs dark:border-cobalt-400 dark:bg-cobalt-600/15'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-semibold ${
                              active
                                ? 'text-cobalt-900 dark:text-cobalt-200'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {opt.label}
                          </p>
                          {opt.description && (
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {opt.description}
                            </p>
                          )}
                          {opt.assignsTag && (
                            <p className="mt-1.5 font-mono text-[11px] text-cobalt-700 dark:text-cobalt-400">
                              Tag: {opt.assignsTag}
                            </p>
                          )}
                        </div>
                        <span
                          className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center border transition-colors ${
                            prompt.multiple ? 'rounded-md' : 'rounded-full'
                          } ${
                            active
                              ? 'border-cobalt-600 bg-cobalt-600 text-white dark:border-cobalt-400 dark:bg-cobalt-500'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                          }`}
                        >
                          {active && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedTagsPreview.length > 0 && (
                  <p className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Your member tags:{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {selectedTagsPreview.join(' · ')}
                    </span>
                  </p>
                )}
              </div>
            );
          })()}

          {current.kind === 'finish' && (
            <div className="space-y-5 p-6">
              <div>
                <h2
                  id="onboarding-modal-title"
                  className="font-display text-xl font-bold tracking-[-0.02em] text-slate-950 dark:text-slate-50"
                >
                  {mustAcceptRules ? 'One last check before you jump in' : 'You’re all set'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {selectedTagsPreview.length > 0
                    ? `Active tags: ${selectedTagsPreview.join(' · ')}`
                    : `Ready to explore /c/${community.username}.`}
                </p>
              </div>

              {mustAcceptRules && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="h-4 w-4 text-cobalt-600 dark:text-cobalt-400" />
                    Community rules
                  </p>
                  <ol className="mt-2.5 max-h-44 space-y-2 overflow-y-auto pr-1 text-xs">
                    {community.rules.map((r, i) => (
                      <li key={r.id}>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {i + 1}. {r.title}
                        </span>
                        {r.description && (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                            {r.description}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                  <label className="mt-3.5 flex cursor-pointer items-center gap-2.5 border-t border-slate-200/80 pt-3 text-xs font-medium text-slate-800 dark:border-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={rulesAccepted}
                      onChange={(e) => {
                        setRulesAccepted(e.target.checked);
                        setError(null);
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-cobalt-600 focus:ring-cobalt-600"
                    />
                    <span>I have read and agree to follow these community rules.</span>
                  </label>
                </div>
              )}

              {config.starterActions.length > 0 && !isEditingAnswers && (
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Suggested first step (optional)
                  </p>
                  <div className="mt-2 space-y-2">
                    {config.starterActions.map((act) => {
                      const Icon = starterActionIcon(act.actionType);
                      const isPicked = selectedAction === act.actionType && act.actionType !== 'none';
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onClick={() =>
                            setSelectedAction((prev) =>
                              prev === act.actionType ? null : act.actionType,
                            )
                          }
                          className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                            isPicked
                              ? 'border-cobalt-600 bg-cobalt-50/70 dark:border-cobalt-400 dark:bg-cobalt-600/15'
                              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                          }`}
                        >
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-cobalt-600 dark:bg-slate-800 dark:text-cobalt-400">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {act.title}
                            </p>
                            {act.description && (
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {act.description}
                              </p>
                            )}
                          </div>
                          {isPicked && (
                            <Check className="h-4 w-4 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="px-6 pb-4">
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {!isFirst ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setError(null);
                  setStepIdx((i) => Math.max(0, i - 1));
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : !previewMode && !isEditingAnswers ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinish(true)}
                className="inline-flex min-h-[38px] items-center rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                Skip for now
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Close
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={saving || !canAdvanceCurrent}
            onClick={handleNext}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isLast
              ? previewMode
                ? 'Done previewing'
                : isEditingAnswers
                  ? 'Save preferences'
                  : `Enter ${community.name}`
              : current.kind === 'welcome'
                ? 'Get started'
                : 'Continue'}
            {!isLast && <ArrowRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
