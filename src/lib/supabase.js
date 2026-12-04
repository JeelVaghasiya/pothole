import { createClient } from '@supabase/supabase-js';

// Public Supabase project endpoint and public browser anon key (safe to ship in frontend bundles)
// Used as universal defaults so hosted builds without custom env vars still sync globally via Supabase.
const PUBLIC_SUPABASE_URL = 'https://xmhjjjbswmzdlyfxrkjx.supabase.co';
const PUBLIC_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhtaGpqamJzd216ZGx5Znhya2p4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMTA5NDcsImV4cCI6MjExMTc4Njk0N30.BB5BtoDhMkAquPqn4C_GB9QiduTOwymtVNZ72pzIx48';

const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

const supabaseUrl =
  envUrl && !envUrl.includes('your-project-id') ? envUrl : PUBLIC_SUPABASE_URL;
const supabaseAnonKey =
  envAnonKey && !envAnonKey.includes('your-supabase-anon-key')
    ? envAnonKey
    : PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export function getOrCreateDeviceId() {
  const key = 'roadpulse_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, id);
  }
  return id;
}
