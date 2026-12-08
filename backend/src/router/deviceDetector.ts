import { createHash } from 'node:crypto';
import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DeviceConnectionStatus,
  DhcpLeaseRecord,
  NormalizedNetworkDevice,
} from './types.js';

function makeDeviceId(mac: string | null, ip: string): string {
  const seed = mac ? `mac:${mac}` : `ip:${ip}`;
  return `dev-${createHash('sha256').update(seed).digest('hex').slice(0, 12)}`;
}

/**
 * Combines DHCP leases, router connected-client associations, and ARP/neighbor
 * observations into accurate device statuses without inventing identifiers or
 * marking every DHCP lease as online.
 */
export function correlateObservedDevices(input: {
  leases: DhcpLeaseRecord[];
  connectedClients: ConnectedClientObservation[];
  arpNeighbors: ArpNeighborObservation[];
  previousDevices?: Map<string, NormalizedNetworkDevice>;
  syncTimestamp?: string;
}): NormalizedNetworkDevice[] {
  const syncTimestamp = input.syncTimestamp ?? new Date().toISOString();
  const byMacOrIp = new Map<
    string,
    {
      ip: string | null;
      mac: string | null;
      hostname: string | null;
      lease?: DhcpLeaseRecord;
      client?: ConnectedClientObservation;
      arp?: ArpNeighborObservation;
    }
  >();

  for (const lease of input.leases) {
    const key = lease.macAddress ?? lease.ipAddress;
    const existing = byMacOrIp.get(key) ?? {
      ip: lease.ipAddress,
      mac: lease.macAddress,
      hostname: lease.hostname,
    };
    existing.ip = lease.ipAddress;
    existing.mac = existing.mac ?? lease.macAddress;
    existing.hostname = existing.hostname ?? lease.hostname;
    existing.lease = lease;
    byMacOrIp.set(key, existing);
  }

  for (const client of input.connectedClients) {
    const key = client.macAddress;
    const existing = byMacOrIp.get(key) ?? {
      ip: client.ipAddress,
      mac: client.macAddress,
      hostname: null,
    };
    existing.mac = client.macAddress;
    existing.ip = existing.ip ?? client.ipAddress;
    existing.client = client;
    byMacOrIp.set(key, existing);
  }

  for (const arp of input.arpNeighbors) {
    const key =
      arp.macAddress ??
      Array.from(byMacOrIp.entries()).find(([, v]) => v.ip === arp.ipAddress)?.[0] ??
      arp.ipAddress;

    const existing = byMacOrIp.get(key) ?? {
      ip: arp.ipAddress,
      mac: arp.macAddress,
      hostname: null,
    };
    existing.ip = existing.ip ?? arp.ipAddress;
    existing.mac = existing.mac ?? arp.macAddress;
    existing.arp = arp;
    byMacOrIp.set(key, existing);
  }

  const devices: NormalizedNetworkDevice[] = [];

  for (const entry of byMacOrIp.values()) {
    if (!entry.ip && !entry.mac) continue;
    const ipAddress = entry.ip ?? '0.0.0.0';
    const id = makeDeviceId(entry.mac, ipAddress);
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
      ip_address: ipAddress,
      mac_address: entry.mac,
      hostname: entry.hostname,
      connection_status: connectionStatus,
      source,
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
