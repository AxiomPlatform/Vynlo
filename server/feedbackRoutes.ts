import express, { type Request, type Response } from 'express';
import { getAdminFirestore, verifyFirebaseIdToken } from './firebaseVerify.ts';
import { modStore } from './modStore.ts';
import type { BetaFeedbackCategory, BetaFeedbackItem } from '../src/lib/modPermissions.ts';

const VALID_CATEGORIES = new Set<BetaFeedbackCategory>(['bug', 'feature', 'ux', 'other']);
const FEEDBACK_WINDOW_MS = 15 * 60 * 1000;
const MAX_FEEDBACK_PER_WINDOW = 8;
const rateBuckets = new Map<string, number[]>();

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function sanitizePagePath(raw: unknown): string {
  const s = sanitizeText(raw, 160);
  if (!s.startsWith('/')) return '/';
  return s.replace(/[\s\u0000-\u001f]/g, '').slice(0, 160) || '/';
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const prev = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < FEEDBACK_WINDOW_MS);
  if (prev.length >= MAX_FEEDBACK_PER_WINDOW) {
    rateBuckets.set(key, prev);
    return false;
  }
  prev.push(now);
  rateBuckets.set(key, prev);
  if (rateBuckets.size > 1000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= FEEDBACK_WINDOW_MS)) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

export function createFeedbackRouter() {
  const router = express.Router();

  /**
   * POST /api/feedback
   * Submits student or guest beta feedback. Authenticated users get verified identity attached.
   */
  router.post('/', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    let verifiedUid: string | null = null;
    let verifiedDisplayName = '';

    if (token) {
      try {
        const identity = await verifyFirebaseIdToken(token);
        if (!identity.emailVerified) {
          res.status(403).json({ error: 'Verify your email before submitting signed-in feedback.' });
          return;
        }
        verifiedUid = identity.uid;
        verifiedDisplayName = identity.displayName;
      } catch {
        res.status(401).json({ error: 'Invalid session token. Refresh and try again.' });
        return;
      }
    }

    const rateKey = verifiedUid ? `uid:${verifiedUid}` : `ip:${req.ip || 'unknown'}`;
    if (!checkRateLimit(rateKey)) {
      res.status(429).json({
        error: 'You have sent several feedback notes recently. Please wait a few minutes before sending another.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawId = sanitizeText(body.id, 100);
    const categoryRaw = sanitizeText(body.category, 20) as BetaFeedbackCategory;
    const summary = sanitizeText(body.summary, 140);
    const details = sanitizeText(body.details, 1500);
    const pagePath = sanitizePagePath(body.pagePath);
    const ratingRaw = body.rating;
    const rating =
      typeof ratingRaw === 'number' && Number.isInteger(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5
        ? ratingRaw
        : undefined;

    if (!VALID_CATEGORIES.has(categoryRaw)) {
      res.status(400).json({ error: 'Select a valid feedback category.' });
      return;
    }
    if (summary.length < 3) {
      res.status(400).json({ error: 'Enter a short summary (at least 3 characters).' });
      return;
    }
    if (details.length < 10) {
      res.status(400).json({ error: 'Share a bit more detail (at least 10 characters).' });
      return;
    }

    let authorUsername: string | undefined;
    let authorDisplayName: string | undefined;

    if (verifiedUid) {
      const tracked = modStore.listSignedInAccounts().find((a) => a.uid === verifiedUid);
      authorUsername =
        tracked?.username ||
        (typeof body.authorUsername === 'string'
          ? body.authorUsername.trim().replace(/^@/, '').slice(0, 40)
          : undefined) ||
        undefined;
      authorDisplayName =
        tracked?.displayName ||
        verifiedDisplayName.trim().slice(0, 60) ||
        (typeof body.authorDisplayName === 'string'
          ? body.authorDisplayName.trim().slice(0, 60)
          : undefined) ||
        undefined;
    }

    const item = modStore.addBetaFeedback({
      id: rawId || undefined,
      authorId: verifiedUid ?? 'guest',
      authorUsername,
      authorDisplayName,
      isGuest: !verifiedUid,
      category: categoryRaw,
      rating,
      summary,
      details,
      pagePath,
    });

    const adminDb = await getAdminFirestore();
    if (adminDb) {
      try {
        await adminDb.collection('betaFeedback').doc(item.id).set(item, { merge: true });
      } catch {
        // Non-fatal: item remains persisted in modStore
      }
    }

    res.status(201).json({ feedback: item });
  });

  /**
   * GET /api/feedback/mine
   * Returns the authenticated user's own recent beta feedback submissions.
   */
  router.get('/mine', async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const identity = await verifyFirebaseIdToken(token);
      const localItems = modStore.listBetaFeedbackByAuthor(identity.uid);
      const merged = new Map<string, BetaFeedbackItem>();
      for (const item of localItems) {
        merged.set(item.id, item);
      }

      const adminDb = await getAdminFirestore();
      if (adminDb) {
        try {
          const snap = await adminDb
            .collection('betaFeedback')
            .where('authorId', '==', identity.uid)
            .limit(25)
            .get();
          for (const docSnap of snap.docs) {
            const raw = docSnap.data() as BetaFeedbackItem;
            const prev = merged.get(docSnap.id);
            if (!prev || (raw.updatedAt ?? '') > (prev.updatedAt ?? '')) {
              merged.set(docSnap.id, { ...raw, id: docSnap.id });
            }
          }
        } catch {
          // Fallback cleanly to local store
        }
      }

      const items = Array.from(merged.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      res.status(200).json({ items });
    } catch {
      res.status(401).json({ error: 'Invalid session token.' });
    }
  });

  return router;
}
