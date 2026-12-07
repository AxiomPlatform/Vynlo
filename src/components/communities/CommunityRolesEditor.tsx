import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  COMMUNITY_PERMISSION_META,
  COMMUNITY_ROLE_COLORS,
  COMMUNITY_ROLE_ICONS,
  createEmptyRolePermissions,
  type CommunityCustomRole,
  type CommunityRolePermissionKey,
} from '../../lib/communityTypes';
import { getCustomRoleColorClass, getCustomRoleIcon, RoleBadge } from '../RoleBadge';

export function CommunityRolesEditor({
  initialRoles,
  saving,
  onSave,
}: {
  initialRoles: CommunityCustomRole[];
  saving: boolean;
  onSave: (roles: CommunityCustomRole[]) => Promise<void>;
}) {
  const [roles, setRoles] = useState<CommunityCustomRole[]>(initialRoles);
  const [expandedId, setExpandedId] = useState<string | null>(initialRoles[0]?.id ?? null);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setRoles(initialRoles);
  }, [initialRoles]);

  const addRole = () => {
    if (roles.length >= 12) return;
    const id = `role_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const next: CommunityCustomRole = {
      id,
      name: '',
      description: '',
      color: COMMUNITY_ROLE_COLORS[roles.length % COMMUNITY_ROLE_COLORS.length].id,
      icon: COMMUNITY_ROLE_ICONS[roles.length % COMMUNITY_ROLE_ICONS.length].id,
      permissions: createEmptyRolePermissions(),
      order: roles.length,
    };
    setRoles((prev) => [...prev, next]);
    setExpandedId(id);
    setLocalError(null);
  };

  const updateRole = (id: string, patch: Partial<CommunityCustomRole>) => {
    setRoles((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setLocalError(null);
  };

  const togglePerm = (id: string, key: CommunityRolePermissionKey) => {
    setRoles((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              permissions: {
                ...r.permissions,
                [key]: !r.permissions[key],
              },
            }
          : r,
      ),
    );
  };

  const moveRole = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= roles.length) return;
    setRoles((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy.map((r, i) => ({ ...r, order: i }));
    });
  };

  const removeRole = (id: string) => {
    setRoles((prev) => prev.filter((r) => r.id !== id).map((r, i) => ({ ...r, order: i })));
    if (expandedId === id) setExpandedId(null);
  };

  const handleSave = async () => {
    setLocalError(null);
    const seen = new Set<string>();
    for (let i = 0; i < roles.length; i++) {
      const name = roles[i].name.trim();
      if (name.length < 2) {
        setLocalError(`Role #${i + 1} needs a name of at least 2 characters.`);
        setExpandedId(roles[i].id);
        return;
      }
      const lower = name.toLowerCase();
      if (seen.has(lower)) {
        setLocalError(`Duplicate role name "${name}". Each custom role must be unique.`);
        setExpandedId(roles[i].id);
        return;
      }
      seen.add(lower);
    }
    await onSave(
      roles.map((r, i) => ({
        ...r,
        name: r.name.trim(),
        description: r.description.trim(),
        order: i,
      })),
    );
  };

  const groups: Array<'Content' | 'Moderation' | 'Management'> = [
    'Content',
    'Moderation',
    'Management',
  ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-slate-50">
              Custom Roles &amp; Permissions
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create up to 12 custom icon roles (e.g. Verified Tutor, Study Lead, Event Host) and choose exactly what they can do inside this community. Community roles never appear outside your community.
            </p>
          </div>
          <button
            type="button"
            disabled={roles.length >= 12}
            onClick={addRole}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New role ({roles.length}/12)
          </button>
        </div>

        {/* Built-in roles summary */}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-slate-100 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-300">Built-in icons:</span>
          <span className="inline-flex items-center gap-1.5">
            <RoleBadge communityRole="owner" inCommunity size="sm" /> Owner
          </span>
          <span className="inline-flex items-center gap-1.5">
            <RoleBadge communityRole="admin" inCommunity size="sm" /> Admin
          </span>
          <span className="inline-flex items-center gap-1.5">
            <RoleBadge communityRole="moderator" inCommunity size="sm" /> Moderator
          </span>
          <span className="text-[11px] text-slate-400">· Click any icon to preview its tooltip</span>
        </div>

        {localError && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
            {localError}
          </div>
        )}

        {roles.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-200 px-5 py-10 text-center dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No custom roles yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a custom role to grant tailored permissions or highlight active contributors with their own clickable icon.
            </p>
            <button
              type="button"
              onClick={addRole}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-3.5 text-xs font-semibold text-white hover:bg-cobalt-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Create first role
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {roles.map((r, idx) => {
              const IconPreview = getCustomRoleIcon(r.icon);
              const colorClass = getCustomRoleColorClass(r.color);
              const isExpanded = expandedId === r.id;
              const enabledCount = Object.values(r.permissions).filter(Boolean).length;

              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40"
                >
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : r.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-950 ${colorClass}`}>
                        <IconPreview className="h-4 w-4" strokeWidth={2.2} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {r.name.trim() || `Untitled role #${idx + 1}`}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {enabledCount} permission{enabledCount === 1 ? '' : 's'} enabled
                          {r.description.trim() ? ` · ${r.description.trim()}` : ''}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveRole(idx, -1)}
                        aria-label="Move role up"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === roles.length - 1}
                        onClick={() => moveRole(idx, 1)}
                        aria-label="Move role down"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRole(r.id)}
                        aria-label="Delete role"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-slate-200/80 px-4 py-4 dark:border-slate-800">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Role name *
                          </label>
                          <input
                            type="text"
                            maxLength={32}
                            value={r.name}
                            onChange={(e) => updateRole(r.id, { name: e.target.value })}
                            placeholder="e.g. Verified Tutor"
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Short description (shown on icon click)
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={r.description}
                            onChange={(e) => updateRole(r.id, { description: e.target.value })}
                            placeholder="e.g. Helps answer advanced questions"
                            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-cobalt-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Icon color
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {COMMUNITY_ROLE_COLORS.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => updateRole(r.id, { color: c.id })}
                                title={c.label}
                                aria-label={c.label}
                                className={`h-6 w-6 rounded-full ${c.swatch} transition-transform ${
                                  r.color === c.id
                                    ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                                    : 'opacity-75 hover:opacity-100'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <div>
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Icon symbol
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {COMMUNITY_ROLE_ICONS.map((ic) => {
                              const IcComp = getCustomRoleIcon(ic.id);
                              const active = r.icon === ic.id;
                              return (
                                <button
                                  key={ic.id}
                                  type="button"
                                  onClick={() => updateRole(r.id, { icon: ic.id })}
                                  title={ic.label}
                                  aria-label={ic.label}
                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                                    active
                                      ? `border-cobalt-600 bg-cobalt-50 dark:bg-cobalt-950/50 ${colorClass}`
                                      : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                                  }`}
                                >
                                  <IcComp className="h-3.5 w-3.5" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                        <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                          Permissions
                        </p>
                        {groups.map((grp) => (
                          <div key={grp} className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {grp}
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {COMMUNITY_PERMISSION_META.filter((p) => p.group === grp).map((p) => {
                                const checked = r.permissions[p.key];
                                return (
                                  <label
                                    key={p.key}
                                    className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200/80 bg-white p-2.5 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => togglePerm(r.id, p.key)}
                                      className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-cobalt-600 accent-cobalt-600"
                                    />
                                    <span className="min-w-0">
                                      <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                                        {p.label}
                                      </span>
                                      <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                                        {p.description}
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="text-[11px] text-slate-400">
            Assign saved roles to members inside the <strong>Members &amp; Requests</strong> tab.
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-cobalt-600 px-4 text-xs font-semibold text-white hover:bg-cobalt-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save custom roles
          </button>
        </div>
      </div>
    </div>
  );
}
