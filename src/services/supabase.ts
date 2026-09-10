import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

/**
 * The single Supabase client. This module (src/services) is the ONLY layer that
 * talks to Supabase — hooks and components go through repositories, never here.
 *
 * Only the anon key is used; RLS is the security boundary. Env vars are
 * EXPO_PUBLIC_* so Expo inlines them into the web/native bundle at build time.
 */
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** False until `.env` is filled in — the UI surfaces a setup hint in that case. */
export const isSupabaseConfigured =
  supabaseUrl.length > 0 && supabaseAnonKey.length > 0;

if (!isSupabaseConfigured) {
  console.warn(
    '[supabase] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are not set. ' +
      'Copy .env.example to .env and fill them in (see supabase/README.md).',
  );
}

// On web supabase-js uses localStorage by default; native has no localStorage,
// so back the session with AsyncStorage.
const authStorage = Platform.OS === 'web' ? undefined : AsyncStorage;

export const supabase = createClient(
  // Fall back to harmless placeholders when unconfigured so importing this
  // module never throws — the app boots and shows a setup hint instead.
  isSupabaseConfigured ? supabaseUrl : 'http://localhost:54321',
  isSupabaseConfigured ? supabaseAnonKey : 'anon-key-not-configured',
  {
    auth: {
      storage: authStorage,
      autoRefreshToken: true,
      persistSession: true,
      // Email/password only — no OAuth redirect to parse out of the URL.
      detectSessionInUrl: false,
    },
  },
);
