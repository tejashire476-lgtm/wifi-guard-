import { getSupabaseAdminClient } from '../config/supabase.js';

const EXPECTED_TABLES = [
  'users',
  'wifi_networks',
  'devices',
  'device_sessions',
  'consent_records',
  'paired_devices',
  'remote_sessions',
  'network_usage',
  'security_logs',
] as const;

async function main() {
  console.log('=== WiFi Guard Backend Supabase Connectivity Verification ===');
  const supabase = getSupabaseAdminClient();

  for (const table of EXPECTED_TABLES) {
    const { count, error } = await supabase
      .from(table)
      .select('*', { count: 'exact', head: true });

    if (error) {
      throw new Error(`Table check failed for "${table}": ${error.message}`);
    }
    console.log(`[PASS] Table "${table}" reachable (existing rows: ${count ?? 0})`);
  }

  console.log('=== All 9 WiFi Guard tables verified without modifying existing data ===');
}

main().catch((err) => {
  console.error('[FAIL]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
