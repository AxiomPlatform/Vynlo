import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BetaTag } from './BetaTag';

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
  message: string;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = 'An unexpected error occurred. Please refresh and try again.';
    if (error.message.includes('Missing or insufficient permissions')) {
      message = 'You do not have permission to complete that action. Check that your email is verified and try again.';
    } else if (error.message.includes('Quota exceeded')) {
      message = 'Firestore daily free-tier quota was reached. Quota resets daily at midnight Pacific.';
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application boundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 text-center dark:bg-[#090D16]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#0D1321]">
            <p className="inline-flex items-center justify-center gap-2 font-display text-lg font-extrabold tracking-[-0.03em] text-slate-900 dark:text-slate-50">
              <span>
                vynlo<span className="text-cobalt-600 dark:text-cobalt-400">.</span>
              </span>
              <BetaTag />
            </p>
            <h1 className="mt-4 font-display text-xl font-bold text-slate-950 dark:text-slate-50">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-lg bg-cobalt-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cobalt-700"
            >
              Return to homepage
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
