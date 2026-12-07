// Separated achievement badge data catalog, visual specification tokens,
// category palettes, rarity visual system, and strict real-activity evaluators.
// Artwork lives in src/components/badges/BadgeArtwork.tsx so new badges can be
// registered here independently from rendering logic.

export type BadgeCategory =
  | 'Starter'
  | 'Community'
  | 'Learning'
  | 'Consistency'
  | 'Special';

export const BADGE_CATEGORIES: readonly BadgeCategory[] = [
  'Starter',
  'Learning',
  'Community',
  'Consistency',
  'Special',
] as const;

export type BadgeRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export const BADGE_RARITY_ORDER: readonly BadgeRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
] as const;

export type BadgeState = 'locked' | 'in_progress' | 'unlocked';

export type BadgeSilhouette =
  | 'disc'        // Common: classic single-bevel circular seal
  | 'octagon'     // Uncommon: chamfered shield-cut octagon
  | 'hexagon'     // Rare: precision rounded hexagon crest
  | 'shield'      // Epic: architectural kite shield with notched shoulders
  | 'medallion';  // Legendary: 12-facet fluted sovereign medallion

export type BadgeArtworkId =
  | 'new-scholar'
  | 'personal-touch'
  | 'first-post'
  | 'curious-mind'
  | 'helpful-peer'
  | 'problem-solver'
  | 'resource-curator'
  | 'connector'
  | 'club-regular'
  | 'rising-voice'
  | 'appreciated'
  | 'active-voice'
  | 'steady-cadence'
  | 'dedicated-scholar'
  | 'founding-member'
  | 'winter-term';

// Legacy icon id kept for backwards compatibility with existing callers
export type AchievementIconId =
  | 'sparkles'
  | 'palette'
  | 'message'
  | 'flame'
  | 'help'
  | 'reply'
  | 'check'
  | 'heart'
  | 'users'
  | 'compass'
  | 'award'
  | 'book'
  | 'metronome'
  | 'hourglass'
  | 'astrolabe'
  | 'snowflake';

export type CategoryPalette = {
  id: BadgeCategory;
  label: string;
  tagline: string;
  /** Primary deep enamel field */
  fieldDark: string;
  /** Mid-tone satin enamel field */
  fieldMid: string;
  /** Upper-left specular enamel lift */
  fieldLight: string;
  /** Secondary accent used inside illustrations */
  accent: string;
  /** Crisp highlight fill for primary illustration strokes/facets */
  inkLight: string;
  /** Deep cloisonné outline for crisp keyline definition */
  inkKeyline: string;
  /** Subtle text class for quiet typographic metadata */
  textClass: string;
  /** Progress bar fill class */
  barClass: string;
};

/**
 * Vynlo's cobalt-anchored enamel palette with restrained, scholarly secondary colours.
 */
export const CATEGORY_PALETTES: Record<BadgeCategory, CategoryPalette> = {
  Starter: {
    id: 'Starter',
    label: 'Starter',
    tagline: 'First milestones as a verified Vynlo scholar',
    fieldDark: '#1E3A8A',
    fieldMid: '#1D4ED8',
    fieldLight: '#2563EB',
    accent: '#93C5FD',
    inkLight: '#F8FAFC',
    inkKeyline: '#0F172A',
    textClass: 'text-cobalt-700 dark:text-cobalt-400',
    barClass: 'bg-cobalt-600 dark:bg-cobalt-400',
  },
  Learning: {
    id: 'Learning',
    label: 'Learning',
    tagline: 'Questions, explanations, and peer problem-solving',
    fieldDark: '#27256F',
    fieldMid: '#3730A3',
    fieldLight: '#4F46E5',
    accent: '#A5B4FC',
    inkLight: '#F8FAFC',
    inkKeyline: '#0F172A',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    barClass: 'bg-indigo-600 dark:bg-indigo-400',
  },
  Community: {
    id: 'Community',
    label: 'Community',
    tagline: 'Connections, clubs, and shared encouragement',
    fieldDark: '#114E4A',
    fieldMid: '#0F766E',
    fieldLight: '#0D9488',
    accent: '#99F6E4',
    inkLight: '#F8FAFC',
    inkKeyline: '#0C2D2B',
    textClass: 'text-teal-700 dark:text-teal-400',
    barClass: 'bg-teal-600 dark:bg-teal-400',
  },
  Consistency: {
    id: 'Consistency',
    label: 'Consistency',
    tagline: 'Steady participation and sustained study habits',
    fieldDark: '#713F12',
    fieldMid: '#9A5B13',
    fieldLight: '#B45309',
    accent: '#FDE68A',
    inkLight: '#FFFBEB',
    inkKeyline: '#2E1A07',
    textClass: 'text-amber-800 dark:text-amber-400',
    barClass: 'bg-amber-600 dark:bg-amber-400',
  },
  Special: {
    id: 'Special',
    label: 'Special',
    tagline: 'Founding honours and seasonal term editions',
    fieldDark: '#0F1B33',
    fieldMid: '#1E293B',
    fieldLight: '#293956',
    accent: '#E9C46A',
    inkLight: '#F8FAFC',
    inkKeyline: '#090F1D',
    textClass: 'text-slate-800 dark:text-amber-300',
    barClass: 'bg-slate-800 dark:bg-amber-400',
  },
};

export type RaritySpec = {
  id: BadgeRarity;
  label: string;
  silhouette: BadgeSilhouette;
  silhouetteLabel: string;
  frameFinishLabel: string;
  /** Top-left bevel highlight of metallic rim */
  rimLight: string;
  /** Primary rim body */
  rimMid: string;
  /** Bottom-right shadow bevel of metallic rim */
  rimDark: string;
  /** Deep groove separating rim from enamel field */
  groove: string;
  /** Ornamental rivets, ticks, and crest accents */
  ornament: string;
  /** Subtle ambient shadow colour for elevated display */
  shadowColor: string;
  /** Number of geometric rank pips shown on specimen metadata */
  pips: 1 | 2 | 3 | 4 | 5;
  /** Typographic label colour */
  textClass: string;
};

/**
 * Each rarity defines a distinct physical silhouette, bevel construction,
 * guilloché backdrop ornament, and metallic finish — never colour alone.
 */
export const RARITY_SPECS: Record<BadgeRarity, RaritySpec> = {
  common: {
    id: 'common',
    label: 'Common',
    silhouette: 'disc',
    silhouetteLabel: 'Single-bevel seal',
    frameFinishLabel: 'Brushed pewter',
    rimLight: '#E2E8F0',
    rimMid: '#94A3B8',
    rimDark: '#475569',
    groove: '#1E293B',
    ornament: '#CBD5E1',
    shadowColor: 'rgba(15, 23, 42, 0.14)',
    pips: 1,
    textClass: 'text-slate-600 dark:text-slate-400',
  },
  uncommon: {
    id: 'uncommon',
    label: 'Uncommon',
    silhouette: 'octagon',
    silhouetteLabel: 'Chamfered octagon',
    frameFinishLabel: 'Satin silver · twin rivets',
    rimLight: '#F1F5F9',
    rimMid: '#B8C4D4',
    rimDark: '#526075',
    groove: '#1E293B',
    ornament: '#E2E8F0',
    shadowColor: 'rgba(30, 41, 59, 0.18)',
    pips: 2,
    textClass: 'text-teal-700 dark:text-teal-300',
  },
  rare: {
    id: 'rare',
    label: 'Rare',
    silhouette: 'hexagon',
    silhouetteLabel: 'Hexagonal crest',
    frameFinishLabel: 'Cobalt steel · 12-tick dial',
    rimLight: '#DBEAFE',
    rimMid: '#60A5FA',
    rimDark: '#1E40AF',
    groove: '#0F172A',
    ornament: '#BFDBFE',
    shadowColor: 'rgba(29, 78, 216, 0.22)',
    pips: 3,
    textClass: 'text-cobalt-700 dark:text-cobalt-300',
  },
  epic: {
    id: 'epic',
    label: 'Epic',
    silhouette: 'shield',
    silhouetteLabel: 'Architectural kite shield',
    frameFinishLabel: 'Burnished platinum · twin flanges',
    rimLight: '#E0E7FF',
    rimMid: '#818CF8',
    rimDark: '#312E81',
    groove: '#0F172A',
    ornament: '#C7D2FE',
    shadowColor: 'rgba(55, 48, 163, 0.24)',
    pips: 4,
    textClass: 'text-indigo-700 dark:text-indigo-300',
  },
  legendary: {
    id: 'legendary',
    label: 'Legendary',
    silhouette: 'medallion',
    silhouetteLabel: '12-facet fluted medallion',
    frameFinishLabel: 'Antique brass · laurel keystone',
    rimLight: '#FEF3C7',
    rimMid: '#D99B26',
    rimDark: '#78480A',
    groove: '#1C1306',
    ornament: '#FDE68A',
    shadowColor: 'rgba(180, 118, 14, 0.28)',
    pips: 5,
    textClass: 'text-amber-800 dark:text-amber-300',
  },
};

export type ProfileActivityStats = {
  postCount: number;
  questionCount: number;
  resourcePostCount?: number;
  answerCount: number;
  acceptedAnswerCount: number;
  reactionsReceived: number;
  followerCount: number;
  followingCount: number;
  joinedCommunitiesCount: number;
  hasBio: boolean;
  hasCustomMedia: boolean;
  /** Distinct YYYY-MM-DD dates with a published post or reply */
  activeDaysCount?: number;
  /** Year the student created their profile (from Firestore createdAt) */
  joinedYear?: number | null;
  /** True when the student has at least one post or reply dated in Winter Term (Dec–Feb) */
  hasWinterTermActivity?: boolean;
};

export type BadgeCheckResult = {
  unlocked: boolean;
  current: number;
  target: number;
  progressLabel: string;
};

export type AchievementDefinition = {
  id: BadgeArtworkId;
  title: string;
  description: string;
  criteria: string;
  category: BadgeCategory;
  rarity: BadgeRarity;
  edition?: string;
  icon: AchievementIconId;
  tier: 'free' | 'coins' | 'subscription';
  check: (stats: ProfileActivityStats) => BadgeCheckResult;
};

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  // ── 1. STARTER ───────────────────────────────────────────────────────────
  {
    id: 'new-scholar',
    title: 'Vynlo Scholar',
    description: 'Verified your email and completed your student profile setup.',
    criteria: 'Verify your student email and finish onboarding.',
    category: 'Starter',
    rarity: 'common',
    icon: 'award',
    tier: 'free',
    check: () => ({
      unlocked: true,
      current: 1,
      target: 1,
      progressLabel: 'Completed',
    }),
  },
  {
    id: 'personal-touch',
    title: 'Personal Touch',
    description: 'Added a short bio and personalised your avatar or banner image.',
    criteria: 'Write a profile bio and add a custom avatar or banner URL.',
    category: 'Starter',
    rarity: 'common',
    icon: 'palette',
    tier: 'free',
    check: (s) => {
      const done = (s.hasBio ? 1 : 0) + (s.hasCustomMedia ? 1 : 0);
      return {
        unlocked: done === 2,
        current: done,
        target: 2,
        progressLabel: `${done}/2 steps`,
      };
    },
  },
  {
    id: 'first-post',
    title: 'First Post',
    description: 'Published your very first post to the Vynlo student feed.',
    criteria: 'Publish 1 discussion, question, poll, or resource post.',
    category: 'Starter',
    rarity: 'common',
    icon: 'message',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.postCount, 1);
      return {
        unlocked: s.postCount >= 1,
        current,
        target: 1,
        progressLabel: `${current}/1 post`,
      };
    },
  },

  // ── 2. LEARNING ──────────────────────────────────────────────────────────
  {
    id: 'curious-mind',
    title: 'Curious Mind',
    description: 'Sparked inquiry by asking a study or subject question.',
    criteria: 'Post 1 question on the student feed.',
    category: 'Learning',
    rarity: 'uncommon',
    icon: 'help',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.questionCount, 1);
      return {
        unlocked: s.questionCount >= 1,
        current,
        target: 1,
        progressLabel: `${current}/1 question`,
      };
    },
  },
  {
    id: 'helpful-peer',
    title: 'Helpful Peer',
    description: 'Stepped in to answer a classmate or contribute to a thread.',
    criteria: 'Post 1 reply or answer on a peer discussion.',
    category: 'Learning',
    rarity: 'uncommon',
    icon: 'reply',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.answerCount, 1);
      return {
        unlocked: s.answerCount >= 1,
        current,
        target: 1,
        progressLabel: `${current}/1 reply`,
      };
    },
  },
  {
    id: 'problem-solver',
    title: 'Problem Solver',
    description: 'Delivered a clear explanation chosen as an accepted answer.',
    criteria: 'Have 1 of your answers marked as accepted by the question author.',
    category: 'Learning',
    rarity: 'rare',
    icon: 'check',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.acceptedAnswerCount, 1);
      return {
        unlocked: s.acceptedAnswerCount >= 1,
        current,
        target: 1,
        progressLabel: `${current}/1 accepted`,
      };
    },
  },
  {
    id: 'resource-curator',
    title: 'Resource Curator',
    description: 'Shared curated study links and reference materials with peers.',
    criteria: 'Publish 2 resource posts with verified HTTPS links.',
    category: 'Learning',
    rarity: 'rare',
    icon: 'book',
    tier: 'free',
    check: (s) => {
      const count = s.resourcePostCount ?? 0;
      const current = Math.min(count, 2);
      return {
        unlocked: count >= 2,
        current,
        target: 2,
        progressLabel: `${current}/2 resources`,
      };
    },
  },

  // ── 3. COMMUNITY ─────────────────────────────────────────────────────────
  {
    id: 'connector',
    title: 'Connector',
    description: 'Started building your study circle by following another student.',
    criteria: 'Follow at least 1 other student profile.',
    category: 'Community',
    rarity: 'common',
    icon: 'users',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.followingCount, 1);
      return {
        unlocked: s.followingCount >= 1,
        current,
        target: 1,
        progressLabel: `${current}/1 following`,
      };
    },
  },
  {
    id: 'club-regular',
    title: 'Club Regular',
    description: 'Joined multiple subject spaces to learn alongside peers.',
    criteria: 'Join at least 2 student communities.',
    category: 'Community',
    rarity: 'uncommon',
    icon: 'compass',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.joinedCommunitiesCount, 2);
      return {
        unlocked: s.joinedCommunitiesCount >= 2,
        current,
        target: 2,
        progressLabel: `${current}/2 joined`,
      };
    },
  },
  {
    id: 'rising-voice',
    title: 'Rising Voice',
    description: 'Recognised by fellow students who chose to follow your updates.',
    criteria: 'Reach 3 or more student followers.',
    category: 'Community',
    rarity: 'rare',
    icon: 'sparkles',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.followerCount, 3);
      return {
        unlocked: s.followerCount >= 3,
        current,
        target: 3,
        progressLabel: `${current}/3 followers`,
      };
    },
  },
  {
    id: 'appreciated',
    title: 'Appreciated',
    description: 'Your posts consistently earned gratitude from the community.',
    criteria: 'Receive 5 or more helpful reactions across your posts.',
    category: 'Community',
    rarity: 'epic',
    icon: 'heart',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.reactionsReceived, 5);
      return {
        unlocked: s.reactionsReceived >= 5,
        current,
        target: 5,
        progressLabel: `${current}/5 reactions`,
      };
    },
  },

  // ── 4. CONSISTENCY ───────────────────────────────────────────────────────
  {
    id: 'active-voice',
    title: 'Active Voice',
    description: 'Kept conversations moving by publishing five posts on Vynlo.',
    criteria: 'Publish 5 or more posts on the student feed.',
    category: 'Consistency',
    rarity: 'uncommon',
    icon: 'flame',
    tier: 'free',
    check: (s) => {
      const current = Math.min(s.postCount, 5);
      return {
        unlocked: s.postCount >= 5,
        current,
        target: 5,
        progressLabel: `${current}/5 posts`,
      };
    },
  },
  {
    id: 'steady-cadence',
    title: 'Steady Cadence',
    description: 'Returned across multiple days to share work and help peers.',
    criteria: 'Publish a post or reply on 3 separate calendar days.',
    category: 'Consistency',
    rarity: 'rare',
    icon: 'metronome',
    tier: 'free',
    check: (s) => {
      const days = s.activeDaysCount ?? 0;
      const current = Math.min(days, 3);
      return {
        unlocked: days >= 3,
        current,
        target: 3,
        progressLabel: `${current}/3 days`,
      };
    },
  },
  {
    id: 'dedicated-scholar',
    title: 'Dedicated Scholar',
    description: 'Demonstrated lasting commitment through sustained contributions.',
    criteria: 'Reach 15 combined posts and replies across Vynlo.',
    category: 'Consistency',
    rarity: 'epic',
    icon: 'hourglass',
    tier: 'free',
    check: (s) => {
      const total = s.postCount + s.answerCount;
      const current = Math.min(total, 15);
      return {
        unlocked: total >= 15,
        current,
        target: 15,
        progressLabel: `${current}/15 contributions`,
      };
    },
  },

  // ── 5. SPECIAL & SEASONAL ────────────────────────────────────────────────
  {
    id: 'winter-term',
    title: "Winter Term '26",
    description: 'Contributed actively during the 2026 Winter academic season.',
    criteria: 'Publish at least 1 post or reply during Winter Term (Dec–Feb).',
    category: 'Special',
    rarity: 'epic',
    edition: 'Seasonal · Winter 2026',
    icon: 'snowflake',
    tier: 'free',
    check: (s) => {
      const done = s.hasWinterTermActivity ? 1 : 0;
      return {
        unlocked: done === 1,
        current: done,
        target: 1,
        progressLabel: done === 1 ? 'Earned' : '0/1 term post',
      };
    },
  },
  {
    id: 'founding-member',
    title: 'Founding Class',
    description: 'Early pioneer who joined Vynlo in 2026 and helped shape its start.',
    criteria: 'Create an account in 2026 and share at least 1 post or reply.',
    category: 'Special',
    rarity: 'legendary',
    edition: 'Founding · 2026',
    icon: 'astrolabe',
    tier: 'free',
    check: (s) => {
      const joinedIn2026 = s.joinedYear === 2026;
      const contributed = s.postCount + s.answerCount >= 1;
      const steps = (joinedIn2026 ? 1 : 0) + (contributed ? 1 : 0);
      return {
        unlocked: joinedIn2026 && contributed,
        current: steps,
        target: 2,
        progressLabel: joinedIn2026
          ? contributed
            ? 'Founding scholar'
            : '1/2 steps (share 1 post)'
          : '2026 cohort only',
      };
    },
  },
];

export const ALLOWED_ACHIEVEMENT_IDS: string[] = ACHIEVEMENT_CATALOG.map((a) => a.id);

export type EvaluatedAchievement = AchievementDefinition & {
  unlocked: boolean;
  state: BadgeState;
  current: number;
  target: number;
  /** 0 to 1 normalized ratio */
  progress: number;
  progressLabel: string;
};

export function evaluateAchievements(stats: ProfileActivityStats): EvaluatedAchievement[] {
  return ACHIEVEMENT_CATALOG.map((def) => {
    const res = def.check(stats);
    const safeTarget = Math.max(1, res.target);
    const progress = res.unlocked ? 1 : Math.min(0.99, Math.max(0, res.current / safeTarget));
    const state: BadgeState = res.unlocked
      ? 'unlocked'
      : res.current > 0
        ? 'in_progress'
        : 'locked';
    return {
      ...def,
      unlocked: res.unlocked,
      state,
      current: res.current,
      target: safeTarget,
      progress,
      progressLabel: res.progressLabel,
    };
  });
}

export function getAchievementById(id: string): AchievementDefinition | undefined {
  return ACHIEVEMENT_CATALOG.find((a) => a.id === id);
}

/** Map legacy AchievementIconId to its corresponding BadgeArtworkId. */
export function resolveArtworkIdFromLegacyIcon(icon: AchievementIconId): BadgeArtworkId {
  const match = ACHIEVEMENT_CATALOG.find((a) => a.icon === icon);
  return match?.id ?? 'new-scholar';
}
