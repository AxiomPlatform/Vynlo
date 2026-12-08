// Tracked Vercel Serverless Function entry point for all /api/* routes.
// Zero top-level third-party imports so module-load errors return JSON
// diagnostics instead of an opaque Vercel FUNCTION_INVOCATION_FAILED crash.

let handlerPromise = null;

async function loadVercelHandler() {
  try {
    const bundled = await import('./_vynloApp.mjs');
    return bundled.createVercelHandler();
  } catch (bundleErr) {
    // Fallback for Node 22+ runtimes when build-vercel-api.mjs was skipped
    // (e.g. a custom Vercel Dashboard build command overriding npm run build).
    const code =
      bundleErr && typeof bundleErr === 'object' && 'code' in bundleErr
        ? bundleErr.code
        : undefined;
    if (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND') {
      const tsEntry = '../server/vercelEntry.ts';
      const fallback = await import(tsEntry);
      return fallback.createVercelHandler();
    }
    throw bundleErr;
  }
}

export default async function handler(req, res) {
  try {
    if (!handlerPromise) {
      handlerPromise = loadVercelHandler();
    }
    const inner = await handlerPromise;
    return await inner(req, res);
  } catch (err) {
    handlerPromise = null;
    console.error('[vynlo-vercel-api] Bootstrap/runtime error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : String(err),
          code: err && typeof err === 'object' && 'code' in err ? err.code : undefined,
          stage: 'vercel_bootstrap',
        }),
      );
    }
  }
}
