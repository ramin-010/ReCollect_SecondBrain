// The conversation with Kaaga: one store for the whole app, so the home screen's field and the
// conversation's own screen are the same chat. Words go out at once, the answer streams in,
// what Kaaga did shows as receipts, and Stop really stops (the server ends the turn).
import { useSyncExternalStore } from 'react';
import { api, type ChatMessage, type ChatThread, type ChatThreadFull, type ChatTool } from '../api';
import { keys, queryClient } from '../data/query';
import { parseSessionLog } from '../logic/sessionLog';
import { dayOfLocal, minutesWords } from '../logic/words';
import { toast } from '../parts/Toast';
import { ChatError, sendMessage, type StreamBody } from './stream';

export interface Shown {
  key: string;
  role: 'user' | 'assistant';
  text: string;
  tools: ChatTool[];
  at: string;
  /** What his words were about (a note, a question, a row), shown as a small line over them. */
  about?: string;
  /** The answer is still coming. */
  pending?: boolean;
  /** The turn ended early: stopped by him, or broke. */
  note?: string;
}

/**
 * What the next words answer. A note starts a new chat that opens with it (the server looks the words up itself);
 * a row is named in a line over his words; a question is answered through its own route by the home screen,
 * which is what closes it, so it never reaches this store.
 */
export type About =
  | { kind: 'ask'; id: string; text: string }
  | { kind: 'line'; dayId: string; key: string; text: string }
  | { kind: 'row'; label: string };

export interface ChatState {
  /** undefined: not read yet. null: a new chat with nothing in it. */
  threadId: string | null | undefined;
  title: string | null;
  items: Shown[] | null;
  busy: boolean;
  /** The first of the messages sent from the home screen's field in this visit (Home shows from here on). */
  homeFrom: string | null;
  /** Reading the chat failed and nothing is kept. */
  failed: boolean;
}

let state: ChatState = { threadId: undefined, title: null, items: null, busy: false, homeFrom: null, failed: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<ChatState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
let running: { abort: () => void } | null = null;

const ABOUT_LINE = /^\[About: ([^\]\n]{1,200})\]\n/;

/** A stored message as it is shown: its words, and what they were about when they named it. */
export function shownOf(m: ChatMessage): Shown {
  const about = m.role === 'user' ? ABOUT_LINE.exec(m.text) : null;
  return { key: m._id, role: m.role, text: about ? m.text.slice(about[0].length) : m.text, tools: m.tools ?? [], at: m.createdAt, ...(about ? { about: about[1] } : {}) };
}

const patchItem = (key: string, fn: (item: Shown) => Shown) => set({ items: (state.items ?? []).map((m) => (m.key === key ? fn(m) : m)) });

/** What a turn may have changed: the day, reminders, what Kaaga follows, the list of chats. */
function refreshAfterTurn(): void {
  for (const key of [keys.today, keys.reminders, keys.buddyToday, keys.follow, keys.threads, keys.you, keys.docs]) void queryClient.invalidateQueries({ queryKey: key });
}

export const chat = {
  get state(): ChatState {
    return state;
  },

  /** Reads the newest chat once (kept data first, so it shows with no connection too). */
  async ensureLoaded(): Promise<void> {
    if (state.threadId !== undefined) return;
    try {
      const threads = await queryClient.fetchQuery({ queryKey: keys.threads, queryFn: api.threads, staleTime: 30_000 });
      const latest = threads.find((t) => !t.docId);
      if (state.threadId !== undefined) return;
      if (!latest) {
        set({ threadId: null, title: null, items: [], failed: false });
        return;
      }
      await chat.open(latest);
    } catch {
      const kept = queryClient.getQueryData<ChatThread[]>(keys.threads)?.find((t) => !t.docId);
      const full = kept ? queryClient.getQueryData<ChatThreadFull>(keys.thread(kept._id)) : undefined;
      if (full) set({ threadId: full._id, title: full.title, items: full.messages.map(shownOf), failed: false });
      else set({ failed: true, items: state.items ?? [] });
    }
  },

  /** Opens one of the earlier chats. */
  async open(thread: { _id: string; title: string }): Promise<void> {
    if (state.busy) return;
    const kept = queryClient.getQueryData<ChatThreadFull>(keys.thread(thread._id));
    set({ threadId: thread._id, title: thread.title, items: kept ? kept.messages.map(shownOf) : null, homeFrom: null, failed: false });
    try {
      const full = await queryClient.fetchQuery({ queryKey: keys.thread(thread._id), queryFn: () => api.thread(thread._id), staleTime: 0 });
      if (state.threadId === thread._id && !state.busy) set({ items: full.messages.map(shownOf), title: full.title });
    } catch {
      if (state.threadId === thread._id && !kept) set({ items: [], failed: true });
    }
  },

  /** A new, empty chat. */
  fresh(): void {
    if (state.busy) return;
    set({ threadId: null, title: null, items: [], homeFrom: null, failed: false });
  },

  /**
   * Sends his words. Answers false when nothing was sent (so the field keeps them).
   * `from: 'home'` marks where Home starts showing the exchange.
   */
  async send(text: string, opts: { about?: About | null; from?: 'home' | 'chat' } = {}): Promise<boolean> {
    const clean = text.trim();
    if (!clean || state.busy) return false;

    // "log 40m graphs": time logged by hand, not a message.
    const log = opts.about ? null : parseSessionLog(clean);
    if (log) {
      try {
        await api.logSession(log);
        toast.say(`Logged ${minutesWords(log.minutes)} of ${log.kind}: ${log.title}`);
        return true;
      } catch {
        toast.fail('It wasn’t logged. Check the connection and try again.');
        return false;
      }
    }

    await chat.ensureLoaded();
    const about = opts.about ?? null;
    const now = new Date().toISOString();
    // A reply to Kaaga's note opens its own chat; so does the first word of a new day.
    const last = state.items?.[state.items.length - 1];
    const staleDay = last ? dayOfLocal(new Date(last.at)) !== dayOfLocal(new Date()) : false;
    const startNew = about?.kind === 'line' || staleDay || !state.threadId;
    const body: StreamBody = {
      text: about?.kind === 'row' ? `[About: ${about.label}]\n${clean}` : clean,
      ...(startNew ? {} : { threadId: state.threadId as string }),
      ...(about?.kind === 'line' ? { line: { dayId: about.dayId, key: about.key } } : {}),
    };
    const mineKey = `mine-${now}`;
    const replyKey = `reply-${now}`;
    const opening: Shown[] = about?.kind === 'line' ? [{ key: `open-${now}`, role: 'assistant', text: about.text, tools: [], at: now }] : [];
    const mine: Shown = { key: mineKey, role: 'user', text: clean, tools: [], at: now, ...(about?.kind === 'row' ? { about: about.label } : about?.kind === 'line' ? { about: 'the note above' } : {}) };
    const before = { threadId: state.threadId, title: state.title, items: state.items, homeFrom: state.homeFrom };
    set({
      busy: true,
      failed: false,
      ...(startNew ? { threadId: null, title: null } : {}),
      items: [...(startNew ? [] : (state.items ?? [])), ...opening, mine, { key: replyKey, role: 'assistant', text: '', tools: [], at: now, pending: true }],
      homeFrom: opts.from === 'home' ? mineKey : startNew ? null : state.homeFrom,
    });

    let round = 0;
    let words = '';
    const run = sendMessage(body, {
      onThread: (t) => set({ threadId: t._id, title: t.title }),
      onTool: (tool) => patchItem(replyKey, (r) => ({ ...r, tools: [...r.tools, tool] })),
      onDelta: (d) => {
        if (d.round !== round) {
          round = d.round;
          words = '';
        }
        words += d.text;
        patchItem(replyKey, (r) => ({ ...r, text: words }));
      },
      onDone: (done) =>
        patchItem(replyKey, () => ({
          ...shownOf(done.message),
          key: replyKey,
          ...(done.stopped === 'stopped' ? { note: 'Stopped.' } : done.stopped === 'cap' ? { note: 'Stopped: this month’s AI spend reached your cap.' } : done.stopped === 'rounds' ? { note: 'Stopped after many steps. Say “go on” to continue.' } : {}),
        })),
    });
    running = run;
    try {
      await run.done;
      return true;
    } catch (err) {
      const e = err instanceof ChatError ? err : new ChatError('It was not sent. Try again.', 0);
      if (e.kept) {
        // The server has his words; the answer broke off. What arrived stays, with a line that says so.
        patchItem(replyKey, (r) => ({ ...r, pending: false, note: e.code === 'ABORTED' ? 'Stopped.' : e.message }));
        return true;
      }
      // Nothing was sent: the chat goes back to how it was and the field keeps his words.
      set({ ...before });
      toast.fail(e.message);
      return false;
    } finally {
      running = null;
      set({ busy: false });
      refreshAfterTurn();
      if (state.threadId) void queryClient.invalidateQueries({ queryKey: keys.thread(state.threadId) });
    }
  },

  /** Stop: the server ends the turn (its stream then closes with what it had); if it cannot be reached, the connection is dropped. */
  async stop(): Promise<void> {
    if (!state.busy) return;
    const id = state.threadId;
    if (id) {
      const ok = await api.stopTurn(id).then(
        (r) => r.stopped,
        () => false,
      );
      if (ok) return;
    }
    running?.abort();
  },

  /** Undo one thing Kaaga did. */
  async undo(itemKey: string, tool: ChatTool): Promise<void> {
    if (!tool.editId) return;
    try {
      await api.undoEdit(tool.editId);
      patchItem(itemKey, (m) => ({ ...m, tools: m.tools.map((t) => (t.editId === tool.editId ? { ...t, undone: true } : t)) }));
      refreshAfterTurn();
    } catch {
      toast.fail('It could not be undone. Check the connection and try again.');
    }
  },

  /** "Do it" or "Dismiss" on something Kaaga may only do with his yes. */
  async decide(itemKey: string, tool: ChatTool, accept: boolean): Promise<void> {
    if (!tool.suggestionId) return;
    try {
      await (accept ? api.acceptSuggestion(tool.suggestionId) : api.dismissSuggestion(tool.suggestionId));
      patchItem(itemKey, (m) => ({ ...m, tools: m.tools.map((t) => (t.suggestionId === tool.suggestionId ? { ...t, action: { status: accept ? 'accepted' : 'dismissed', text: t.action?.text ?? '' } } : t)) }));
      if (accept) refreshAfterTurn();
    } catch {
      toast.fail('That didn’t go through. Check the connection and try again.');
    }
  },

  /** Signed out: nothing of the last person's chat stays in memory. */
  reset(): void {
    running?.abort();
    state = { threadId: undefined, title: null, items: null, busy: false, homeFrom: null, failed: false };
    listeners.forEach((l) => l());
  },
};

export function useChat(): ChatState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
    () => state,
  );
}
