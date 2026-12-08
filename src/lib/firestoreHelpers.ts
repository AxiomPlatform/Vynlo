/**
 * Shared client-side Firestore helpers for Vynlo durable collections.
 */

export const FIRESTORE_RULES_CONSOLE_URL =
  'https://console.firebase.google.com/project/vynloacc/firestore/rules';

/**
 * Recursively strips `undefined` values from objects/arrays because Firestore
 * rejects `undefined` fields on `setDoc` / `updateDoc`.
 */
export function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'permission-denied' || code === 'firestore/permission-denied') return true;
  const message = (err as { message?: unknown }).message;
  return (
    typeof message === 'string' &&
    (message.includes('Missing or insufficient permissions') ||
      message.includes('permission-denied'))
  );
}

export function formatFirestoreError(err: unknown, fallback: string): string {
  if (isPermissionDeniedError(err)) {
    return 'Permission denied by Firestore. Publish the updated firestore.rules in Firebase Console (project: vynloacc) and try again.';
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function generateClientId(prefix: string): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

/**
 * Sanitizes an arbitrary string into a valid Firestore document ID (`^[a-zA-Z0-9_-]{1,100}$`).
 */
export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned.length >= 1 ? cleaned : generateClientId(fallbackPrefix);
}
