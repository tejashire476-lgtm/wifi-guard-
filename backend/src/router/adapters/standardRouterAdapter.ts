import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DhcpDiscoveryResult,
  DhcpLeaseRecord,
  RouterAdapter,
  RouterCapabilities,
  RouterConnectionTestResult,
  RouterInterfaceInfo,
} from '../types.js';
import {
  normalizeIpAddress,
  parseImportedDhcpLeases,
  validateSafeRouterUrl,
} from '../validators.js';

export interface StandardRouterConfig {
  routerIp: string;
  officialApiUrl?: string | null;
}

/**
 * Standard Router Adapter:
 * Supports manual gateway configuration, read-only reachability verification,
 * and manual DHCP lease export/import while honestly reporting unsupported features.
 */
export class StandardRouterAdapter implements RouterAdapter {
  public readonly integrationType = 'standard_router' as const;
  private readonly config: StandardRouterConfig;
  private importedLeases: DhcpLeaseRecord[] = [];
  private importWarnings: string[] = [];

  constructor(config: StandardRouterConfig) {
    this.config = config;
  }

  public importLeases(
    entries: Array<{
      ipAddress?: unknown;
      macAddress?: unknown;
      hostname?: unknown;
      expiresAt?: unknown;
    }>
  ) {
    const parsed = parseImportedDhcpLeases(entries);
    this.importedLeases = parsed.leases;
    this.importWarnings = parsed.warnings;
    return parsed;
  }

  public async testConnection(): Promise<RouterConnectionTestResult> {
    const checkedAt = new Date().toISOString();
    const validIp = normalizeIpAddress(this.config.routerIp);
    if (!validIp) {
      return {
        reachable: false,
        authenticated: false,
        status: 'error',
        latencyMs: null,
        message: 'Invalid router IP address configured.',
        checkedAt,
      };
    }

    const targetUrl =
      this.config.officialApiUrl?.trim() || `http://${validIp}/`;
    const start = Date.now();
    try {
      const safeUrl = validateSafeRouterUrl(targetUrl);
      const response = await fetch(safeUrl.toString(), {
        method: 'HEAD',
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
      });
      return {
        reachable: true,
        authenticated: response.ok,
        status: 'connected',
        latencyMs: Date.now() - start,
        message: `Standard router gateway ${validIp} responded (HTTP ${response.status}).`,
        checkedAt,
      };
    } catch (err) {
      return {
        reachable: false,
        authenticated: false,
        status: 'disconnected',
        latencyMs: null,
        message:
          err instanceof Error
            ? `Router ${validIp} unreachable: ${err.message}`
            : `Router ${validIp} unreachable`,
        checkedAt,
      };
    }
  }

  public async getCapabilities(): Promise<RouterCapabilities> {
    return {
      dhcpLeases: this.importedLeases.length > 0,
      connectedClients: false,
      interfaceStatus: false,
      arpNeighbors: false,
      trafficStats: false,
      captivePortal: false,
      unsupportedReasons: [
        'Standard consumer router does not expose an authorized live DHCP or hostapd API; manual DHCP lease import is supported.',
        'Per-client Wi-Fi association state and traffic counters require an OpenWrt-compatible router.',
      ],
    };
  }

  public async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    return {
      leases: this.importedLeases,
      warnings: this.importWarnings,
      sourceAvailable: this.importedLeases.length > 0,
    };
  }

  public async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    return [];
  }

  public async getArpNeighbors(): Promise<ArpNeighborObservation[]> {
    return [];
  }

  public async getInterfaceStatus(): Promise<RouterInterfaceInfo[]> {
    return [];
  }
}
