import http from 'node:http';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { parseWindowsArpOutput } from '../src/router/adapters/localDiscoveryAdapter.js';
import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DhcpDiscoveryResult,
  RouterAdapter,
  RouterCapabilities,
  RouterConnectionTestResult,
  RouterInterfaceInfo,
} from '../src/router/types.js';
import { parseDnsmasqLeases } from '../src/router/validators.js';
import { auditService } from '../src/services/auditService.js';
import { ROLE_PERMISSIONS } from '../src/services/authService.js';
import { RouterSyncService } from '../src/services/routerSyncService.js';
import { createSocketServer } from '../src/sockets/socketServer.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'phase5-admin-token-000000000001': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p5-admin',
  },
  'phase5-operator-token-000000002': {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'operator@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p5-op',
  },
  'phase5-viewer-token-00000000003': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p5-viewer',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid token');
  return user;
};

class ControlledFixtureAdapter implements RouterAdapter {
  public readonly integrationType = 'openwrt_ubus' as const;
  public mode: 'ok' | 'unavailable' | 'bad_auth' | 'empty_dhcp' = 'ok';
  public delayMs = 0;

  async testConnection(): Promise<RouterConnectionTestResult> {
    if (this.delayMs > 0) {
      await new Promise((r) => setTimeout(r, this.delayMs));
    }
    const checkedAt = new Date().toISOString();
    if (this.mode === 'unavailable') {
      return {
        reachable: false,
        authenticated: false,
        status: 'disconnected',
        latencyMs: null,
        message: 'Router 192.168.10.1 timed out',
        checkedAt,
      };
    }
    if (this.mode === 'bad_auth') {
      return {
        reachable: true,
        authenticated: false,
        status: 'unauthorized',
        latencyMs: 14,
        message: 'Invalid OpenWrt ubus credentials',
        checkedAt,
      };
    }
    return {
      reachable: true,
      authenticated: true,
      status: 'connected',
      latencyMs: 8,
      message: 'Connected to OpenWrt fixture router',
      checkedAt,
    };
  }

  async getCapabilities(): Promise<RouterCapabilities> {
    return {
      dhcpLeases: true,
      connectedClients: true,
      interfaceStatus: true,
      arpNeighbors: true,
      trafficStats: false,
      captivePortal: false,
      unsupportedReasons: [],
    };
  }

  async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    if (this.mode === 'empty_dhcp') {
      return {
        leases: [],
        warnings: ['No DHCP leases found'],
        sourceAvailable: false,
      };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const rawDnsmasq = [
      // Active lease + connected client -> online
      `${nowSec + 3600} aa:bb:cc:dd:ee:01 192.168.10.10 pixel-8-pro *`,
      // Duplicate MAC/IP (expired first, active second -> deduplicated to active)
      `${nowSec - 120} aa:bb:cc:dd:ee:01 192.168.10.10 pixel-8-pro *`,
      // Missing hostname (*) + active lease ONLY (no client/ARP) -> status MUST be 'unknown'
      `${nowSec + 3600} aa:bb:cc:dd:ee:02 192.168.10.11 * *`,
      // Expired lease and not connected -> status MUST be 'offline'
      `${nowSec - 600} aa:bb:cc:dd:ee:03 192.168.10.12 old-tablet *`,
      // Invalid MAC & invalid IP -> safely rejected with warnings
      `${nowSec + 3600} 00:00:00:00:00:00 192.168.10.13 bad-mac *`,
      `${nowSec + 3600} aa:bb:cc:dd:ee:04 999.999.1.1 bad-ip *`,
    ].join('\n');

    const parsed = parseDnsmasqLeases(rawDnsmasq, Date.now(), 'fixture');
    return {
      leases: parsed.leases,
      warnings: parsed.warnings,
      sourceAvailable: true,
    };
  }

  async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    if (this.mode === 'empty_dhcp') return [];
    return [
      {
        macAddress: 'AA:BB:CC:DD:EE:01',
        ipAddress: '192.168.10.10',
        interfaceName: 'phy0-ap0',
        signalDbm: -49,
        connected: true,
      },
    ];
  }

  async getArpNeighbors(): Promise<ArpNeighborObservation[]> {
    return [];
  }

  async getInterfaceStatus(): Promise<RouterInterfaceInfo[]> {
    return [
      { name: 'lan', up: true, ipv4Address: '192.168.10.1', device: 'br-lan' },
    ];
  }
}

describe('Phase 5: Real Wi-Fi Router Integration, DHCP, Device Detection, APIs & WebSockets', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    auditService.clearForTests();
  });

  function setupTestServer() {
    const fixture = new ControlledFixtureAdapter();
    const routerService = new RouterSyncService(fixture);
    routerService.setAdapterForTests(fixture, '192.168.10.1');

    const { app } = createApp({
      tokenVerifier: verifier,
      routerService,
      config: {
        nodeEnv: 'test',
        corsAllowedOrigins: ['http://localhost:5173'],
        rateLimitWindowMs: 60_000,
        rateLimitMax: 200,
        authRateLimitMax: 30,
        routerIntegrationMode: 'openwrt_ubus',
      },
    });

    return { app, fixture, routerService };
  }

  it('parses DHCP leases handling missing hostname, expired leases, duplicates, invalid MACs and IPs', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const sample = [
      `${nowSec + 1800} aa-bb-cc-dd-ee-10 192.168.1.50 * 01:aa`,
      `${nowSec - 300} aa:bb:cc:dd:ee:11 192.168.1.51 expired-host *`,
      `${nowSec - 100} aa:bb:cc:dd:ee:10 192.168.1.50 * *`,
      `${nowSec + 1800} zz:zz:zz:zz:zz:zz 192.168.1.52 invalid-mac *`,
      `${nowSec + 1800} aa:bb:cc:dd:ee:12 not-an-ip invalid-ip *`,
    ].join('\n');

    const result = parseDnsmasqLeases(sample);
    expect(result.leases).toHaveLength(2);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);

    const active = result.leases.find((l) => l.ipAddress === '192.168.1.50');
    expect(active?.macAddress).toBe('AA:BB:CC:DD:EE:10');
    expect(active?.hostname).toBeNull();
    expect(active?.leaseStatus).toBe('active');

    const expired = result.leases.find((l) => l.ipAddress === '192.168.1.51');
    expect(expired?.leaseStatus).toBe('expired');
  });

  it('parses Windows OS ARP neighbor table safely without inventing devices', () => {
    const arpSample = [
      'Interface: 192.168.10.20 --- 0x8',
      '  Internet Address      Physical Address      Type',
      '  192.168.10.1          a4-77-33-91-2b-0e     dynamic',
      '  192.168.10.255        ff-ff-ff-ff-ff-ff     static',
      '  224.0.0.22            01-00-5e-00-00-16     static',
    ].join('\n');

    const entries = parseWindowsArpOutput(arpSample);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      ipAddress: '192.168.10.1',
      macAddress: 'A4:77:33:91:2B:0E',
      interfaceName: '192.168.10.20',
      state: 'reachable',
    });
  });

  it('synchronizes authorized router, separates online/offline/unknown accurately, and never exposes secrets', async () => {
    const { app } = setupTestServer();

    const syncRes = await request(app)
      .post('/api/router/sync')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.summary).toEqual({
      total: 3,
      online: 1,
      offline: 1,
      unknown: 1,
    });

    const devicesRes = await request(app)
      .get('/api/router/devices')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');

    expect(devicesRes.status).toBe(200);
    const list = devicesRes.body.data.devices as Array<{
      ip_address: string;
      hostname: string | null;
      connection_status: string;
    }>;

    // Connected client -> online
    expect(
      list.find((d) => d.ip_address === '192.168.10.10')?.connection_status
    ).toBe('online');
    // Active DHCP lease WITHOUT client/ARP confirmation -> unknown (NOT falsely online)
    const dhcpOnly = list.find((d) => d.ip_address === '192.168.10.11');
    expect(dhcpOnly?.hostname).toBeNull();
    expect(dhcpOnly?.connection_status).toBe('unknown');
    // Expired DHCP lease -> offline
    expect(
      list.find((d) => d.ip_address === '192.168.10.12')?.connection_status
    ).toBe('offline');

    const leasesRes = await request(app)
      .get('/api/router/dhcp-leases')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');
    expect(leasesRes.status).toBe(200);
    expect(leasesRes.body.data.leases).toHaveLength(3);
    expect(leasesRes.body.data.warnings.length).toBeGreaterThanOrEqual(2);

    const configRes = await request(app)
      .get('/api/router/configuration')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');
    expect(configRes.status).toBe(200);
    expect(configRes.body.data.password).toBeUndefined();
    expect(configRes.body.data.privateKey).toBeUndefined();
  });

  it('handles unavailable router, invalid credentials, missing DHCP info, and router reconnection', async () => {
    const { app, fixture } = setupTestServer();

    // 1. Router unavailable
    fixture.mode = 'unavailable';
    const testUnavail = await request(app)
      .post('/api/router/test-connection')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');
    expect(testUnavail.status).toBe(200);
    expect(testUnavail.body.data.status).toBe('disconnected');

    // 2. Invalid credentials
    fixture.mode = 'bad_auth';
    const testBadAuth = await request(app)
      .post('/api/router/test-connection')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');
    expect(testBadAuth.status).toBe(200);
    expect(testBadAuth.body.data.status).toBe('unauthorized');
    expect(testBadAuth.body.data.authenticated).toBe(false);

    // 3. Router reconnection + missing DHCP info
    fixture.mode = 'empty_dhcp';
    const syncEmpty = await request(app)
      .post('/api/router/sync')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');
    expect(syncEmpty.status).toBe(200);
    expect(syncEmpty.body.data.devices).toHaveLength(0);

    // 4. Reconnect with full data
    fixture.mode = 'ok';
    const syncRecovered = await request(app)
      .post('/api/router/sync')
      .set('Authorization', 'Bearer phase5-operator-token-000000002');
    expect(syncRecovered.status).toBe(200);
    expect(syncRecovered.body.data.summary.total).toBe(3);
  });

  it('prevents overlapping sync jobs (409 Conflict) and rejects invalid router IP (422)', async () => {
    const { app, fixture } = setupTestServer();

    // Invalid router IP
    const badIp = await request(app)
      .patch('/api/router/configuration')
      .set('Authorization', 'Bearer phase5-admin-token-000000000001')
      .send({ routerIp: '999.invalid.ip;rm -rf /' });
    expect(badIp.status).toBe(422);

    // Overlapping sync mutex check
    fixture.delayMs = 150;
    const [first, second] = await Promise.all([
      request(app)
        .post('/api/router/sync')
        .set('Authorization', 'Bearer phase5-operator-token-000000002'),
      new Promise<request.Response>((resolve) => {
        setTimeout(() => {
          void request(app)
            .post('/api/router/sync')
            .set('Authorization', 'Bearer phase5-operator-token-000000002')
            .then(resolve);
        }, 30);
      }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
  });

  it('enforces RBAC on /api/router/* endpoints and Standard Router DHCP import', async () => {
    const { app } = setupTestServer();

    // Viewer can inspect status & capabilities
    const viewerStatus = await request(app)
      .get('/api/router/status')
      .set('Authorization', 'Bearer phase5-viewer-token-00000000003');
    expect(viewerStatus.status).toBe(200);

    const viewerCap = await request(app)
      .get('/api/router/capabilities')
      .set('Authorization', 'Bearer phase5-viewer-token-00000000003');
    expect(viewerCap.status).toBe(200);

    // Viewer is restricted from devices, sync, and configuration
    const viewerSync = await request(app)
      .post('/api/router/sync')
      .set('Authorization', 'Bearer phase5-viewer-token-00000000003');
    expect(viewerSync.status).toBe(403);

    const viewerDevices = await request(app)
      .get('/api/router/devices')
      .set('Authorization', 'Bearer phase5-viewer-token-00000000003');
    expect(viewerDevices.status).toBe(403);

    // Operator cannot update router configuration (Admin only)
    const opUpdate = await request(app)
      .patch('/api/router/configuration')
      .set('Authorization', 'Bearer phase5-operator-token-000000002')
      .send({ routerName: 'Unauthorized Change' });
    expect(opUpdate.status).toBe(403);

    // Admin can switch to Standard Router and import DHCP export safely
    const adminUpdate = await request(app)
      .patch('/api/router/configuration')
      .set('Authorization', 'Bearer phase5-admin-token-000000000001')
      .send({ integrationType: 'standard_router', routerIp: '192.168.1.1' });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.data.integrationType).toBe('standard_router');

    const importRes = await request(app)
      .post('/api/router/dhcp-import')
      .set('Authorization', 'Bearer phase5-operator-token-000000002')
      .send({
        leases: [
          {
            ipAddress: '192.168.1.25',
            macAddress: 'AA:BB:CC:11:22:33',
            hostname: 'imported-printer',
          },
        ],
      });
    expect(importRes.status).toBe(200);
    expect(importRes.body.data.leases).toHaveLength(1);
  });

  it('broadcasts verified WebSocket device:online and network:status events on router sync', async () => {
    const { app, routerService } = setupTestServer();
    const httpServer = http.createServer(app);
    const hub = createSocketServer({
      httpServer,
      corsAllowedOrigins: ['http://localhost:5173'],
      tokenVerifier: verifier,
    });
    routerService.attachSocketHub(hub);

    await new Promise<void>((resolve) =>
      httpServer.listen(0, '127.0.0.1', resolve)
    );
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    let operatorSocket: ClientSocket | null = null;
    try {
      operatorSocket = createSocketClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token: 'phase5-operator-token-000000002' },
        reconnection: false,
      });

      await new Promise<void>((resolve) => {
        operatorSocket!.on('connection:status', () => resolve());
      });

      const deviceOnlinePromise = new Promise<{ deviceId: string }>((resolve) => {
        operatorSocket!.on('device:online', (payload) => resolve(payload));
      });
      const networkStatusPromise = new Promise<{ routerIntegration: string }>(
        (resolve) => {
          operatorSocket!.on('network:status', (payload) => resolve(payload));
        }
      );

      const syncRes = await request(app)
        .post('/api/router/sync')
        .set('Authorization', 'Bearer phase5-operator-token-000000002');
      expect(syncRes.status).toBe(200);

      const [devEvt, netEvt] = await Promise.all([
        deviceOnlinePromise,
        networkStatusPromise,
      ]);
      expect(devEvt.deviceId).toMatch(/^dev-/);
      expect(netEvt.routerIntegration).toBe('openwrt_ubus');
    } finally {
      operatorSocket?.disconnect();
      await new Promise<void>((resolve) => {
        void hub.io.close(() => resolve());
      });
    }
  });
});
