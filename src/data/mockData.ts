export type ModalContext = {
  title: string;
  category: string;
  description: string;
  primaryNote?: string;
};

export type CommunityItem = {
  id: string;
  name: string;
  description: string;
  memberCount: string;
  weeklyPosts: string;
  iconKey: 'math' | 'science' | 'tech' | 'gaming' | 'creativity' | 'life';
  iconBg: string;
  iconColor: string;
};

export type FeedPostCategory = 'discussion' | 'question' | 'activity';

export type HeroFeedPost = {
  id: string;
  category: FeedPostCategory;
  communityId: string;
  communityName: string;
  author: string;
  handle: string;
  initials: string;
  avatarBg: string;
  avatarText: string;
  timestamp: string;
  title: string;
  excerpt: string;
  helpfulCount: number;
  replyCount: number;
  isSolved?: boolean;
  topAnswer?: {
    author: string;
    initials: string;
    text: string;
  };
};

export type StudyGroupItem = {
  id: string;
  name: string;
  subject: string;
  members: number;
  capacity: number;
  initialSecondsLeft: number;
  totalDurationSeconds: number;
  host: string;
  summary: string;
  memberInitials: string[];
};

export type SampleEventItem = {
  id: string;
  title: string;
  category: string;
  dateLabel: string;
  timeLabel: string;
  participants: string;
  summary: string;
};

export const COMMUNITIES: CommunityItem[] = [
  {
    id: 'mathematics',
    name: 'Mathematics',
    description: 'Walk through algebra, calculus, proofs, and olympiad problems step by step with peers.',
    memberCount: '18,420',
    weeklyPosts: '640 posts / wk',
    iconKey: 'math',
    iconBg: 'bg-cobalt-50',
    iconColor: 'text-cobalt-700',
  },
  {
    id: 'science',
    name: 'Science',
    description: 'Compare lab notes, unpack physics concepts, and debate biology and chemistry questions.',
    memberCount: '14,890',
    weeklyPosts: '490 posts / wk',
    iconKey: 'science',
    iconBg: 'bg-sky-50',
    iconColor: 'text-sky-700',
  },
  {
    id: 'technology',
    name: 'Technology',
    description: 'Share weekend coding projects, debug assignments, and talk hardware or software tools.',
    memberCount: '22,150',
    weeklyPosts: '810 posts / wk',
    iconKey: 'tech',
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-700',
  },
  {
    id: 'gaming',
    name: 'Gaming',
    description: 'Find chill teammates after homework, review indie releases, and organize casual tournaments.',
    memberCount: '16,740',
    weeklyPosts: '920 posts / wk',
    iconKey: 'gaming',
    iconBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
  },
  {
    id: 'creativity',
    name: 'Creativity',
    description: 'Post sketches, short stories, photography, music loops, and swap constructive feedback.',
    memberCount: '11,310',
    weeklyPosts: '430 posts / wk',
    iconKey: 'creativity',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-700',
  },
  {
    id: 'student-life',
    name: 'Student Life',
    description: 'Honest advice on exams, sleep habits, friendships, time management, and everyday wins.',
    memberCount: '25,680',
    weeklyPosts: '1,140 posts / wk',
    iconKey: 'life',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-700',
  },
];

export const HERO_FEED_POSTS: HeroFeedPost[] = [
  {
    id: 'post-1',
    category: 'question',
    communityId: 'mathematics',
    communityName: 'Mathematics',
    author: 'Maya Lin',
    handle: '@mayalin',
    initials: 'ML',
    avatarBg: 'bg-cobalt-100',
    avatarText: 'text-cobalt-800',
    timestamp: '12m ago',
    title: 'When do you complete the square instead of using the quadratic formula?',
    excerpt: 'I get the same roots either way, so I am never sure which method saves time on timed algebra quizzes.',
    helpfulCount: 34,
    replyCount: 7,
    isSolved: true,
    topAnswer: {
      author: 'Tariq Hassan',
      initials: 'TH',
      text: 'Complete the square when a = 1 and b is even — it is usually two lines and also gives you the vertex form directly.',
    },
  },
  {
    id: 'post-2',
    category: 'discussion',
    communityId: 'student-life',
    communityName: 'Student Life',
    author: 'Daniel Okafor',
    handle: '@dokafor',
    initials: 'DO',
    avatarBg: 'bg-emerald-100',
    avatarText: 'text-emerald-800',
    timestamp: '28m ago',
    title: 'Switched from 3-hour solo cramming to 45-minute group sprints',
    excerpt: 'Honest check-in after two weeks: having four people quietly working on the same timer cut my phone checks in half.',
    helpfulCount: 52,
    replyCount: 14,
  },
  {
    id: 'post-3',
    category: 'activity',
    communityId: 'technology',
    communityName: 'Technology',
    author: 'Sofia Patel',
    handle: '@sofiap',
    initials: 'SP',
    avatarBg: 'bg-indigo-100',
    avatarText: 'text-indigo-800',
    timestamp: '44m ago',
    title: 'Shared a clean Python flashcards script for revising biology terms',
    excerpt: 'Added spaced-repetition weighting in under 80 lines so anyone in Computer Studies can fork and tweak it.',
    helpfulCount: 41,
    replyCount: 9,
  },
  {
    id: 'post-4',
    category: 'question',
    communityId: 'science',
    communityName: 'Science',
    author: 'Liam Brooks',
    handle: '@lbrooks',
    initials: 'LB',
    avatarBg: 'bg-sky-100',
    avatarText: 'text-sky-800',
    timestamp: '1h ago',
    title: 'Quick sanity check on Newton’s third law with a book resting on a desk',
    excerpt: 'Why aren’t gravity and the normal force considered an action-reaction pair?',
    helpfulCount: 19,
    replyCount: 5,
    isSolved: true,
    topAnswer: {
      author: 'Nadia Chen',
      initials: 'NC',
      text: 'Both act on the same object (the book). Action-reaction pairs always act on two different objects.',
    },
  },
];

export const HERO_ACTIVITY_ITEMS = [
  {
    id: 'act-1',
    text: 'Nadia answered a question in Science',
    time: '3m ago',
  },
  {
    id: 'act-2',
    text: '14 students joined Friday Sketch Critique',
    time: '11m ago',
  },
  {
    id: 'act-3',
    text: 'New pinned guide in Mathematics',
    time: '26m ago',
  },
];

export const STUDY_GROUPS: StudyGroupItem[] = [
  {
    id: 'sg-algebra',
    name: 'Grade 9 Mathematics – Algebra',
    subject: 'Mathematics',
    members: 7,
    capacity: 12,
    initialSecondsLeft: 5025, // 1h 23m 45s
    totalDurationSeconds: 7200, // 2h
    host: 'Maya L.',
    summary: 'Factoring quadratics, linear systems, and checking Chapter 4 practice sets together.',
    memberInitials: ['ML', 'TH', 'JR', 'AK'],
  },
  {
    id: 'sg-physics',
    name: 'Physics Revision',
    subject: 'Science',
    members: 11,
    capacity: 15,
    initialSecondsLeft: 2810, // 46m 50s
    totalDurationSeconds: 5400, // 1.5h
    host: 'Liam B.',
    summary: 'Kinematics graphs, free-body diagrams, and quick-fire past paper questions.',
    memberInitials: ['LB', 'NC', 'ES', 'KM'],
  },
  {
    id: 'sg-cs',
    name: 'Computer Studies Help',
    subject: 'Technology',
    members: 5,
    capacity: 10,
    initialSecondsLeft: 8940, // 2h 29m 00s
    totalDurationSeconds: 10800, // 3h
    host: 'Sofia P.',
    summary: 'Loops, recursion debugging, logic gates, and pseudocode peer reviews.',
    memberInitials: ['SP', 'DO', 'CR'],
  },
];

export const SAMPLE_EVENTS: SampleEventItem[] = [
  {
    id: 'evt-knowledge',
    title: 'Weekly Knowledge Challenge',
    category: 'Multi-subject quiz',
    dateLabel: 'Fridays · Sample date: Dec 11',
    timeLabel: '6:00 PM – 6:45 PM',
    participants: '340 participating',
    summary: 'A fast, friendly 20-question round spanning science, history, logic, and pop culture with community discussions afterward.',
  },
  {
    id: 'evt-math-battle',
    title: 'Mathematics Battle',
    category: 'Mathematics',
    dateLabel: 'Saturdays · Sample date: Dec 12',
    timeLabel: '3:00 PM – 4:15 PM',
    participants: '195 participating',
    summary: 'Team up in small squads to crack layered algebra and geometry puzzles, then compare the cleanest solutions.',
  },
  {
    id: 'evt-marathon',
    title: 'Community Study Marathon',
    category: 'Focus session',
    dateLabel: 'Sundays · Sample date: Dec 13',
    timeLabel: '2:00 PM – 5:00 PM',
    participants: '520 participating',
    summary: 'Three structured 50/10 Pomodoro blocks hosted across subject rooms so everyone starts Monday caught up.',
  },
];

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  return `${pad(minutes)}m ${pad(seconds)}s`;
}
