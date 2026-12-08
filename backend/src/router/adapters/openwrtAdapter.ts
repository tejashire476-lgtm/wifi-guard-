import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';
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
  normalizeMacAddress,
  parseDnsmasqLeases,
  sanitizeHostname,
} from '../validators.js';

const execFileAsync = promisify(execFile);

export interface OpenWrtUbusConfig {
  mode: 'openwrt_ubus';
  ubusUrl: string;
  username: string;
  password: string;
  timeoutMs?: number;
}

export interface OpenWrtSshConfig {
  mode: 'openwrt_ssh';
  host: string;
  port: number;
  username: string;
  privateKeyPath: string;
  knownHostsPath: string;
  timeoutMs?: number;
}

export type OpenWrtAdapterConfig = OpenWrtUbusConfig | OpenWrtSshConfig;

const SAFE_SSH_USER = /^[a-zA-Z0-9._-]{1,32}$/;

export class OpenWrtRouterAdapter implements RouterAdapter {
  public readonly integrationType;
  private readonly config: OpenWrtAdapterConfig;

  constructor(config: OpenWrtAdapterConfig) {
    this.config = config;
    this.integrationType = config.mode;
  }

  private async ubusLogin(): Promise<string> {
    if (this.config.mode !== 'openwrt_ubus') {
      throw new Error('Not configured for ubus mode');
    }
    const res = await this.callUbusRaw('00000000000000000000000000000000', 'session', 'login', {
      username: this.config.username,
      password: this.config.password,
    });

    const sessionId =
      typeof res === 'object' &&
      res !== null &&
      'ubus_rpc_session' in res &&
      typeof (res as { ubus_rpc_session?: unknown }).ubus_rpc_session === 'string'
        ? (res as { ubus_rpc_session: string }).ubus_rpc_session
        : null;

    if (!sessionId) {
      throw new Error('Invalid OpenWrt ubus credentials or missing RPC session');
    }
    return sessionId;
  }

  private async callUbusRaw(
    sessionId: string,
    objectName: string,
    methodName: string,
    params: Record<string, unknown>
  ): Promise<unknown> {
    if (this.config.mode !== 'openwrt_ubus') {
      throw new Error('Not configured for ubus mode');
    }

    const parsedUrl = new URL(this.config.ubusUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Invalid OpenWrt ubus URL protocol');
    }

    const response = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'call',
        params: [sessionId, objectName, methodName, params],
      }),
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 5000),
    });

    if (response.status === 401 || response.status === 403) {
      throw new Error('Unauthorized OpenWrt ubus request (invalid credentials)');
    }
    if (!response.ok) {
      throw new Error(`OpenWrt ubus HTTP error: ${response.status}`);
    }

    const payload = (await response.json()) as {
      error?: { message?: string };
      result?: unknown[];
    };

    if (payload.error) {
      throw new Error(payload.error.message ?? 'OpenWrt ubus RPC error');
    }

    const tuple = Array.isArray(payload.result) ? payload.result : [];
    const statusCode = tuple[0];
    if (statusCode === 6) {
      throw new Error('OpenWrt ubus permission denied');
    }
    if (statusCode !== 0) {
      throw new Error(`OpenWrt ubus call failed with status ${String(statusCode)}`);
    }
    return tuple[1] ?? {};
  }

  private async runSafeSshReadOnly(remoteCommand: string): Promise<string> {
    if (this.config.mode !== 'openwrt_ssh') {
      throw new Error('Not configured for SSH mode');
    }

    const host = normalizeIpAddress(this.config.host) ?? this.config.host.trim();
    if (!host || !/^[a-zA-Z0-9.:_-]+$/.test(host)) {
      throw new Error('Invalid router SSH host');
    }
    if (!SAFE_SSH_USER.test(this.config.username)) {
      throw new Error('Invalid router SSH username');
    }
    if (!fs.existsSync(this.config.privateKeyPath)) {
      throw new Error('Router SSH private key file does not exist');
    }
    if (!fs.existsSync(this.config.knownHostsPath)) {
      throw new Error(
        'Router SSH known_hosts file is required for strict host-key verification'
      );
    }

    const ALLOWED_COMMANDS = new Set([
      'cat /tmp/dhcp.leases',
      'ubus call network.interface dump',
      'ip -j neigh show',
      'iwinfo',
    ]);
    if (!ALLOWED_COMMANDS.has(remoteCommand)) {
      throw new Error('Blocked non-allowlisted SSH command');
    }

    const args = [
      '-p',
      String(this.config.port),
      '-i',
      this.config.privateKeyPath,
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      `UserKnownHostsFile=${this.config.knownHostsPath}`,
      '-o',
      'ConnectTimeout=5',
      `${this.config.username}@${host}`,
      remoteCommand,
    ];

    const { stdout } = await execFileAsync('ssh', args, {
      timeout: this.config.timeoutMs ?? 7000,
      maxBuffer: 512 * 1024,
    });
    return stdout;
  }

  public async testConnection(): Promise<RouterConnectionTestResult> {
    const start = Date.now();
    const checkedAt = new Date().toISOString();

    try {
      if (this.config.mode === 'openwrt_ubus') {
        const sid = await this.ubusLogin();
        await this.callUbusRaw(sid, 'system', 'board', {});
        return {
          reachable: true,
          authenticated: true,
          status: 'connected',
          latencyMs: Date.now() - start,
          message: 'Connected to OpenWrt router via ubus RPC.',
          checkedAt,
        };
      }

      await this.runSafeSshReadOnly('ubus call network.interface dump');
      return {
        reachable: true,
        authenticated: true,
        status: 'connected',
        latencyMs: Date.now() - start,
        message: 'Connected to OpenWrt router via host-key-verified SSH.',
        checkedAt,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Router connection failed';
      const isAuthFailure = /credential|unauthorized|permission denied|auth/i.test(msg);
      return {
        reachable: isAuthFailure,
        authenticated: false,
        status: isAuthFailure ? 'unauthorized' : 'disconnected',
        latencyMs: null,
        message: msg,
        checkedAt,
      };
    }
  }

  public async getCapabilities(): Promise<RouterCapabilities> {
    return {
      dhcpLeases: true,
      connectedClients: this.config.mode === 'openwrt_ubus',
      interfaceStatus: true,
      arpNeighbors: true,
      trafficStats: false,
      captivePortal: false,
      unsupportedReasons:
        this.config.mode === 'openwrt_ssh'
          ? ['Wireless hostapd client list requires ubus mode or iwinfo parser']
          : [],
    };
  }

  public async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    if (this.config.mode === 'openwrt_ssh') {
      const raw = await this.runSafeSshReadOnly('cat /tmp/dhcp.leases');
      const parsed = parseDnsmasqLeases(raw, Date.now(), 'openwrt_ssh');
      return {
        leases: parsed.leases,
        warnings: parsed.warnings,
        sourceAvailable: true,
      };
    }

    const sid = await this.ubusLogin();
    const result = (await this.callUbusRaw(sid, 'luci-rpc', 'getDHCPLeases', {})) as {
      dhcp_leases?: Array<{
        ipaddr?: unknown;
        macaddr?: unknown;
        hostname?: unknown;
        expires?: unknown;
      }>;
    };

    const rows = Array.isArray(result.dhcp_leases) ? result.dhcp_leases : [];
    const warnings: string[] = [];
    const deduped = new Map<string, DhcpLeaseRecord>();

    for (const row of rows) {
      const ip = normalizeIpAddress(row.ipaddr);
      const mac = normalizeMacAddress(row.macaddr);
      if (!ip) {
        warnings.push('Skipped ubus DHCP lease with invalid IP address');
        continue;
      }
      if (!mac) {
        warnings.push(`Skipped ubus DHCP lease with invalid MAC (${ip})`);
        continue;
      }

      const expiresSec = typeof row.expires === 'number' ? row.expires : null;
      const leaseExpiresAt =
        expiresSec && expiresSec > 0
          ? new Date(Date.now() + expiresSec * 1000).toISOString()
          : null;
      const leaseStatus: DhcpLeaseRecord['leaseStatus'] =
        expiresSec === null
          ? 'unknown'
          : expiresSec > 0 || expiresSec === -1
            ? 'active'
            : 'expired';

      deduped.set(`${mac}|${ip}`, {
        ipAddress: ip,
        macAddress: mac,
        hostname: sanitizeHostname(row.hostname),
        leaseExpiresAt,
        leaseStatus,
        rawSource: 'openwrt_ubus',
      });
    }

    return {
      leases: Array.from(deduped.values()),
      warnings,
      sourceAvailable: true,
    };
  }

  public async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    if (this.config.mode !== 'openwrt_ubus') {
      return [];
    }

    const sid = await this.ubusLogin();
    const listRaw = (await this.callUbusRaw(sid, 'uci', 'get', {
      config: 'wireless',
    })) as { values?: Record<string, { ifname?: string }> };

    const observations: ConnectedClientObservation[] = [];
    const ifaces = Object.values(listRaw?.values ?? {})
      .map((v) => v.ifname)
      .filter((v): v is string => typeof v === 'string' && v.length > 0);

    for (const iface of ifaces) {
      try {
        const res = (await this.callUbusRaw(
          sid,
          `hostapd.${iface}`,
          'get_clients',
          {}
        )) as { clients?: Record<string, { signal?: number }> };

        for (const [rawMac, info] of Object.entries(res.clients ?? {})) {
          const mac = normalizeMacAddress(rawMac);
          if (!mac) continue;
          observations.push({
            macAddress: mac,
            ipAddress: null,
            interfaceName: iface,
            signalDbm: typeof info?.signal === 'number' ? info.signal : null,
            connected: true,
          });
        }
      } catch {
        // Ignore individual wireless interface if down
      }
    }

    return observations;
  }

  public async getArpNeighbors(): Promise<ArpNeighborObservation[]> {
    if (this.config.mode !== 'openwrt_ssh') {
      return [];
    }

    const raw = await this.runSafeSshReadOnly('ip -j neigh show');
    const parsed = JSON.parse(raw) as Array<{
      dst?: unknown;
      lladdr?: unknown;
      dev?: unknown;
      state?: unknown[];
    }>;

    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry): ArpNeighborObservation | null => {
        const ip = normalizeIpAddress(entry.dst);
        if (!ip) return null;
        const states = Array.isArray(entry.state)
          ? entry.state.map((s) => String(s).toUpperCase())
          : [];
        const state: ArpNeighborObservation['state'] = states.includes('REACHABLE')
          ? 'reachable'
          : states.includes('STALE') || states.includes('DELAY')
            ? 'stale'
            : states.includes('INCOMPLETE')
              ? 'incomplete'
              : 'unknown';

        return {
          ipAddress: ip,
          macAddress: normalizeMacAddress(entry.lladdr),
          interfaceName: typeof entry.dev === 'string' ? entry.dev : null,
          state,
        };
      })
      .filter((v): v is ArpNeighborObservation => v !== null);
  }

  public async getInterfaceStatus(): Promise<RouterInterfaceInfo[]> {
    const raw =
      this.config.mode === 'openwrt_ssh'
        ? JSON.parse(await this.runSafeSshReadOnly('ubus call network.interface dump'))
        : await this.callUbusRaw(
            await this.ubusLogin(),
            'network.interface',
            'dump',
            {}
          );

    const list = (raw as { interface?: Array<Record<string, unknown>> })?.interface;
    if (!Array.isArray(list)) return [];

    return list.map((item) => {
      const addrs = Array.isArray(item['ipv4-address'])
        ? (item['ipv4-address'] as Array<{ address?: unknown }>)
        : [];
      return {
        name: String(item.interface ?? 'unknown'),
        up: Boolean(item.up),
        ipv4Address: normalizeIpAddress(addrs[0]?.address),
        device: typeof item.l3_device === 'string' ? item.l3_device : null,
      };
    });
  }
}
