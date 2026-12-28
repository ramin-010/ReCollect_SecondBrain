// A message to Kaaga, answered as a stream (server-sent events over a POST). Read through
// XMLHttpRequest on purpose: it gives the words as they arrive on Android, iPhone and in the
// browser alike, and it uses the phone's own cookie store, so the session rides along (P7).
import { API_BASE } from '../api/client';
import type { ChatMessage, ChatTool } from '../api/types';
import { takeFrames } from '../logic/frames';

export type TurnStop = 'done' | 'rounds' | 'cap' | 'error' | 'stopped';

export interface StreamBody {
  threadId?: string;
  text: string;
  /** A new chat that answers Kaaga's note for this part of the day. */
  line?: { dayId: string; key: string };
}

export interface StreamHandlers {
  onThread?: (thread: { _id: string; title: string }) => void;
  onTool?: (tool: ChatTool) => void;
  /** Words as they arrive; a new round (after its tools) starts the words again. */
  onDelta?: (delta: { text: string; round: number }) => void;
  onDone?: (done: { message: ChatMessage; stopped: TurnStop }) => void;
}

/** A send that failed, in words for the person. `kept`: the server has their message (the stream had begun). */
export class ChatError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly kept = false,
  ) {
    super(message);
  }
}

export function failureWords(status: number, body: { message?: string; code?: string } | null): string {
  if (body?.code === 'AI_PAUSED') return body.message || 'Kaaga’s AI is paused right now. Everything else works.';
  if (body?.code === 'AI_NOT_CONFIGURED' || status === 503) return 'Kaaga’s AI is not set up on the server.';
  if (body?.code === 'AI_CAP_REACHED' || status === 402) return 'This month’s AI spend has reached your cap. Raise it in the web app, under Settings › AI.';
  if (status === 401) return 'You were signed out. Sign in again, then send it again.';
  if (status === 404) return 'This chat is gone. Start a new one to say it.';
  if (status === 0) return 'No connection. Your words are still in the field.';
  return body?.message || `The server answered ${status}.`;
}

export function sendMessage(body: StreamBody, handlers: StreamHandlers): { done: Promise<void>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  let read = 0;
  let buffer = '';
  let finished = false;
  let failed: ChatError | null = null;
  let began = false;

  const pump = () => {
    if (xhr.status !== 200) return;
    const text = xhr.responseText ?? '';
    if (text.length <= read) return;
    buffer += text.slice(read);
    read = text.length;
    began = true;
    const { frames, rest } = takeFrames(buffer);
    buffer = rest;
    for (const f of frames) {
      let value: unknown;
      try {
        value = JSON.parse(f.data);
      } catch {
        continue;
      }
      if (f.event === 'thread') handlers.onThread?.(value as { _id: string; title: string });
      else if (f.event === 'tool') handlers.onTool?.(value as ChatTool);
      else if (f.event === 'delta') handlers.onDelta?.(value as { text: string; round: number });
      else if (f.event === 'done') {
        finished = true;
        handlers.onDone?.(value as { message: ChatMessage; stopped: TurnStop });
      } else if (f.event === 'error') {
        finished = true;
        failed = new ChatError(`It stopped part way: ${(value as { message?: string })?.message ?? 'something went wrong'}.`, 500, undefined, true);
      }
    }
  };

  const done = new Promise<void>((resolve, reject) => {
    xhr.open('POST', `${API_BASE}/api/assistant/messages`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'text/event-stream');
    // Having a progress handler is what makes the phone hand the words over as they arrive.
    xhr.onprogress = pump;
    xhr.onreadystatechange = () => {
      if (xhr.readyState === 3) pump();
    };
    xhr.onload = () => {
      if (xhr.status !== 200) {
        let json: { message?: string; code?: string } | null = null;
        try {
          json = JSON.parse(xhr.responseText) as { message?: string; code?: string };
        } catch {
          json = null;
        }
        reject(new ChatError(failureWords(xhr.status, json), xhr.status, json?.code));
        return;
      }
      pump();
      if (failed) reject(failed);
      else if (!finished) reject(new ChatError('The connection dropped before the answer came. It may still finish: open the chat again in a moment.', 0, undefined, true));
      else resolve();
    };
    xhr.onerror = () => reject(new ChatError(began ? 'The connection dropped before the answer came. It may still finish: open the chat again in a moment.' : failureWords(0, null), 0, undefined, began));
    xhr.onabort = () => reject(new ChatError('Stopped.', -1, 'ABORTED', began));
    xhr.send(JSON.stringify(body));
  });

  return { done, abort: () => xhr.abort() };
}
