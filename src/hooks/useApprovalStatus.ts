import { useCallback, useEffect, useRef, useState } from 'react';
import { isApiEnabled, type ApiApprovalStatus } from '../services/api';
import { getApprovalStatus, invalidateApprovalStatusCache } from '../services/vaultService';

export interface UseApprovalStatusResult {
  approvalStatus: ApiApprovalStatus | null;
  isLoading: boolean;
  error: string | null;
  /** Refetch the status now (bypasses the short per-milestone cache). */
  refresh: () => Promise<ApiApprovalStatus | null>;
}

/**
 * Load the multi-verifier approval progress for one milestone.
 *
 * Does nothing when the API is disabled or either id is missing, so offline
 * fixture mode and tests without API env keep the single-approver view.
 */
export function useApprovalStatus(
  vaultId?: string,
  milestoneId?: string,
): UseApprovalStatusResult {
  const enabled = Boolean(vaultId && milestoneId) && isApiEnabled();
  const [approvalStatus, setApprovalStatus] = useState<ApiApprovalStatus | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled || !vaultId || !milestoneId) {
      setApprovalStatus(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    getApprovalStatus(vaultId, milestoneId)
      .then((status) => {
        if (cancelled) return;
        setApprovalStatus(status);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error && err.message.trim() ? err.message : 'Unable to load approval status.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, vaultId, milestoneId]);

  const refresh = useCallback(async (): Promise<ApiApprovalStatus | null> => {
    if (!enabled || !vaultId || !milestoneId) return null;
    invalidateApprovalStatusCache(vaultId, milestoneId);
    try {
      const status = await getApprovalStatus(vaultId, milestoneId, { force: true });
      if (mountedRef.current) {
        setApprovalStatus(status);
        setError(null);
      }
      return status;
    } catch (err: unknown) {
      if (mountedRef.current) {
        setError(err instanceof Error && err.message.trim() ? err.message : 'Unable to load approval status.');
      }
      return null;
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, [enabled, vaultId, milestoneId]);

  return { approvalStatus, isLoading, error, refresh };
}

export default useApprovalStatus;
