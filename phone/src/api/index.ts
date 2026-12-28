// Every call the phone makes, by screen. Routes and fields as the server has them today.
import { call } from './client';
import type { AiAccess, AiUsage, BuddySettings, BuddyToday, ChatThread, ChatThreadFull, DocHit, DocListItem, DocPreviews, FollowThread, FollowThreadDetail, Reminder, SessionKind, ThreadPatch, TodayData, User, YouData } from './types';

export * from './client';
export * from './types';

const id = encodeURIComponent;

export const api = {
  // Sign-in (the server sets the cookie; nothing is kept in JS).
  login: (email: string, password: string) => call<User>('/api/login', { method: 'POST', body: { email, password }, quiet401: true }),
  me: async () => (await call<{ user: User }>('/api/get-me')).user,
  logout: () => call<unknown>('/api/logout', { method: 'POST' }),
  preSignup: (body: { name: string; email: string; password: string }) => call<unknown>('/api/pre-signup', { method: 'POST', body, quiet401: true }),
  verifySignup: (email: string, otp: string) => call<User>('/api/verify-signup', { method: 'POST', body: { email, otp }, quiet401: true }),
  setTimezone: (timezone: string) => call<unknown>('/api/learning/settings', { method: 'PATCH', body: { timezone } }),
  forgotPassword: (email: string) => call<unknown>('/api/forgot-password', { method: 'POST', body: { email }, quiet401: true }),
  resetPassword: (email: string, otp: string, newPassword: string) => call<unknown>('/api/reset-password', { method: 'POST', body: { email, otp, newPassword }, quiet401: true }),

  // Today.
  today: async (): Promise<TodayData> => {
    const first = await call<TodayData>('/api/today');
    if (!first.needsEnsure) return first;
    // A new day: the server plans it once, then the day is read again.
    await call<unknown>('/api/learning/ensure-today', { method: 'POST' }).catch(() => undefined);
    return call<TodayData>('/api/today');
  },
  completeRevision: (rid: string) => call<unknown>(`/api/revisions/${id(rid)}/complete`, { method: 'POST', body: {} }),
  uncompleteRevision: (rid: string) => call<unknown>(`/api/revisions/${id(rid)}/uncomplete`, { method: 'POST', body: {} }),
  /** A review moved to another day ("YYYY-MM-DD"). */
  rescheduleRevision: (rid: string, day: string) => call<unknown>(`/api/revisions/${id(rid)}/reschedule`, { method: 'POST', body: { day } }),
  setFocusDone: (fid: string, done: boolean) => call<unknown>(`/api/focus/${id(fid)}`, { method: 'PATCH', body: { done } }),
  removeFocus: (fid: string) => call<unknown>(`/api/focus/${id(fid)}`, { method: 'DELETE' }),
  setTaskDone: (tid: string, done: boolean) => call<unknown>(`/api/todos/${id(tid)}`, { method: 'PATCH', body: { status: done ? 'complete' : 'pending' } }),
  deleteTask: (tid: string) => call<unknown>(`/api/todos/${id(tid)}`, { method: 'DELETE' }),
  /** A task's day moved (an ISO instant). */
  moveTask: (tid: string, dueDate: string) => call<unknown>(`/api/todos/${id(tid)}`, { method: 'PATCH', body: { dueDate } }),

  // Reminders. A change is the old one cancelled and a new one set (the server has no edit).
  remindersToday: async () => (await call<{ items: Reminder[] }>('/api/reminders/today')).items ?? [],
  setReminder: (body: { title: string; at: string; ring?: boolean; repeat?: string }) => call<{ _id: string }>('/api/reminders', { method: 'POST', body, idem: true }),
  cancelReminder: (rid: string) => call<unknown>(`/api/reminders/${id(rid)}/cancel`, { method: 'POST', body: {} }),

  // Kaaga on Home.
  buddyToday: () => call<BuddyToday>('/api/buddy/today'),
  answerAsk: (aid: string, body: { choice?: number; text?: string }) => call<{ state: string }>(`/api/buddy/asks/${id(aid)}/answer`, { method: 'POST', body }),
  feedback: (body: { buddyDayId: string; target: string; verdict: 'more' | 'less'; reason?: string }) => call<{ saved: true; offScreens?: string }>('/api/buddy/feedback', { method: 'POST', body }),

  // The conversation (its stream is in chat/stream.ts).
  threads: () => call<ChatThread[]>('/api/assistant/threads'),
  thread: (tid: string) => call<ChatThreadFull>(`/api/assistant/threads/${id(tid)}`),
  deleteThread: (tid: string) => call<unknown>(`/api/assistant/threads/${id(tid)}`, { method: 'DELETE' }),
  stopTurn: (tid: string) => call<{ stopped: boolean }>(`/api/assistant/threads/${id(tid)}/stop`, { method: 'POST' }),
  undoEdit: (editId: string) => call<unknown>(`/api/agent/edits/${id(editId)}/undo`, { method: 'POST' }),
  acceptSuggestion: (sid: string) => call<unknown>(`/api/suggestions/${id(sid)}/accept`, { method: 'POST' }),
  dismissSuggestion: (sid: string) => call<unknown>(`/api/suggestions/${id(sid)}/dismiss`, { method: 'POST' }),
  aiAccess: () => call<AiAccess>('/api/ai/access'),
  aiUsage: () => call<AiUsage>('/api/ai/usage'),
  logSession: (body: { title: string; minutes: number; kind: SessionKind; problem?: string }) => call<unknown>('/api/sessions', { method: 'POST', body }),

  // This phone: a narrow code of its own (it reads the day and answers questions, nothing else), and the pictures' designs.
  makePhoneCode: () => call<{ token: string }>('/api/tokens', { method: 'POST', body: { name: 'Phone app', scopes: ['ambient'] } }),
  pictureStyles: () => call<Array<{ id: string; name: string; colors: Array<{ id: string; name: string; swatch: string }> }>>('/api/ambient/styles'),

  // Library.
  docs: () => call<DocListItem[]>('/api/docs'),
  searchDocs: (q: string, signal?: AbortSignal) => call<DocHit[]>('/api/docs/search', { query: { q }, signal }),
  docPreviews: () => call<DocPreviews>('/api/docs/previews'),
  createDoc: (title: string) => call<{ _id: string }>('/api/docs', { method: 'POST', body: { title } }),

  // You.
  you: () => call<YouData>('/api/buddy/you'),
  followThreads: () => call<FollowThread[]>('/api/buddy/threads', { query: { limit: 50 } }),
  followThread: (tid: string) => call<FollowThreadDetail>(`/api/buddy/threads/${id(tid)}`),
  updateFollowThread: (tid: string, patch: ThreadPatch) => call<FollowThreadDetail>(`/api/buddy/threads/${id(tid)}`, { method: 'PATCH', body: patch }),
  forgetMemory: (mid: string) => call<unknown>(`/api/buddy/memories/${id(mid)}`, { method: 'DELETE' }),
  updateBuddySettings: (patch: Partial<Pick<BuddySettings, 'name' | 'tone' | 'asksOn' | 'paused'>>) => call<BuddySettings>('/api/buddy/settings', { method: 'PATCH', body: patch }),
  sendFeedback: (text: string, page: string) => call<unknown>('/api/feedback', { method: 'POST', body: { text, page } }),
};
