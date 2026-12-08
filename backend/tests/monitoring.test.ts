import http from 'node:http';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { correlateObservedDevices } from '../src/router/deviceDetector.js';
import type {
  ArpNeighborObservation,
  ConnectedClientObservation,
  DhcpDiscoveryResult,
  RouterAdapter,
  RouterCapabilities,
  RouterConnectionTestResult,
  RouterInterfaceInfo,
} from '../src/router/types.js';
import { auditService } from '../src/services/auditService.js';
import { ROLE_PERMISSIONS } from '../src/services/authService.js';
import { RouterSyncService } from '../src/services/routerSyncService.js';
import { createSocketServer } from '../src/sockets/socketServer.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'mon-admin-token-00000000000001': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'mon-admin',
  },
  'mon-operator-token-00000000002': {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'operator@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'mon-op',
  },
  'mon-viewer-token-0000000000003': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'mon-viewer',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid token');
  return user;
};

class MonitoringFixtureAdapter implements RouterAdapter {
  public readonly integrationType = 'openwrt_ubus' as const;
  public connected = true;
  public includeThirdDevice = true;

  async testConnection(): Promise<RouterConnectionTestResult> {
    return {
      reachable: this.connected,
      authenticated: this.connected,
      status: this.connected ? 'connected' : 'disconnected',
      latencyMs: this.connected ? 5 : null,
      message: this.connected ? 'Connected' : 'Router temporarily unreachable',
      checkedAt: new Date().toISOString(),
    };
  }

  async getCapabilities(): Promise<RouterCapabilities> {
    return {
      dhcpLeases: true,
      connectedClients: true,
      interfaceStatus: true,
      arpNeighbors: false,
      trafficStats: false,
      captivePortal: false,
      unsupportedReasons: [],
    };
  }

  async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    const leases: DhcpDiscoveryResult['leases'] = [
      {
        ipAddress: '192.168.50.10',
        macAddress: 'AA:BB:CC:DD:EE:10',
        hostname: 'workstation-alpha',
        leaseExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        leaseStatus: 'active',
        rawSource: 'fixture',
      },
      {
        ipAddress: '192.168.50.11',
        macAddress: 'AA:BB:CC:DD:EE:11',
        hostname: null,
        leaseExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        leaseStatus: 'active',
        rawSource: 'fixture',
      },
    ];
    if (this.includeThirdDevice) {
      leases.push({
        ipAddress: '192.168.50.12',
        macAddress: 'AA:BB:CC:DD:EE:12',
        hostname: 'old-scanner',
        leaseExpiresAt: new Date(Date.now() - 600_000).toISOString(),
        leaseStatus: 'expired',
        rawSource: 'fixture',
      });
    }
    return { leases, warnings: [], sourceAvailable: true };
  }

  async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    return [
      {
        macAddress: 'AA:BB:CC:DD:EE:10',
        ipAddress: '192.168.50.10',
        interfaceName: 'wlan0',
        signalDbm: -45,
        connected: true,
      },
    ];
  }

  async getArpNeighbors(): Promise<ArpNeighborObservation[]> {
    return [];
  }

  async getInterfaceStatus(): Promise<RouterInterfaceInfo[]> {
    return [];
  }
}

describe('Phase 7: Live Device Monitoring Dashboard APIs, RBAC, Identification & Sockets', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    auditService.clearForTests();
  });

  function setupMonitoringApp() {
    const fixture = new MonitoringFixtureAdapter();
    const routerService = new RouterSyncService(fixture);
    routerService.setAdapterForTests(fixture, '192.168.50.1');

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

  it('prevents incorrectly merging distinct MAC addresses that share an IP address', () => {
    const devices = correlateObservedDevices({
      leases: [
        {
          ipAddress: '192.168.50.99',
          macAddress: '11:22:33:44:55:66',
          hostname: 'device-one',
          leaseExpiresAt: null,
          leaseStatus: 'active',
          rawSource: 'fixture',
        },
      ],
      connectedClients: [],
      arpNeighbors: [
        {
          ipAddress: '192.168.50.99',
          macAddress: 'AA:BB:CC:DD:EE:FF',
          interfaceName: 'br-lan',
          state: 'reachable',
        },
      ],
    });

    expect(devices).toHaveLength(2);
    expect(devices.map((d) => d.mac_address).sort()).toEqual([
      '11:22:33:44:55:66',
      'AA:BB:CC:DD:EE:FF',
    ]);
  });

  it('blocks unauthenticated access (401) and enforces Admin, Operator & Viewer permissions', async () => {
    const { app, routerService } = setupMonitoringApp();
    await routerService.syncNow('manual', '11111111-1111-4111-8111-111111111111');

    // Unauthenticated
    const unauth = await request(app).get('/api/monitoring/overview');
    expect(unauth.status).toBe(401);

    // Viewer allowed overview & status, restricted from devices & statistics
    const viewerOv = await request(app)
      .get('/api/monitoring/overview')
      .set('Authorization', 'Bearer mon-viewer-token-0000000000003');
    expect(viewerOv.status).toBe(200);
    expect(viewerOv.body.data.summary.totalDiscoveredDevices).toBe(3);
    // Expired DHCP lease must NOT be counted as active network session
    expect(viewerOv.body.data.summary.activeNetworkSessions).toBe(2);

    const viewerStatus = await request(app)
      .get('/api/monitoring/status')
      .set('Authorization', 'Bearer mon-viewer-token-0000000000003');
    expect(viewerStatus.status).toBe(200);

    const viewerDevices = await request(app)
      .get('/api/monitoring/devices')
      .set('Authorization', 'Bearer mon-viewer-token-0000000000003');
    expect(viewerDevices.status).toBe(403);

    const viewerStats = await request(app)
      .get('/api/monitoring/statistics')
      .set('Authorization', 'Bearer mon-viewer-token-0000000000003');
    expect(viewerStats.status).toBe(403);

    // Operator & Admin allowed devices, history, and statistics
    const opDevices = await request(app)
      .get('/api/monitoring/devices')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(opDevices.status).toBe(200);
    expect(opDevices.body.data.items).toHaveLength(3);

    const adminStats = await request(app)
      .get('/api/monitoring/statistics')
      .set('Authorization', 'Bearer mon-admin-token-00000000000001');
    expect(adminStats.status).toBe(200);
    expect(adminStats.body.data.byStatus).toEqual({
      online: 1,
      offline: 1,
      unknown: 1,
    });
  });

  it('supports search, status filtering, pagination, device detail, history, and validates malformed params', async () => {
    const { app, routerService } = setupMonitoringApp();
    await routerService.syncNow('manual', '11111111-1111-4111-8111-111111111111');

    // Search by hostname / IP / MAC
    const searchRes = await request(app)
      .get('/api/monitoring/devices?search=workstation-alpha')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items).toHaveLength(1);
    const devId = searchRes.body.data.items[0].id as string;

    // Pagination (limit=1, page=2)
    const pagedRes = await request(app)
      .get('/api/monitoring/devices?page=2&limit=1&sortBy=first_detected&sortOrder=asc')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.data.items).toHaveLength(1);
    expect(pagedRes.body.data.totalPages).toBe(3);

    // Device Detail & History
    const detailRes = await request(app)
      .get(`/api/monitoring/devices/${devId}`)
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.device.ip_address).toBe('192.168.50.10');

    const historyRes = await request(app)
      .get(`/api/monitoring/devices/${devId}/history`)
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.connectionEvents.length).toBeGreaterThanOrEqual(1);
    expect(historyRes.body.data.observations.length).toBeGreaterThanOrEqual(1);

    // Invalid device ID -> 422
    const invalidId = await request(app)
      .get('/api/monitoring/devices/bad!id')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(invalidId.status).toBe(422);

    // Unknown valid UUID -> 404
    const missingId = await request(app)
      .get('/api/monitoring/devices/99999999-9999-4999-8999-999999999999')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(missingId.status).toBe(404);

    // Invalid pagination -> 422
    const badPage = await request(app)
      .get('/api/monitoring/devices?page=0&limit=500')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(badPage.status).toBe(422);

    // Invalid search with control chars -> 422
    const badSearch = await request(app)
      .get('/api/monitoring/devices?search=abc%00def')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');
    expect(badSearch.status).toBe(422);
  });

  it('preserves last known device state with stale indicator when router connectivity drops', async () => {
    const { app, fixture, routerService } = setupMonitoringApp();

    await routerService.syncNow('manual', '11111111-1111-4111-8111-111111111111');

    // Router drops
    fixture.connected = false;
    await expect(
      routerService.syncNow('scheduled', '11111111-1111-4111-8111-111111111111')
    ).rejects.toThrow(/unreachable/i);

    const ovRes = await request(app)
      .get('/api/monitoring/overview')
      .set('Authorization', 'Bearer mon-operator-token-00000000002');

    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data.stale).toBe(true);
    // Online device is NOT falsely flipped offline immediately when router disconnects
    expect(ovRes.body.data.summary.onlineDevices).toBe(1);
    expect(ovRes.body.data.summary.totalDiscoveredDevices).toBe(3);
  });

  it('emits role-authorized device:discovered, device:removed, and monitoring:status Socket.IO events', async () => {
    const { app, fixture, routerService } = setupMonitoringApp();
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
    let viewerSocket: ClientSocket | null = null;

    try {
      operatorSocket = createSocketClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token: 'mon-operator-token-00000000002' },
        reconnection: false,
      });
      viewerSocket = createSocketClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token: 'mon-viewer-token-0000000000003' },
        reconnection: false,
      });

      await Promise.all([
        new Promise<void>((resolve) =>
          operatorSocket!.on('connection:status', () => resolve())
        ),
        new Promise<void>((resolve) =>
          viewerSocket!.on('connection:status', () => resolve())
        ),
      ]);

      let viewerSawDeviceEvent = false;
      viewerSocket.on('device:discovered', () => {
        viewerSawDeviceEvent = true;
      });

      const discoveredPromise = new Promise<{ eventId: string }>((resolve) => {
        operatorSocket!.on('device:discovered', (p) => resolve(p));
      });
      const monitoringStatusPromise = new Promise<{ stale: boolean }>(
        (resolve) => {
          viewerSocket!.on('monitoring:status', (p) => resolve(p));
        }
      );

      await routerService.syncNow('manual', '22222222-2222-4222-8222-222222222222');

      const [discPayload, monStatus] = await Promise.all([
        discoveredPromise,
        monitoringStatusPromise,
      ]);
      expect(discPayload.eventId).toBeTruthy();
      expect(monStatus.stale).toBe(false);
      expect(viewerSawDeviceEvent).toBe(false);

      // Remove third device and verify device:removed fires
      const removedPromise = new Promise<{ deviceId: string }>((resolve) => {
        operatorSocket!.on('device:removed', (p) => resolve(p));
      });
      fixture.includeThirdDevice = false;
      await routerService.syncNow('manual', '22222222-2222-4222-8222-222222222222');
      const removedPayload = await removedPromise;
      expect(removedPayload.deviceId).toMatch(/^dev-/);
    } finally {
      operatorSocket?.disconnect();
      viewerSocket?.disconnect();
      await new Promise<void>((resolve) => {
        void hub.io.close(() => resolve());
      });
    }
  });
});
