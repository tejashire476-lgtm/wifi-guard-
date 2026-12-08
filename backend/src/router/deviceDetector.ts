import { createHash } from 'node:crypto';
import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DeviceConnectionStatus,
  DhcpLeaseRecord,
  NormalizedNetworkDevice,
} from './types.js';

function makeDeviceId(
  mac: string | null,
  clientId: string | null,
  ip: string
): string {
  const seed = mac
    ? `mac:${mac}`
    : clientId
      ? `cid:${clientId}`
      : `ip:${ip}`;
  return `dev-${createHash('sha256').update(seed).digest('hex').slice(0, 12)}`;
}

/**
 * Combines DHCP leases, router connected-client associations, and ARP/neighbor
 * observations into accurate device statuses without inventing identifiers,
 * without merging distinct MAC addresses sharing an IP, and without marking
 * every DHCP lease as online.
 */
export function correlateObservedDevices(input: {
  leases: DhcpLeaseRecord[];
  connectedClients: ConnectedClientObservation[];
  arpNeighbors: ArpNeighborObservation[];
  previousDevices?: Map<string, NormalizedNetworkDevice>;
  syncTimestamp?: string;
  routerId?: string;
  routerName?: string;
}): NormalizedNetworkDevice[] {
  const syncTimestamp = input.syncTimestamp ?? new Date().toISOString();
  const routerId = input.routerId ?? '00000000-0000-4000-8000-000000000001';
  const routerName = input.routerName ?? 'Authorized Primary Router';

  const byIdentityKey = new Map<
    string,
    {
      ip: string | null;
      mac: string | null;
      hostname: string | null;
      clientId: string | null;
      lease?: DhcpLeaseRecord;
      client?: ConnectedClientObservation;
      arp?: ArpNeighborObservation;
    }
  >();

  for (const lease of input.leases) {
    const key = lease.macAddress ? `mac:${lease.macAddress}` : `ip:${lease.ipAddress}`;
    const existing = byIdentityKey.get(key) ?? {
      ip: lease.ipAddress,
      mac: lease.macAddress,
      hostname: lease.hostname,
      clientId: null,
    };
    existing.ip = lease.ipAddress;
    existing.mac = existing.mac ?? lease.macAddress;
    existing.hostname = existing.hostname ?? lease.hostname;
    existing.lease = lease;
    byIdentityKey.set(key, existing);
  }

  for (const client of input.connectedClients) {
    const key = `mac:${client.macAddress}`;
    const existing = byIdentityKey.get(key) ?? {
      ip: client.ipAddress,
      mac: client.macAddress,
      hostname: null,
      clientId: null,
    };
    existing.mac = client.macAddress;
    existing.ip = existing.ip ?? client.ipAddress;
    existing.client = client;
    byIdentityKey.set(key, existing);
  }

  for (const arp of input.arpNeighbors) {
    let key: string;
    if (arp.macAddress) {
      // Never merge different MAC addresses even if they share a historical IP
      key = `mac:${arp.macAddress}`;
    } else {
      const matchedByIp = Array.from(byIdentityKey.entries()).find(
        ([, v]) => v.ip === arp.ipAddress && v.mac === null
      )?.[0];
      key = matchedByIp ?? `ip:${arp.ipAddress}`;
    }

    const existing = byIdentityKey.get(key) ?? {
      ip: arp.ipAddress,
      mac: arp.macAddress,
      hostname: null,
      clientId: null,
    };
    existing.ip = existing.ip ?? arp.ipAddress;
    existing.mac = existing.mac ?? arp.macAddress;
    existing.arp = arp;
    byIdentityKey.set(key, existing);
  }

  const devices: NormalizedNetworkDevice[] = [];

  for (const entry of byIdentityKey.values()) {
    if (!entry.ip && !entry.mac) continue;
    const ipAddress = entry.ip ?? '0.0.0.0';
    const id = makeDeviceId(entry.mac, entry.clientId, ipAddress);
    const prev = input.previousDevices?.get(id);

    const dhcpPresent = Boolean(entry.lease);
    const dhcpStatus = entry.lease?.leaseStatus ?? 'none';
    const routerClientConnected = Boolean(entry.client?.connected);
    const arpReachable = entry.arp?.state === 'reachable';
    const arpObserved = Boolean(entry.arp);

    let connectionStatus: DeviceConnectionStatus = 'unknown';
    let statusReason = 'Insufficient telemetry to confirm live association';

    if (routerClientConnected) {
      connectionStatus = 'online';
      statusReason = 'Confirmed active association via router wireless client list';
    } else if (arpReachable && dhcpStatus !== 'expired') {
      connectionStatus = 'online';
      statusReason = 'Confirmed reachable via ARP/neighbor table';
    } else if (dhcpStatus === 'expired') {
      connectionStatus = 'offline';
      statusReason = 'DHCP lease expired and no active client or ARP reachability';
    } else if (dhcpPresent && !routerClientConnected && !arpReachable) {
      // Critical rule: DHCP lease alone does NOT prove device is online
      connectionStatus = 'unknown';
      statusReason =
        'DHCP lease present, but router client association and ARP reachability unconfirmed';
    } else if (arpObserved && !arpReachable) {
      connectionStatus = 'unknown';
      statusReason = `ARP neighbor state is ${entry.arp?.state ?? 'unknown'}`;
    }

    const source: NormalizedNetworkDevice['source'] =
      entry.client && entry.lease
        ? 'combined'
        : entry.client
          ? 'router'
          : entry.lease && entry.arp
            ? 'combined'
            : entry.lease
              ? 'dhcp_only'
              : 'arp_neighbor';

    devices.push({
      id,
      device_name: entry.hostname ?? prev?.device_name ?? null,
      ip_address: ipAddress,
      mac_address: entry.mac,
      hostname: entry.hostname,
      client_identifier: entry.clientId,
      connection_status: connectionStatus,
      source,
      router_id: routerId,
      router_name: routerName,
      last_seen:
        connectionStatus === 'online'
          ? syncTimestamp
          : (prev?.last_seen ?? null),
      first_detected: prev?.first_detected ?? syncTimestamp,
      last_sync: syncTimestamp,
      evidence: {
        dhcp_lease_present: dhcpPresent,
        dhcp_lease_status: dhcpStatus,
        router_client_connected: routerClientConnected,
        arp_recently_observed: arpObserved,
        status_reason: statusReason,
      },
    });
  }

  return devices;
}
