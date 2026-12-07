import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, Loader2, Shield } from 'lucide-react';
import { ThemeToggle } from '../components/ThemeToggle';
import { fetchLegalDocument, type LegalDocument } from '../lib/modApi';

function renderSafeLegalBlocks(content: string) {
  const lines = content.split(/\r?\n/);
  const blocks: Array<{ kind: 'heading' | 'bullet' | 'paragraph'; text: string }> = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\d+\.\s+/.test(line) || /^#{1,3}\s+/.test(line)) {
      blocks.push({ kind: 'heading', text: line.replace(/^#{1,3}\s+/, '') });
    } else if (/^[-*•]\s+/.test(line)) {
      blocks.push({ kind: 'bullet', text: line.replace(/^[-*•]\s+/, '') });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }

  return blocks.map((block, idx) => {
    if (block.kind === 'heading') {
      return (
        <h2
          key={idx}
          className="mt-7 font-display text-base font-bold tracking-tight text-slate-950 first:mt-0 dark:text-slate-50"
        >
          {block.text}
        </h2>
      );
    }
    if (block.kind === 'bullet') {
      const colonIdx = block.text.indexOf(':');
      const hasLead = colonIdx > 0 && colonIdx < 42;
      return (
        <div
          key={idx}
          className="mt-2 flex items-start gap-2.5 pl-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
        >
          <span
            aria-hidden="true"
            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt-500/80"
          />
          <p>
            {hasLead ? (
              <>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {block.text.slice(0, colonIdx + 1)}
                </span>
                {block.text.slice(colonIdx + 1)}
              </>
            ) : (
              block.text
            )}
          </p>
        </div>
      );
    }
    return (
      <p
        key={idx}
        className="mt-3 text-sm leading-relaxed text-slate-700 first:mt-0 dark:text-slate-300"
      >
        {block.text}
      </p>
    );
  });
}

export function LegalDocumentPage({ docId }: { docId: 'privacy' | 'terms' }) {
  const [doc, setDoc] = useState<LegalDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchLegalDocument(docId)
      .then((res) => {
        if (!cancelled) setDoc(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load document.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [docId]);

  const formattedUpdated = doc?.updatedAt
    ? new Date(doc.updatedAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1321]/95">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Vynlo</span>
          </Link>

          <div className="flex items-center gap-2">
            <nav aria-label="Legal documents" className="flex items-center gap-1">
              <Link
                to="/privacy"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  docId === 'privacy'
                    ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  docId === 'terms'
                    ? 'bg-cobalt-50 text-cobalt-700 dark:bg-cobalt-600/15 dark:text-cobalt-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                Terms &amp; Conditions
              </Link>
            </nav>
            <ThemeToggle variant="icon" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading document…
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
            {error}
          </div>
        ) : doc ? (
          <article className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-10 dark:border-slate-800 dark:bg-[#0D1321]">
            <div className="flex items-center gap-2 text-xs font-medium text-cobalt-700 dark:text-cobalt-400">
              {docId === 'privacy' ? (
                <Shield className="h-4 w-4" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              <span>Vynlo Legal</span>
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
              {doc.title}
            </h1>
            {formattedUpdated && (
              <p className="mt-2 border-b border-slate-100 pb-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                Last updated {formattedUpdated}
                {doc.updatedBy ? ` · Maintained by ${doc.updatedBy}` : ''}
              </p>
            )}

            <div className="mt-6">{renderSafeLegalBlocks(doc.content)}</div>
          </article>
        ) : null}
      </main>
    </div>
  );
}
