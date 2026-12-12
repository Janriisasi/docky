import { createClient } from '@supabase/supabase-js';
const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configError =
  !url || !anon
    ? 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env and fill them in.'
    : null;
// Only the public anon key lives in the browser. RLS does the rest.
export const supabase = createClient(url ?? 'http://localhost', anon ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
export const SUPABASE_URL = url ?? '';
export const SUPABASE_ANON_KEY = anon ?? '';
export const APP_URL = (import.meta.env.VITE_APP_URL || window.location.origin).replace(/\/$/, '');
