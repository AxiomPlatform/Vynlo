import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Eye,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CommunityApiError,
  updateCommunityOnboardingApi,
  updateCommunityRulesApi,
} from '../../lib/communityApi';
import {
  COMMUNITY_LIMITS,
  type CommunityDetail,
  type CommunityOnboardingConfig,
  type CommunityRule,
  type CommunityStarterActionType,
} from '../../lib/communityTypes';
import { CommunityOnboardingModal } from './CommunityOnboardingModal';

const ACTION_TYPE_LABELS: Array<{ id: CommunityStarterActionType; label: string }> = [
  { id: 'compose_post', label: 'Open post composer' },
  { id: 'view_pinned', label: 'Jump to pinned posts' },
  { id: 'view_resources', label: 'Open resources channel' },
  { id: 'view_about', label: 'Open About & leadership' },
  { id: 'none', label: 'Informational only' },
];

function cloneOnboarding(config: CommunityOnboardingConfig): CommunityOnboardingConfig {
  return {
    ...config,
    prompts: config.prompts.map((p) => ({
      ...p,
      options: p.options.map((o) => ({ ...o })),
    })),
    starterActions: config.starterActions.map((a) => ({ ...a })),
  };
}

function cloneRules(rules: CommunityRule[]): CommunityRule[] {
  return rules.map((r, i) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    order: i,
  }));
}

export function CommunityOnboardingEditor({
  community,
  onSaved,
  onRulesSaved,
  onError,
}: {
  community: CommunityDetail;
  onSaved: (next: CommunityOnboardingConfig) => void;
  onRulesSaved?: (next: CommunityRule[]) => void;
  onError: (msg: string) => void;
}) {
  const [draft, setDraft] = useState<CommunityOnboardingConfig>(() =>
    cloneOnboarding(community.onboarding),
  );
  const [rulesDraft, setRulesDraft] = useState<CommunityRule[]>(() => cloneRules(community.rules));
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  // Sync rulesDraft if rules were updated externally (e.g. from the Rules tab)
  useEffect(() => {
    setRulesDraft(cloneRules(community.rules));
  }, [community.rules]);

  const clearValidation = () => {
    if (validationError) setValidationError(null);
  };

  const addPrompt = () => {
    if (draft.prompts.length >= COMMUNITY_LIMITS.maxOnboardingPrompts) return;
    clearValidation();
    const id = `prompt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setDraft((prev) => ({
      ...prev,
      prompts: [
        ...prev.prompts,
        {
          id,
          question: '',
          required: false,
          multiple: true,
          options: [
            { id: `opt_${Date.now()}_1`, label: '', description: '', assignsTag: '' },
            { id: `opt_${Date.now()}_2`, label: '', description: '', assignsTag: '' },
          ],
        },
      ],
    }));
  };

  const removePrompt = (promptId: string) => {
    clearValidation();
    setDraft((prev) => ({
      ...prev,
      prompts: prev.prompts.filter((p) => p.id !== promptId),
    }));
  };

  const movePrompt = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= draft.prompts.length) return;
    setDraft((prev) => {
      const copy = [...prev.prompts];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return { ...prev, prompts: copy };
    });
  };

  const addOption = (promptId: string) => {
    clearValidation();
    setDraft((prev) => ({
      ...prev,
      prompts: prev.prompts.map((p) =>
        p.id === promptId && p.options.length < COMMUNITY_LIMITS.maxPromptOptions
          ? {
              ...p,
              options: [
                ...p.options,
                {
                  id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  label: '',
                  description: '',
                  assignsTag: '',
                },
              ],
            }
          : p,
      ),
    }));
  };

  const addRule = () => {
    if (rulesDraft.length >= COMMUNITY_LIMITS.maxRules) return;
    clearValidation();
    setRulesDraft((prev) => [
      ...prev,
      {
        id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        title: '',
        description: '',
        order: prev.length,
      },
    ]);
  };

  const moveRule = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= rulesDraft.length) return;
    setRulesDraft((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy.map((r, i) => ({ ...r, order: i }));
    });
  };

  const removeRule = (ruleId: string) => {
    clearValidation();
    setRulesDraft((prev) => prev.filter((r) => r.id !== ruleId).map((r, i) => ({ ...r, order: i })));
  };

  const addStarterAction = () => {
    if (draft.starterActions.length >= COMMUNITY_LIMITS.maxStarterActions) return;
    clearValidation();
    setDraft((prev) => ({
      ...prev,
      starterActions: [
        ...prev.starterActions,
        {
          id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          title: '',
          description: '',
          actionType: 'compose_post',
        },
      ],
    }));
  };

  const validateBeforeSave = (): string | null => {
    for (let i = 0; i < draft.prompts.length; i++) {
      const p = draft.prompts[i];
      const q = p.question.trim();
      const filledOptions = p.options.filter((o) => o.label.trim().length > 0);
      if (!q) {
        return `Question ${i + 1} needs a question title before saving (or remove it).`;
      }
      if (filledOptions.length < 2) {
        return `Question ${i + 1} ("${q.slice(0, 40)}") needs at least 2 filled answer options.`;
      }
    }

    for (let i = 0; i < rulesDraft.length; i++) {
      const r = rulesDraft[i];
      if (!r.title.trim()) {
        return `Rule ${i + 1} needs a title before saving (or remove it).`;
      }
    }

    for (let i = 0; i < draft.starterActions.length; i++) {
      const a = draft.starterActions[i];
      if (!a.title.trim() && a.description.trim()) {
        return `Starter step ${i + 1} needs a title before saving (or remove it).`;
      }
    }

    return null;
  };

  const handleSave = async () => {
    if (saving) return;
    const errMsg = validateBeforeSave();
    if (errMsg) {
      setValidationError(errMsg);
      onError(errMsg);
      return;
    }

    setValidationError(null);
    setSaving(true);
    try {
      const normalizedPrompts = draft.prompts.map((p) => ({
        ...p,
        question: p.question.trim(),
        options: p.options
          .filter((o) => o.label.trim().length > 0)
          .map((o) => ({
            ...o,
            label: o.label.trim(),
            description: o.description?.trim() ?? '',
            assignsTag: o.assignsTag?.trim() ?? '',
          })),
      }));
      const normalizedActions = draft.starterActions
        .filter((a) => a.title.trim().length > 0)
        .map((a) => ({
          ...a,
          title: a.title.trim(),
          description: a.description.trim(),
        }));
      const normalizedRules = rulesDraft.map((r) => ({
        id: r.id,
        title: r.title.trim(),
        description: r.description.trim(),
      }));

      const [{ rules: savedRules }, { onboarding: savedOnboarding }] = await Promise.all([
        updateCommunityRulesApi(community.id, normalizedRules),
        updateCommunityOnboardingApi(community.id, {
          ...draft,
          welcomeTitle: draft.welcomeTitle.trim(),
          welcomeMessage: draft.welcomeMessage.trim(),
          prompts: normalizedPrompts,
          starterActions: normalizedActions,
        }),
      ]);

      setRulesDraft(cloneRules(savedRules));
      setDraft(cloneOnboarding(savedOnboarding));
      onRulesSaved?.(savedRules);
      onSaved(savedOnboarding);
    } catch (err) {
      const msg = err instanceof CommunityApiError ? err.message : 'Could not save onboarding.';
      setValidationError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  const completionPct =
    community.memberCount > 0 && community.insights
      ? Math.round((community.insights.onboardingCompletedCount / community.memberCount) * 100)
      : 0;

  const validRuleCount = rulesDraft.filter((r) => r.title.trim().length > 0).length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
              Member onboarding
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Greet new members with a Discord-style welcome flow, custom role-tag questions, and
              rule agreement.
            </p>
            {community.insights && (
              <p className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {community.insights.onboardingCompletedCount}/{community.memberCount} members
                completed ({completionPct}%)
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview flow
          </button>
        </div>

        {/* Master toggles */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-cobalt-600 focus:ring-cobalt-600"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Enable onboarding for new members
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Shows automatically when someone joins or gets approved.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <input
              type="checkbox"
              checked={draft.requireRulesAgreement}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, requireRulesAgreement: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-cobalt-600 focus:ring-cobalt-600"
            />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Require rule agreement
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Members check a box accepting your {validRuleCount} community{' '}
                {validRuleCount === 1 ? 'rule' : 'rules'}.
              </p>
            </div>
          </label>
        </div>

        {/* Welcome screen copy */}
        <div className="mt-5 space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Welcome headline
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {draft.welcomeTitle.length}/{COMMUNITY_LIMITS.welcomeTitleMax}
              </span>
            </div>
            <input
              type="text"
              maxLength={COMMUNITY_LIMITS.welcomeTitleMax}
              value={draft.welcomeTitle}
              onChange={(e) => setDraft((prev) => ({ ...prev, welcomeTitle: e.target.value }))}
              placeholder={`Welcome to ${community.name}`}
              className="mt-1.5 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Welcome message
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {draft.welcomeMessage.length}/{COMMUNITY_LIMITS.welcomeMessageMax}
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={COMMUNITY_LIMITS.welcomeMessageMax}
              value={draft.welcomeMessage}
              onChange={(e) => setDraft((prev) => ({ ...prev, welcomeMessage: e.target.value }))}
              placeholder="Write a warm note explaining what this space is about..."
              className="mt-1.5 block w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Custom Prompts & Member Tag Assignment */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
              Questions &amp; self-assigned tags ({draft.prompts.length}/
              {COMMUNITY_LIMITS.maxOnboardingPrompts})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Each question needs a title and at least 2 filled options. Optional tags appear next
              to members’ names.
            </p>
          </div>
          <button
            type="button"
            disabled={draft.prompts.length >= COMMUNITY_LIMITS.maxOnboardingPrompts}
            onClick={addPrompt}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add question
          </button>
        </div>

        {draft.prompts.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No custom questions yet. Add one so new members can pick their focus tags when joining.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {draft.prompts.map((prompt, pIdx) => {
              const filledCount = prompt.options.filter((o) => o.label.trim().length > 0).length;
              const missingTitle = prompt.question.trim().length === 0;
              const missingOptions = filledCount < 2;
              return (
                <div
                  key={prompt.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-400">
                      Q{pIdx + 1}
                    </span>
                    <input
                      type="text"
                      maxLength={COMMUNITY_LIMITS.promptQuestionMax}
                      value={prompt.question}
                      onChange={(e) => {
                        clearValidation();
                        setDraft((prev) => ({
                          ...prev,
                          prompts: prev.prompts.map((p) =>
                            p.id === prompt.id ? { ...p, question: e.target.value } : p,
                          ),
                        }));
                      }}
                      placeholder="e.g. What topics are you most interested in?"
                      className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      disabled={pIdx === 0}
                      onClick={() => movePrompt(pIdx, -1)}
                      aria-label="Move question up"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-800"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={pIdx === draft.prompts.length - 1}
                      onClick={() => movePrompt(pIdx, 1)}
                      aria-label="Move question down"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-800"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePrompt(prompt.id)}
                      aria-label="Remove question"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={prompt.multiple}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              prompts: prev.prompts.map((p) =>
                                p.id === prompt.id ? { ...p, multiple: e.target.checked } : p,
                              ),
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-cobalt-600"
                        />
                        <span>Allow multiple answers</span>
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={prompt.required}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              prompts: prev.prompts.map((p) =>
                                p.id === prompt.id ? { ...p, required: e.target.checked } : p,
                              ),
                            }))
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-cobalt-600"
                        />
                        <span>Required</span>
                      </label>
                    </div>
                    {(missingTitle || missingOptions) && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-400">
                        {missingTitle
                          ? 'Add a question title'
                          : `Fill ${2 - filledCount} more ${2 - filledCount === 1 ? 'option' : 'options'} to save`}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-2">
                    {prompt.options.map((opt) => (
                      <div
                        key={opt.id}
                        className="grid gap-2 rounded-lg border border-slate-200/80 bg-white p-2.5 sm:grid-cols-[1fr_1fr_140px_auto] dark:border-slate-700/80 dark:bg-slate-900"
                      >
                        <input
                          type="text"
                          maxLength={COMMUNITY_LIMITS.optionLabelMax}
                          value={opt.label}
                          onChange={(e) => {
                            clearValidation();
                            setDraft((prev) => ({
                              ...prev,
                              prompts: prev.prompts.map((p) =>
                                p.id === prompt.id
                                  ? {
                                      ...p,
                                      options: p.options.map((o) =>
                                        o.id === opt.id ? { ...o, label: e.target.value } : o,
                                      ),
                                    }
                                  : p,
                              ),
                            }));
                          }}
                          placeholder="Option label"
                          className="h-8 rounded-md border border-slate-200 bg-transparent px-2 text-xs dark:border-slate-700"
                        />
                        <input
                          type="text"
                          maxLength={COMMUNITY_LIMITS.optionDescMax}
                          value={opt.description ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              prompts: prev.prompts.map((p) =>
                                p.id === prompt.id
                                  ? {
                                      ...p,
                                      options: p.options.map((o) =>
                                        o.id === opt.id ? { ...o, description: e.target.value } : o,
                                      ),
                                    }
                                  : p,
                              ),
                            }))
                          }
                          placeholder="Short hint (optional)"
                          className="h-8 rounded-md border border-slate-200 bg-transparent px-2 text-xs dark:border-slate-700"
                        />
                        <input
                          type="text"
                          maxLength={COMMUNITY_LIMITS.tagLabelMax}
                          value={opt.assignsTag ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              prompts: prev.prompts.map((p) =>
                                p.id === prompt.id
                                  ? {
                                      ...p,
                                      options: p.options.map((o) =>
                                        o.id === opt.id ? { ...o, assignsTag: e.target.value } : o,
                                      ),
                                    }
                                  : p,
                              ),
                            }))
                          }
                          placeholder="Tag (optional)"
                          className="h-8 rounded-md border border-slate-200 bg-transparent px-2 font-mono text-[11px] dark:border-slate-700"
                        />
                        <button
                          type="button"
                          disabled={prompt.options.length <= 2}
                          onClick={() => {
                            clearValidation();
                            setDraft((prev) => ({
                              ...prev,
                              prompts: prev.prompts.map((p) =>
                                p.id === prompt.id
                                  ? { ...p, options: p.options.filter((o) => o.id !== opt.id) }
                                  : p,
                              ),
                            }));
                          }}
                          aria-label="Remove option"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    {prompt.options.length < COMMUNITY_LIMITS.maxPromptOptions && (
                      <button
                        type="button"
                        onClick={() => addOption(prompt.id)}
                        className="inline-flex items-center gap-1 px-1 text-[11px] font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                      >
                        <Plus className="h-3 w-3" /> Add option
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Community Rules synced with onboarding & Rules tab */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
              Community rules ({rulesDraft.length}/{COMMUNITY_LIMITS.maxRules})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Shown during the rule agreement step and synced directly with your community’s Rules
              tab.
            </p>
          </div>
          <button
            type="button"
            disabled={rulesDraft.length >= COMMUNITY_LIMITS.maxRules}
            onClick={addRule}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add rule
          </button>
        </div>

        {rulesDraft.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No community rules yet. Add rules here so new members review and accept them on join.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {rulesDraft.map((rule, idx) => (
              <div
                key={rule.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">{idx + 1}.</span>
                  <input
                    type="text"
                    maxLength={COMMUNITY_LIMITS.ruleTitleMax}
                    value={rule.title}
                    onChange={(e) => {
                      clearValidation();
                      setRulesDraft((prev) =>
                        prev.map((r) => (r.id === rule.id ? { ...r, title: e.target.value } : r)),
                      );
                    }}
                    placeholder="Rule title"
                    className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveRule(idx, -1)}
                    aria-label="Move rule up"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-800"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === rulesDraft.length - 1}
                    onClick={() => moveRule(idx, 1)}
                    aria-label="Move rule down"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-800"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRule(rule.id)}
                    aria-label="Remove rule"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={COMMUNITY_LIMITS.ruleDescriptionMax}
                  value={rule.description}
                  onChange={(e) =>
                    setRulesDraft((prev) =>
                      prev.map((r) =>
                        r.id === rule.id ? { ...r, description: e.target.value } : r,
                      ),
                    )
                  }
                  placeholder="Short explanation (optional)"
                  className="mt-2 block h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Starter checklist actions */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
              Starter checklist ({draft.starterActions.length}/{COMMUNITY_LIMITS.maxStarterActions})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Optional suggested first steps shown at the end of onboarding.
            </p>
          </div>
          <button
            type="button"
            disabled={draft.starterActions.length >= COMMUNITY_LIMITS.maxStarterActions}
            onClick={addStarterAction}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add step
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {draft.starterActions.map((act) => (
            <div
              key={act.id}
              className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[1fr_1fr_170px_auto] dark:border-slate-800 dark:bg-slate-900/50"
            >
              <input
                type="text"
                maxLength={72}
                value={act.title}
                onChange={(e) => {
                  clearValidation();
                  setDraft((prev) => ({
                    ...prev,
                    starterActions: prev.starterActions.map((a) =>
                      a.id === act.id ? { ...a, title: e.target.value } : a,
                    ),
                  }));
                }}
                placeholder="Step title"
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                maxLength={150}
                value={act.description}
                onChange={(e) => {
                  clearValidation();
                  setDraft((prev) => ({
                    ...prev,
                    starterActions: prev.starterActions.map((a) =>
                      a.id === act.id ? { ...a, description: e.target.value } : a,
                    ),
                  }));
                }}
                placeholder="Short description"
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                value={act.actionType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    starterActions: prev.starterActions.map((a) =>
                      a.id === act.id
                        ? { ...a, actionType: e.target.value as CommunityStarterActionType }
                        : a,
                    ),
                  }))
                }
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {ACTION_TYPE_LABELS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  clearValidation();
                  setDraft((prev) => ({
                    ...prev,
                    starterActions: prev.starterActions.filter((a) => a.id !== act.id),
                  }));
                }}
                aria-label="Remove step"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {validationError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save onboarding &amp; rules
          </button>
        </div>
      </div>

      <CommunityOnboardingModal
        open={previewOpen}
        previewMode
        community={{
          ...community,
          rules: rulesDraft
            .filter((r) => r.title.trim().length > 0)
            .map((r, i) => ({
              ...r,
              title: r.title.trim(),
              description: r.description.trim(),
              order: i,
            })),
          onboarding: {
            ...draft,
            prompts: draft.prompts
              .filter((p) => p.question.trim().length > 0)
              .map((p) => ({
                ...p,
                options: p.options.filter((o) => o.label.trim().length > 0),
              }))
              .filter((p) => p.options.length >= 2),
            starterActions: draft.starterActions.filter((a) => a.title.trim().length > 0),
          },
        }}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
}
