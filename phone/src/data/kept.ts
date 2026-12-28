// A small value kept with the person's data on this phone (what he answered, which thumb he gave),
// so a return visit shows it at once. It lives in the kept cache, so it is wiped at sign-out.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

export function useKept<V>(name: string, initial: V): [V, (next: V) => void] {
  const qc = useQueryClient();
  const key = ['kept', name] as const;
  const { data } = useQuery<V>({ queryKey: key, queryFn: () => (qc.getQueryData<V>(key) ?? initial) as V, staleTime: Infinity, initialData: () => qc.getQueryData<V>(key) ?? initial });
  const set = useCallback((next: V) => qc.setQueryData<V>(['kept', name], next), [qc, name]);
  return [data as V, set];
}
