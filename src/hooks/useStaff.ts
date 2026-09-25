import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  groupByDepartment,
  staffForBranch,
  type Branch,
  type Department,
  type Employee,
  type EmployeeDraft,
} from '@/domain';

import { useBranches } from './useBranches';
import { useEmployees } from './useEmployees';

export interface UseStaffResult {
  branches: Branch[];
  branchId: string | null;
  branchName: string;
  setBranchId: (id: string) => void;

  /** This branch's active staff, split FOH / BOH. */
  byDepartment: Record<Department, Employee[]>;
  /** Deactivated staff across BOTH branches — the count on the link. */
  deactivatedCount: number;

  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addEmployee: (input: EmployeeDraft) => Promise<Employee>;
  updateEmployee: (id: string, input: EmployeeDraft) => Promise<Employee>;
  setEmployeeActive: (id: string, active: boolean) => Promise<Employee>;
}

/**
 * Staff screen ViewModel (screen 5). The list is one branch's staff list —
 * the branch the roster was on when Staff was tapped, switchable here — and
 * deactivated staff live on their own screen (CLAUDE.md ruling 2026-09-26).
 *
 * The Deactivated staff screen sits on top of this one and keeps its own copy
 * of the list, so returning from it refetches: someone reactivated there must
 * reappear here.
 */
export function useStaff(
  enabled = true,
  initialBranchId?: string,
): UseStaffResult {
  const { branches, loading: branchesLoading, error: branchesError } =
    useBranches(enabled);
  const {
    employees,
    loading: employeesLoading,
    error: employeesError,
    refresh,
    addEmployee,
    updateEmployee,
    setEmployeeActive,
  } = useEmployees(enabled);

  const [selectedBranchId, setBranchId] = useState<string | null>(
    initialBranchId ?? null,
  );
  // On web the branch arrives from the address bar and can be anything; an id
  // no branch has would leave a permanently empty list.
  const branchId =
    (branches.some((b) => b.id === selectedBranchId) ? selectedBranchId : null) ??
    branches[0]?.id ??
    null;

  const byDepartment = useMemo(
    () => groupByDepartment(branchId ? staffForBranch(employees, branchId) : []),
    [employees, branchId],
  );
  const deactivatedCount = useMemo(
    () => employees.filter((e) => !e.active).length,
    [employees],
  );

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  const hasFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasFocused.current) {
        hasFocused.current = true;
        return;
      }
      void refreshRef.current();
    }, []),
  );

  return {
    branches,
    branchId,
    branchName: branches.find((b) => b.id === branchId)?.name ?? '',
    setBranchId,
    byDepartment,
    deactivatedCount,
    loading: enabled && (branchesLoading || employeesLoading),
    error: branchesError ?? employeesError,
    refresh,
    addEmployee,
    updateEmployee,
    setEmployeeActive,
  };
}
