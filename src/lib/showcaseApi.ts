import type { AppThemeId } from './appThemes';
import { auth } from './firebase';
import type {
  ShowcaseImageItem,
  ShowcasePrivacyConfig,
  ShowcaseViewerResponse,
  UserShowcaseRecord,
} from './showcaseTypes';

async function getRequiredAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

export async function fetchMyShowcase(): Promise<{
  showcase: UserShowcaseRecord;
  unlockedThemes: AppThemeId[];
}> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/showcase/me', { headers });
  const data = (await res.json().catch(() => ({}))) as {
    showcase?: UserShowcaseRecord;
    unlockedThemes?: AppThemeId[];
    error?: string;
  };
  if (!res.ok || !data.showcase) {
    throw new Error(data.error || 'Could not load your showcase.');
  }
  return {
    showcase: data.showcase,
    unlockedThemes: data.unlockedThemes ?? [],
  };
}

export async function saveMyShowcase(patch: {
  enabled?: boolean;
  headline?: string;
  showImages?: boolean;
  images?: ShowcaseImageItem[];
  showBadges?: boolean;
  badgeIds?: string[];
  showThemes?: boolean;
  themeIds?: AppThemeId[];
  showAchievements?: boolean;
  achievementIds?: string[];
  privacy?: ShowcasePrivacyConfig;
}): Promise<{
  showcase: UserShowcaseRecord;
  unlockedThemes: AppThemeId[];
}> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/showcase/me', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(patch),
  });
  const data = (await res.json().catch(() => ({}))) as {
    showcase?: UserShowcaseRecord;
    unlockedThemes?: AppThemeId[];
    error?: string;
  };
  if (!res.ok || !data.showcase) {
    throw new Error(data.error || 'Could not save your showcase.');
  }
  return {
    showcase: data.showcase,
    unlockedThemes: data.unlockedThemes ?? [],
  };
}

export async function saveMyShowcasePrivacy(
  privacy: ShowcasePrivacyConfig,
): Promise<ShowcasePrivacyConfig> {
  const headers = await getRequiredAuthHeader();
  const res = await fetch('/api/showcase/me/privacy', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ privacy }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    privacy?: ShowcasePrivacyConfig;
    error?: string;
  };
  if (!res.ok || !data.privacy) {
    throw new Error(data.error || 'Could not update showcase privacy.');
  }
  return data.privacy;
}

export async function fetchUserShowcase(
  targetUid: string,
  opts?: { isFollowing?: boolean; viewerUsername?: string },
): Promise<ShowcaseViewerResponse> {
  const headers = await getRequiredAuthHeader();
  const params = new URLSearchParams();
  if (opts?.isFollowing) params.set('isFollowing', 'true');
  if (opts?.viewerUsername) params.set('viewerUsername', opts.viewerUsername);
  const qs = params.toString();
  const res = await fetch(
    `/api/showcase/user/${encodeURIComponent(targetUid)}${qs ? `?${qs}` : ''}`,
    { headers },
  );
  const data = (await res.json().catch(() => ({}))) as ShowcaseViewerResponse & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load showcase.');
  }
  return data;
}
