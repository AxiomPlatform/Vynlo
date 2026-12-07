import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowRight,
  FileText,
  Hash,
  HelpCircle,
  Loader2,
  Search,
  Users,
} from 'lucide-react';
import { COMMUNITIES, type CommunityItem } from '../../data/mockData';
import { getPostTypeLabel, type FeedPost } from '../../lib/feedService';
import { searchMentionableUsers, type MentionCandidate } from '../../lib/mentionSearch';
import { ALLOWED_INTERESTS } from '../../lib/validation';
import { StudentAvatar } from '../StudentAvatar';

export type SearchSuggestionItem =
  | { kind: 'user'; user: MentionCandidate }
  | { kind: 'post'; post: FeedPost }
  | { kind: 'topic'; topic: string }
  | { kind: 'community'; community: CommunityItem }
  | { kind: 'search_all'; query: string };

function highlightMatch(text: string, query: string): ReactNode {
  const cleanQ = query.trim().replace(/^@+/, '');
  if (!cleanQ) return text;
  const idx = text.toLowerCase().indexOf(cleanQ.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <strong className="font-semibold text-slate-950 dark:text-white">
        {text.slice(idx, idx + cleanQ.length)}
      </strong>
      {text.slice(idx + cleanQ.length)}
    </>
  );
}

export function useSearchSuggestions(opts: {
  query: string;
  open: boolean;
  posts: FeedPost[];
  onSelectUser: (username: string) => void;
  onSelectPost: (post: FeedPost) => void;
  onSelectTopic: (topic: string) => void;
  onSelectCommunity: (community: CommunityItem) => void;
  onSearchAll: () => void;
  onClose: () => void;
}) {
  const {
    query,
    open,
    posts,
    onSelectUser,
    onSelectPost,
    onSelectTopic,
    onSelectCommunity,
    onSearchAll,
    onClose,
  } = opts;

  const trimmed = query.trim();
  const qLower = trimmed.replace(/^@+/, '').toLowerCase();
  const isHandleOnly = trimmed.startsWith('@');

  const [users, setUsers] = useState<MentionCandidate[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const localAuthors = useMemo<MentionCandidate[]>(() => {
    const map = new Map<string, MentionCandidate>();
    for (const p of posts) {
      if (!p.authorUsername) continue;
      const key = p.authorUsername.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          uid: p.authorId,
          username: p.authorUsername,
          avatarColor: p.authorAvatarColor,
          avatarPreset: p.authorAvatarPreset,
        });
      }
    }
    return Array.from(map.values());
  }, [posts]);

  useEffect(() => {
    if (!open || !qLower) {
      setUsers([]);
      setLoadingUsers(false);
      setActiveIndex(-1);
      return;
    }

    let cancelled = false;
    setLoadingUsers(true);
    const timer = window.setTimeout(() => {
      void searchMentionableUsers(qLower, {
        localCandidates: localAuthors,
        maxResults: 4,
      })
        .then((res) => {
          if (!cancelled) setUsers(res);
        })
        .catch(() => {
          if (!cancelled) setUsers([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingUsers(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, qLower, localAuthors]);

  const matchingPosts = useMemo<FeedPost[]>(() => {
    if (!qLower) return [];
    const scored: Array<{ post: FeedPost; score: number }> = [];
    for (const p of posts) {
      const title = (p.title ?? '').toLowerCase();
      const content = (p.content ?? '').toLowerCase();
      const author = (p.authorUsername ?? '').toLowerCase();
      const topic = (p.topic ?? '').toLowerCase();
      const tags = (p.tags ?? []).join(' ').toLowerCase();

      let score = 0;
      if (isHandleOnly) {
        if (author.startsWith(qLower)) score = 4;
        else if (author.includes(qLower)) score = 2;
      } else {
        if (title.startsWith(qLower)) score = 6;
        else if (title.includes(qLower)) score = 4;
        else if (topic.includes(qLower) || tags.includes(qLower)) score = 3;
        else if (author.includes(qLower)) score = 2;
        else if (content.includes(qLower)) score = 1;
      }
      if (score > 0) scored.push({ post: p, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map((s) => s.post);
  }, [posts, qLower, isHandleOnly]);

  const matchingTopics = useMemo<string[]>(() => {
    if (!qLower || isHandleOnly) return [];
    return ALLOWED_INTERESTS.filter((t) => t.toLowerCase().includes(qLower)).slice(0, 3);
  }, [qLower, isHandleOnly]);

  const matchingCommunities = useMemo<CommunityItem[]>(() => {
    if (!qLower || isHandleOnly) return [];
    return COMMUNITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(qLower) ||
        c.description.toLowerCase().includes(qLower),
    ).slice(0, 2);
  }, [qLower, isHandleOnly]);

  const flatItems = useMemo<SearchSuggestionItem[]>(() => {
    if (!trimmed) return [];
    const list: SearchSuggestionItem[] = [];
    for (const user of users) list.push({ kind: 'user', user });
    for (const post of matchingPosts) list.push({ kind: 'post', post });
    for (const topic of matchingTopics) list.push({ kind: 'topic', topic });
    for (const community of matchingCommunities) list.push({ kind: 'community', community });
    list.push({ kind: 'search_all', query: trimmed });
    return list;
  }, [trimmed, users, matchingPosts, matchingTopics, matchingCommunities]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [trimmed]);

  const activateItem = (item: SearchSuggestionItem) => {
    if (item.kind === 'user') onSelectUser(item.user.username);
    else if (item.kind === 'post') onSelectPost(item.post);
    else if (item.kind === 'topic') onSelectTopic(item.topic);
    else if (item.kind === 'community') onSelectCommunity(item.community);
    else onSearchAll();
    onClose();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || !trimmed) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((idx) => (idx + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((idx) => (idx <= 0 ? flatItems.length - 1 : idx - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = activeIndex >= 0 ? flatItems[activeIndex] : flatItems[flatItems.length - 1];
      if (target) activateItem(target);
    }
  };

  return {
    users,
    loadingUsers,
    matchingPosts,
    matchingTopics,
    matchingCommunities,
    flatItems,
    activeIndex,
    setActiveIndex,
    activateItem,
    handleKeyDown,
  };
}

export function SearchSuggestionsCard({
  open,
  query,
  users,
  loadingUsers,
  matchingPosts,
  matchingTopics,
  matchingCommunities,
  flatItems,
  activeIndex,
  onHoverIndex,
  onActivate,
}: {
  open: boolean;
  query: string;
  users: MentionCandidate[];
  loadingUsers: boolean;
  matchingPosts: FeedPost[];
  matchingTopics: string[];
  matchingCommunities: CommunityItem[];
  flatItems: SearchSuggestionItem[];
  activeIndex: number;
  onHoverIndex: (idx: number) => void;
  onActivate: (item: SearchSuggestionItem) => void;
}) {
  const trimmed = query.trim();
  if (!open || !trimmed) return null;

  const hasAnyMatches =
    users.length > 0 ||
    matchingPosts.length > 0 ||
    matchingTopics.length > 0 ||
    matchingCommunities.length > 0;

  let cursor = 0;
  const userStart = cursor;
  cursor += users.length;
  const postStart = cursor;
  cursor += matchingPosts.length;
  const topicStart = cursor;
  cursor += matchingTopics.length;
  const communityStart = cursor;
  cursor += matchingCommunities.length;
  const searchAllIndex = cursor;

  return (
    <div
      role="listbox"
      aria-label="Search suggestions"
      className="absolute top-full right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-2xl border border-slate-200/95 bg-white shadow-[0_20px_44px_-16px_rgba(15,23,42,0.22)] dark:border-slate-700/90 dark:bg-[#0D1321] dark:shadow-[0_20px_44px_-16px_rgba(0,0,0,0.8)]"
    >
      <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/90">
        {/* People */}
        {(users.length > 0 || loadingUsers) && (
          <div className="py-1.5">
            <div className="flex items-center justify-between px-3.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              <span>People</span>
              {loadingUsers && (
                <Loader2 className="h-3 w-3 animate-spin text-cobalt-600 dark:text-cobalt-400" />
              )}
            </div>
            {users.map((user, i) => {
              const idx = userStart + i;
              const active = idx === activeIndex;
              const item = flatItems[idx];
              return (
                <button
                  key={`${user.uid}:${user.username}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (item) onActivate(item);
                  }}
                  onMouseEnter={() => onHoverIndex(idx)}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-cobalt-50 text-cobalt-950 dark:bg-cobalt-600/20 dark:text-white'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <StudentAvatar
                    uid={user.uid}
                    username={user.username}
                    color={user.avatarColor ?? 'cobalt'}
                    preset={user.avatarPreset ?? 'initials'}
                    imageUrl={user.avatarUrl}
                    size="xs"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {highlightMatch(user.displayName || `@${user.username}`, trimmed)}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      @{highlightMatch(user.username, trimmed)}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">
                    Profile
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Posts & Questions */}
        {matchingPosts.length > 0 && (
          <div className="py-1.5">
            <div className="px-3.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Posts &amp; Questions
            </div>
            {matchingPosts.map((post, i) => {
              const idx = postStart + i;
              const active = idx === activeIndex;
              const item = flatItems[idx];
              const headline = post.title?.trim() || post.content.slice(0, 90);
              return (
                <button
                  key={post.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (item) onActivate(item);
                  }}
                  onMouseEnter={() => onHoverIndex(idx)}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-cobalt-50 text-cobalt-950 dark:bg-cobalt-600/20 dark:text-white'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {post.type === 'question' ? (
                      <HelpCircle className="h-3.5 w-3.5 text-cobalt-600 dark:text-cobalt-400" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {highlightMatch(headline, trimmed)}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {getPostTypeLabel(post.type)} · @{post.authorUsername}
                      {post.topic ? ` · ${post.topic}` : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Topics & Communities */}
        {(matchingTopics.length > 0 || matchingCommunities.length > 0) && (
          <div className="py-1.5">
            <div className="px-3.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Topics &amp; Communities
            </div>
            {matchingTopics.map((topic, i) => {
              const idx = topicStart + i;
              const active = idx === activeIndex;
              const item = flatItems[idx];
              return (
                <button
                  key={`topic-${topic}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (item) onActivate(item);
                  }}
                  onMouseEnter={() => onHoverIndex(idx)}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-cobalt-50 text-cobalt-950 dark:bg-cobalt-600/20 dark:text-white'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <Hash className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-slate-100">
                    {highlightMatch(topic, trimmed)}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">
                    Topic
                  </span>
                </button>
              );
            })}
            {matchingCommunities.map((community, i) => {
              const idx = communityStart + i;
              const active = idx === activeIndex;
              const item = flatItems[idx];
              return (
                <button
                  key={`comm-${community.id}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (item) onActivate(item);
                  }}
                  onMouseEnter={() => onHoverIndex(idx)}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'bg-cobalt-50 text-cobalt-950 dark:bg-cobalt-600/20 dark:text-white'
                      : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-cobalt-50 text-cobalt-600 dark:bg-cobalt-950/60 dark:text-cobalt-400">
                    <Users className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {highlightMatch(community.name, trimmed)}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {community.description}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400 dark:text-slate-500">
                    Community
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Empty hint while not loading */}
        {!hasAnyMatches && !loadingUsers && (
          <div className="px-3.5 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No instant matches for &ldquo;{trimmed}&rdquo;.
          </div>
        )}
      </div>

      {/* Footer action */}
      <button
        type="button"
        role="option"
        aria-selected={activeIndex === searchAllIndex}
        onMouseDown={(e) => {
          e.preventDefault();
          const item = flatItems[searchAllIndex];
          if (item) onActivate(item);
        }}
        onMouseEnter={() => onHoverIndex(searchAllIndex)}
        className={`flex w-full items-center justify-between gap-2 border-t border-slate-100 px-3.5 py-2.5 text-left text-xs font-medium transition-colors dark:border-slate-800 ${
          activeIndex === searchAllIndex
            ? 'bg-cobalt-50 text-cobalt-800 dark:bg-cobalt-600/20 dark:text-cobalt-200'
            : 'bg-slate-50/70 text-cobalt-700 hover:bg-slate-100/80 dark:bg-slate-900/60 dark:text-cobalt-400 dark:hover:bg-slate-800/70'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            See all feed results for &ldquo;{trimmed}&rdquo;
          </span>
        </span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
      </button>
    </div>
  );
}
