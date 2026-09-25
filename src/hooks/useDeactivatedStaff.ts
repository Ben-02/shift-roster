import { useMemo } from 'react';

import {
  branchNamesOf,
  canDeleteEmployee,
  inactiveEmployees,
  type Employee,
} from '@/domain';

import { useBranches } from './useBranches';
import { useEmployees } from './useEmployees';

export interface DeactivatedRow {
  employee: Employee;
  /** Kept through deactivation; Reactivate puts them back on these lists. */
  formerBranches: string[];
  /** Never rostered — the only people Delete is offered for. */
  canDelete: boolean;
}

export interface UseDeactivatedStaffResult {
  rows: DeactivatedRow[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  reactivate: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/**
 * Deactivated staff screen ViewModel. Covers both branches. Reactivating
 * restores the person's memberships as they were (deactivation never touched
 * them); deleting is for the never-rostered only, and the server refuses
 * anyone else (CLAUDE.md ruling 2026-09-26).
 */
export function useDeactivatedStaff(enabled = true): UseDeactivatedStaffResult {
  const { branches, loading: branchesLoading, error: branchesError } =
    useBranches(enabled);
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    refresh,
    setEmployeeActive,
    deleteEmployee,
  } = useEmployees(enabled);

  const rows = useMemo(
    () =>
      inactiveEmployees(employees).map((employee) => ({
        employee,
        formerBranches: branchNamesOf(employee, branches),
        canDelete: canDeleteEmployee(employee),
      })),
    [employees, branches],
  );

  return {
    rows,
    loading: enabled && (branchesLoading || employeesLoading),
    error: branchesError ?? employeesError,
    refresh,
    reactivate: async (id) => {
      await setEmployeeActive(id, true);
    },
    remove: deleteEmployee,
  };
}
