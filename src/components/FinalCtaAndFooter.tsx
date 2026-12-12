import { Link } from 'react-router-dom';
import { ArrowRight, Globe, Mail, MessageCircle, Share2 } from 'lucide-react';
import type { ModalContext } from '../data/mockData';
import { BetaTag } from './BetaTag';

type FinalCtaAndFooterProps = {
  onOpenModal: (ctx: ModalContext) => void;
  onOpenFeedback?: () => void;
};

export function FinalCtaAndFooter({ onOpenModal, onOpenFeedback }: FinalCtaAndFooterProps) {
  const openInfoModal = (title: string, description: string) => {
    onOpenModal({
      title,
      category: 'Homepage preview',
      description,
      primaryNote: 'This standalone page will be published alongside the full Vynlo launch.',
    });
  };

  return (
    <>
      {/* Final Call to Action */}
      <section className="border-t border-slate-200/80 bg-[#F8FAFC] py-20 sm:py-24 dark:border-slate-800/80 dark:bg-[#090D16]">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-slate-950 px-6 py-14 text-center sm:px-12 sm:py-20 dark:border dark:border-slate-800 dark:bg-[#0D1321]">
            <h2 className="mx-auto max-w-2xl font-display text-[clamp(1.95rem,3.6vw,3rem)] font-bold leading-[1.12] tracking-[-0.025em] text-white">
              There&apos;s a community waiting for you.
            </h2>
            <p className="mx-auto mt-4 max-w-[48ch] text-base leading-relaxed tracking-[0.005em] text-slate-300 sm:text-lg dark:text-slate-400">
              Ask questions, share ideas, make connections and find your people.
            </p>
            <div className="mt-8 flex justify-center">
              <Link
                to="/signup"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-6 py-3 text-sm font-medium text-white transition-all duration-150 hover:bg-cobalt-500 active:translate-y-px whitespace-nowrap shrink-0"
              >
                Get started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1321]">
        <div className="mx-auto max-w-[1160px] px-4 py-14 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            {/* Brand column */}
            <div className="md:col-span-5">
              <a
                href="#home"
                className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-[-0.03em] text-slate-950 dark:text-slate-50"
              >
                <span>
                  vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
                </span>
                <BetaTag />
              </a>
              <p className="mt-3 max-w-[38ch] text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                An independent student social platform for thoughtful discussions, peer Q&amp;A,
                interest-based communities, and temporary study groups.
              </p>

              {/* Social link placeholders */}
              <div className="mt-6 flex items-center gap-2">
                {[
                  { label: 'Vynlo website', icon: Globe },
                  { label: 'Community updates', icon: MessageCircle },
                  { label: 'Share Vynlo', icon: Share2 },
                  { label: 'Email Vynlo', icon: Mail },
                ].map(({ label, icon: Icon }) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={`${label} (placeholder)`}
                    onClick={() =>
                      openInfoModal(
                        label,
                        'Official social channels and contact links will be linked here prior to public launch.',
                      )
                    }
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>

            {/* Platform links */}
            <div className="md:col-span-3 md:col-start-7">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Platform</p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      openInfoModal(
                        'About Vynlo',
                        'Vynlo is designed to give students a welcoming, focused social space outside rigid school portals and noisy chat apps.',
                      )
                    }
                    className="transition-colors hover:text-slate-950 dark:hover:text-slate-100"
                  >
                    About
                  </button>
                </li>
                <li>
                  <a href="#communities" className="transition-colors hover:text-slate-950 dark:hover:text-slate-100">
                    Communities
                  </a>
                </li>
                <li>
                  <a href="#features" className="transition-colors hover:text-slate-950 dark:hover:text-slate-100">
                    Features
                  </a>
                </li>
              </ul>
            </div>

            {/* Trust & Legal links */}
            <div className="md:col-span-3">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Trust &amp; support</p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() =>
                      openInfoModal(
                        'Student safety',
                        'Our community guidelines, moderation tools, and reporting workflows are built to keep student discussions respectful and supportive.',
                      )
                    }
                    className="transition-colors hover:text-slate-950 dark:hover:text-slate-100"
                  >
                    Safety
                  </button>
                </li>
                <li>
                  <Link
                    to="/privacy"
                    className="transition-colors hover:text-slate-950 dark:hover:text-slate-100"
                  >
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link
                    to="/terms"
                    className="transition-colors hover:text-slate-950 dark:hover:text-slate-100"
                  >
                    Terms
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenFeedback) {
                        onOpenFeedback();
                      } else {
                        openInfoModal(
                          'Beta Feedback',
                          'Share bug reports, usability friction, or feature requests with the Vynlo team.',
                        );
                      }
                    }}
                    className="font-medium text-cobalt-700 transition-colors hover:text-cobalt-800 dark:text-cobalt-400 dark:hover:text-cobalt-300"
                  >
                    Send beta feedback
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-slate-800/80 dark:text-slate-400">
            <p>&copy; {new Date().getFullYear()} Vynlo. All rights reserved.</p>
            <p>Homepage visual preview · Sample community data shown</p>
          </div>
        </div>
      </footer>
    </>
  );
}
