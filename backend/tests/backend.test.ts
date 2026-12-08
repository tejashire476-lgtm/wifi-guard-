import http from 'node:http';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { auditService } from '../src/services/auditService.js';
import {
  clearRevokedTokensForTests,
  isAccessTokenRevoked,
  ROLE_PERMISSIONS,
  revokeAccessTokenSession,
} from '../src/services/authService.js';
import { createSocketServer } from '../src/sockets/socketServer.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;
const PAST_EXP = Math.floor(Date.now() / 1000) - 60;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'valid-admin-token-000000000001': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sess-admin-1',
  },
  'valid-operator-token-000000002': {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'operator@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sess-operator-1',
  },
  'valid-viewer-token-00000000003': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'sess-viewer-1',
  },
  'expired-token-0000000000000004': {
    id: '44444444-4444-4444-8444-444444444444',
    email: 'expired@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: PAST_EXP,
    sessionId: 'sess-expired-1',
  },
};

const mockTokenVerifier: TokenVerifierFn = async (token: string) => {
  if (isAccessTokenRevoked(token)) {
    throw new UnauthorizedError('Session has been terminated');
  }
  const user = TEST_USERS[token];
  if (!user) {
    throw new UnauthorizedError('Invalid access token');
  }
  return user;
};

describe('WiFi Guard Backend - Security, Auth, RBAC, Validation, Audit & WebSockets', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    auditService.clearForTests();
    clearRevokedTokensForTests();
  });

  function buildTestApp(overrides?: Parameters<typeof createApp>[0]) {
    return createApp({
      tokenVerifier: mockTokenVerifier,
      config: {
        nodeEnv: 'test',
        corsAllowedOrigins: ['http://localhost:5173'],
        rateLimitWindowMs: 60_000,
        rateLimitMax: 200,
        authRateLimitMax: 30,
        routerIntegrationMode: 'not_configured',
        ...overrides?.config,
      },
      ...overrides,
    }).app;
  }

  it('exposes public /health and /api/health with security headers and zero leaked secrets', async () => {
    const app = buildTestApp();
    const rootHealth = await request(app).get('/health');
    expect(rootHealth.status).toBe(200);
    expect(rootHealth.body.success).toBe(true);
    expect(rootHealth.body.data.status).toBe('ok');
    expect(typeof rootHealth.body.data.uptimeSeconds).toBe('number');
    expect(JSON.stringify(rootHealth.body)).not.toContain('SECRET_KEY');

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.phase5Pending).toBe(true);
  });

  it('rejects missing Bearer token with 401 and records audit event', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');

    const audit = await auditService.list({ page: 1, limit: 10 });
    expect(audit.items.some((e) => e.eventType === 'AUTH_MISSING_TOKEN')).toBe(true);
  });

  it('rejects invalid and expired tokens with 401', async () => {
    const app = buildTestApp();

    const invalidRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid-token-value-1234567890');
    expect(invalidRes.status).toBe(401);

    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer expired-token-0000000000000004');
    expect(expiredRes.status).toBe(401);
  });

  it('verifies valid authentication via POST /api/auth/verify, GET /api/auth/me, and terminates session on logout', async () => {
    const app = buildTestApp();

    const verifyRes = await request(app)
      .post('/api/auth/verify')
      .send({ accessToken: 'valid-admin-token-000000000001' });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.user.role).toBe('admin');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer valid-admin-token-000000000001');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('admin@wifiguard.test');

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer valid-admin-token-000000000001');
    expect(logoutRes.status).toBe(200);

    // Subsequent use of terminated token must fail
    const afterLogoutRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer valid-admin-token-000000000001');
    expect(afterLogoutRes.status).toBe(401);

    revokeAccessTokenSession('never-used');
  });

  it('enforces Role-Based Authorization: Admin access vs Network Operator vs Viewer restrictions', async () => {
    const app = buildTestApp();

    // Admin can access /api/audit
    const adminAudit = await request(app)
      .get('/api/audit')
      .set('Authorization', 'Bearer valid-admin-token-000000000001');
    expect(adminAudit.status).toBe(200);

    // Network Operator CANNOT access admin-only /api/audit or /api/logs or /api/users/role
    const opAudit = await request(app)
      .get('/api/audit')
      .set('Authorization', 'Bearer valid-operator-token-000000002');
    expect(opAudit.status).toBe(403);

    const opLogs = await request(app)
      .get('/api/logs')
      .set('Authorization', 'Bearer valid-operator-token-000000002');
    expect(opLogs.status).toBe(403);

    // Viewer can read /api/network/status, but is restricted from /api/devices and /api/audit
    const viewerStatus = await request(app)
      .get('/api/network/status')
      .set('Authorization', 'Bearer valid-viewer-token-00000000003');
    expect(viewerStatus.status).toBe(200);
    expect(viewerStatus.body.data.phase5Pending).toBe(true);

    const viewerDevices = await request(app)
      .get('/api/devices')
      .set('Authorization', 'Bearer valid-viewer-token-00000000003');
    expect(viewerDevices.status).toBe(403);

    // Privilege escalation attempt via spoofed header is ignored
    const spoofRes = await request(app)
      .get('/api/audit')
      .set('Authorization', 'Bearer valid-viewer-token-00000000003')
      .set('x-user-role', 'admin');
    expect(spoofRes.status).toBe(403);

    const audit = await auditService.list({ page: 1, limit: 20 });
    expect(audit.items.some((e) => e.eventType === 'RBAC_ROLE_DENIED')).toBe(true);
  });

  it('returns honest 503 not-configured status on router-dependent endpoints when Supabase/router not configured', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .get('/api/network/statistics')
      .set('Authorization', 'Bearer valid-operator-token-000000002');

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('rejects malformed parameters, invalid UUIDs, inverted date ranges, and bad JSON safely', async () => {
    const app = buildTestApp();

    const badUuid = await request(app)
      .get('/api/devices/not-a-uuid')
      .set('Authorization', 'Bearer valid-operator-token-000000002');
    expect(badUuid.status).toBe(422);
    expect(badUuid.body.error.code).toBe('VALIDATION_ERROR');

    const badPagination = await request(app)
      .get('/api/devices?page=-5&limit=5000')
      .set('Authorization', 'Bearer valid-operator-token-000000002');
    expect(badPagination.status).toBe(422);

    const badDateRange = await request(app)
      .get(
        '/api/audit?from=2026-12-10T00:00:00Z&to=2026-12-01T00:00:00Z'
      )
      .set('Authorization', 'Bearer valid-admin-token-000000000001');
    expect(badDateRange.status).toBe(422);

    const badJson = await request(app)
      .post('/api/auth/verify')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('BAD_REQUEST');
  });

  it('enforces rate limiting (429 Too Many Requests)', async () => {
    const app = buildTestApp({
      config: {
        nodeEnv: 'test',
        corsAllowedOrigins: ['http://localhost:5173'],
        rateLimitWindowMs: 60_000,
        rateLimitMax: 3,
        authRateLimitMax: 2,
        routerIntegrationMode: 'not_configured',
      },
    });

    await request(app).get('/api/health');
    await request(app).get('/api/health');
    await request(app).get('/api/health');
    const limited = await request(app).get('/api/health');

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('returns 404 for unknown routes and hides stack traces in production error responses', async () => {
    const app = buildTestApp({
      config: {
        nodeEnv: 'production',
        corsAllowedOrigins: ['http://localhost:5173'],
        rateLimitWindowMs: 60_000,
        rateLimitMax: 100,
        authRateLimitMax: 30,
        routerIntegrationMode: 'not_configured',
      },
    });

    const notFound = await request(app).get('/api/non-existent-endpoint');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');
    expect(notFound.body.stack).toBeUndefined();
  });

  it('redacts secrets in audit records and supports WebSocket auth + room-based events', async () => {
    const auditRecord = await auditService.record({
      userId: '11111111-1111-4111-8111-111111111111',
      eventType: 'TEST_SECRET_REDACTION',
      actionResult: 'success',
      safeMetadata: {
        password: 'super-secret-password',
        accessToken: 'jwt-secret-value',
        safeField: 'allowed-value',
      },
    });

    expect(auditRecord.safeMetadata.password).toBe('[REDACTED]');
    expect(auditRecord.safeMetadata.accessToken).toBe('[REDACTED]');
    expect(auditRecord.safeMetadata.safeField).toBe('allowed-value');

    const app = buildTestApp();
    const httpServer = http.createServer(app);
    const hub = createSocketServer({
      httpServer,
      corsAllowedOrigins: ['http://localhost:5173'],
      tokenVerifier: mockTokenVerifier,
    });

    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const address = httpServer.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    let unauthorizedSocket: ClientSocket | null = null;
    let adminSocket: ClientSocket | null = null;
    let viewerSocket: ClientSocket | null = null;

    try {
      // 1. Unauthorized WebSocket must fail
      const unauthError = await new Promise<Error>((resolve) => {
        unauthorizedSocket = createSocketClient(baseUrl, {
          transports: ['websocket'],
          reconnection: false,
        });
        unauthorizedSocket.on('connect_error', (err) => resolve(err));
      });
      expect(unauthError.message).toMatch(/authentication/i);

      // 2. Authenticated Admin & Viewer sockets connect and receive room-scoped events
      const adminConnected = new Promise<{ role: string }>((resolve) => {
        adminSocket = createSocketClient(baseUrl, {
          transports: ['websocket'],
          auth: { token: 'valid-admin-token-000000000001' },
          reconnection: false,
        });
        adminSocket.on('connection:status', (payload) => resolve(payload));
      });

      const viewerConnected = new Promise<{ role: string }>((resolve) => {
        viewerSocket = createSocketClient(baseUrl, {
          transports: ['websocket'],
          auth: { token: 'valid-viewer-token-00000000003' },
          reconnection: false,
        });
        viewerSocket.on('connection:status', (payload) => resolve(payload));
      });

      const [adminStatus, viewerStatus] = await Promise.all([
        adminConnected,
        viewerConnected,
      ]);
      expect(adminStatus.role).toBe('admin');
      expect(viewerStatus.role).toBe('viewer');

      // Security alert must be delivered to Admin room and NOT to Viewer room
      let viewerReceivedAlert = false;
      viewerSocket!.on('security:alert', () => {
        viewerReceivedAlert = true;
      });

      const adminReceivedAlert = new Promise<{ eventType: string }>((resolve) => {
        adminSocket!.on('security:alert', (payload) => resolve(payload));
      });

      hub.emitSecurityAlert({
        eventType: 'ADMIN_ONLY_ALERT',
        severity: 'warning',
        summary: 'Test admin room alert',
        timestamp: new Date().toISOString(),
      });

      const alertPayload = await adminReceivedAlert;
      expect(alertPayload.eventType).toBe('ADMIN_ONLY_ALERT');

      await new Promise((r) => setTimeout(r, 100));
      expect(viewerReceivedAlert).toBe(false);
    } finally {
      unauthorizedSocket?.disconnect();
      adminSocket?.disconnect();
      viewerSocket?.disconnect();
      await new Promise<void>((resolve) => {
        void hub.io.close(() => resolve());
      });
    }
  });
});
