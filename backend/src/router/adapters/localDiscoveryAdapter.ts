import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DhcpDiscoveryResult,
  RouterAdapter,
  RouterCapabilities,
  RouterConnectionTestResult,
  RouterInterfaceInfo,
} from '../types.js';
import { normalizeIpAddress, normalizeMacAddress } from '../validators.js';

const execFileAsync = promisify(execFile);

/**
 * Parses Windows `arp -a` or Linux `ip -j neigh show` output without shell interpolation.
 */
export function parseWindowsArpOutput(stdout: string): ArpNeighborObservation[] {
  const results: ArpNeighborObservation[] = [];
  let currentInterface: string | null = null;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const ifaceMatch = /^Interface:\s+(\S+)/i.exec(line);
    if (ifaceMatch) {
      currentInterface = normalizeIpAddress(ifaceMatch[1]) ?? ifaceMatch[1]!;
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const ip = normalizeIpAddress(parts[0]);
      const mac = normalizeMacAddress(parts[1]);
      const typeWord = parts[2]?.toLowerCase() ?? '';
      if (!ip || !mac) continue;
      // Only include dynamic / static unicast neighbor entries
      if (ip.startsWith('224.') || ip.startsWith('239.') || ip === '255.255.255.255') {
        continue;
      }

      results.push({
        ipAddress: ip,
        macAddress: mac,
        interfaceName: currentInterface,
        state: typeWord === 'dynamic' ? 'reachable' : 'stale',
      });
    }
  }

  return results;
}

export class LocalDiscoveryAdapter implements RouterAdapter {
  public readonly integrationType = 'local_os_discovery' as const;

  public async testConnection(): Promise<RouterConnectionTestResult> {
    const checkedAt = new Date().toISOString();
    const start = Date.now();
    try {
      const neighbors = await this.getArpNeighbors();
      return {
        reachable: true,
        authenticated: true,
        status: 'connected',
        latencyMs: Date.now() - start,
        message: `Local OS ARP/neighbor discovery available (${neighbors.length} neighbor entries).`,
        checkedAt,
      };
    } catch (err) {
      return {
        reachable: false,
        authenticated: false,
        status: 'error',
        latencyMs: null,
        message:
          err instanceof Error
            ? err.message
            : 'Local OS neighbor discovery failed',
        checkedAt,
      };
    }
  }

  public async getCapabilities(): Promise<RouterCapabilities> {
    return {
      dhcpLeases: false,
      connectedClients: false,
      interfaceStatus: false,
      arpNeighbors: true,
      trafficStats: false,
      captivePortal: false,
      unsupportedReasons: [
        'Local OS discovery reads local ARP/neighbor cache only; DHCP lease tables and Wi-Fi association stats require OpenWrt.',
      ],
    };
  }

  public async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    return {
      leases: [],
      warnings: ['DHCP leases unavailable in local OS discovery mode'],
      sourceAvailable: false,
    };
  }

  public async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    return [];
  }

  public async getArpNeighbors(): Promise<ArpNeighborObservation[]> {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('arp', ['-a'], {
        timeout: 4000,
        maxBuffer: 256 * 1024,
      });
      return parseWindowsArpOutput(stdout);
    }

    const { stdout } = await execFileAsync('ip', ['-j', 'neigh', 'show'], {
      timeout: 4000,
      maxBuffer: 256 * 1024,
    });
    const parsed = JSON.parse(stdout) as Array<{
      dst?: unknown;
      lladdr?: unknown;
      dev?: unknown;
      state?: unknown[];
    }>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry): ArpNeighborObservation | null => {
        const ip = normalizeIpAddress(entry.dst);
        const mac = normalizeMacAddress(entry.lladdr);
        if (!ip || !mac) return null;
        const states = Array.isArray(entry.state)
          ? entry.state.map((s) => String(s).toUpperCase())
          : [];
        return {
          ipAddress: ip,
          macAddress: mac,
          interfaceName: typeof entry.dev === 'string' ? entry.dev : null,
          state: states.includes('REACHABLE')
            ? 'reachable'
            : states.includes('STALE')
              ? 'stale'
              : 'unknown',
        };
      })
      .filter((v): v is ArpNeighborObservation => v !== null);
  }

  public async getInterfaceStatus(): Promise<RouterInterfaceInfo[]> {
    return [];
  }
}
