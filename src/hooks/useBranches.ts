import { useEffect, useState } from 'react';

import type { Branch } from '@/domain';
import { branchesRepo } from '@/services/branchesRepo';

interface UseBranchesResult {
  branches: Branch[];
  loading: boolean;
  error: string | null;
}

/**
 * Loads the branch list. Small ViewModel so screens never touch the repo
 * directly. Used in M1 mainly to confirm end-to-end connectivity + RLS.
 */
export function useBranches(enabled = true): UseBranchesResult {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    branchesRepo
      .list()
      .then((b) => {
        if (mounted) setBranches(b);
      })
      .catch((e: unknown) => {
        if (mounted) {
          setError(e instanceof Error ? e.message : 'Failed to load branches');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [enabled]);

  return { branches, loading, error };
}
