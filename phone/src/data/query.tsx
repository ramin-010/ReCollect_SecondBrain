// One query cache, kept on the phone (P8): every screen shows its last data at once, also with no
// connection, and refreshes behind it. It holds what Kaaga follows for the person, so it never
// outlives their sign-in: wipeKeptData() runs on sign-out, on a 401 and on Disconnect.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';
import { ApiError } from '../api/client';

const CACHE_KEY = 'kaaga:cache';
const WEEK_MS = 7 * 86_400_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Fresh for half a minute (moving between tabs does not refetch each time), kept for a week.
      staleTime: 30_000,
      gcTime: WEEK_MS,
      retry: (count, err) => !(err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 404)) && count < 1,
      // Always try: the phone's own "online" signal is not trusted (a hotspot with no internet says yes).
      networkMode: 'always',
      refetchOnReconnect: true,
    },
    mutations: { networkMode: 'always', retry: false },
  },
});

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: CACHE_KEY, throttleTime: 1000 });

/** Everything kept on this phone about the signed-in person. */
export async function wipeKeptData(): Promise<void> {
  queryClient.clear();
  await persister.removeClient();
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  const mine = keys.filter((k) => k.startsWith('kaaga:kept:'));
  if (mine.length) await AsyncStorage.multiRemove(mine).catch(() => undefined);
}

export function DataProvider({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: WEEK_MS,
        // A change in what is kept (a new shape) starts the cache again instead of reading old shapes.
        buster: 'v1',
        // Whatever has data is kept, also when its last read failed (that is exactly when the kept copy is needed).
        dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.data !== undefined && q.queryKey[0] !== 'search' },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}

/**
 * For a screen's own data: read again whenever the screen is first shown, however fresh the kept copy is. The kept
 * copy shows at once; when the read fails, the screen says so over it ("No connection. Showing what was here …").
 */
export const onOpen = { refetchOnMount: 'always' } as const;

export const keys = {
  today: ['today'] as const,
  buddyToday: ['buddy-today'] as const,
  reminders: ['reminders'] as const,
  follow: ['follow'] as const,
  followOne: (id: string) => ['follow', id] as const,
  you: ['you'] as const,
  threads: ['threads'] as const,
  thread: (id: string) => ['thread', id] as const,
  docs: ['docs'] as const,
  previews: ['doc-previews'] as const,
  search: (q: string) => ['search', q] as const,
  aiAccess: ['ai-access'] as const,
  aiUsage: ['ai-usage'] as const,
};
