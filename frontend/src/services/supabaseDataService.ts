import type {
  CaptivePortalConfig,
  DemoDevice,
  DemoNetwork,
  DemoPairedAndroidDevice,
  DemoSecurityLog,
  DemoSession,
  UsagePoint,
} from '../types';
import { supabase } from './supabaseClient';

export interface CreateNetworkInput {
  name: string;
  ssid: string;
  routerModel: string;
  gatewayIp: string;
  subnetCidr: string;
  integrationMode: DemoNetwork['integrationMode'];
  captivePortalEnabled: boolean;
}

export async function fetchWifiNetworks(): Promise<DemoNetwork[]> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('wifi_networks')
    .select(
      'id, name, ssid, router_model, gateway_ip, subnet_cidr, integration_mode, integration_status, dhcp_status, config_status, captive_portal_enabled, updated_at'
    )
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    ssid: String(row.ssid),
    routerModel: String(row.router_model ?? 'OpenWrt Compatible'),
    routerIp: String(row.gateway_ip),
    subnetCidr: String(row.subnet_cidr),
    integrationMode: (row.integration_mode ??
      'OpenWrt ubus (HTTPS)') as DemoNetwork['integrationMode'],
    integrationStatus: (row.integration_status ??
      'Configured') as DemoNetwork['integrationStatus'],
    dhcpStatus: (row.dhcp_status ?? 'Standby') as DemoNetwork['dhcpStatus'],
    lastSync: row.updated_at
      ? new Date(String(row.updated_at)).toLocaleString()
      : 'Synced',
    configStatus: (row.config_status ?? 'Valid') as DemoNetwork['configStatus'],
    captivePortalEnabled: Boolean(row.captive_portal_enabled),
  }));
}

export async function createWifiNetwork(
  ownerId: string,
  input: CreateNetworkInput
): Promise<DemoNetwork> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('wifi_networks')
    .insert({
      owner_id: ownerId,
      name: input.name,
      ssid: input.ssid,
      router_model: input.routerModel,
      gateway_ip: input.gatewayIp,
      subnet_cidr: input.subnetCidr,
      integration_mode: input.integrationMode,
      integration_status: 'Configured',
      dhcp_status: 'Standby',
      config_status: 'Valid',
      captive_portal_enabled: input.captivePortalEnabled,
    })
    .select(
      'id, name, ssid, router_model, gateway_ip, subnet_cidr, integration_mode, integration_status, dhcp_status, config_status, captive_portal_enabled, updated_at'
    )
    .single();

  if (error) throw new Error(error.message);

  return {
    id: String(data.id),
    name: String(data.name),
    ssid: String(data.ssid),
    routerModel: String(data.router_model ?? 'OpenWrt Compatible'),
    routerIp: String(data.gateway_ip),
    subnetCidr: String(data.subnet_cidr),
    integrationMode: (data.integration_mode ??
      'OpenWrt ubus (HTTPS)') as DemoNetwork['integrationMode'],
    integrationStatus: (data.integration_status ??
      'Configured') as DemoNetwork['integrationStatus'],
    dhcpStatus: (data.dhcp_status ?? 'Standby') as DemoNetwork['dhcpStatus'],
    lastSync: data.updated_at
      ? new Date(String(data.updated_at)).toLocaleString()
      : 'Just now',
    configStatus: (data.config_status ?? 'Valid') as DemoNetwork['configStatus'],
    captivePortalEnabled: Boolean(data.captive_portal_enabled),
  };
}

export async function deleteWifiNetwork(networkId: string): Promise<void> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { error } = await supabase
    .from('wifi_networks')
    .delete()
    .eq('id', networkId);
  if (error) throw new Error(error.message);
}

export async function savePortalConfigToNetwork(
  networkId: string,
  config: CaptivePortalConfig
): Promise<void> {
  if (!supabase) throw new Error('Supabase client is not configured.');
  const { error } = await supabase
    .from('wifi_networks')
    .update({
      portal_config: config,
      captive_portal_enabled: true,
      updated_at: new Date().toISOString(),
    })
    .eq('id', networkId);

  if (error) throw new Error(error.message);
}

export async function fetchDevices(): Promise<DemoDevice[]> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('devices')
    .select(
      'id, network_id, mac_address, hostname, device_name, last_local_ip, vendor_oui, device_type, status, first_seen_at, last_seen_at, wifi_networks(name)'
    )
    .order('last_seen_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const netRel = row.wifi_networks as { name?: string } | { name?: string }[] | null;
    const networkName = Array.isArray(netRel)
      ? (netRel[0]?.name ?? 'Assigned Network')
      : (netRel?.name ?? 'Assigned Network');

    return {
      id: String(row.id),
      name: String(row.device_name),
      localIp: String(row.last_local_ip ?? 'Unavailable'),
      macAddress: row.mac_address ? String(row.mac_address) : null,
      hostname: row.hostname ? String(row.hostname) : null,
      deviceType: (row.device_type ?? 'Unknown') as DemoDevice['deviceType'],
      status: (row.status ?? 'offline') as DemoDevice['status'],
      connectionTime: row.last_seen_at
        ? new Date(String(row.last_seen_at)).toLocaleString()
        : 'Unknown',
      connectedSince: String(row.first_seen_at ?? ''),
      networkId: String(row.network_id),
      networkName,
      signalStrengthDbm: null,
      rxMb: 0,
      txMb: 0,
      consentStatus: 'pending',
      consentPolicyVersion: 'v1.2.0',
      pairingStatus: 'not_paired',
      vendor: String(row.vendor_oui ?? 'Unknown Vendor'),
    };
  });
}

export async function fetchDeviceById(id: string): Promise<DemoDevice | null> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('devices')
    .select(
      'id, network_id, mac_address, hostname, device_name, last_local_ip, vendor_oui, device_type, status, first_seen_at, last_seen_at, wifi_networks(name)'
    )
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const netRel = data.wifi_networks as { name?: string } | { name?: string }[] | null;
  const networkName = Array.isArray(netRel)
    ? (netRel[0]?.name ?? 'Assigned Network')
    : (netRel?.name ?? 'Assigned Network');

  return {
    id: String(data.id),
    name: String(data.device_name),
    localIp: String(data.last_local_ip ?? 'Unavailable'),
    macAddress: data.mac_address ? String(data.mac_address) : null,
    hostname: data.hostname ? String(data.hostname) : null,
    deviceType: (data.device_type ?? 'Unknown') as DemoDevice['deviceType'],
    status: (data.status ?? 'offline') as DemoDevice['status'],
    connectionTime: data.last_seen_at
      ? new Date(String(data.last_seen_at)).toLocaleString()
      : 'Unknown',
    connectedSince: String(data.first_seen_at ?? ''),
    networkId: String(data.network_id),
    networkName,
    signalStrengthDbm: null,
    rxMb: 0,
    txMb: 0,
    consentStatus: 'pending',
    consentPolicyVersion: 'v1.2.0',
    pairingStatus: 'not_paired',
    vendor: String(data.vendor_oui ?? 'Unknown Vendor'),
  };
}

export async function fetchDeviceSessions(): Promise<DemoSession[]> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('device_sessions')
    .select(
      'id, device_id, local_ip, connected_at, disconnected_at, connection_status, devices(device_name), wifi_networks(name)'
    )
    .order('connected_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const devRel = row.devices as { device_name?: string } | { device_name?: string }[] | null;
    const netRel = row.wifi_networks as { name?: string } | { name?: string }[] | null;
    const deviceName = Array.isArray(devRel)
      ? (devRel[0]?.device_name ?? 'Unknown Device')
      : (devRel?.device_name ?? 'Unknown Device');
    const networkName = Array.isArray(netRel)
      ? (netRel[0]?.name ?? 'Assigned Network')
      : (netRel?.name ?? 'Assigned Network');

    return {
      id: String(row.id),
      deviceId: String(row.device_id),
      deviceName,
      ipAddress: String(row.local_ip),
      startTime: String(row.connected_at).slice(0, 19).replace('T', ' '),
      endTime: row.disconnected_at
        ? String(row.disconnected_at).slice(0, 19).replace('T', ' ')
        : null,
      status:
        row.connection_status === 'disconnected'
          ? 'ended'
          : (row.connection_status as DemoSession['status']),
      consentRecordId: 'Linked via RLS',
      consentGranted: true,
      networkName,
    };
  });
}

export async function fetchSecurityLogs(): Promise<DemoSecurityLog[]> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('security_logs')
    .select('id, category, event_type, created_at, summary, severity, status')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    id: String(row.id),
    category: (row.category ?? 'Security Alerts') as DemoSecurityLog['category'],
    eventType: String(row.event_type),
    timestamp: String(row.created_at).slice(0, 19).replace('T', ' '),
    device: 'Network Scope',
    user: 'Authenticated Scope',
    description: String(row.summary),
    severity: (row.severity ?? 'info') as DemoSecurityLog['severity'],
    status: (row.status ?? 'recorded') as DemoSecurityLog['status'],
  }));
}

export async function fetchPairedDevices(): Promise<DemoPairedAndroidDevice[]> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('paired_devices')
    .select(
      'id, android_device_label, android_version, app_version, pairing_status, paired_at, last_heartbeat_at'
    )
    .order('paired_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    id: String(row.id),
    label: String(row.android_device_label),
    androidVersion: String(row.android_version ?? 'Android'),
    appVersion: String(row.app_version ?? 'Pending'),
    registrationStatus:
      row.pairing_status === 'revoked' ? 'Revoked' : 'Registered (Preview)',
    authorizationStatus:
      row.pairing_status === 'revoked'
        ? 'Revoked'
        : 'Authorized — Per-Session Prompt Required',
    pairedAt: String(row.paired_at).slice(0, 19).replace('T', ' '),
    lastHeartbeat: row.last_heartbeat_at
      ? String(row.last_heartbeat_at).slice(0, 19).replace('T', ' ')
      : 'No heartbeat yet',
    consentVersion: 'v1.2.0',
  }));
}

export async function fetchNetworkUsage(): Promise<UsagePoint[]> {
  if (!supabase) throw new Error('Supabase client is not configured.');

  const { data, error } = await supabase
    .from('network_usage')
    .select('bucket_start, rx_bytes, tx_bytes')
    .order('bucket_start', { ascending: true })
    .limit(30);

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    label: String(row.bucket_start).slice(5, 16).replace('T', ' '),
    downloadMb: Math.round((Number(row.rx_bytes) / (1024 * 1024)) * 100) / 100,
    uploadMb: Math.round((Number(row.tx_bytes) / (1024 * 1024)) * 100) / 100,
    connectedDevices: 0,
  }));
}

export async function checkDatabaseTablesHealth(): Promise<{
  ok: boolean;
  error: string | null;
}> {
  if (!supabase) {
    return { ok: false, error: 'Publishable key not configured.' };
  }
  const { error } = await supabase
    .from('wifi_networks')
    .select('id', { count: 'exact', head: true });
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, error: null };
}
