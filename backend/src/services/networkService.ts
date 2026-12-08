import { getServerConfig, isSupabaseServerConfigured } from '../config/env.js';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { ServiceUnavailableError } from '../utils/errors.js';

export async function getNetworkStatusSummary(userId: string) {
  const config = getServerConfig();
  const supabaseConfigured = isSupabaseServerConfigured();
  let registeredNetworksCount: number | null = null;
  let databaseReachable = false;

  const supabase = tryGetSupabaseAdminClient();
  if (supabase) {
    const { count, error } = await supabase
      .from('wifi_networks')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', userId);
    if (!error) {
      databaseReachable = true;
      registeredNetworksCount = count ?? 0;
    }
  }

  return {
    backend: 'online',
    database: supabaseConfigured
      ? databaseReachable
        ? 'connected'
        : 'unreachable'
      : 'not_configured',
    routerIntegration:
      config.routerIntegrationMode === 'not_configured'
        ? 'not_configured'
        : config.routerIntegrationMode,
    routerTelemetryAvailable: false,
    phase5Pending: true,
    registeredNetworksCount,
    checkedAt: new Date().toISOString(),
  };
}

export async function getNetworkStatisticsForUser(userId: string) {
  const config = getServerConfig();
  const supabase = tryGetSupabaseAdminClient();

  if (!supabase) {
    throw new ServiceUnavailableError(
      'Network statistics unavailable: Supabase backend credentials and Phase 5 OpenWrt router integration are not configured.',
      { routerIntegration: config.routerIntegrationMode, phase5Pending: true }
    );
  }

  const { data, error } = await supabase
    .from('network_usage')
    .select(
      'id, network_id, device_id, bucket_start, bucket_end, rx_bytes, tx_bytes, wifi_networks!inner(owner_id)'
    )
    .eq('wifi_networks.owner_id', userId)
    .order('bucket_start', { ascending: false })
    .limit(50);

  if (error) {
    throw new ServiceUnavailableError('Unable to query network statistics from Supabase');
  }

  if (!data || data.length === 0) {
    throw new ServiceUnavailableError(
      'Live router statistics are unavailable until Phase 5 OpenWrt router integration is connected.',
      { routerIntegration: config.routerIntegrationMode, phase5Pending: true }
    );
  }

  return {
    source: 'supabase',
    routerIntegration: config.routerIntegrationMode,
    buckets: data,
  };
}
