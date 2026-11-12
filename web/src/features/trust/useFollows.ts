import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';

export interface Follow {
  kind: 'host' | 'category';
  target: string;
  radiusKm: number | null;
  /** A host's display name; for a category, the place it was followed near. */
  label: string | null;
}

/** The viewer's follows, with unfollow. Loads when `enabled` is true. */
export function useFollows(enabled = true) {
  const [items, setItems] = useState<Follow[]>([]);
  const [error, setError] = useState('');

  const refresh = useCallback(
    () =>
      api<Follow[]>('/follows')
        .then((r) => {
          setItems(Array.isArray(r) ? r : []);
          setError('');
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load your follows')),
    [],
  );

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  const unfollow = useCallback(
    async (kind: Follow['kind'], target: string) => {
      await api(`/follows/${kind}/${target}`, { method: 'DELETE' });
      await refresh();
    },
    [refresh],
  );

  return { items, error, refresh, unfollow };
}
