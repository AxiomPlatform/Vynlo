// Synchronized with firebase-blueprint.json and firestore.rules
export const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const BIO_MAX = 160;
export const EDUCATION_MAX = 60;

export const ALLOWED_INTERESTS = [
  'Mathematics',
  'Science',
  'Technology',
  'Gaming',
  'Creativity',
  'Sports',
  'Student Life',
  'Business',
  'Other',
] as const;

export type InterestOption = (typeof ALLOWED_INTERESTS)[number];

export const AVATAR_COLORS = [
  { id: 'cobalt', label: 'Cobalt', bg: 'bg-cobalt-600', softBg: 'bg-cobalt-50', text: 'text-white', ring: 'ring-cobalt-600' },
  { id: 'indigo', label: 'Indigo', bg: 'bg-indigo-600', softBg: 'bg-indigo-50', text: 'text-white', ring: 'ring-indigo-600' },
  { id: 'sky', label: 'Sky', bg: 'bg-sky-600', softBg: 'bg-sky-50', text: 'text-white', ring: 'ring-sky-600' },
  { id: 'emerald', label: 'Emerald', bg: 'bg-emerald-600', softBg: 'bg-emerald-50', text: 'text-white', ring: 'ring-emerald-600' },
  { id: 'amber', label: 'Amber', bg: 'bg-amber-600', softBg: 'bg-amber-50', text: 'text-white', ring: 'ring-amber-600' },
  { id: 'rose', label: 'Rose', bg: 'bg-rose-600', softBg: 'bg-rose-50', text: 'text-white', ring: 'ring-rose-600' },
  { id: 'violet', label: 'Violet', bg: 'bg-violet-600', softBg: 'bg-violet-50', text: 'text-white', ring: 'ring-violet-600' },
  { id: 'slate', label: 'Slate', bg: 'bg-slate-800', softBg: 'bg-slate-100', text: 'text-white', ring: 'ring-slate-800' },
] as const;

export type AvatarColorId = (typeof AVATAR_COLORS)[number]['id'];

export const AVATAR_PRESETS = [
  { id: 'initials', label: 'Initials' },
  { id: 'compass', label: 'Compass' },
  { id: 'book', label: 'Book' },
  { id: 'code', label: 'Code' },
  { id: 'atom', label: 'Atom' },
  { id: 'gamepad', label: 'Gamepad' },
  { id: 'palette', label: 'Palette' },
  { id: 'star', label: 'Star' },
] as const;

export type AvatarPresetId = (typeof AVATAR_PRESETS)[number]['id'];

export const EDUCATION_LEVELS = [
  'Middle school / Grade 7–8',
  'Grade 9 / Freshman',
  'Grade 10 / Sophomore',
  'Grade 11 / Junior',
  'Grade 12 / Senior',
  'College / University — Year 1',
  'College / University — Year 2',
  'College / University — Year 3',
  'College / University — Year 4+',
  'Postgraduate / Master’s',
  'Independent / Self-taught learner',
] as const;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Please choose a username.';
  if (trimmed.length < USERNAME_MIN) {
    return `Username must be at least ${USERNAME_MIN} characters.`;
  }
  if (trimmed.length > USERNAME_MAX) {
    return `Username must be ${USERNAME_MAX} characters or fewer.`;
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return 'Use only letters, numbers, and underscores (no spaces).';
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Please enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export type PasswordStrength = {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
  checks: {
    length: boolean;
    uppercase: boolean;
    number: boolean;
    special: boolean;
  };
};

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };

  if (!password) {
    return {
      score: 0,
      label: 'Enter a password',
      barColor: 'bg-slate-200',
      textColor: 'text-slate-500',
      checks,
    };
  }

  let score = 0;
  if (checks.length) score += 1;
  if (checks.uppercase && /[a-z]/.test(password)) score += 1;
  if (checks.number) score += 1;
  if (checks.special || password.length >= 12) score += 1;

  const safeScore = Math.max(1, Math.min(4, score)) as 1 | 2 | 3 | 4;

  switch (safeScore) {
    case 1:
      return {
        score: 1,
        label: 'Weak',
        barColor: 'bg-rose-500',
        textColor: 'text-rose-700',
        checks,
      };
    case 2:
      return {
        score: 2,
        label: 'Fair',
        barColor: 'bg-amber-500',
        textColor: 'text-amber-700',
        checks,
      };
    case 3:
      return {
        score: 3,
        label: 'Good',
        barColor: 'bg-cobalt-500',
        textColor: 'text-cobalt-700',
        checks,
      };
    case 4:
      return {
        score: 4,
        label: 'Strong',
        barColor: 'bg-emerald-600',
        textColor: 'text-emerald-700',
        checks,
      };
  }
}

export function mapAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in instead.';
    case 'auth/invalid-email':
      return 'That email address does not look valid.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 8 characters).';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Incorrect email address or password. Please check your details and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts right now. Please wait a minute before trying again.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase. Check your connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Authentication yet. Enable it in the Firebase Console under Authentication → Sign-in method.';
    case 'auth/requires-recent-login':
      return 'For your security, please log out and log back in before making this change.';
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return 'Something went wrong. Please try again.';
  }
}
