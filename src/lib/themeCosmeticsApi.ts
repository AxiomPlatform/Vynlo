import { collection, doc, getDoc, getDocs, limit, query, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { formatFirestoreError, stripUndefined } from './firestoreHelpers';
import type { AppThemeId, ProfileAnimationId, ThemeVisibility } from './appThemes';
import type { BioStyleId, ProfileFrameId } from './profileCosmetics';

export type PublicUserCosmetics = {
  uid: string;
  usernameLower?: string;
  avatarFrame?: ProfileFrameId;
  bioStyle?: BioStyleId;
  profileAnimation?: ProfileAnimationId;
  updatedAt: string;
};

export type ThemeGrantRecord = {
  key: string;
  uid?: string;
  email?: string;
  username?: string;
  themes: AppThemeId[];
  updatedAt: string;
  updatedBy: string;
};

export type ThemeBootstrapResponse = {
  isOwner: boolean;
  unlockedThemes: AppThemeId[];
  grantedThemes: AppThemeId[];
  visibility: Partial<Record<AppThemeId, ThemeVisibility>>;
  publicCosmetics: Record<string, PublicUserCosmetics>;
};

export type ThemeAdminStateResponse = {
  visibility: Record<AppThemeId, ThemeVisibility>;
  grants: ThemeGrantRecord[];
  canManageVisibility: boolean;
};

async function getOptionalAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    const token = await user.getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

async function getRequiredAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

async function fetchFirestorePublicCosmetics(): Promise<Record<string, PublicUserCosmetics>> {
  try {
    const snap = await getDocs(query(collection(db, 'userCosmetics'), limit(200)));
    const map: Record<string, PublicUserCosmetics> = {};
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<PublicUserCosmetics>;
      const uid = typeof data.uid === 'string' ? data.uid : docSnap.id;
      const entry: PublicUserCosmetics = stripUndefined({
        uid,
        usernameLower: typeof data.usernameLower === 'string' ? data.usernameLower : undefined,
        avatarFrame: data.avatarFrame,
        bioStyle: data.bioStyle,
        profileAnimation: data.profileAnimation,
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date(0).toISOString(),
      });
      map[uid] = entry;
      if (entry.usernameLower) {
        map[entry.usernameLower] = entry;
      }
    });
    return map;
  } catch {
    return {};
  }
}

export async function fetchThemeBootstrap(): Promise<ThemeBootstrapResponse> {
  const headers = await getOptionalAuthHeader();
  const [serverBootstrap, firestoreCosmetics] = await Promise.all([
    fetch('/api/themes/bootstrap', { headers })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as ThemeBootstrapResponse | null;
      })
      .catch(() => null),
    fetchFirestorePublicCosmetics(),
  ]);

  const base: ThemeBootstrapResponse = serverBootstrap ?? {
    isOwner: false,
    unlockedThemes: [],
    grantedThemes: [],
    visibility: {},
    publicCosmetics: {},
  };

  return {
    ...base,
    publicCosmetics: {
      ...base.publicCosmetics,
      ...firestoreCosmetics,
    },
  };
}

export async function saveMyCosmetics(payload: {
  username?: string;
  avatarFrame?: ProfileFrameId;
  bioStyle?: BioStyleId;
  profileAnimation?: ProfileAnimationId;
}): Promise<{
  cosmetics: PublicUserCosmetics;
  publicCosmetics: Record<string, PublicUserCosmetics>;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');

  const usernameLower = payload.username
    ? payload.username.trim().replace(/^@+/, '').toLowerCase()
    : undefined;

  const cosmetics: PublicUserCosmetics = stripUndefined({
    uid: user.uid,
    usernameLower: usernameLower || undefined,
    avatarFrame: payload.avatarFrame,
    bioStyle: payload.bioStyle,
    profileAnimation: payload.profileAnimation,
    updatedAt: new Date().toISOString(),
  });

  try {
    await setDoc(doc(db, 'userCosmetics', user.uid), cosmetics);
  } catch (err) {
    throw new Error(formatFirestoreError(err, 'Could not save profile customizations.'));
  }

  // Best-effort sync to server cache so any server-side endpoints stay warm
  void getRequiredAuthHeader()
    .then((headers) =>
      fetch('/api/themes/my-cosmetics', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      }),
    )
    .catch(() => {});

  const publicCosmetics = await fetchFirestorePublicCosmetics();
  publicCosmetics[user.uid] = cosmetics;
  if (cosmetics.usernameLower) {
    publicCosmetics[cosmetics.usernameLower] = cosmetics;
  }

  return { cosmetics, publicCosmetics };
}

export async function ensureUserCosmeticsRegistered(profile: {
  uid: string;
  username: string;
  usernameLower?: string;
  avatarFrame?: ProfileFrameId;
  bioStyle?: BioStyleId;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== profile.uid) return;
  try {
    const ref = doc(db, 'userCosmetics', profile.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    const usernameLower = (profile.usernameLower || profile.username || '')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase();
    await setDoc(
      ref,
      stripUndefined({
        uid: profile.uid,
        usernameLower: usernameLower || undefined,
        avatarFrame: profile.avatarFrame || 'none',
        bioStyle: profile.bioStyle || 'clean',
        profileAnimation: 'none' as ProfileAnimationId,
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // Best-effort index seeding; never disrupts auth flow
  }
}

export async function fetchModThemeAdminState(
  sessionToken: string,
): Promise<ThemeAdminStateResponse> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/themes/admin/state', {
    headers: { ...headers, 'x-mod-session': sessionToken },
  });
  const data = (await res.json().catch(() => ({}))) as ThemeAdminStateResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load theme access settings.');
  }
  return data;
}

export async function updateModThemeVisibility(
  sessionToken: string,
  themeId: AppThemeId,
  visibility: ThemeVisibility,
): Promise<Record<AppThemeId, ThemeVisibility>> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/themes/admin/visibility', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
      'x-mod-session': sessionToken,
    },
    body: JSON.stringify({ themeId, visibility }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    visibility?: Record<AppThemeId, ThemeVisibility>;
  };
  if (!res.ok || !data.visibility) {
    throw new Error(data.error || 'Could not update theme visibility.');
  }
  return data.visibility;
}

export async function updateModThemeGrant(
  sessionToken: string,
  payload: {
    uid?: string;
    email?: string;
    username?: string;
    themes: AppThemeId[];
  },
): Promise<ThemeGrantRecord[]> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/themes/admin/grants', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
      'x-mod-session': sessionToken,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    grants?: ThemeGrantRecord[];
  };
  if (!res.ok || !data.grants) {
    throw new Error(data.error || 'Could not update user theme access.');
  }
  return data.grants;
}
