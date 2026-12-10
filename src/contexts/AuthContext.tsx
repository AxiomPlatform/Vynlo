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
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import { clearProfileCache, primeProfileCache } from '../lib/profileCache';
import {
  loadUserRecords,
  type PrivateAccountSettings,
  type StudentProfile,
} from '../lib/profileService';
import { ensureUserCosmeticsRegistered } from '../lib/themeCosmeticsApi';

type AuthContextValue = {
  user: User | null;
  emailVerified: boolean;
  profile: StudentProfile | null;
  privateAccount: PrivateAccountSettings | null;
  authReady: boolean;
  profileLoading: boolean;
  isOnboardingComplete: boolean;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    username: string;
  }) => Promise<void>;
  loginWithEmail: (params: {
    email: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<User>;
  logout: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshProfile: () => Promise<StudentProfile | null>;
  refreshAuthAndProfile: () => Promise<{ emailVerified: boolean; onboardingCompleted: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [privateAccount, setPrivateAccount] = useState<PrivateAccountSettings | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);

  const fetchProfileForUser = useCallback(
    async (targetUser: User | null, options?: { silent?: boolean }) => {
      if (!targetUser) {
        setProfile(null);
        setPrivateAccount(null);
        setProfileLoading(false);
        return { onboardingCompleted: false, profile: null as StudentProfile | null };
      }

      const silent = Boolean(options?.silent);
      if (!silent) {
        setProfileLoading(true);
      }
      try {
        const records = await loadUserRecords(targetUser.uid);
        setProfile(records.profile);
        setPrivateAccount(records.privateAccount);
        if (records.profile) {
          primeProfileCache(records.profile);
        }
        const done = Boolean(records.profile && records.privateAccount?.onboardingCompleted);
        return { onboardingCompleted: done, profile: records.profile };
      } catch {
        if (!silent) {
          setProfile(null);
          setPrivateAccount(null);
        }
        return { onboardingCompleted: false, profile: null as StudentProfile | null };
      } finally {
        if (!silent) {
          setProfileLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setEmailVerified(Boolean(nextUser?.emailVerified));
      if (nextUser) {
        await fetchProfileForUser(nextUser);
      } else {
        setProfile(null);
        setPrivateAccount(null);
        setProfileLoading(false);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [fetchProfileForUser]);

  // Record verified sign-in account info & provider metadata for the Moderator Accounts view
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const syncAccountCheckin = async () => {
      try {
        const idToken = await user.getIdToken();
        if (cancelled || !idToken) return;
        const timezone =
          typeof Intl !== 'undefined'
            ? Intl.DateTimeFormat().resolvedOptions().timeZone
            : undefined;
        const locale = typeof navigator !== 'undefined' ? navigator.language : undefined;
        const providerDetails = (user.providerData ?? []).map((p) => ({
          providerId: p.providerId || 'password',
          email: p.email || undefined,
          displayName: p.displayName || undefined,
          photoUrl: p.photoURL || undefined,
        }));
        await fetch('/api/mod/intake/checkin', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            displayName: profile?.displayName || user.displayName || undefined,
            username: profile?.username || undefined,
            avatarUrl: profile?.avatarUrl || user.photoURL || undefined,
            avatarColor: profile?.avatarColor || undefined,
            avatarPreset: profile?.avatarPreset || undefined,
            providerDetails,
            createdAt: user.metadata?.creationTime || undefined,
            lastSignInAt: user.metadata?.lastSignInTime || undefined,
            onboardingCompleted: Boolean(profile && privateAccount?.onboardingCompleted),
            gradeLevel: profile?.publicGradeLevel || undefined,
            bio: profile?.bio || undefined,
            followerCount: profile?.followerCount,
            followingCount: profile?.followingCount,
            timezone,
            locale,
          }),
        });
      } catch {
        // Silent best-effort sync; never disrupts student authentication
      }
    };
    void syncAccountCheckin();
    if (emailVerified && profile?.uid) {
      void ensureUserCosmeticsRegistered(profile);
    }
    return () => {
      cancelled = true;
    };
  }, [
    user,
    emailVerified,
    profile?.username,
    profile?.displayName,
    profile?.avatarUrl,
    profile?.avatarColor,
    profile?.avatarPreset,
    profile?.publicGradeLevel,
    profile?.bio,
    profile?.followerCount,
    profile?.followingCount,
    privateAccount?.onboardingCompleted,
  ]);

  const signUpWithEmail = useCallback(
    async ({ email, password, username }: { email: string; password: string; username: string }) => {
      await setPersistence(auth, browserLocalPersistence);
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const cleanUsername = username.trim();
      if (cleanUsername) {
        await updateProfile(credential.user, { displayName: cleanUsername });
      }
      await sendEmailVerification(credential.user);
      const current = auth.currentUser ?? credential.user;
      setUser(current);
      setEmailVerified(Boolean(current.emailVerified));
    },
    [],
  );

  const loginWithEmail = useCallback(
    async ({
      email,
      password,
      rememberMe,
    }: {
      email: string;
      password: string;
      rememberMe: boolean;
    }) => {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence,
      );
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      setUser(credential.user);
      setEmailVerified(Boolean(credential.user.emailVerified));
      await fetchProfileForUser(credential.user);
      return credential.user;
    },
    [fetchProfileForUser],
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    clearProfileCache();
    setUser(null);
    setEmailVerified(false);
    setProfile(null);
    setPrivateAccount(null);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('You must be signed in to resend a verification email.');
    }
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshProfile = useCallback(async (): Promise<StudentProfile | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    const res = await fetchProfileForUser(current, { silent: true });
    return res.profile;
  }, [fetchProfileForUser]);

  const refreshAuthAndProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      setUser(null);
      setEmailVerified(false);
      setProfile(null);
      setPrivateAccount(null);
      return { emailVerified: false, onboardingCompleted: false };
    }

    await current.reload();
    await current.getIdToken(true);
    const refreshedUser = auth.currentUser;
    const isVerified = Boolean(refreshedUser?.emailVerified);
    setUser(refreshedUser);
    setEmailVerified(isVerified);

    const { onboardingCompleted } = await fetchProfileForUser(refreshedUser, {
      silent: Boolean(profile && privateAccount?.onboardingCompleted),
    });
    return {
      emailVerified: isVerified,
      onboardingCompleted,
    };
  }, [fetchProfileForUser, profile, privateAccount?.onboardingCompleted]);

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const isOnboardingComplete = Boolean(profile && privateAccount?.onboardingCompleted);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      emailVerified,
      profile,
      privateAccount,
      authReady,
      profileLoading,
      isOnboardingComplete,
      signUpWithEmail,
      loginWithEmail,
      logout,
      resendVerificationEmail,
      refreshProfile,
      refreshAuthAndProfile,
      sendPasswordReset,
    }),
    [
      user,
      emailVerified,
      profile,
      privateAccount,
      authReady,
      profileLoading,
      isOnboardingComplete,
      signUpWithEmail,
      loginWithEmail,
      logout,
      resendVerificationEmail,
      refreshProfile,
      refreshAuthAndProfile,
      sendPasswordReset,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
