import type { Department, Employee, EmployeeDraft } from '@/domain';

import { supabase } from './supabase';

interface EmployeeRow {
  id: string;
  name: string;
  department: Department;
  active: boolean;
  employee_branches: { branch_id: string }[];
  /** PostgREST's embedded count: always exactly one element. */
  assignments: { count: number }[];
}

/**
 * Memberships and a shift count ride along with every employee row, so the
 * Staff screen can filter by branch and the Deactivated screen knows whom it
 * may offer Delete for, without a second query.
 */
const COLUMNS =
  'id, name, department, active, employee_branches(branch_id), assignments(count)';

function toEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    name: row.name,
    department: row.department,
    active: row.active,
    branchIds: row.employee_branches.map((m) => m.branch_id),
    hasShifts: (row.assignments[0]?.count ?? 0) > 0,
  };
}

/**
 * Employees repository.
 *
 * Staff with shift history are deactivated, never deleted; only a deactivated
 * employee who was never rostered can be deleted (CLAUDE.md ruling
 * 2026-09-26). RLS enforces that (migration 0012), with the assignments
 * foreign key as a backstop.
 *
 * Add and edit go through `save_employee` (migration 0011) so the employee
 * row and their branch memberships are written in one transaction.
 *
 * `updated_by` / `updated_at` are stamped by the DB trigger from the JWT, and
 * every mutation is written to audit_log by trigger, so neither is set here.
 */
export const employeesRepo = {
  /** Everyone, active and inactive — the staff screens filter. */
  async list(): Promise<Employee[]> {
    const { data, error } = await supabase
      .from('employees')
      .select(COLUMNS)
      .order('name');
    if (error) throw error;
    return (data as unknown as EmployeeRow[]).map(toEmployee);
  },

  async get(id: string): Promise<Employee> {
    const { data, error } = await supabase
      .from('employees')
      .select(COLUMNS)
      .eq('id', id)
      .single();
    if (error) throw error;
    return toEmployee(data as unknown as EmployeeRow);
  },

  async create(input: EmployeeDraft): Promise<Employee> {
    return employeesRepo.get(await save(null, input));
  },

  async update(id: string, input: EmployeeDraft): Promise<Employee> {
    return employeesRepo.get(await save(id, input));
  },

  /** Deactivate (false) or reactivate (true). Memberships are left as they are. */
  async setActive(id: string, active: boolean): Promise<Employee> {
    const { data, error } = await supabase
      .from('employees')
      .update({ active })
      .eq('id', id)
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toEmployee(data as unknown as EmployeeRow);
  },

  /**
   * Permanently delete someone deactivated who was never rostered. A row RLS
   * refuses is silently not deleted — no error, zero rows — so the deleted row
   * is asked for back and its absence is the refusal.
   */
  async remove(id: string): Promise<void> {
    const { data, error } = await supabase
      .from('employees')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error(
        'Could not delete: only deactivated staff who were never rostered can be deleted.',
      );
    }
  },
};

async function save(id: string | null, input: EmployeeDraft): Promise<string> {
  const { data, error } = await supabase.rpc('save_employee', {
    p_id: id,
    p_name: input.name,
    p_department: input.department,
    p_branch_ids: input.branchIds,
  });
  if (error) throw error;
  return data as string;
}
