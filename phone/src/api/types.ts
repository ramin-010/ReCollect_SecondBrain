// Only the fields the phone reads, as the server sends them. (The backend tests that would pin each of
// them, PHONE_APP_RN_PLAN P9, are not written yet: until then a renamed field shows only here.)

export interface User {
  _id: string;
  name: string;
  email: string;
}

export interface PlanItem {
  _id: string;
  title: string;
  cycleNumber: number;
  /** null: a schedule that repeats without an end. */
  cycles?: number | null;
  minutes?: number;
  docId?: string | null;
  daysLate?: number;
  subject?: { _id: string; name: string } | null;
}

export interface FocusItem {
  _id: string;
  text: string;
  done: boolean;
}

export interface Task {
  _id: string;
  title: string;
  description?: string | null;
  status: 'pending' | 'complete' | string;
  dueDate: string | null;
  completedAt: string | null;
}

export interface TodayData {
  today: string;
  timezone: string;
  needsEnsure?: boolean;
  plan?: { planned: PlanItem[]; doneToday: PlanItem[]; waitingCount?: number };
  revisions?: { dueToday: PlanItem[]; overdue: PlanItem[]; doneToday: PlanItem[] };
  focus?: { items: FocusItem[] };
  tasks?: Task[];
}

export interface BuddyLine {
  slot: string;
  key?: string;
  from?: string;
  until?: string;
  text: string;
  fallback?: boolean;
  dayId: string;
}

export interface BuddyAsk {
  _id: string;
  text: string;
  answers: Array<{ label: string }>;
  threadId: string | null;
  until: string;
}

export interface BuddyToday {
  enabled: boolean;
  paused: boolean;
  name: string | null;
  line: BuddyLine | null;
  asks?: BuddyAsk[];
}

export interface Reminder {
  _id: string;
  at: string;
  text: string;
  ring: boolean;
  repeat: string | null;
  past: boolean;
  by: 'you' | 'buddy';
  /** The task it reminds about (a reminder set by its words makes one). */
  taskId?: string | null;
}

export type ThreadStage = 'noticed' | 'active' | 'committed' | 'paused' | 'done' | 'dropped';

export interface FollowThread {
  _id: string;
  title: string;
  stage: ThreadStage;
  sensitive: boolean;
  firstDay: string;
  lookAgainOn: string | null;
  last: Array<{ day: string; kind: string; text: string }>;
  noAsk: boolean;
  onScreens: boolean;
  quietUntil: string | null;
}

export interface FollowThreadDetail extends FollowThread {
  history: Array<{ day: string; kind: string; text: string; via: string }>;
}

export interface ThreadPatch {
  askLess?: true;
  noAsk?: boolean;
  onScreens?: boolean;
  stage?: 'dropped' | 'paused' | 'active';
}

export interface Memory {
  _id: string;
  text: string;
  status: string;
  lasting: boolean;
  byUser: boolean;
  source: string;
  sensitivity: 'open' | 'private';
  firstSeenDay: string;
}

export interface BuddySettings {
  enabled: boolean;
  paused: boolean;
  name: string | null;
  tone: 'candid' | 'gentle' | 'bro';
  asksOn?: boolean;
}

export interface YouData {
  settings: BuddySettings;
  counts?: { active: number };
  memories: Memory[];
  sources?: Array<{ source: string; last: string | null; seen7: number; silent: boolean }>;
}

export type ToolLevel = 1 | 2 | 3;

export interface ChatTool {
  name: string;
  level: ToolLevel;
  result: string;
  ok: boolean;
  editId?: string | null;
  detail?: string | null;
  suggestionId?: string | null;
  undone?: boolean;
  action?: { status: 'pending' | 'accepted' | 'dismissed'; text: string } | null;
}

export interface ChatMessage {
  _id: string;
  role: 'user' | 'assistant';
  text: string;
  tools: ChatTool[];
  createdAt: string;
}

export interface ChatThread {
  _id: string;
  title: string;
  docId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatThreadFull extends ChatThread {
  messages: ChatMessage[];
}

export interface DocListItem {
  _id: string;
  title: string;
  updatedAt: string;
  trashedAt: string | null;
  parentId: string | null;
  folderId: string | null;
}

export interface DocHit {
  _id: string;
  title: string;
  updatedAt: string;
  snippet: string;
  marks: Array<[number, number]>;
  path: string[];
}

export type DocPreviews = Record<string, Array<{ t: string; text: string }>>;

export interface AiAccess {
  source: 'none' | 'own_key' | 'house';
  state: string;
}

export interface AiUsage {
  spentUsd: number;
  capUsd: number;
}

export type SessionKind = 'study' | 'practice' | 'build' | 'review';
