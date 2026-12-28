// One client for the whole app. Sign-in is the server's own cookie (P7): the phone's network layer
// keeps it and sends it on every call, so no token is ever held in JS.
import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** The dev server sits beside Metro: the same host, the API's port. A built app names its server. */
function hostOf(): string {
  const fixed = process.env['EXPO_PUBLIC_API_URL'];
  if (fixed) return fixed.replace(/\/+$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.protocol}//${window.location.hostname}:8002`;
  const metro = Constants.expoConfig?.hostUri ?? (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig?.debuggerHost ?? '';
  const host = metro.split(':')[0];
  return host ? `http://${host}:8002` : 'https://api.kaaga.in';
}

export const API_BASE = hostOf();
/** A test build: the laptop's view, Expo Go, or the QA app on the laptop's servers. Never the released app. */
export const TEST_BUILD = __DEV__ || !API_BASE.includes('api.kaaga.in');
/** The web app (docs open from it inside the app's web view). */
export const WEB_BASE = process.env['EXPO_PUBLIC_WEB_URL']?.replace(/\/+$/, '') ?? (API_BASE.includes('api.kaaga.in') ? 'https://kaaga.in' : API_BASE.replace(/:8002$/, ':3005'));

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
  /** No answer at all (no connection, the server down). */
  get offline(): boolean {
    return this.status === 0;
  }
}

type SignedOut = () => void;
let onSignedOut: SignedOut | null = null;
/** The session screen listens here: any 401 means the sign-in screen, never a web page. */
export function setSignedOutHandler(fn: SignedOut | null): void {
  onSignedOut = fn;
}

export interface CallOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  signal?: AbortSignal;
  /** A sign-in call: a 401 here is a wrong password, not a lost session. */
  quiet401?: boolean;
  /** A change that must happen once even when the tap is sent twice (the server's Idempotency-Key). */
  idem?: boolean;
}

const TIMEOUT_MS = 20_000;

export async function call<T>(path: string, opts: CallOptions = {}): Promise<T> {
  const query = opts.query
    ? Object.entries(opts.query)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  const url = `${API_BASE}${path}${query ? `?${query}` : ''}`;
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), TIMEOUT_MS);
  opts.signal?.addEventListener('abort', () => timer.abort());
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(opts.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        // Not from the browser view: the server's CORS list names two headers only, and this is not one.
        ...(opts.idem && Platform.OS !== 'web' ? { 'Idempotency-Key': idemKey() } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: timer.signal,
    });
  } catch {
    throw new ApiError('No connection to Kaaga.', 0);
  } finally {
    clearTimeout(timeout);
  }
  const json = (await res.json().catch(() => null)) as { success?: boolean; data?: T; message?: string; code?: string } | null;
  if (!res.ok) {
    if (res.status === 401 && !opts.quiet401) onSignedOut?.();
    throw new ApiError(json?.message || `The server answered ${res.status}.`, res.status, json?.code);
  }
  return (json && 'data' in json ? json.data : json) as T;
}

/** A fresh key so a tap sent twice (a retry on a bad connection) changes things once. */
export const idemKey = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
