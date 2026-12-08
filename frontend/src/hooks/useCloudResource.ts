import { useCallback, useEffect, useState } from 'react';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';

export function useCloudResource<T>(
  fetcher: () => Promise<T>,
  fallbackData: T
) {
  const { isConfigured, user, setLastDbError } = useSupabaseAuth();
  const [data, setData] = useState<T>(fallbackData);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!isConfigured || !user) {
      setData(fallbackData);
      setIsLive(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await fetcher();
      setData(result);
      setIsLive(true);
      setLastDbError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load Supabase data.';
      setError(msg);
      setLastDbError(msg);
      setIsLive(false);
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user, fetcher, fallbackData, setLastDbError]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, setData, isLive, loading, error, reload };
}
