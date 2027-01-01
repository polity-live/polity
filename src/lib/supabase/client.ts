import { createBrowserClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { getRequiredEnvVar } from '@/lib/env';

export function createClient() {
  return createBrowserClient(
    getRequiredEnvVar(import.meta.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL'),
    getRequiredEnvVar(import.meta.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY')
  );
}

export function createPasswordVerificationClient() {
  return createSupabaseClient(
    getRequiredEnvVar(import.meta.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL'),
    getRequiredEnvVar(import.meta.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY'),
    {
      auth: {
        storageKey: 'polity-password-verification',
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}
