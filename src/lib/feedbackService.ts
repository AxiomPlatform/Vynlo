import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { generateClientId, isPermissionDeniedError, stripUndefined } from './firestoreHelpers';
import type { BetaFeedbackCategory, BetaFeedbackItem, BetaFeedbackStatus } from './modPermissions';

export type { BetaFeedbackCategory, BetaFeedbackItem, BetaFeedbackStatus };

export type SubmitBetaFeedbackInput = {
  category: BetaFeedbackCategory;
  rating?: number;
  summary: string;
  details: string;
  pagePath: string;
  authorUsername?: string;
  authorDisplayName?: string;
};

function sanitizePath(raw: string): string {
  const trimmed = raw.trim().slice(0, 160);
  if (!trimmed.startsWith('/')) return '/';
  return trimmed.replace(/[\s\u0000-\u001f]/g, '') || '/';
}

function hydrateFeedbackDoc(id: string, raw: Record<string, unknown>): BetaFeedbackItem {
  const category = (
    raw.category === 'bug' ||
    raw.category === 'feature' ||
    raw.category === 'ux' ||
    raw.category === 'other'
      ? raw.category
      : 'other'
  ) as BetaFeedbackCategory;
  const status = (
    raw.status === 'new' ||
    raw.status === 'reviewed' ||
    raw.status === 'planned' ||
    raw.status === 'resolved' ||
    raw.status === 'dismissed'
      ? raw.status
      : 'new'
  ) as BetaFeedbackStatus;
  const createdAt =
    typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();

  return {
    id,
    authorId: typeof raw.authorId === 'string' ? raw.authorId : 'guest',
    authorUsername:
      typeof raw.authorUsername === 'string' ? raw.authorUsername : undefined,
    authorDisplayName:
      typeof raw.authorDisplayName === 'string' ? raw.authorDisplayName : undefined,
    isGuest: Boolean(raw.isGuest),
    category,
    rating:
      typeof raw.rating === 'number' && raw.rating >= 1 && raw.rating <= 5
        ? Math.round(raw.rating)
        : undefined,
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    details: typeof raw.details === 'string' ? raw.details : '',
    pagePath: typeof raw.pagePath === 'string' ? raw.pagePath : '/',
    appRelease: 'beta',
    status,
    modNote: typeof raw.modNote === 'string' && raw.modNote.trim() ? raw.modNote : undefined,
    reviewedByUid:
      typeof raw.reviewedByUid === 'string' ? raw.reviewedByUid : undefined,
    reviewedByLabel:
      typeof raw.reviewedByLabel === 'string' ? raw.reviewedByLabel : undefined,
    reviewedAt: typeof raw.reviewedAt === 'string' ? raw.reviewedAt : undefined,
    createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt,
  };
}

export async function submitBetaFeedback(
  input: SubmitBetaFeedbackInput,
): Promise<BetaFeedbackItem> {
  const summary = input.summary.trim().slice(0, 140);
  const details = input.details.trim().slice(0, 1500);
  const pagePath = sanitizePath(input.pagePath);
  const rating =
    typeof input.rating === 'number' && input.rating >= 1 && input.rating <= 5
      ? Math.round(input.rating)
      : undefined;

  if (summary.length < 3) {
    throw new Error('Please enter a short summary (at least 3 characters).');
  }
  if (details.length < 10) {
    throw new Error('Please share a little more detail (at least 10 characters).');
  }

  const user = auth.currentUser;
  const feedbackId = generateClientId('fb');
  const now = new Date().toISOString();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  let idToken: string | null = null;
  if (user) {
    try {
      idToken = await user.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    } catch {
      idToken = null;
    }
  }

  let serverItem: BetaFeedbackItem | null = null;
  let serverErrorMessage: string | null = null;

  try {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: feedbackId,
        category: input.category,
        rating,
        summary,
        details,
        pagePath,
        authorUsername: input.authorUsername,
        authorDisplayName: input.authorDisplayName,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      feedback?: BetaFeedbackItem;
      error?: string;
    };
    if (res.ok && data.feedback) {
      serverItem = data.feedback;
    } else if (typeof data.error === 'string' && data.error.trim()) {
      serverErrorMessage = data.error;
      if (res.status === 429 || res.status === 400) {
        throw new Error(data.error);
      }
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('several feedback') ||
        err.message.includes('valid feedback') ||
        err.message.includes('short summary') ||
        err.message.includes('more detail'))
    ) {
      throw err;
    }
  }

  if (user && user.emailVerified) {
    const payload: BetaFeedbackItem = stripUndefined({
      id: feedbackId,
      authorId: user.uid,
      authorUsername: input.authorUsername?.trim().replace(/^@/, '').slice(0, 40) || undefined,
      authorDisplayName: input.authorDisplayName?.trim().slice(0, 60) || undefined,
      isGuest: false,
      category: input.category,
      rating,
      summary,
      details,
      pagePath,
      appRelease: 'beta' as const,
      status: 'new' as const,
      createdAt: now,
      updatedAt: now,
    });

    try {
      await setDoc(doc(db, 'betaFeedback', feedbackId), payload);
      return serverItem ?? payload;
    } catch (error) {
      if (serverItem) {
        return serverItem;
      }
      if (isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.CREATE, `betaFeedback/${feedbackId}`);
      }
      throw error;
    }
  }

  if (serverItem) {
    return serverItem;
  }

  throw new Error(
    serverErrorMessage || 'Could not submit beta feedback right now. Please try again.',
  );
}

export async function fetchMyBetaFeedback(): Promise<BetaFeedbackItem[]> {
  const user = auth.currentUser;
  if (!user) return [];

  const merged = new Map<string, BetaFeedbackItem>();

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/feedback/mine', {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { items?: BetaFeedbackItem[] };
      for (const item of data.items ?? []) {
        merged.set(item.id, item);
      }
    }
  } catch {
    // Non-fatal; merge with Firestore query below
  }

  if (user.emailVerified) {
    try {
      const q = query(
        collection(db, 'betaFeedback'),
        where('authorId', '==', user.uid),
        limit(25),
      );
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const hydrated = hydrateFeedbackDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
        );
        const prev = merged.get(docSnap.id);
        if (!prev || hydrated.updatedAt >= prev.updatedAt) {
          merged.set(docSnap.id, hydrated);
        }
      });
    } catch (error) {
      if (merged.size === 0 && isPermissionDeniedError(error)) {
        handleFirestoreError(error, OperationType.LIST, 'betaFeedback');
      }
    }
  }

  return Array.from(merged.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export async function fetchFirestoreBetaFeedbackForMod(): Promise<BetaFeedbackItem[]> {
  try {
    const q = query(
      collection(db, 'betaFeedback'),
      orderBy('createdAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    const items: BetaFeedbackItem[] = [];
    snap.forEach((docSnap) => {
      items.push(
        hydrateFeedbackDoc(docSnap.id, docSnap.data() as Record<string, unknown>),
      );
    });
    return items;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      handleFirestoreError(error, OperationType.LIST, 'betaFeedback');
    }
    return [];
  }
}
