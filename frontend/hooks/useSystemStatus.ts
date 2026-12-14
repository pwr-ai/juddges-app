/**
 * React hook for fetching and polling system status
 */

import { useEffect, useState, useCallback } from 'react';
import { DetailedStatusResponse } from '@/types/health';
import { getDetailedStatus } from '@/lib/api/health';
import { logger } from "@/lib/logger";

interface UseSystemStatusOptions {
  pollInterval?: number; // in milliseconds
  enabled?: boolean;
}

interface UseSystemStatusReturn {
  status: DetailedStatusResponse | null;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useSystemStatus(
  options: UseSystemStatusOptions = {}
): UseSystemStatusReturn {
  const { pollInterval = 30000, enabled = true } = options; // Default: 30 seconds

  const [status, setStatus] = useState<DetailedStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  // Mark loading again when polling is (re-)enabled; done during render so
  // the effect below only sets state from the async fetch continuation.
  const [prevEnabled, setPrevEnabled] = useState(enabled);
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled);
    if (enabled) {
      setLoading(true);
      setError(null);
    }
  }

  const loadStatus = useCallback(
    (): Promise<void> =>
      getDetailedStatus()
        .then((data) => {
          setStatus(data);
        })
        .catch((err) => {
          const error = err instanceof Error ? err : new Error('Failed to fetch status');
          setError(error);
          logger.error('Failed to fetch system status:', error);
        })
        .finally(() => {
          setLoading(false);
        }),
    []
  );

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    await loadStatus();
  }, [loadStatus]);

  // Initial fetch (loading starts true, so no synchronous state write here)
  useEffect(() => {
    if (enabled) {
      loadStatus();
    }
  }, [enabled, loadStatus]);

  // Set up polling
  useEffect(() => {
    if (!enabled || !pollInterval) {
      return;
    }

    const interval = setInterval(() => {
      fetchStatus();
    }, pollInterval);

    return () => clearInterval(interval);
  }, [enabled, pollInterval, fetchStatus]);

  return {
    status,
    loading,
    error,
    refetch: fetchStatus,
  };
}
