import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ALL_APP_THEME_IDS,
  DEFAULT_THEME_VISIBILITY,
  getRequiredThemeForAnimation,
  isThemeOwner,
  isValidAppThemeId,
  type AppThemeId,
  type ProfileAnimationId,
  type ThemeVisibility,
} from '../lib/appThemes';
import {
  getRequiredThemeForBioStyle,
  getRequiredThemeForFrame,
  type BioStyleId,
  type ProfileFrameId,
} from '../lib/profileCosmetics';
import {
  fetchThemeBootstrap,
  saveMyCosmetics,
  type PublicUserCosmetics,
} from '../lib/themeCosmeticsApi';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const MODE_STORAGE_KEY = 'vynlo-theme';
const APP_THEME_STORAGE_KEY = 'vynlo-app-theme';

export type LocalExclusiveCosmetics = {
  sketchFrame: boolean;
  sketchBioFont: boolean;
  profileAnimation: ProfileAnimationId;
};

type ThemeContextValue = {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemePreference) => void;
  toggleTheme: () => void;
  /** Active custom app theme (automatically stripped on homepage `/`) */
  appTheme: AppThemeId;
  setAppTheme: (next: AppThemeId) => void;
  /** True only for the verified owner account */
  isOwner: boolean;
  /** True when the signed-in user can access the Sketch theme (owner, granted, or made public) */
  sketchUnlocked: boolean;
  /** Themes currently unlocked for the signed-in user */
  unlockedThemes: AppThemeId[];
  /** Private themes explicitly granted to the signed-in user by a moderator */
  grantedThemes: AppThemeId[];
  /** Known theme visibility map (full map for owner, public+granted for regular users) */
  themeVisibility: Partial<Record<AppThemeId, ThemeVisibility>>;
  canUseTheme: (themeId: AppThemeId) => boolean;
  /** Shared public profile cosmetics keyed by UID (visible to ALL users viewing profiles/avatars) */
  publicCosmeticsByUid: Record<string, PublicUserCosmetics>;
  /** Resolve a user's live public cosmetics override by uid and/or username */
  resolveUserCosmetics: (uid?: string | null, username?: string | null) => PublicUserCosmetics | null;
  /** Current signed-in user's own public cosmetics record */
  myCosmetics: PublicUserCosmetics | null;
  /** Persist signed-in user's avatar frame, bio font, and profile animation to server */
  saveUserCosmetics: (payload: {
    username?: string;
    avatarFrame?: ProfileFrameId;
    bioStyle?: BioStyleId;
    profileAnimation?: ProfileAnimationId;
  }) => Promise<PublicUserCosmetics>;
  /** Reload theme visibility, grants, and public cosmetics from server */
  refreshThemeBootstrap: () => Promise<void>;
  /** Synced from AuthContext + Router */
  syncAuthIdentity: (uid: string | null, email: string | null, emailVerified: boolean) => void;
  /** True when currently on the public homepage (`/`) where custom themes stay off */
  isHomepage: boolean;
  setIsHomepage: (next: boolean) => void;
  /** Legacy compatibility helpers */
  exclusiveCosmetics: LocalExclusiveCosmetics;
  setExclusiveCosmetics: (patch: Partial<LocalExclusiveCosmetics>) => void;
  ownerUidWithSketch: string | null;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DEFAULT_PUBLIC_THEMES: AppThemeId[] = ALL_APP_THEME_IDS.filter(
  (id) => DEFAULT_THEME_VISIBILITY[id] === 'public',
);

function readStoredMode(): ThemePreference {
  if (typeof window === 'undefined') return 'light';
  try {
    const stored = window.localStorage.getItem(MODE_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

function readStoredAppTheme(): AppThemeId {
  if (typeof window === 'undefined') return 'default';
  try {
    const stored = window.localStorage.getItem(APP_THEME_STORAGE_KEY);
    if (isValidAppThemeId(stored)) return stored;
  } catch {
    // Ignore storage errors
  }
  return 'default';
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(() => readStoredMode());
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());
  const [rawAppTheme, setRawAppTheme] = useState<AppThemeId>(() => readStoredAppTheme());
  const [isHomepage, setIsHomepage] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.location.pathname === '/' : true,
  );

  const [authUid, setAuthUid] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authEmailVerified, setAuthEmailVerified] = useState<boolean>(false);

  const [serverUnlocked, setServerUnlocked] = useState<AppThemeId[] | null>(null);
  const [grantedThemes, setGrantedThemes] = useState<AppThemeId[]>([]);
  const [themeVisibility, setThemeVisibility] = useState<
    Partial<Record<AppThemeId, ThemeVisibility>>
  >(DEFAULT_THEME_VISIBILITY);
  const [publicCosmeticsByUid, setPublicCosmeticsByUid] = useState<
    Record<string, PublicUserCosmetics>
  >({});

  const isOwner = useMemo(
    () => isThemeOwner(authEmail, authEmailVerified),
    [authEmail, authEmailVerified],
  );

  const unlockedThemes = useMemo<AppThemeId[]>(() => {
    if (isOwner) return [...ALL_APP_THEME_IDS];
    if (serverUnlocked) return serverUnlocked;
    return DEFAULT_PUBLIC_THEMES;
  }, [isOwner, serverUnlocked]);

  const unlockedSet = useMemo(() => new Set<AppThemeId>(unlockedThemes), [unlockedThemes]);

  const canUseTheme = useCallback(
    (themeId: AppThemeId) => {
      if (themeId === 'default') return true;
      return unlockedSet.has(themeId);
    },
    [unlockedSet],
  );

  const sketchUnlocked = unlockedSet.has('sketch');

  const appTheme: AppThemeId = canUseTheme(rawAppTheme) ? rawAppTheme : 'default';
  const resolvedTheme: ResolvedTheme = theme === 'system' ? systemTheme : theme;

  const refreshThemeBootstrap = useCallback(async () => {
    try {
      const data = await fetchThemeBootstrap();
      setServerUnlocked(data.unlockedThemes);
      setGrantedThemes(data.grantedThemes);
      setThemeVisibility(data.visibility);
      setPublicCosmeticsByUid(data.publicCosmetics);
    } catch {
      // Keep local defaults if server bootstrap is temporarily unavailable
    }
  }, []);

  // Re-fetch theme visibility, grants, and public cosmetics whenever auth identity changes
  useEffect(() => {
    void refreshThemeBootstrap();
  }, [authUid, authEmail, authEmailVerified, refreshThemeBootstrap]);

  // If the server revoked a previously active theme, cleanly reset stored rawAppTheme to default
  useEffect(() => {
    if (serverUnlocked === null || isOwner) return;
    if (rawAppTheme !== 'default' && !unlockedSet.has(rawAppTheme)) {
      setRawAppTheme('default');
      try {
        window.localStorage.setItem(APP_THEME_STORAGE_KEY, 'default');
      } catch {
        // Ignore storage errors
      }
    }
  }, [serverUnlocked, isOwner, rawAppTheme, unlockedSet]);

  const syncAuthIdentity = useCallback(
    (uid: string | null, email: string | null, emailVerified: boolean) => {
      setAuthUid(uid);
      setAuthEmail(email);
      setAuthEmailVerified(emailVerified);
    },
    [],
  );

  // Build lowercase username index so any avatar (even without uid prop) resolves cosmetics
  const publicCosmeticsByUsername = useMemo(() => {
    const map: Record<string, PublicUserCosmetics> = {};
    for (const entry of Object.values(publicCosmeticsByUid)) {
      if (entry.usernameLower) {
        map[entry.usernameLower] = entry;
      }
    }
    return map;
  }, [publicCosmeticsByUid]);

  const resolveUserCosmetics = useCallback(
    (uid?: string | null, username?: string | null): PublicUserCosmetics | null => {
      if (uid && publicCosmeticsByUid[uid]) return publicCosmeticsByUid[uid];
      if (username) {
        const key = username.trim().toLowerCase();
        if (key && publicCosmeticsByUsername[key]) return publicCosmeticsByUsername[key];
      }
      return null;
    },
    [publicCosmeticsByUid, publicCosmeticsByUsername],
  );

  const myCosmetics = useMemo(() => {
    if (!authUid) return null;
    const raw = publicCosmeticsByUid[authUid];
    if (!raw) return null;
    const reqFrame = raw.avatarFrame ? getRequiredThemeForFrame(raw.avatarFrame) : null;
    const reqBio = raw.bioStyle ? getRequiredThemeForBioStyle(raw.bioStyle) : null;
    const reqAnim = raw.profileAnimation ? getRequiredThemeForAnimation(raw.profileAnimation) : null;
    return {
      ...raw,
      avatarFrame: reqFrame && !unlockedSet.has(reqFrame) ? 'none' : raw.avatarFrame,
      bioStyle: reqBio && !unlockedSet.has(reqBio) ? 'clean' : raw.bioStyle,
      profileAnimation: reqAnim && !unlockedSet.has(reqAnim) ? 'none' : raw.profileAnimation,
    };
  }, [authUid, publicCosmeticsByUid, unlockedSet]);

  const saveUserCosmetics = useCallback(
    async (payload: {
      username?: string;
      avatarFrame?: ProfileFrameId;
      bioStyle?: BioStyleId;
      profileAnimation?: ProfileAnimationId;
    }): Promise<PublicUserCosmetics> => {
      const result = await saveMyCosmetics(payload);
      setPublicCosmeticsByUid(result.publicCosmetics);
      return result.cosmetics;
    },
    [],
  );

  // Apply light/dark class
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, [resolvedTheme]);

  // Apply custom app theme attribute everywhere EXCEPT the homepage (`/`)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isHomepage || appTheme === 'default') {
      root.removeAttribute('data-app-theme');
    } else {
      root.setAttribute('data-app-theme', appTheme);
    }
  }, [appTheme, isHomepage]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      setSystemTheme(e.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  }, [resolvedTheme, setTheme]);

  const setAppTheme = useCallback(
    (next: AppThemeId) => {
      if (!canUseTheme(next)) return;
      setRawAppTheme(next);
      try {
        window.localStorage.setItem(APP_THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
    },
    [canUseTheme],
  );

  const exclusiveCosmetics = useMemo<LocalExclusiveCosmetics>(
    () => ({
      sketchFrame: myCosmetics?.avatarFrame === 'sketch',
      sketchBioFont: myCosmetics?.bioStyle === 'sketch',
      profileAnimation: myCosmetics?.profileAnimation ?? 'none',
    }),
    [myCosmetics],
  );

  const setExclusiveCosmetics = useCallback(
    (patch: Partial<LocalExclusiveCosmetics>) => {
      if (!authUid) return;
      void saveUserCosmetics({
        avatarFrame:
          patch.sketchFrame === undefined
            ? undefined
            : patch.sketchFrame
              ? 'sketch'
              : 'none',
        bioStyle:
          patch.sketchBioFont === undefined
            ? undefined
            : patch.sketchBioFont
              ? 'sketch'
              : 'clean',
        profileAnimation: patch.profileAnimation,
      }).catch(() => undefined);
    },
    [authUid, saveUserCosmetics],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      appTheme,
      setAppTheme,
      isOwner,
      sketchUnlocked,
      unlockedThemes,
      grantedThemes,
      themeVisibility,
      canUseTheme,
      publicCosmeticsByUid,
      resolveUserCosmetics,
      myCosmetics,
      saveUserCosmetics,
      refreshThemeBootstrap,
      syncAuthIdentity,
      isHomepage,
      setIsHomepage,
      exclusiveCosmetics,
      setExclusiveCosmetics,
      ownerUidWithSketch: sketchUnlocked ? authUid : null,
    }),
    [
      theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      appTheme,
      setAppTheme,
      isOwner,
      sketchUnlocked,
      unlockedThemes,
      grantedThemes,
      themeVisibility,
      canUseTheme,
      publicCosmeticsByUid,
      resolveUserCosmetics,
      myCosmetics,
      saveUserCosmetics,
      refreshThemeBootstrap,
      syncAuthIdentity,
      isHomepage,
      exclusiveCosmetics,
      setExclusiveCosmetics,
      authUid,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside a ThemeProvider');
  }
  return ctx;
}

export function useThemeOptional(): ThemeContextValue | null {
  return useContext(ThemeContext);
}
