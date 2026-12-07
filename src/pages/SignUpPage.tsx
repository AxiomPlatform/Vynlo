import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthLayout } from '../components/AuthLayout';
import { PreviewModal } from '../components/PreviewModal';
import { useAuth } from '../contexts/AuthContext';
import type { ModalContext } from '../data/mockData';
import {
  evaluatePasswordStrength,
  mapAuthError,
  USERNAME_MAX,
  validateEmail,
  validateUsername,
} from '../lib/validation';

export function SignUpPage() {
  const { signUpWithEmail } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [policyModal, setPolicyModal] = useState<ModalContext | null>(null);

  const strength = evaluatePasswordStrength(password);

  const validateAll = (): boolean => {
    const errors: Record<string, string> = {};

    const emailErr = validateEmail(email);
    if (emailErr) errors.email = emailErr;

    const userErr = validateUsername(username);
    if (userErr) errors.username = userErr;

    if (!password) {
      errors.password = 'Please create a password.';
    } else if (password.length < 8) {
      errors.password = 'Password must be at least 8 characters long.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    if (!acceptedTerms) {
      errors.terms = 'Please acknowledge the Terms and Privacy Policy to continue.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!validateAll()) return;

    setSubmitting(true);
    try {
      await signUpWithEmail({
        email: email.trim(),
        password,
        username: username.trim(),
      });
      navigate('/verify-email', { replace: true });
    } catch (error) {
      setFormError(mapAuthError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const clearFieldError = (key: string) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  return (
    <>
      <AuthLayout
        title="Create your account"
        subtitle="Join student communities, ask questions, and start focused temporary study groups."
        footer={
          <p>
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-medium text-cobalt-700 transition-colors hover:text-cobalt-800 hover:underline dark:text-cobalt-400 dark:hover:text-cobalt-300"
            >
              Log in
            </Link>
          </p>
        }
      >
        {formError && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <p className="leading-snug">{formError}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Email */}
          <div>
            <label
              htmlFor="signup-email"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
              }}
              placeholder="you@example.com"
              className={`mt-1.5 block w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-cobalt-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
                fieldErrors.email
                  ? 'border-rose-400 dark:border-rose-500'
                  : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
              }`}
            />
            {fieldErrors.email ? (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">{fieldErrors.email}</p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Kept private. Used only for verification and account security.
              </p>
            )}
          </div>

          {/* Username */}
          <div>
            <label
              htmlFor="signup-username"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Username
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-slate-400 dark:text-slate-500"
              >
                @
              </span>
              <input
                id="signup-username"
                type="text"
                autoComplete="username"
                maxLength={USERNAME_MAX}
                required
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  clearFieldError('username');
                }}
                placeholder="study_maya"
                className={`block w-full rounded-lg border bg-white py-2.5 pr-3.5 pl-8 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-cobalt-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
                  fieldErrors.username
                    ? 'border-rose-400 dark:border-rose-500'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                }`}
              />
            </div>
            {fieldErrors.username ? (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">
                {fieldErrors.username}
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                3–20 characters. Letters, numbers, and underscores. Uniqueness is locked during
                onboarding.
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="signup-password"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                placeholder="At least 8 characters"
                className={`block w-full rounded-lg border bg-white py-2.5 pr-11 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-cobalt-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
                  fieldErrors.password
                    ? 'border-rose-400 dark:border-rose-500'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-1 flex w-9 items-center justify-center rounded-md text-slate-400 transition-colors hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">
                {fieldErrors.password}
              </p>
            )}

            {/* Password strength indicator */}
            {password.length > 0 && (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Password strength</span>
                  <span className={`font-medium ${strength.textColor}`}>{strength.label}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full transition-colors duration-200 ${
                        strength.score >= step
                          ? strength.barColor
                          : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                  ))}
                </div>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {[
                    { ok: strength.checks.length, label: '8+ characters' },
                    { ok: strength.checks.uppercase, label: 'Uppercase letter' },
                    { ok: strength.checks.number, label: 'Number' },
                    { ok: strength.checks.special, label: 'Symbol (recommended)' },
                  ].map((rule) => (
                    <li
                      key={rule.label}
                      className={`inline-flex items-center gap-1 ${
                        rule.ok
                          ? 'font-medium text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Check
                        className={`h-3 w-3 shrink-0 ${
                          rule.ok
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                      {rule.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Confirm Password */}
          <div>
            <label
              htmlFor="signup-confirm"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Confirm password
            </label>
            <div className="relative mt-1.5">
              <input
                id="signup-confirm"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearFieldError('confirmPassword');
                }}
                placeholder="Re-enter your password"
                className={`block w-full rounded-lg border bg-white py-2.5 pr-11 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-cobalt-600 focus:outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${
                  fieldErrors.confirmPassword
                    ? 'border-rose-400 dark:border-rose-500'
                    : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute inset-y-0 right-1 flex w-9 items-center justify-center rounded-md text-slate-400 transition-colors hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>

          {/* Terms and Privacy acknowledgement */}
          <div className="pt-1">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  clearFieldError('terms');
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-cobalt-600 accent-cobalt-600"
              />
              <span>
                I acknowledge the Vynlo{' '}
                <Link
                  to="/terms"
                  className="font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                >
                  Terms &amp; Conditions
                </Link>{' '}
                and{' '}
                <Link
                  to="/privacy"
                  className="font-medium text-cobalt-700 hover:underline dark:text-cobalt-400"
                >
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            {fieldErrors.terms && (
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">{fieldErrors.terms}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-cobalt-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors duration-150 hover:bg-cobalt-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating account...
              </>
            ) : (
              'Create account'
            )}
          </button>
        </form>
      </AuthLayout>

      <PreviewModal context={policyModal} onClose={() => setPolicyModal(null)} />
    </>
  );
}
