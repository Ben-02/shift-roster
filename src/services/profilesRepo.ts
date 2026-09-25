import { supabase } from './supabase';

interface ProfileRow {
  id: string;
  display_name: string;
}

/**
 * Manager profiles. Read-only here: rows are created by the signup trigger
 * (migration 0005) and a manager may edit only their own (RLS, 0004).
 *
 * The app needs these for one thing — turning a `locked_by` id into a name on
 * the hours screen. There are at most four of them and any signed-in manager
 * can read them all, so the whole table is fetched once and looked up locally.
 * That also means a lock streamed in over Realtime, which carries the id but
 * no name, resolves without a follow-up query.
 */
export const profilesRepo = {
  /** Profile id → display name, for every manager. */
  async listNames(): Promise<Record<string, string>> {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name');
    if (error) throw error;
    return Object.fromEntries(
      (data as ProfileRow[]).map((row) => [row.id, row.display_name]),
    );
  },
};
