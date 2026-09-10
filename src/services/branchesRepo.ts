import type { Branch } from '@/domain';

import { supabase } from './supabase';

interface BranchRow {
  id: string;
  name: string;
}

function toBranch(row: BranchRow): Branch {
  return { id: row.id, name: row.name };
}

/**
 * Branches repository. Establishes the repo pattern: map Supabase rows to
 * domain types here, never leak raw rows upward.
 */
export const branchesRepo = {
  async list(): Promise<Branch[]> {
    const { data, error } = await supabase
      .from('branches')
      .select('id, name')
      .order('name');
    if (error) throw error;
    return (data as BranchRow[]).map(toBranch);
  },
};
