// Who is signed in. The server's cookie is the session (P7); this only remembers who it belongs
// to, so the app opens straight into that person's last data, and wipes everything kept on the
// phone the moment the session ends (sign-out, a 401, Disconnect).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, api, setSignedOutHandler, type User } from '../api';
import { wipeKeptData } from './query';

const KEY = 'kaaga:user';

export type SessionState = { status: 'loading' } | { status: 'out' } | { status: 'in'; user: User };

interface SessionValue {
  state: SessionState;
  signIn: (email: string, password: string) => Promise<void>;
  /** Someone the server has just signed in (a new account). */
  enter: (user: User) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const stateRef = useRef(state);
  stateRef.current = state;

  const end = useCallback(async () => {
    setState({ status: 'out' });
    await AsyncStorage.removeItem(KEY).catch(() => undefined);
    await wipeKeptData();
  }, []);

  useEffect(() => {
    let alive = true;
    // A 401 on any call: the session ended somewhere else. The sign-in screen, never a web page.
    setSignedOutHandler(() => {
      if (stateRef.current.status === 'in') void end();
    });
    (async () => {
      const raw = await AsyncStorage.getItem(KEY).catch(() => null);
      let kept: User | null = null;
      try {
        kept = raw ? (JSON.parse(raw) as User) : null;
      } catch {
        kept = null;
      }
      // The person the phone remembers: their last data shows at once, the check runs behind it.
      if (kept && alive) setState({ status: 'in', user: kept });
      try {
        const user = await api.me();
        if (!alive) return;
        if (kept && kept._id !== user._id) await wipeKeptData();
        setState({ status: 'in', user: { _id: user._id, name: user.name, email: user.email } });
        await AsyncStorage.setItem(KEY, JSON.stringify({ _id: user._id, name: user.name, email: user.email })).catch(() => undefined);
      } catch (err) {
        if (!alive) return;
        // No connection: whoever was signed in stays, with their kept data. Refused: signed out.
        if (err instanceof ApiError && err.offline && kept) return;
        if (kept) await end();
        else setState({ status: 'out' });
      }
    })();
    return () => {
      alive = false;
      setSignedOutHandler(null);
    };
  }, [end]);

  const enter = useCallback(async (user: User) => {
    const kept: User = { _id: user._id, name: user.name, email: user.email };
    await wipeKeptData();
    await AsyncStorage.setItem(KEY, JSON.stringify(kept)).catch(() => undefined);
    setState({ status: 'in', user: kept });
  }, []);
  const signIn = useCallback(async (email: string, password: string) => enter(await api.login(email.trim(), password)), [enter]);

  const signOut = useCallback(async () => {
    await api.logout().catch(() => undefined);
    await end();
  }, [end]);

  const value = useMemo(() => ({ state, signIn, enter, signOut }), [state, signIn, enter, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}

/** The signed-in person, on screens that only exist while someone is. */
export function useUser(): User | null {
  const { state } = useSession();
  return state.status === 'in' ? state.user : null;
}
