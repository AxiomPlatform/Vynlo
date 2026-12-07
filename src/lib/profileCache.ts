import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { type ImageTransform } from './imageTransform';
import type { ProfileFrameId } from './profileCosmetics';
import { mapProfileDoc, type StudentProfile } from './profileService';
import type { AvatarColorId, AvatarPresetId } from './validation';

export type AuthorProfileSnapshot = {
  uid: string;
  username: string;
  displayName: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl: string;
  avatarTransform: ImageTransform;
  avatarFrame: ProfileFrameId;
  accentColor: AvatarColorId;
};

type CacheEntry = {
  snapshot: AuthorProfileSnapshot | null;
  fetchedAt: number;
};

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<void>>();
const listeners = new Map<string, Set<() => void>>();

function notify(uid: string) {
  const subs = listeners.get(uid);
  if (!subs) return;
  for (const fn of subs) {
    fn();
  }
}

function subscribe(uid: string, fn: () => void): () => void {
  let subs = listeners.get(uid);
  if (!subs) {
    subs = new Set();
    listeners.set(uid, subs);
  }
  subs.add(fn);
  return () => {
    const current = listeners.get(uid);
    if (!current) return;
    current.delete(fn);
    if (current.size === 0) listeners.delete(uid);
  };
}

export function toAuthorSnapshot(profile: StudentProfile): AuthorProfileSnapshot {
  return {
    uid: profile.uid,
    username: profile.username,
    displayName: profile.displayName,
    avatarColor: profile.avatarColor,
    avatarPreset: profile.avatarPreset,
    avatarUrl: profile.avatarUrl,
    avatarTransform: profile.avatarTransform,
    avatarFrame: profile.avatarFrame,
    accentColor: profile.accentColor,
  };
}

/**
 * Seeds or updates the in-memory profile snapshot cache and immediately notifies
 * all mounted PostCards, CommentThreads, and FollowListModals displaying this user.
 */
export function primeProfileCache(profile: StudentProfile | null | undefined): void {
  if (!profile?.uid) return;
  cache.set(profile.uid, {
    snapshot: toAuthorSnapshot(profile),
    fetchedAt: Date.now(),
  });
  notify(profile.uid);
}

/**
 * Clears cached profiles (e.g. on logout).
 */
export function clearProfileCache(): void {
  cache.clear();
  inFlight.clear();
}

function ensureFetched(uid: string): void {
  if (!uid || inFlight.has(uid)) return;
  const existing = cache.get(uid);
  if (existing && Date.now() - existing.fetchedAt < CACHE_TTL_MS) {
    return;
  }

  const task = getDoc(doc(db, 'profiles', uid))
    .then((snap) => {
      if (snap.exists()) {
        const mapped = mapProfileDoc(uid, snap.data());
        cache.set(uid, {
          snapshot: toAuthorSnapshot(mapped),
          fetchedAt: Date.now(),
        });
      } else {
        cache.set(uid, { snapshot: null, fetchedAt: Date.now() });
      }
      notify(uid);
    })
    .catch(() => {
      // Private profile, blocked user, or transient offline error: silently use post/comment fallback
      cache.set(uid, { snapshot: null, fetchedAt: Date.now() });
    })
    .finally(() => {
      inFlight.delete(uid);
    });

  inFlight.set(uid, task);
}

export type AuthorFallback = {
  username: string;
  displayName?: string;
  avatarColor: AvatarColorId;
  avatarPreset: AvatarPresetId;
  avatarUrl?: string;
};

/**
 * Returns the live cached public profile snapshot for any user UID, deduplicating
 * Firestore reads across all posts and comments on screen. Falls back seamlessly
 * to the denormalized post/comment metadata while loading or for private accounts.
 */
export function useAuthorProfile(
  uid: string | undefined,
  fallback: AuthorFallback,
): AuthorProfileSnapshot {
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!uid) return;
    const unsub = subscribe(uid, () => setVersion((v) => v + 1));
    ensureFetched(uid);
    return unsub;
  }, [uid]);

  const cached = uid ? cache.get(uid)?.snapshot : null;
  if (cached) {
    return cached;
  }

  return {
    uid: uid ?? '',
    username: fallback.username,
    displayName: fallback.displayName ?? '',
    avatarColor: fallback.avatarColor,
    avatarPreset: fallback.avatarPreset,
    avatarUrl: fallback.avatarUrl ?? '',
    avatarTransform: { x: 0, y: 0, zoom: 1, rotate: 0, flipX: false, flipY: false },
    avatarFrame: 'none',
    accentColor: fallback.avatarColor,
  };
}
