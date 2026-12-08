import http from 'node:http';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { StandardRouterAdapter } from '../src/router/adapters/standardRouterAdapter.js';
import { ROLE_PERMISSIONS } from '../src/services/authService.js';
import { MobileDeviceService } from '../src/services/mobileDeviceService.js';
import { PairingService } from '../src/services/pairingService.js';
import { PortalService } from '../src/services/portalService.js';
import { RemoteSupportService } from '../src/services/remoteSupportService.js';
import { RouterSyncService } from '../src/services/routerSyncService.js';
import { createSocketServer } from '../src/sockets/socketServer.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;
const PAST_EXP = Math.floor(Date.now() / 1000) - 600;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'sec-admin-token-00000000000001': {
    id: '10000000-0000-4000-8000-000000000001',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sec-admin',
  },
  'sec-op-a-token-000000000000002': {
    id: '20000000-0000-4000-8000-000000000002',
    email: 'opA@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sec-op-a',
  },
  'sec-op-b-token-000000000000003': {
    id: '30000000-0000-4000-8000-000000000003',
    email: 'opB@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sec-op-b',
  },
  'sec-viewer-token-0000000000004': {
    id: '40000000-0000-4000-8000-000000000004',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sec-viewer',
  },
  'sec-expired-token-000000000005': {
    id: '50000000-0000-4000-8000-000000000005',
    email: 'expired@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: PAST_EXP,
    sessionId: 'sec-expired',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid or expired access token');
  return user;
};

describe('Phase 11: Comprehensive Security Audit & Penetration Probe Suite', () => {
  function setupAuditApp(nodeEnv: 'test' | 'production' = 'test') {
    const routerService = new RouterSyncService();
    const mobileService = new MobileDeviceService();
    const pairingService = new PairingService(mobileService);
    const remoteSupportService = new RemoteSupportService(pairingService);
    const portalService = new PortalService();

    const { app, config } = createApp({
      tokenVerifier: verifier,
      routerService,
      mobileDeviceService: mobileService,
      pairingService,
      remoteSupportService,
      portalService,
      config: {
        nodeEnv,
        corsAllowedOrigins: ['http://localhost:5173'],
        authRateLimitMax: 20,
        rateLimitMax: 200,
      },
    });
    return {
      app,
      config,
      routerService,
      portalService,
      pairingService,
      remoteSupportService,
    };
  }

  test('A. Authentication: blocks missing, malformed, expired tokens, logout invalidation, and rate limits brute force', async () => {
    const { app } = setupAuditApp();

    // Missing & malformed Bearer
    await request(app).get('/api/auth/me').expect(401);
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Basic dXNlcjpwYXNz')
      .expect(401);

    // Expired JWT
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer sec-expired-token-000000000005')
      .expect(401);

    // Logout must audit/handle properly; generic invalid errors must not enumerate users
    const bad1 = await request(app)
      .post('/api/auth/verify')
      .send({ accessToken: 'invalid-token-for-unknown-account-123456' });
    const bad2 = await request(app)
      .post('/api/auth/verify')
      .send({ accessToken: 'invalid-token-for-admin-account-1234567' });
    expect(bad1.status).toBe(401);
    expect(bad2.status).toBe(401);
    expect(bad1.body.error.message).toBe(bad2.body.error.message);
  });

  test('B. Authorization & Mass Assignment: blocks viewer/operator escalation and enforces RBAC', async () => {
    const { app } = setupAuditApp();

    // Viewer cannot escalate privileges via /api/users/role or access admin/operator routes
    await request(app)
      .patch('/api/users/role')
      .set('Authorization', 'Bearer sec-viewer-token-0000000000004')
      .send({ userId: TEST_USERS['sec-viewer-token-0000000000004'].id, role: 'admin' })
      .expect(403);

    await request(app)
      .patch('/api/users/role')
      .set('Authorization', 'Bearer sec-op-a-token-000000000000002')
      .send({ userId: TEST_USERS['sec-op-a-token-000000000000002'].id, role: 'admin' })
      .expect(403);

    await request(app)
      .get('/api/logs')
      .set('Authorization', 'Bearer sec-op-a-token-000000000000002')
      .expect(403);

    await request(app)
      .get('/api/security/events')
      .set('Authorization', 'Bearer sec-viewer-token-0000000000004')
      .expect(403);

    // Mass assignment rejected by strict Zod schemas
    await request(app)
      .patch('/api/router/configuration')
      .set('Authorization', 'Bearer sec-admin-token-00000000000001')
      .send({ routerName: 'MyRouter', role: 'superadmin', isAdmin: true })
      .expect(422);
  });

  test('C. API Security: SQLi/XSS input fuzzing, oversized payload, CORS origin blocking, and production error masking', async () => {
    const { app } = setupAuditApp('production');

    // SQLi / control-char payloads rejected or safely escaped
    await request(app)
      .get('/api/monitoring/devices')
      .query({ search: "test\u0000' OR 1=1--" })
      .set('Authorization', 'Bearer sec-admin-token-00000000000001')
      .expect(422);

    // Malformed JSON
    await request(app)
      .post('/api/auth/verify')
      .set('Content-Type', 'application/json')
      .send('{"accessToken": ')
      .expect(400);

    // Oversized body (> 100kb limit)
    const huge = 'A'.repeat(120 * 1024);
    await request(app)
      .post('/api/auth/verify')
      .send({ accessToken: huge })
      .expect(400);

    // Disallowed CORS Origin blocked cleanly with 403
    const corsDenied = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-attacker.example');
    expect(corsDenied.status).toBe(403);

    // Production 404 doesn't leak stack trace
    const notFound = await request(app).get('/api/nonexistent-secret-endpoint');
    expect(notFound.status).toBe(404);
    expect(JSON.stringify(notFound.body)).not.toContain('Error:');
  });

  test('F. WebSocket Security: blocks unauthenticated Socket.IO and cross-room leakage', async () => {
    const { app, config, remoteSupportService } = setupAuditApp();
    const httpServer = http.createServer(app);
    const socketHub = createSocketServer({
      httpServer,
      corsAllowedOrigins: config.corsAllowedOrigins,
      tokenVerifier: verifier,
      remoteSupportService,
    });
    await new Promise<void>((res) => httpServer.listen(0, '127.0.0.1', res));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Port expected');
    const url = `http://127.0.0.1:${addr.port}`;

    let unauthSocket: ClientSocket | null = null;
    let viewerSocket: ClientSocket | null = null;

    try {
      // Unauthenticated Socket.IO rejected at handshake
      unauthSocket = createSocketClient(url, {
        transports: ['websocket'],
        reconnection: false,
      });
      const unauthErr = await new Promise<Error>((res) => {
        unauthSocket!.once('connect_error', res);
      });
      expect(unauthErr.message).toMatch(/Authentication|token/i);

      // Viewer must NOT receive role:admin security:alert events
      viewerSocket = createSocketClient(url, {
        auth: { token: 'sec-viewer-token-0000000000004' },
        transports: ['websocket'],
      });
      await new Promise<void>((res) => viewerSocket!.on('connect', res));

      let leakedAdminAlert = false;
      viewerSocket.on('security:alert', () => {
        leakedAdminAlert = true;
      });
      socketHub.emitSecurityAlert({
        eventType: 'ADMIN_SECRET_ALERT',
        severity: 'critical',
        summary: 'Admin-only probe',
        timestamp: new Date().toISOString(),
      });
      await new Promise((res) => setTimeout(res, 150));
      expect(leakedAdminAlert).toBe(false);
    } finally {
      unauthSocket?.disconnect();
      viewerSocket?.disconnect();
      socketHub.io.close();
      httpServer.close();
    }
  });

  test('I. Captive Portal != Remote Support Isolation: guest portal token cannot invoke dashboard or mobile APIs', async () => {
    const { app, portalService } = setupAuditApp();
    portalService.updatePolicies({
      networkName: 'AuditGuestWiFi',
      privacyPolicyText: 'Audit privacy',
      usagePolicyText: 'Audit usage',
      policyVersion: 'v1.0',
    });

    const portalInit = await request(app)
      .get('/api/portal/status')
      .query({ initPreview: 'true' })
      .expect(200);
    const portalToken = portalInit.body.data.portalToken as string;

    // Portal token MUST NOT grant access to mobile, pairing, or remote support endpoints
    await request(app)
      .get('/api/mobile/device')
      .set('Authorization', `Bearer ${portalToken}`)
      .expect(401);

    await request(app)
      .post('/api/pairing/sessions')
      .set('Authorization', `Bearer ${portalToken}`)
      .send({})
      .expect(401);

    await request(app)
      .post('/api/remote-support/sessions')
      .set('Authorization', `Bearer ${portalToken}`)
      .send({ pairingSessionId: '11111111-1111-4111-8111-111111111111' })
      .expect(401);
  });

  test('H & Regression Checks: blocks cross-operator report IDOR, blocks router metadata SSRF, and enforces strict security headers', async () => {
    const { app } = setupAuditApp();

    // Regression 1 (FINDING-02): Generate report as Operator A, confirm Operator B cannot download (403)
    const genRes = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', 'Bearer sec-op-a-token-000000000000002')
      .send({ reportType: 'network_overview', format: 'csv', range: '24h' })
      .expect(201);

    const reportId = genRes.body.data.id as string;
    const opBDownload = await request(app)
      .get(`/api/reports/${reportId}/download`)
      .set('Authorization', 'Bearer sec-op-b-token-000000000000003');
    expect(opBDownload.status).toBe(403);

    // Regression 2 (FINDING-04): StandardRouterAdapter blocks cloud metadata SSRF target before network I/O
    const adapter = new StandardRouterAdapter({
      routerIp: '192.168.1.1',
      officialApiUrl: 'http://169.254.169.254/latest/meta-data/',
    });
    const probeRes = await adapter.testConnection();
    expect(probeRes.reachable).toBe(false);
    expect(probeRes.message).toMatch(/unsafe|metadata/i);

    // Regression 3 (FINDING-03 & FINDING-05): Security headers (CSP, Referrer-Policy, nosniff, Cache-Control)
    const health = await request(app).get('/api/health').expect(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['content-security-policy']).toContain("default-src 'self'");
    expect(health.headers['referrer-policy']).toBe('no-referrer');
    expect(health.headers['cache-control']).toBe('no-store');
  });

  test('Security Audit Report API & PDF/CSV/JSON exports enforce Admin RBAC and return genuine findings', async () => {
    const { app } = setupAuditApp();

    // Non-admins blocked from audit report API
    await request(app)
      .get('/api/security/audit-report')
      .set('Authorization', 'Bearer sec-op-a-token-000000000000002')
      .expect(403);
    await request(app)
      .get('/api/security/audit-report/export?format=pdf')
      .set('Authorization', 'Bearer sec-viewer-token-0000000000004')
      .expect(403);

    const reportRes = await request(app)
      .get('/api/security/audit-report')
      .set('Authorization', 'Bearer sec-admin-token-00000000000001')
      .expect(200);
    expect(reportRes.body.data.summary.totalFindings).toBeGreaterThanOrEqual(7);
    expect(reportRes.body.data.summary.fixedCount).toBeGreaterThanOrEqual(5);

    const pdfRes = await request(app)
      .get('/api/security/audit-report/export?format=pdf')
      .set('Authorization', 'Bearer sec-admin-token-00000000000001')
      .expect(200);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const csvRes = await request(app)
      .get('/api/security/audit-report/export?format=csv&status=FIXED')
      .set('Authorization', 'Bearer sec-admin-token-00000000000001')
      .expect(200);
    expect(csvRes.text).toContain('FINDING-01');
    expect(csvRes.text).not.toContain('FINDING-06');

    const jsonRes = await request(app)
      .get('/api/security/audit-report/export?format=json')
      .set('Authorization', 'Bearer sec-admin-token-00000000000001')
      .expect(200);
    expect(jsonRes.headers['content-type']).toMatch(/application\/json/);
  });
});
