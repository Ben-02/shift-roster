import { useCallback, useEffect, useState } from 'react';

import {
  normalizeEmployeeName,
  sortEmployees,
  type Employee,
  type EmployeeDraft,
} from '@/domain';
import { employeesRepo } from '@/services/employeesRepo';

interface UseEmployeesResult {
  /** Everyone, active and inactive, both branches, sorted by name. */
  employees: Employee[];
  loading: boolean;
  /** Load/refresh failures. Mutation failures are thrown to the caller. */
  error: string | null;
  refresh: () => Promise<void>;
  addEmployee: (input: EmployeeDraft) => Promise<Employee>;
  updateEmployee: (id: string, input: EmployeeDraft) => Promise<Employee>;
  setEmployeeActive: (id: string, active: boolean) => Promise<Employee>;
  /** Deactivated and never rostered only — the server refuses anyone else. */
  deleteEmployee: (id: string) => Promise<void>;
}

function message(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}

/**
 * The employee list and its write path: add, edit (with branch memberships),
 * deactivate/reactivate, delete. Mutations patch local state with the row the
 * DB returns rather than refetching the whole list.
 *
 * Shared by the roster, the hours report and both staff screens; the screen
 * ViewModels (useStaff, useDeactivatedStaff) derive their lists from this.
 */
export function useEmployees(enabled = true): UseEmployeesResult {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // Nothing is set before the await: a synchronous setState here would
      // make this a cascading render when called from the mount effect.
      const list = await employeesRepo.list();
      setEmployees(sortEmployees(list));
      setError(null);
    } catch (e) {
      setError(message(e, 'Failed to load staff'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load. Written as a promise chain rather than `void load()` so the
  // setState calls sit in callbacks, not synchronously in the effect body.
  // `loading` starts as `enabled`, so a disabled hook is already settled.
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    employeesRepo
      .list()
      .then((list) => {
        if (mounted) setEmployees(sortEmployees(list));
      })
      .catch((e: unknown) => {
        if (mounted) setError(message(e, 'Failed to load staff'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [enabled]);

  /** Insert or replace one employee, keeping the list sorted. */
  const upsertLocal = useCallback((employee: Employee) => {
    setEmployees((prev) =>
      sortEmployees([...prev.filter((e) => e.id !== employee.id), employee]),
    );
  }, []);

  const addEmployee = useCallback(
    async (input: EmployeeDraft) => {
      const created = await employeesRepo.create({
        name: normalizeEmployeeName(input.name),
        department: input.department,
        branchIds: input.branchIds,
      });
      upsertLocal(created);
      return created;
    },
    [upsertLocal],
  );

  const updateEmployee = useCallback(
    async (id: string, input: EmployeeDraft) => {
      const updated = await employeesRepo.update(id, {
        name: normalizeEmployeeName(input.name),
        department: input.department,
        branchIds: input.branchIds,
      });
      upsertLocal(updated);
      return updated;
    },
    [upsertLocal],
  );

  const setEmployeeActive = useCallback(
    async (id: string, active: boolean) => {
      const updated = await employeesRepo.setActive(id, active);
      upsertLocal(updated);
      return updated;
    },
    [upsertLocal],
  );

  const deleteEmployee = useCallback(async (id: string) => {
    await employeesRepo.remove(id);
    setEmployees((prev) => prev.filter((e) => e.id !== id));
  }, []);

  return {
    employees,
    loading,
    error,
    refresh: load,
    addEmployee,
    updateEmployee,
    setEmployeeActive,
    deleteEmployee,
  };
}
