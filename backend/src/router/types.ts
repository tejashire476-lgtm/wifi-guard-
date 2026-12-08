export type RouterIntegrationType =
  | 'openwrt_ubus'
  | 'openwrt_ssh'
  | 'standard_router'
  | 'local_os_discovery'
  | 'not_configured';

export type RouterConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'unauthorized'
  | 'not_configured'
  | 'error';

export type DeviceConnectionStatus = 'online' | 'offline' | 'unknown';

export interface RouterCapabilities {
  dhcpLeases: boolean;
  connectedClients: boolean;
  interfaceStatus: boolean;
  arpNeighbors: boolean;
  trafficStats: boolean;
  captivePortal: boolean;
  unsupportedReasons: string[];
}

export interface RouterConfigurationPublic {
  id: string;
  routerName: string;
  routerIp: string | null;
  routerBrand: string;
  routerModel: string;
  integrationType: RouterIntegrationType;
  connectionStatus: RouterConnectionStatus;
  configurationStatus: 'configured' | 'draft' | 'invalid' | 'not_configured';
  pollingIntervalSeconds: number;
  lastSuccessfulSync: string | null;
  lastFailedSync: string | null;
  lastError: string | null;
  syncStatus: 'idle' | 'syncing' | 'success' | 'failed' | 'not_configured';
  hardwareVerified: boolean;
}

export interface DhcpLeaseRecord {
  ipAddress: string;
  macAddress: string | null;
  hostname: string | null;
  leaseExpiresAt: string | null;
  leaseStatus: 'active' | 'expired' | 'unknown';
  rawSource: 'openwrt_ubus' | 'openwrt_ssh' | 'standard_export' | 'fixture';
}

export interface ConnectedClientObservation {
  macAddress: string;
  ipAddress: string | null;
  interfaceName: string | null;
  signalDbm: number | null;
  connected: boolean;
}

export interface ArpNeighborObservation {
  ipAddress: string;
  macAddress: string | null;
  interfaceName: string | null;
  state: 'reachable' | 'stale' | 'incomplete' | 'unknown';
}

export interface RouterInterfaceInfo {
  name: string;
  up: boolean;
  ipv4Address: string | null;
  device: string | null;
}

export interface DeviceStatusEvidence {
  dhcp_lease_present: boolean;
  dhcp_lease_status: 'active' | 'expired' | 'unknown' | 'none';
  router_client_connected: boolean;
  arp_recently_observed: boolean;
  status_reason: string;
}

export interface NormalizedNetworkDevice {
  id: string;
  device_name: string | null;
  ip_address: string;
  mac_address: string | null;
  hostname: string | null;
  client_identifier: string | null;
  connection_status: DeviceConnectionStatus;
  source: 'router' | 'dhcp_only' | 'arp_neighbor' | 'combined';
  router_id: string;
  router_name: string;
  last_seen: string | null;
  first_detected: string;
  last_sync: string;
  evidence: DeviceStatusEvidence;
}

export interface DeviceConnectionEventRecord {
  id: string;
  deviceId: string;
  routerId: string;
  eventType: 'discovered' | 'online' | 'offline' | 'status_changed' | 'removed';
  previousStatus: DeviceConnectionStatus | null;
  newStatus: DeviceConnectionStatus;
  ipAddress: string;
  macAddress: string | null;
  source: string;
  reason: string;
  occurredAt: string;
}

export interface DeviceObservationRecord {
  id: string;
  deviceId: string;
  routerId: string;
  observedIp: string;
  observedMac: string | null;
  observedHostname: string | null;
  connectionStatus: DeviceConnectionStatus;
  source: string;
  evidence: DeviceStatusEvidence;
  observedAt: string;
}

export interface RouterConnectionTestResult {
  reachable: boolean;
  authenticated: boolean;
  status: RouterConnectionStatus;
  latencyMs: number | null;
  message: string;
  checkedAt: string;
}

export interface DhcpDiscoveryResult {
  leases: DhcpLeaseRecord[];
  warnings: string[];
  sourceAvailable: boolean;
}

export interface RouterAdapter {
  readonly integrationType: RouterIntegrationType;
  testConnection(): Promise<RouterConnectionTestResult>;
  getCapabilities(): Promise<RouterCapabilities>;
  getDhcpLeases(): Promise<DhcpDiscoveryResult>;
  getConnectedClients(): Promise<ConnectedClientObservation[]>;
  getArpNeighbors(): Promise<ArpNeighborObservation[]>;
  getInterfaceStatus(): Promise<RouterInterfaceInfo[]>;
}
