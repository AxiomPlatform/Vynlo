import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Hash,
  Loader2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CommunityApiError,
  updateCommunityChannelsApi,
} from '../../lib/communityApi';
import {
  COMMUNITY_LIMITS,
  type CommunityChannel,
  type CommunityDetail,
} from '../../lib/communityTypes';

export function CommunityChannelsEditor({
  community,
  onSaved,
  onError,
}: {
  community: CommunityDetail;
  onSaved: (channels: CommunityChannel[]) => void;
  onError: (msg: string) => void;
}) {
  const [channels, setChannels] = useState<CommunityChannel[]>(() =>
    community.channels.map((c) => ({ ...c })),
  );
  const [saving, setSaving] = useState(false);

  const moveChannel = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= channels.length) return;
    setChannels((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy.map((c, i) => ({ ...c, order: i }));
    });
  };

  const addChannel = () => {
    if (channels.length >= COMMUNITY_LIMITS.maxChannels) return;
    setChannels((prev) => [
      ...prev,
      {
        id: `ch_${Date.now()}`,
        slug: '',
        name: '',
        description: '',
        staffOnly: false,
        order: prev.length,
      },
    ]);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { channels: saved } = await updateCommunityChannelsApi(
        community.id,
        channels.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          staffOnly: c.staffOnly,
        })),
      );
      setChannels(saved);
      onSaved(saved);
    } catch (err) {
      onError(err instanceof CommunityApiError ? err.message : 'Could not save channels.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#0D1321]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-950 dark:text-slate-50">
            Channels ({channels.length}/{COMMUNITY_LIMITS.maxChannels})
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Organize discussions into focused channels. Removing a channel moves its posts to your
            default open channel automatically.
          </p>
        </div>
        <button
          type="button"
          disabled={channels.length >= COMMUNITY_LIMITS.maxChannels}
          onClick={addChannel}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" /> Add channel
        </button>
      </div>

      <div className="space-y-2.5">
        {channels.map((ch, idx) => (
          <div
            key={ch.id}
            className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[180px] flex-1 items-center rounded-md border border-slate-200 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-900">
                {ch.staffOnly ? (
                  <Lock className="mr-1.5 h-3.5 w-3.5 shrink-0 text-cobalt-600 dark:text-cobalt-400" />
                ) : (
                  <Hash className="mr-1.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
                <input
                  type="text"
                  maxLength={COMMUNITY_LIMITS.channelNameMax}
                  value={ch.name}
                  onChange={(e) => {
                    const next = e.target.value
                      .toLowerCase()
                      .replace(/\s+/g, '-')
                      .replace(/[^a-z0-9-]/g, '');
                    setChannels((prev) =>
                      prev.map((x) => (x.id === ch.id ? { ...x, name: next, slug: next } : x)),
                    );
                  }}
                  placeholder="channel-name"
                  className="h-8 min-w-0 flex-1 bg-transparent font-mono text-xs focus:outline-none"
                />
              </div>

              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={ch.staffOnly}
                  onChange={(e) =>
                    setChannels((prev) =>
                      prev.map((x) =>
                        x.id === ch.id ? { ...x, staffOnly: e.target.checked } : x,
                      ),
                    )
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300 text-cobalt-600"
                />
                <span>Staff only</span>
              </label>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveChannel(idx, -1)}
                  aria-label="Move channel up"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-800"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === channels.length - 1}
                  onClick={() => moveChannel(idx, 1)}
                  aria-label="Move channel down"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 disabled:opacity-30 dark:hover:bg-slate-800"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={channels.length <= 1}
                  onClick={() => setChannels((prev) => prev.filter((x) => x.id !== ch.id))}
                  aria-label="Delete channel"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <input
              type="text"
              maxLength={COMMUNITY_LIMITS.channelDescMax}
              value={ch.description}
              onChange={(e) =>
                setChannels((prev) =>
                  prev.map((x) => (x.id === ch.id ? { ...x, description: e.target.value } : x)),
                )
              }
              placeholder="Short topic description (optional)"
              className="mt-2 block h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        ))}
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cobalt-600 px-5 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-50"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save channels
        </button>
      </div>
    </div>
  );
}
