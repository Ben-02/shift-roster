import type { Department, Employee } from '@/domain';

import { supabase } from './supabase';

interface EmployeeRow {
  id: string;
  name: string;
  department: Department;
  active: boolean;
}

const COLUMNS = 'id, name, department, active';

function toEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    name: row.name,
    department: row.department,
    active: row.active,
  };
}

export interface EmployeeInput {
  name: string;
  department: Department;
}

/**
 * Employees repository. Staff are deactivated, never deleted (CLAUDE.md) —
 * there is deliberately no remove() here, and RLS has no delete policy on the
 * table to back that up.
 *
 * `updated_by` / `updated_at` are stamped by the DB trigger from the JWT, and
 * every mutation is written to audit_log by trigger, so neither is set here.
 */
export const employeesRepo = {
  /** Everyone, active and inactive — the staff screen shows both. */
  async list(): Promise<Employee[]> {
    const { data, error } = await supabase
      .from('employees')
      .select(COLUMNS)
      .order('name');
    if (error) throw error;
    return (data as EmployeeRow[]).map(toEmployee);
  },

  async create(input: EmployeeInput): Promise<Employee> {
    const { data, error } = await supabase
      .from('employees')
      .insert({ name: input.name, department: input.department })
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toEmployee(data as EmployeeRow);
  },

  async update(id: string, input: EmployeeInput): Promise<Employee> {
    const { data, error } = await supabase
      .from('employees')
      .update({ name: input.name, department: input.department })
      .eq('id', id)
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toEmployee(data as EmployeeRow);
  },

  /** Deactivate (false) or reactivate (true). History is always kept. */
  async setActive(id: string, active: boolean): Promise<Employee> {
    const { data, error } = await supabase
      .from('employees')
      .update({ active })
      .eq('id', id)
      .select(COLUMNS)
      .single();
    if (error) throw error;
    return toEmployee(data as EmployeeRow);
  },
};
