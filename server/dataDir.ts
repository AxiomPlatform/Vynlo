import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Resolves a writable runtime data directory for JSON stores.
 * Uses process.cwd() on traditional Node hosts (Cloud Run / local dev) and
 * automatically falls back to os.tmpdir() on read-only serverless platforms
 * such as Vercel (where /var/task throws EROFS on writes).
 */
export function resolveDataDir(folderName: string): string {
  const customRoot = process.env.VYNLO_DATA_ROOT?.trim();
  if (customRoot) {
    return path.resolve(customRoot, folderName);
  }

  const isReadOnlyServerless =
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  if (isReadOnlyServerless) {
    return path.join(os.tmpdir(), 'vynlo-runtime', folderName);
  }

  const preferred = path.resolve(process.cwd(), folderName);
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    return path.join(os.tmpdir(), 'vynlo-runtime', folderName);
  }
}
