import express, { type Request } from 'express';
import { verifyFirebaseIdToken } from './firebaseVerify.ts';
import { modStore } from './modStore.ts';

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function extractModSessionToken(req: Request): string {
  const raw = req.headers['x-mod-session'];
  return typeof raw === 'string' ? raw.trim() : '';
}

function parseDocId(raw: string): 'privacy' | 'terms' | null {
  if (raw === 'privacy' || raw === 'terms') return raw;
  return null;
}

export function createLegalRouter() {
  const router = express.Router();

  /**
   * GET /api/legal/platform-roles
   * Public map of active official platform staff UIDs -> ModeratorRole (no PII/emails).
   * Used so only official platform staff display their role icon globally across the app.
   */
  router.get('/platform-roles', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({ roles: modStore.listPublicPlatformRoles() });
  });

  /**
   * GET /api/legal
   * Returns summary metadata for both legal documents.
   */
  router.get('/', (_req, res) => {
    res.json({
      privacy: modStore.getLegalDocument('privacy'),
      terms: modStore.getLegalDocument('terms'),
    });
  });

  /**
   * GET /api/legal/:docId
   * Publicly accessible legal documents (privacy, terms).
   */
  router.get('/:docId', (req, res) => {
    const docId = parseDocId(req.params.docId);
    if (!docId) {
      res.status(404).json({ error: 'Legal document not found.' });
      return;
    }
    res.json(modStore.getLegalDocument(docId));
  });

  /**
   * PUT /api/legal/:docId
   * Owners and Senior Moderators update legal documents (requires Firebase ID token + active passkey mod session).
   */
  router.put('/:docId', async (req, res) => {
    const docId = parseDocId(req.params.docId);
    if (!docId) {
      res.status(404).json({ error: 'Legal document not found.' });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    try {
      const identity = await verifyFirebaseIdToken(token);
      const mod = modStore.resolveActiveModerator(
        identity.uid,
        identity.email,
        identity.displayName,
      );
      if (!mod || (mod.role !== 'owner' && mod.role !== 'senior_moderator')) {
        res
          .status(403)
          .json({ error: 'Only owners and senior moderators can update legal documents.' });
        return;
      }

      const modSessionToken = extractModSessionToken(req);
      if (!modSessionToken) {
        res.status(401).json({ error: 'Active moderator passkey session required.' });
        return;
      }
      const sessionCheck = modStore.validateSession(modSessionToken, mod.uid, true);
      if (!sessionCheck.ok) {
        res.status(401).json({
          code: sessionCheck.code,
          error: 'Moderator session expired or invalid. Please unlock again.',
        });
        return;
      }

      const body = (req.body ?? {}) as Record<string, unknown>;
      const title = typeof body.title === 'string' ? body.title : '';
      const content = typeof body.content === 'string' ? body.content : '';

      if (!content.trim()) {
        res.status(400).json({ error: 'Document content cannot be empty.' });
        return;
      }
      if (content.length > 60000) {
        res.status(400).json({ error: 'Document content is too long (max 60,000 characters).' });
        return;
      }

      const updated = modStore.saveLegalDocument(
        docId,
        title,
        content,
        mod.displayLabel || identity.displayName || 'Vynlo Staff',
      );
      modStore.appendAudit({
        actorUid: mod.uid,
        actorLabel: mod.displayLabel,
        actorEmail: mod.email,
        actorRole: mod.role,
        permissionUsed: 'config:manage',
        action: 'legal_doc_updated',
        targetType: 'config',
        targetId: docId,
        result: 'success',
        summary: `Updated platform legal document (${docId === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}).`,
      });

      res.json(updated);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not save legal document.',
      });
    }
  });

  return router;
}
