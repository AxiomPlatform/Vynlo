import { auth } from './firebase';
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

export async function fetchThemeBootstrap(): Promise<ThemeBootstrapResponse> {
  const headers = await getOptionalAuthHeader();
  const res = await fetch('/api/themes/bootstrap', { headers });
  if (!res.ok) {
    throw new Error('Could not load theme catalog state.');
  }
  return (await res.json()) as ThemeBootstrapResponse;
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
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/themes/my-cosmetics', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    cosmetics?: PublicUserCosmetics;
    publicCosmetics?: Record<string, PublicUserCosmetics>;
  };
  if (!res.ok || !data.cosmetics || !data.publicCosmetics) {
    throw new Error(data.error || 'Could not save profile customizations.');
  }
  return { cosmetics: data.cosmetics, publicCosmetics: data.publicCosmetics };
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
