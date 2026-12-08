import http from 'node:http';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app.js';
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
import { NotificationService } from '../src/services/notificationService.js';
import { PortalService } from '../src/services/portalService.js';
import { RouterSyncService } from '../src/services/routerSyncService.js';
import { SecurityEventService } from '../src/services/securityEventService.js';
import { createSocketServer } from '../src/sockets/socketServer.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'p8-admin-token-000000000000001': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p8-admin',
  },
  'p8-operator-token-000000000002': {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'operator@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p8-op',
  },
  'p8-viewer-token-00000000000003': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p8-viewer',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid token');
  return user;
};

class AnalyticsFixtureAdapter implements RouterAdapter {
  public readonly integrationType = 'openwrt_ubus' as const;
  public clientOnline = true;

  async testConnection(): Promise<RouterConnectionTestResult> {
    return {
      reachable: true,
      authenticated: true,
      status: 'connected',
      latencyMs: 6,
      message: 'Connected',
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
      unsupportedReasons: ['Traffic accounting unsupported by fixture'],
    };
  }

  async getDhcpLeases(): Promise<DhcpDiscoveryResult> {
    return {
      leases: [
        {
          ipAddress: '192.168.80.10',
          macAddress: 'AA:BB:CC:DD:EE:80',
          hostname: 'laptop-analytics',
          leaseExpiresAt: new Date(
            Date.now() + (this.clientOnline ? 3600_000 : -600_000)
          ).toISOString(),
          leaseStatus: this.clientOnline ? 'active' : 'expired',
          rawSource: 'fixture',
        },
        {
          ipAddress: '192.168.80.11',
          macAddress: 'AA:BB:CC:DD:EE:81',
          hostname: null,
          leaseExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
          leaseStatus: 'active',
          rawSource: 'fixture',
        },
      ],
      warnings: [],
      sourceAvailable: true,
    };
  }

  async getConnectedClients(): Promise<ConnectedClientObservation[]> {
    if (!this.clientOnline) return [];
    return [
      {
        macAddress: 'AA:BB:CC:DD:EE:80',
        ipAddress: '192.168.80.10',
        interfaceName: 'wlan0',
        signalDbm: -48,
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

describe('Phase 8: Network Analytics, Security Events, Notifications & PDF/CSV Reports', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    auditService.clearForTests();
  });

  function setupPhase8App() {
    const fixture = new AnalyticsFixtureAdapter();
    const routerService = new RouterSyncService(fixture);
    routerService.setAdapterForTests(fixture, '192.168.80.1');
    const portalService = new PortalService();
    portalService.clearForTests();
    const secService = new SecurityEventService();
    secService.clearForTests();
    const notifService = new NotificationService();
    notifService.clearForTests();

    const { app } = createApp({
      tokenVerifier: verifier,
      routerService,
      portalService,
      securityEventService: secService,
      notificationService: notifService,
      config: {
        nodeEnv: 'test',
        corsAllowedOrigins: ['http://localhost:5173'],
        rateLimitWindowMs: 60_000,
        rateLimitMax: 200,
        authRateLimitMax: 50,
        routerIntegrationMode: 'openwrt_ubus',
      },
    });

    return {
      app,
      fixture,
      routerService,
      portalService,
      secService,
      notifService,
    };
  }

  it('calculates analytics strictly from stored records, validates date filters, and reports unavailable traffic honestly', async () => {
    const { app, fixture, routerService } = setupPhase8App();

    // Run initial sync (device 1 online, device 2 unknown)
    await routerService.syncNow('manual', '11111111-1111-4111-8111-111111111111');
    // Flip device 1 offline on second sync to produce measurable closed session
    fixture.clientOnline = false;
    await routerService.syncNow('manual', '11111111-1111-4111-8111-111111111111');

    const ovRes = await request(app)
      .get('/api/analytics/overview?range=24h')
      .set('Authorization', 'Bearer p8-viewer-token-00000000000003');

    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data.metrics.totalDiscoveredDevices).toBe(2);
    expect(ovRes.body.data.metrics.offlineDevices).toBe(1);
    expect(ovRes.body.data.metrics.unknownDevices).toBe(1);
    expect(ovRes.body.data.metrics.newDevicesDiscovered).toBe(2);
    expect(ovRes.body.data.routerSyncHealth.successfulSyncsInRange).toBe(2);

    // Invalid custom date range -> 422
    const badRange = await request(app)
      .get(
        '/api/analytics/overview?range=custom&from=2026-12-10T00:00:00Z&to=2026-12-01T00:00:00Z'
      )
      .set('Authorization', 'Bearer p8-admin-token-000000000000001');
    expect(badRange.status).toBe(422);

    // Unavailable router traffic MUST return trafficSupported: false and null metrics (never estimated)
    const trafficRes = await request(app)
      .get('/api/analytics/traffic?range=7d')
      .set('Authorization', 'Bearer p8-operator-token-000000000002');
    expect(trafficRes.status).toBe(200);
    expect(trafficRes.body.data.trafficSupported).toBe(false);
    expect(trafficRes.body.data.totalTrafficBytes).toBeNull();
    expect(trafficRes.body.data.downloadBytes).toBeNull();
    expect(trafficRes.body.data.uploadBytes).toBeNull();

    // Device session history: laptop has measurable duration (>= 0s), DHCP-only device has null duration
    const devSessions = await request(app)
      .get('/api/analytics/devices')
      .set('Authorization', 'Bearer p8-operator-token-000000000002');
    expect(devSessions.status).toBe(200);
    const items = devSessions.body.data.items as Array<{
      ipAddress: string;
      measurableSessionDurationSeconds: number | null;
    }>;
    expect(
      items.find((i) => i.ipAddress === '192.168.80.10')
        ?.measurableSessionDurationSeconds
    ).not.toBeNull();
    expect(
      items.find((i) => i.ipAddress === '192.168.80.11')
        ?.measurableSessionDurationSeconds
    ).toBeNull();

    // Connection timeline
    const connRes = await request(app)
      .get('/api/analytics/connections')
      .set('Authorization', 'Bearer p8-operator-token-000000000002');
    expect(connRes.status).toBe(200);
    expect(connRes.body.data.items.length).toBeGreaterThanOrEqual(4);
  });

  it('deduplicates security events & notifications and enforces investigation workflow RBAC + audit trail', async () => {
    const { app, secService, notifService } = setupPhase8App();

    const firstEvt = await secService.record({
      category: 'Router Health',
      severity: 'HIGH',
      sourceComponent: 'routerSyncService',
      description: 'Router gateway became unreachable during scheduled poll.',
      detectionRule: 'RULE_UNEXPECTED_ROUTER_DISCONNECT',
      dedupeKey: 'router_down_1',
    });
    const dupEvt = await secService.record({
      category: 'Router Health',
      severity: 'HIGH',
      sourceComponent: 'routerSyncService',
      description: 'Duplicate ongoing router disconnect.',
      detectionRule: 'RULE_UNEXPECTED_ROUTER_DISCONNECT',
      dedupeKey: 'router_down_1',
    });
    expect(firstEvt).not.toBeNull();
    expect(dupEvt).toBeNull();

    const firstNotif = await notifService.notify({
      recipientRole: 'admin',
      category: 'router_disconnected',
      severity: 'HIGH',
      title: 'Router Disconnected',
      message: 'Primary router failed connectivity check.',
      dedupeKey: 'notif_router_down_1',
    });
    const dupNotif = await notifService.notify({
      recipientRole: 'admin',
      category: 'router_disconnected',
      severity: 'HIGH',
      title: 'Router Disconnected',
      message: 'Duplicate alert suppressed.',
      dedupeKey: 'notif_router_down_1',
    });
    expect(firstNotif).not.toBeNull();
    expect(dupNotif).toBeNull();

    // Operator cannot read admin security events -> 403
    const opEvents = await request(app)
      .get('/api/security/events')
      .set('Authorization', 'Bearer p8-operator-token-000000000002');
    expect(opEvents.status).toBe(403);

    // Admin can inspect and transition OPEN -> INVESTIGATING -> RESOLVED
    const adminList = await request(app)
      .get('/api/security/events?severity=HIGH')
      .set('Authorization', 'Bearer p8-admin-token-000000000000001');
    expect(adminList.status).toBe(200);
    expect(adminList.body.data.items).toHaveLength(1);

    const evtId = firstEvt!.id;
    const patchRes = await request(app)
      .patch(`/api/security/events/${evtId}/status`)
      .set('Authorization', 'Bearer p8-admin-token-000000000000001')
      .send({ status: 'INVESTIGATING', note: 'Checking OpenWrt router power' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.investigationStatus).toBe('INVESTIGATING');
    expect(patchRes.body.data.history).toHaveLength(1);

    // Viewer cannot read admin notifications or mark admin notification read (403)
    const viewerNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer p8-viewer-token-00000000000003');
    expect(viewerNotifs.status).toBe(200);
    expect(viewerNotifs.body.data.items).toHaveLength(0);

    const viewerMark = await request(app)
      .patch(`/api/notifications/${firstNotif!.id}/read`)
      .set('Authorization', 'Bearer p8-viewer-token-00000000000003');
    expect(viewerMark.status).toBe(403);

    // Admin marks notification read -> 200
    const adminMark = await request(app)
      .patch(`/api/notifications/${firstNotif!.id}/read`)
      .set('Authorization', 'Bearer p8-admin-token-000000000000001');
    expect(adminMark.status).toBe(200);
    expect(adminMark.body.data.read).toBe(true);
  });

  it('delivers real-time Socket.IO notification:new to authorized role rooms only', async () => {
    const { app, notifService } = setupPhase8App();
    const httpServer = http.createServer(app);
    const hub = createSocketServer({
      httpServer,
      corsAllowedOrigins: ['http://localhost:5173'],
      tokenVerifier: verifier,
    });
    notifService.attachSocketHub(hub);

    await new Promise<void>((resolve) =>
      httpServer.listen(0, '127.0.0.1', resolve)
    );
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    let adminSocket: ClientSocket | null = null;
    let viewerSocket: ClientSocket | null = null;

    try {
      adminSocket = createSocketClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token: 'p8-admin-token-000000000000001' },
        reconnection: false,
      });
      viewerSocket = createSocketClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token: 'p8-viewer-token-00000000000003' },
        reconnection: false,
      });

      await Promise.all([
        new Promise<void>((r) => adminSocket!.on('connection:status', () => r())),
        new Promise<void>((r) => viewerSocket!.on('connection:status', () => r())),
      ]);

      let viewerGotAdminNotif = false;
      viewerSocket.on('notification:new', () => {
        viewerGotAdminNotif = true;
      });

      const adminNotifPromise = new Promise<{ title: string }>((resolve) => {
        adminSocket!.on('notification:new', (p) => resolve(p));
      });

      await notifService.notify({
        recipientRole: 'admin',
        category: 'high_severity_security_event',
        severity: 'CRITICAL',
        title: 'Critical Security Test Alert',
        message: 'Verified admin socket alert delivery.',
      });

      const delivered = await adminNotifPromise;
      expect(delivered.title).toBe('Critical Security Test Alert');
      await new Promise((r) => setTimeout(r, 100));
      expect(viewerGotAdminNotif).toBe(false);
    } finally {
      adminSocket?.disconnect();
      viewerSocket?.disconnect();
      await new Promise<void>((resolve) => {
        void hub.io.close(() => resolve());
      });
    }
  });

  it('generates and downloads genuine PDF and CSV reports with strict RBAC', async () => {
    const { app, routerService } = setupPhase8App();
    await routerService.syncNow('manual', '11111111-1111-4111-8111-111111111111');

    // Viewer cannot generate reports -> 403
    const viewerGen = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', 'Bearer p8-viewer-token-00000000000003')
      .send({ reportType: 'network_overview', format: 'pdf' });
    expect(viewerGen.status).toBe(403);

    // Operator cannot generate Admin-only security_events or captive_portal reports -> 403
    const opSecGen = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', 'Bearer p8-operator-token-000000000002')
      .send({ reportType: 'security_events', format: 'csv' });
    expect(opSecGen.status).toBe(403);

    // Admin generates PDF report -> binary %PDF- verified
    const pdfGen = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', 'Bearer p8-admin-token-000000000000001')
      .send({ reportType: 'network_overview', format: 'pdf', range: '7d' });
    expect(pdfGen.status).toBe(201);
    const pdfId = pdfGen.body.data.id as string;

    const pdfDownload = await request(app)
      .get(`/api/reports/${pdfId}/download`)
      .set('Authorization', 'Bearer p8-admin-token-000000000000001');
    expect(pdfDownload.status).toBe(200);
    expect(pdfDownload.headers['content-type']).toMatch(/application\/pdf/);
    expect((pdfDownload.body as Buffer).subarray(0, 5).toString('ascii')).toBe(
      '%PDF-'
    );

    // Admin generates CSV security_events report -> Operator cannot download it (403)
    const csvGen = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', 'Bearer p8-admin-token-000000000000001')
      .send({ reportType: 'security_events', format: 'csv', range: '24h' });
    expect(csvGen.status).toBe(201);
    const csvId = csvGen.body.data.id as string;

    const opDownloadForbidden = await request(app)
      .get(`/api/reports/${csvId}/download`)
      .set('Authorization', 'Bearer p8-operator-token-000000000002');
    expect(opDownloadForbidden.status).toBe(403);

    const adminCsvDownload = await request(app)
      .get(`/api/reports/${csvId}/download`)
      .set('Authorization', 'Bearer p8-admin-token-000000000000001');
    expect(adminCsvDownload.status).toBe(200);
    expect(adminCsvDownload.headers['content-type']).toMatch(/text\/csv/);
    expect(adminCsvDownload.text).toContain('WiFi Guard — Security Events Report');
    expect(adminCsvDownload.text).toContain('admin@wifiguard.test');
  });
});
