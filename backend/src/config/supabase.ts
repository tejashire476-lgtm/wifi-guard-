import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerEnv, isSupabaseServerConfigured } from './env.js';

let cachedClient: SupabaseClient | null = null;

/**
 * Creates or returns the server-only Supabase client using SUPABASE_SECRET_KEY.
 * Must NEVER be imported or bundled in frontend code.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const { supabaseUrl, supabaseSecretKey } = getSupabaseServerEnv();
  cachedClient = createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}

/**
 * Non-throwing accessor for services that need to report an honest
 * unavailable/not-configured state when SUPABASE_SECRET_KEY is not yet set.
 */
export function tryGetSupabaseAdminClient(): SupabaseClient | null {
  if (!isSupabaseServerConfigured()) {
    return null;
  }
  return getSupabaseAdminClient();
}
