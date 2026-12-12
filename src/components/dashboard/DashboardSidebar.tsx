import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  Calendar,
  ChevronDown,
  Clock,
  Compass,
  Home,
  Lock,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  PenSquare,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useNotifications } from '../../contexts/NotificationContext';
import type { StudentProfile } from '../../lib/profileService';
import { BetaTag } from '../BetaTag';
import { CommunityAvatar } from '../communities/CommunityAvatar';
import { useMyCommunities } from '../communities/JoinedCommunitiesDropdown';
import { ThemeToggle } from '../ThemeToggle';
import { UserAccountMenu } from './UserAccountMenu';

export type DashboardSection =
  | 'home'
  | 'discover'
  | 'communities'
  | 'study-groups'
  | 'events'
  | 'saved'
  | 'settings'
  | 'profile'
  | 'edit-profile';

type DashboardSidebarProps = {
  activeSection: DashboardSection;
  onSelectSection: (section: DashboardSection) => void;
  onComposePost: () => void;
  savedCount: number;
  profile: StudentProfile;
  onLogout: () => Promise<void>;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onOpenFeedback: () => void;
};

type NavItem = {
  id: DashboardSection;
  label: string;
  icon: typeof Home;
  preview?: boolean;
};

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Feed',
    items: [
      { id: 'home', label: 'Home', icon: Home },
      { id: 'discover', label: 'Discover', icon: Compass },
      { id: 'saved', label: 'Saved', icon: Bookmark },
    ],
  },
  {
    title: 'Spaces',
    items: [
      { id: 'communities', label: 'Communities', icon: Users },
      { id: 'study-groups', label: 'Study Groups', icon: Clock },
      { id: 'events', label: 'Events', icon: Calendar, preview: true },
    ],
  },
  {
    title: 'Preferences',
    items: [{ id: 'settings', label: 'Settings', icon: Settings }],
  },
];

export function DashboardSidebar({
  activeSection,
  onSelectSection,
  onComposePost,
  savedCount,
  profile,
  onLogout,
  collapsed,
  onToggleCollapsed,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onOpenFeedback,
}: DashboardSidebarProps) {
  const { unreadCount } = useNotifications();
  const displayUnread = unreadCount > 99 ? '99+' : String(unreadCount);
  const { communities: joinedCommunities, totalUnread: commUnread } = useMyCommunities(true);
  const [communitiesExpanded, setCommunitiesExpanded] = useState(false);

  const handleSelect = (id: DashboardSection) => {
    onSelectSection(id);
    onCloseMobileDrawer();
  };

  const handleCompose = () => {
    onComposePost();
    onCloseMobileDrawer();
  };

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Dashboard navigation"
        className={`hidden lg:flex lg:shrink-0 lg:flex-col lg:justify-between lg:sticky lg:top-0 lg:h-screen border-r border-slate-200/80 bg-white dark:border-slate-800/90 dark:bg-[#0D1321] transition-[width] duration-150 ${
          collapsed ? 'lg:w-[76px] lg:px-2.5' : 'lg:w-[260px] lg:px-3.5'
        } lg:py-4`}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Brand + collapse toggle */}
          <div
            className={`flex h-10 items-center ${
              collapsed ? 'justify-center' : 'justify-between px-2'
            }`}
          >
            {collapsed ? (
              <Link
                to="/"
                title="Vynlo Beta"
                className="flex flex-col items-center leading-none font-display text-xl font-extrabold tracking-[-0.04em] text-slate-950 dark:text-slate-50"
              >
                <span>
                  v<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
                </span>
                <span className="mt-0.5 font-mono text-[8px] font-semibold tracking-wider text-cobalt-600 uppercase dark:text-cobalt-400">
                  beta
                </span>
              </Link>
            ) : (
              <Link
                to="/"
                className="inline-flex items-center gap-2 font-display text-[1.35rem] font-extrabold tracking-[-0.03em] text-slate-950 dark:text-slate-50 whitespace-nowrap shrink-0"
              >
                <span>
                  vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
                </span>
                <BetaTag size="xs" />
              </Link>
            )}

            {!collapsed && (
              <button
                type="button"
                onClick={onToggleCollapsed}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="mx-auto mt-1 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {/* Primary Quick Compose Button */}
          <div className="mt-4">
            <button
              type="button"
              onClick={handleCompose}
              title={collapsed ? 'New post' : undefined}
              className={`flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-cobalt-600 text-xs font-semibold text-white transition-colors duration-150 hover:bg-cobalt-700 whitespace-nowrap ${
                collapsed ? 'px-0' : 'px-4 py-2.5'
              }`}
            >
              <PenSquare className="h-4 w-4 shrink-0" />
              {!collapsed && <span>New post</span>}
            </button>
          </div>

          {/* Grouped Navigation */}
          <nav className="mt-5 flex-1 space-y-5 overflow-y-auto pr-0.5">
            {NAV_GROUPS.map((group, groupIdx) => (
              <div
                key={group.title}
                className={
                  collapsed && groupIdx > 0
                    ? 'border-t border-slate-100 pt-3 dark:border-slate-800/80'
                    : ''
                }
              >
                {!collapsed && (
                  <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    {group.title}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    if (item.id === 'communities') {
                      return (
                        <div key={item.id}>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleSelect(item.id)}
                              aria-current={active ? 'page' : undefined}
                              title={collapsed ? item.label : undefined}
                              className={`group relative flex min-h-[38px] flex-1 items-center rounded-xl text-[13.5px] font-medium transition-colors duration-150 ${
                                collapsed ? 'justify-center px-0' : 'justify-between px-3 py-2'
                              } ${
                                active
                                  ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400'
                                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 whitespace-nowrap">
                                <Icon
                                  className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                                    active
                                      ? 'text-cobalt-600 dark:text-cobalt-400'
                                      : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                                  }`}
                                />
                                {!collapsed && <span>{item.label}</span>}
                              </span>
                              {collapsed && commUnread > 0 && (
                                <span
                                  aria-label={`${commUnread} unread community posts`}
                                  className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-cobalt-600 dark:bg-cobalt-400"
                                />
                              )}
                              {!collapsed && commUnread > 0 && !communitiesExpanded && (
                                <span className="font-mono text-[10px] font-semibold tabular-nums text-cobalt-600 dark:text-cobalt-400">
                                  {commUnread > 99 ? '99+' : commUnread}
                                </span>
                              )}
                            </button>
                            {!collapsed && (
                              <button
                                type="button"
                                onClick={() => setCommunitiesExpanded((v) => !v)}
                                aria-expanded={communitiesExpanded}
                                aria-label="Toggle joined communities"
                                title="Joined communities"
                                className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                <ChevronDown
                                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                                    communitiesExpanded ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                            )}
                          </div>

                          {!collapsed && communitiesExpanded && (
                            <div className="mt-1 ml-3 space-y-0.5 border-l border-slate-200/80 pl-2.5 dark:border-slate-800">
                              {joinedCommunities.length === 0 ? (
                                <p className="px-2 py-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                                  No joined communities yet
                                </p>
                              ) : (
                                joinedCommunities.slice(0, 8).map((c) => (
                                  <Link
                                    key={c.id}
                                    to={`/c/${encodeURIComponent(c.username)}`}
                                    className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                                  >
                                    <CommunityAvatar
                                      name={c.name}
                                      category={c.category}
                                      avatarUrl={c.avatarUrl}
                                      avatarTransform={c.avatarTransform}
                                      size="xs"
                                    />
                                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                                    {c.privacy === 'private' && (
                                      <Lock className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                                    )}
                                    {(c.unreadPostCount ?? 0) > 0 && (
                                      <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-cobalt-600 px-1 font-mono text-[9px] font-bold tabular-nums text-white">
                                        {c.unreadPostCount! > 99 ? '99+' : c.unreadPostCount}
                                      </span>
                                    )}
                                  </Link>
                                ))
                              )}
                              {joinedCommunities.length > 8 && (
                                <Link
                                  to="/communities"
                                  className="block px-2 py-1 text-[11px] font-medium text-cobalt-600 hover:underline dark:text-cobalt-400"
                                >
                                  View all {joinedCommunities.length}…
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        aria-current={active ? 'page' : undefined}
                        title={collapsed ? item.label : undefined}
                        className={`group flex min-h-[38px] w-full items-center rounded-xl text-[13.5px] font-medium transition-colors duration-150 ${
                          collapsed ? 'justify-center px-0' : 'justify-between px-3 py-2'
                        } ${
                          active
                            ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400'
                            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 whitespace-nowrap">
                          <Icon
                            className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                              active
                                ? 'text-cobalt-600 dark:text-cobalt-400'
                                : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                            }`}
                          />
                          {!collapsed && <span>{item.label}</span>}
                        </span>

                        {!collapsed && item.id === 'saved' && savedCount > 0 && (
                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              active
                                ? 'text-cobalt-700 dark:text-cobalt-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {savedCount}
                          </span>
                        )}

                        {!collapsed && item.preview && (
                          <span className="text-[11px] font-normal text-slate-400 dark:text-slate-600">
                            Soon
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {group.title === 'Feed' && (
                    <Link
                      to="/notifications"
                      title={collapsed ? 'Notifications' : undefined}
                      className={`group relative flex min-h-[38px] w-full items-center rounded-xl text-[13.5px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100 ${
                        collapsed ? 'justify-center px-0' : 'justify-between px-3 py-2'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 whitespace-nowrap">
                        <Bell className="h-[17px] w-[17px] shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300" />
                        {!collapsed && <span>Notifications</span>}
                      </span>
                      {unreadCount > 0 &&
                        (collapsed ? (
                          <span
                            aria-label={`${unreadCount} unread notifications`}
                            className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-cobalt-600 dark:bg-cobalt-400"
                          />
                        ) : (
                          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-cobalt-600 px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-white tabular-nums dark:bg-cobalt-500">
                            {displayUnread}
                          </span>
                        ))}
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Footer: Beta Feedback + Theme Toggle + Account Menu */}
        <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800/80">
          <button
            type="button"
            onClick={onOpenFeedback}
            title={collapsed ? 'Send beta feedback' : undefined}
            className={`group flex min-h-[38px] w-full items-center rounded-xl text-[13px] font-medium text-slate-600 transition-colors hover:bg-cobalt-50/70 hover:text-cobalt-700 dark:text-slate-400 dark:hover:bg-cobalt-600/15 dark:hover:text-cobalt-300 ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3 py-2'
            }`}
          >
            <MessageSquarePlus className="h-[17px] w-[17px] shrink-0 text-cobalt-600 dark:text-cobalt-400" />
            {!collapsed && <span className="truncate">Beta feedback</span>}
          </button>
          <ThemeToggle variant="row" collapsed={collapsed} />
          <div className={collapsed ? 'flex justify-center' : ''}>
            <UserAccountMenu
              profile={profile}
              placement="top"
              compact={collapsed}
              onViewProfile={() => handleSelect('profile')}
              onEditProfile={() => handleSelect('edit-profile')}
              onOpenSettings={() => handleSelect('settings')}
              onLogout={onLogout}
            />
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            onClick={onCloseMobileDrawer}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[1px]"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col justify-between bg-white px-4 py-4 shadow-xl dark:border-r dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between px-1">
                <Link
                  to="/"
                  onClick={onCloseMobileDrawer}
                  className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.03em] text-slate-950 dark:text-slate-50"
                >
                  <span>
                    vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
                  </span>
                  <BetaTag size="xs" />
                </Link>
                <button
                  type="button"
                  onClick={onCloseMobileDrawer}
                  aria-label="Close navigation menu"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleCompose}
                className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-cobalt-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-cobalt-700"
              >
                <PenSquare className="h-4 w-4" />
                <span>New post</span>
              </button>

              <nav className="mt-5 flex-1 space-y-5 overflow-y-auto">
                {NAV_GROUPS.map((group) => (
                  <div key={group.title}>
                    <p className="mb-1.5 px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {group.title}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeSection === item.id;
                        if (item.id === 'communities') {
                          return (
                            <div key={item.id}>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleSelect(item.id)}
                                  className={`flex min-h-[44px] flex-1 items-center justify-between rounded-xl px-3 text-sm font-medium transition-colors ${
                                    active
                                      ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400'
                                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-50'
                                  }`}
                                >
                                  <span className="flex items-center gap-3">
                                    <Icon
                                      className={`h-[18px] w-[18px] shrink-0 ${
                                        active
                                          ? 'text-cobalt-600 dark:text-cobalt-400'
                                          : 'text-slate-400 dark:text-slate-500'
                                      }`}
                                    />
                                    <span>{item.label}</span>
                                  </span>
                                  {commUnread > 0 && !communitiesExpanded && (
                                    <span className="font-mono text-xs font-semibold tabular-nums text-cobalt-600 dark:text-cobalt-400">
                                      {commUnread > 99 ? '99+' : commUnread}
                                    </span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCommunitiesExpanded((v) => !v)}
                                  aria-expanded={communitiesExpanded}
                                  aria-label="Toggle joined communities"
                                  className="inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                >
                                  <ChevronDown
                                    className={`h-4 w-4 transition-transform ${
                                      communitiesExpanded ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                              </div>
                              {communitiesExpanded && (
                                <div className="mt-1 ml-3.5 space-y-0.5 border-l border-slate-200 pl-2.5 dark:border-slate-800">
                                  {joinedCommunities.length === 0 ? (
                                    <p className="px-2 py-2 text-xs text-slate-400">
                                      No joined communities yet
                                    </p>
                                  ) : (
                                    joinedCommunities.slice(0, 8).map((c) => (
                                      <Link
                                        key={c.id}
                                        to={`/c/${encodeURIComponent(c.username)}`}
                                        onClick={onCloseMobileDrawer}
                                        className="flex min-h-[38px] items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/70"
                                      >
                                        <CommunityAvatar
                                          name={c.name}
                                          category={c.category}
                                          avatarUrl={c.avatarUrl}
                                          avatarTransform={c.avatarTransform}
                                          size="xs"
                                        />
                                        <span className="min-w-0 flex-1 truncate">{c.name}</span>
                                        {(c.unreadPostCount ?? 0) > 0 && (
                                          <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded bg-cobalt-600 px-1 font-mono text-[10px] font-bold text-white">
                                            {c.unreadPostCount! > 99 ? '99+' : c.unreadPostCount}
                                          </span>
                                        )}
                                      </Link>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        }
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelect(item.id)}
                            className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-sm font-medium transition-colors ${
                              active
                                ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-400'
                                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-3">
                              <Icon
                                className={`h-[18px] w-[18px] shrink-0 ${
                                  active
                                    ? 'text-cobalt-600 dark:text-cobalt-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              />
                              <span>{item.label}</span>
                            </span>
                            {item.id === 'saved' && savedCount > 0 && (
                              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                                {savedCount}
                              </span>
                            )}
                            {item.preview && (
                              <span className="text-[11px] font-normal text-slate-400 dark:text-slate-600">
                                Soon
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {group.title === 'Feed' && (
                        <Link
                          to="/notifications"
                          onClick={onCloseMobileDrawer}
                          className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-50"
                        >
                          <span className="flex items-center gap-3">
                            <Bell className="h-[18px] w-[18px] shrink-0 text-slate-400 dark:text-slate-500" />
                            <span>Notifications</span>
                          </span>
                          {unreadCount > 0 && (
                            <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-cobalt-600 px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-white tabular-nums dark:bg-cobalt-500">
                              {displayUnread}
                            </span>
                          )}
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </nav>
            </div>

            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  onCloseMobileDrawer();
                  onOpenFeedback();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-cobalt-700 transition-colors hover:bg-cobalt-50 dark:text-cobalt-300 dark:hover:bg-cobalt-600/15"
              >
                <MessageSquarePlus className="h-[17px] w-[17px] shrink-0" />
                <span>Send beta feedback</span>
              </button>
              <ThemeToggle variant="row" />
              <Link
                to="/"
                onClick={onCloseMobileDrawer}
                className="block rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                View public homepage
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-slate-200 bg-white/95 px-2 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0D1321]/95 lg:hidden"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'discover', label: 'Discover', icon: Compass },
            { id: 'communities', label: 'Spaces', icon: Users },
            { id: 'saved', label: 'Saved', icon: Bookmark },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSection(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-cobalt-700 dark:text-cobalt-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  active
                    ? 'text-cobalt-600 dark:text-cobalt-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
