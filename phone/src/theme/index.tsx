// The look in use: Paper or Slate, light or dark (or the phone's own), kept on this phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { LOOKS, type LookName, type Mode, type ModePref, type Palette } from './tokens';

export * from './still';
export * from './tokens';

const KEY = 'kaaga:look';

export interface LookPref {
  look: LookName;
  mode: ModePref;
}

interface ThemeValue {
  c: Palette;
  look: LookName;
  mode: Mode;
  pref: LookPref;
  setPref: (next: Partial<LookPref>) => void;
}

const DEFAULT: LookPref = { look: 'paper', mode: 'system' };
const ThemeContext = createContext<ThemeValue | null>(null);

/** A look forced from the address in the browser view (?look=slate-dark), for pictures of all four. */
function forcedLook(): LookPref | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  const m = /[?&]look=(paper|slate)-(light|dark)/.exec(window.location.search);
  return m ? { look: m[1] as LookName, mode: m[2] as Mode } : null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<LookPref>(() => forcedLook() ?? DEFAULT);

  useEffect(() => {
    if (forcedLook()) return;
    AsyncStorage.getItem(KEY).then(
      (raw) => {
        if (!raw) return;
        try {
          const saved = JSON.parse(raw) as Partial<LookPref>;
          setPrefState({ look: saved.look === 'slate' ? 'slate' : 'paper', mode: saved.mode === 'light' || saved.mode === 'dark' ? saved.mode : 'system' });
        } catch {
          // A broken value: the default look stays.
        }
      },
      () => undefined,
    );
  }, []);

  const setPref = useCallback((next: Partial<LookPref>) => {
    setPrefState((prev) => {
      const merged = { ...prev, ...next };
      void AsyncStorage.setItem(KEY, JSON.stringify(merged)).catch(() => undefined);
      return merged;
    });
  }, []);

  const value = useMemo<ThemeValue>(() => {
    const mode: Mode = pref.mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref.mode;
    return { c: LOOKS[pref.look][mode], look: pref.look, mode, pref, setPref };
  }, [pref, system, setPref]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** One part of the app held in one look, whatever the person chose (the sign-in pages wear the web app's). */
export function OneLook({ look, mode, children }: { look: LookName; mode: Mode; children: ReactNode }) {
  const theme = useTheme();
  const value = useMemo<ThemeValue>(() => ({ ...theme, c: LOOKS[look][mode], look, mode }), [theme, look, mode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme outside ThemeProvider');
  return value;
}
