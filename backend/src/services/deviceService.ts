import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { NotFoundError, ServiceUnavailableError } from '../utils/errors.js';

export async function listDevicesForUser(options: {
  userId: string;
  page: number;
  limit: number;
  search?: string;
  status: 'all' | 'online' | 'offline';
}) {
  const supabase = tryGetSupabaseAdminClient();
  if (!supabase) {
    throw new ServiceUnavailableError(
      'Database is not configured on the backend (SUPABASE_SECRET_KEY missing). Router telemetry awaits Phase 5.',
      { routerIntegration: 'not_configured' }
    );
  }

  let query = supabase
    .from('devices')
    .select(
      'id, network_id, device_name, hostname, last_local_ip, mac_address, device_type, status, first_seen_at, last_seen_at, wifi_networks!inner(name, owner_id)',
      { count: 'exact' }
    )
    .eq('wifi_networks.owner_id', options.userId)
    .order('last_seen_at', { ascending: false });

  if (options.status !== 'all') {
    query = query.eq('status', options.status);
  }

  if (options.search) {
    const safeSearch = options.search.replace(/[%_,]/g, '');
    if (safeSearch) {
      query = query.or(
        `device_name.ilike.%${safeSearch}%,hostname.ilike.%${safeSearch}%`
      );
    }
  }

  const start = (options.page - 1) * options.limit;
  const end = start + options.limit - 1;
  const { data, count, error } = await query.range(start, end);

  if (error) {
    throw new ServiceUnavailableError('Unable to query devices from Supabase');
  }

  return {
    items: data ?? [],
    total: count ?? 0,
    page: options.page,
    limit: options.limit,
    routerIntegration: 'not_configured',
  };
}

export async function getDeviceByIdForUser(deviceId: string, userId: string) {
  const supabase = tryGetSupabaseAdminClient();
  if (!supabase) {
    throw new ServiceUnavailableError(
      'Database is not configured on the backend (SUPABASE_SECRET_KEY missing).',
      { routerIntegration: 'not_configured' }
    );
  }

  const { data, error } = await supabase
    .from('devices')
    .select(
      'id, network_id, device_name, hostname, last_local_ip, mac_address, vendor_oui, device_type, status, first_seen_at, last_seen_at, is_authorized, wifi_networks!inner(name, owner_id)'
    )
    .eq('id', deviceId)
    .eq('wifi_networks.owner_id', userId)
    .maybeSingle();

  if (error) {
    throw new ServiceUnavailableError('Unable to query device from Supabase');
  }
  if (!data) {
    throw new NotFoundError('Device not found');
  }

  return data;
}

export async function getDeviceHistoryForUser(
  deviceId: string,
  userId: string,
  options: { page: number; limit: number; from?: string; to?: string }
) {
  const supabase = tryGetSupabaseAdminClient();
  if (!supabase) {
    throw new ServiceUnavailableError(
      'Database is not configured on the backend (SUPABASE_SECRET_KEY missing).',
      { routerIntegration: 'not_configured' }
    );
  }

  // Verify device ownership first
  await getDeviceByIdForUser(deviceId, userId);

  let query = supabase
    .from('device_sessions')
    .select(
      'id, device_id, network_id, local_ip, connected_at, disconnected_at, lease_expires_at, connection_status',
      { count: 'exact' }
    )
    .eq('device_id', deviceId)
    .order('connected_at', { ascending: false });

  if (options.from) query = query.gte('connected_at', options.from);
  if (options.to) query = query.lte('connected_at', options.to);

  const start = (options.page - 1) * options.limit;
  const end = start + options.limit - 1;
  const { data, count, error } = await query.range(start, end);

  if (error) {
    throw new ServiceUnavailableError('Unable to query device session history');
  }

  return {
    deviceId,
    items: data ?? [],
    total: count ?? 0,
    page: options.page,
    limit: options.limit,
    routerIntegration: 'not_configured',
  };
}
