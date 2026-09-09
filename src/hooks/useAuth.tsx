import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { authService } from '@/services/authService';
import { isSupabaseConfigured } from '@/services/supabase';

interface AuthContextValue {
  session: Session | null;
  /** True until the initial session check resolves. */
  initializing: boolean;
  /** False until the Supabase env vars are set — screens show a setup hint. */
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Auth ViewModel. Owns session state, hydrates the persisted session on start,
 * and keeps it in sync with Supabase auth events.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let mounted = true;

    authService
      .getSession()
      .then((s) => {
        if (mounted) setSession(s);
      })
      .catch(() => {
        // Network/config errors here shouldn't wedge the app on a spinner;
        // treat as signed-out and let the login screen surface problems.
      })
      .finally(() => {
        if (mounted) setInitializing(false);
      });

    const unsubscribe = authService.onAuthStateChange((s) => {
      if (mounted) setSession(s);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      initializing,
      configured: isSupabaseConfigured,
      signIn: async (email, password) => {
        const s = await authService.signInWithPassword(email, password);
        setSession(s);
      },
      signOut: async () => {
        await authService.signOut();
        setSession(null);
      },
    }),
    [session, initializing],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
