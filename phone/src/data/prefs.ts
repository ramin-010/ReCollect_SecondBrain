// Small choices kept on this phone (not about the person's data, so they outlive a sign-out).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * The home screen's open point (PHONE_APP_RN_PLAN §A4), built both ways:
 *  - 'tab'    the conversation has a tab of its own; Home's field is its short form (the default: what I would ship).
 *  - 'stream' the conversation lives on the home screen itself; there is no Kaaga tab.
 */
export type HomeForm = 'tab' | 'stream';

interface Prefs {
  homeForm: HomeForm;
}

const KEY = 'kaaga:prefs';
let prefs: Prefs = { homeForm: 'tab' };
const listeners = new Set<() => void>();

/** A form named in the address of the browser view (?home=stream), for pictures of both. */
function forced(): Partial<Prefs> {
  if (typeof window === 'undefined' || !window.location?.search) return {};
  const m = /[?&]home=(tab|stream)/.exec(window.location.search);
  return m ? { homeForm: m[1] as HomeForm } : {};
}

void AsyncStorage.getItem(KEY).then(
  (raw) => {
    try {
      const saved = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
      prefs = { homeForm: saved.homeForm === 'stream' ? 'stream' : 'tab', ...forced() };
    } catch {
      prefs = { ...prefs, ...forced() };
    }
    listeners.forEach((l) => l());
  },
  () => undefined,
);
prefs = { ...prefs, ...forced() };

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  prefs = { ...prefs, [key]: value };
  void AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => undefined);
  listeners.forEach((l) => l());
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => prefs,
    () => prefs,
  );
}
