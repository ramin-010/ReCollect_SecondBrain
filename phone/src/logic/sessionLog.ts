// "log 40m graphs": a session logged by hand in two seconds, instead of a message. And a link
// shared into the app (a problem, a video) that can be logged as time in one tap.
// Carried over from the web app (lib/learning/sessionLog.ts, shareLog.ts) word for word in behaviour.
import type { SessionKind } from '../api/types';

export interface SessionLogText {
  minutes: number;
  kind: SessionKind;
  title: string;
}

const KINDS: SessionKind[] = ['study', 'practice', 'build', 'review'];

/**
 * "log 40m graphs" · "log 1h build recollect paths" · "log 1.5h dp problems" · "log 25 min review".
 * The number and its unit, then an optional kind word, then the title. Anything else is not a log line.
 */
export function parseSessionLog(text: string): SessionLogText | null {
  const m = /^\s*log\s+(\d{1,3}(?:\.\d)?)\s*(m|mins?|minutes?|h|hrs?|hours?)\b\s*(.*)$/i.exec(text);
  if (!m) return null;
  const amount = Number(m[1]);
  const minutes = Math.round(/^h/i.test(m[2]!) ? amount * 60 : amount);
  if (!minutes || minutes > 600) return null;
  let rest = m[3]!.trim();
  let kind: SessionKind = 'study';
  const first = rest.split(/\s+/)[0]?.toLowerCase() as SessionKind | undefined;
  if (first && KINDS.includes(first)) {
    kind = first;
    rest = rest.slice(first.length).trim();
  }
  const title = rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : kind.charAt(0).toUpperCase() + kind.slice(1);
  return { minutes, kind, title: title.slice(0, 200) };
}

export const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/i;

/** Problem sites: a shared problem is practice. */
const PRACTICE_HOSTS = /(^|\.)(leetcode\.com|leetcode\.cn|hackerrank\.com|codeforces\.com|geeksforgeeks\.org|codechef\.com|neetcode\.io|interviewbit\.com)$/i;

export interface SharedLog {
  url: string;
  title: string;
  kind: SessionKind;
  problem: string | null;
}

const slugWords = (slug: string) =>
  decodeURIComponent(slug)
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

/** Splits "https://host/path" without URL (Hermes has only part of it). */
function hostAndPath(url: string): { host: string; path: string } | null {
  const m = /^https?:\/\/([^/?#\s]+)([^?#\s]*)/i.exec(url);
  if (!m) return null;
  return { host: m[1]!.replace(/:\d+$/, '').replace(/^www\.|^m\./, ''), path: m[2] ?? '' };
}

/** What a share holds for a log, or null without a link. */
export function sharedForLog(text: string): SharedLog | null {
  const url = text.match(URL_IN_TEXT)?.[0] ?? '';
  if (!url) return null;
  const parts = hostAndPath(url);
  if (!parts) return null;
  const given = text.replace(url, '').replace(/\s+/g, ' ').trim();
  if (PRACTICE_HOSTS.test(parts.host)) {
    const slug = parts.path.match(/\/problems?\/([^/]+)/i)?.[1] ?? null;
    const problem = (slug ? slugWords(slug) : given || null)?.slice(0, 180) ?? null;
    const site = parts.host.split('.')[0]!.replace(/^./, (c) => c.toUpperCase());
    return { url, kind: 'practice', problem, title: `${site === 'Leetcode' ? 'LeetCode' : site}: ${problem ?? 'a problem'}`.slice(0, 200) };
  }
  const site = /youtube\.com|youtu\.be/i.test(parts.host) ? 'YouTube' : parts.host;
  return { url, kind: 'study', problem: null, title: (given ? given : `A ${site} link`).slice(0, 200) };
}

/** The one-tap amounts. */
export const LOG_MINUTES = [15, 30, 45, 60] as const;
export const minutesLabel = (m: number): string => (m < 60 ? `${m} min` : `${m / 60} h`);
