import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { computeOpenNdsHid, signPortalSessionToken } from '../src/portal/openndsAuth.js';
import { auditService } from '../src/services/auditService.js';
import { ROLE_PERMISSIONS } from '../src/services/authService.js';
import { PortalService } from '../src/services/portalService.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;
const TEST_FAS_KEY = 'test-opennds-fas-key-super-secret-001';

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'portal-admin-token-000000000001': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'portal-admin',
  },
  'portal-viewer-token-00000000003': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'portal-viewer',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid token');
  return user;
};

describe('Phase 6: OpenNDS Captive Portal Security, FAS Auth, Consent & Session Management', () => {
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.OPENNDS_FAS_KEY = TEST_FAS_KEY;
    process.env.PORTAL_NETWORK_NAME = 'WiFiGuard-Guest-Test';
    auditService.clearForTests();
  });

  function setupPortalApp() {
    const portalService = new PortalService();
    portalService.clearForTests();
    const { app } = createApp({
      tokenVerifier: verifier,
      portalService,
      config: {
        nodeEnv: 'test',
        corsAllowedOrigins: ['http://localhost:5173'],
        rateLimitWindowMs: 60_000,
        rateLimitMax: 200,
        authRateLimitMax: 50,
        routerIntegrationMode: 'openwrt_ubus',
      },
    });
    return { app, portalService };
  }

  it('serves readable Privacy Policy and Network Usage Policy without deceptive promises', async () => {
    const { app } = setupPortalApp();
    const res = await request(app).get('/api/portal/policies');

    expect(res.status).toBe(200);
    expect(res.body.data.networkName).toBe('WiFiGuard-Guest-Test');
    expect(res.body.data.privacyPolicy.collectedInformation.length).toBeGreaterThan(0);
    expect(res.body.data.privacyPolicy.administratorContact).toBeTruthy();
    expect(res.body.data.networkUsagePolicy.monitoringDisclosure).toMatch(
      /does NOT grant permission for remote screen sharing/i
    );
  });

  it('verifies OpenNDS FAS Level 1 and encrypted Level 2 payloads, and blocks FAS token replay', async () => {
    const { app } = setupPortalApp();

    // 1. FAS Level 1 (base64 query string with valid sha256 hid)
    const tok1 = 'tok-guest-001';
    const hid1 = computeOpenNdsHid(tok1, TEST_FAS_KEY);
    const fasL1 = Buffer.from(
      `tok=${tok1}&hid=${hid1}&clientip=192.168.20.44&clientmac=aa:bb:cc:dd:ee:44&gatewayname=WiFiGuard-Guest&gatewayurl=http://192.168.20.1:2050/opennds_auth&originurl=http://example.com`,
      'utf8'
    ).toString('base64');

    const statusRes = await request(app).get(
      `/api/portal/status?fas=${encodeURIComponent(fasL1)}`
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.openndsStatus).toBe('fas_verified');
    expect(statusRes.body.data.session.openndsVerified).toBe(true);
    expect(statusRes.body.data.portalSessionToken).toBeTruthy();

    // Replay of same OpenNDS token MUST be blocked (409)
    const replayRes = await request(app).get(
      `/api/portal/status?fas=${encodeURIComponent(fasL1)}`
    );
    expect(replayRes.status).toBe(409);

    // 2. FAS Level 2 (AES-256-CBC encrypted payload + iv)
    const tok2 = 'tok-guest-002';
    const hid2 = computeOpenNdsHid(tok2, TEST_FAS_KEY);
    const key = createHash('sha256').update(TEST_FAS_KEY).digest();
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', key, iv);
    const encrypted = Buffer.concat([
      cipher.update(
        `tok=${tok2}&hid=${hid2}&clientip=192.168.20.45&gatewayurl=http://192.168.20.1:2050/opennds_auth`,
        'utf8'
      ),
      cipher.final(),
    ]).toString('base64');

    const l2Res = await request(app).get(
      `/api/portal/status?fas=${encodeURIComponent(encrypted)}&iv=${iv.toString('hex')}`
    );
    expect(l2Res.status).toBe(200);
    expect(l2Res.body.data.session.openndsVerified).toBe(true);

    // 3. Forged / arbitrary FAS payload rejected (401)
    const forgedFas = Buffer.from(
      'tok=spoofed&hid=00000000000000000000000000000000&clientip=10.0.0.5',
      'utf8'
    ).toString('base64');
    const forgedRes = await request(app).get(
      `/api/portal/status?fas=${encodeURIComponent(forgedFas)}`
    );
    expect(forgedRes.status).toBe(401);
  });

  it('enforces explicit consent checkbox, prevents duplicate consent, and blocks cross-session access', async () => {
    const { app } = setupPortalApp();

    // Initialize two separate guest sessions
    const s1Res = await request(app).get('/api/portal/status?initPreview=true');
    const s2Res = await request(app).get('/api/portal/status?initPreview=true');
    const token1 = s1Res.body.data.portalSessionToken as string;
    const session1Id = s1Res.body.data.session.sessionId as string;
    const token2 = s2Res.body.data.portalSessionToken as string;

    // Missing token -> 401
    const noTokenConsent = await request(app).post('/api/portal/consent').send({
      accepted: true,
      privacyPolicyAccepted: true,
      usagePolicyAccepted: true,
      policyVersion: 'v1.2.0',
    });
    expect(noTokenConsent.status).toBe(401);

    // Unchecked privacy/usage acceptance -> 422
    const uncheckedRes = await request(app)
      .post('/api/portal/consent')
      .set('x-portal-token', token1)
      .send({
        accepted: false,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: false,
        policyVersion: 'v1.2.0',
      });
    expect(uncheckedRes.status).toBe(422);

    // Cross-session access attempt (Guest 2 trying to read or consent for Guest 1) -> 403
    const crossRead = await request(app)
      .get(`/api/portal/session?sessionId=${session1Id}`)
      .set('x-portal-token', token2);
    expect(crossRead.status).toBe(403);

    const crossConsent = await request(app)
      .post('/api/portal/consent')
      .set('x-portal-token', token2)
      .send({
        accepted: true,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: true,
        policyVersion: 'v1.2.0',
        portalSessionId: session1Id,
      });
    expect(crossConsent.status).toBe(403);

    // Valid consent submission on fresh session -> 201
    const s3Res = await request(app).get('/api/portal/status?initPreview=true');
    const token3 = s3Res.body.data.portalSessionToken as string;
    const session3Id = s3Res.body.data.session.sessionId as string;

    const okConsent = await request(app)
      .post('/api/portal/consent')
      .set('x-portal-token', token3)
      .send({
        accepted: true,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: true,
        policyVersion: 'v1.2.0',
        portalSessionId: session3Id,
      });
    expect(okConsent.status).toBe(201);
    expect(okConsent.body.data.consent.scope).toBe('captive_portal_access_only');
    expect(okConsent.body.data.session.status).toBe('authenticated');

    // Duplicate consent submission for same session & policyVersion -> 409 Conflict
    const dupConsent = await request(app)
      .post('/api/portal/consent')
      .set('x-portal-token', token3)
      .send({
        accepted: true,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: true,
        policyVersion: 'v1.2.0',
      });
    expect(dupConsent.status).toBe(409);
  });

  it('handles portal disconnect termination and expired portal tokens', async () => {
    const { app } = setupPortalApp();

    const sRes = await request(app).get('/api/portal/status?initPreview=true');
    const token = sRes.body.data.portalSessionToken as string;

    const disconnectRes = await request(app)
      .post('/api/portal/disconnect')
      .set('x-portal-token', token)
      .send({});
    expect(disconnectRes.status).toBe(200);
    expect(disconnectRes.body.data.session.status).toBe('disconnected');
    expect(disconnectRes.body.data.message).toMatch(/Wi-Fi radio/i);

    // Submitting consent after disconnect must be blocked (409)
    const afterDisconnect = await request(app)
      .post('/api/portal/consent')
      .set('x-portal-token', token)
      .send({
        accepted: true,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: true,
        policyVersion: 'v1.2.0',
      });
    expect(afterDisconnect.status).toBe(409);

    // Expired signed portal token -> 401
    const expiredToken = signPortalSessionToken({
      sid: sRes.body.data.session.sessionId,
      nsid: 'local',
      exp: Math.floor(Date.now() / 1000) - 30,
    });
    const expiredRes = await request(app)
      .get('/api/portal/session')
      .set('x-portal-token', expiredToken);
    expect(expiredRes.status).toBe(401);
  });

  it('protects /api/portal/consent-history for Admin only (blocks guests and viewers)', async () => {
    const { app } = setupPortalApp();

    const sRes = await request(app).get('/api/portal/status?initPreview=true');
    const guestToken = sRes.body.data.portalSessionToken as string;

    await request(app)
      .post('/api/portal/consent')
      .set('x-portal-token', guestToken)
      .send({
        accepted: true,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: true,
        policyVersion: 'v1.2.0',
      });

    // Unauthenticated guest -> 401
    const unauth = await request(app).get('/api/portal/consent-history');
    expect(unauth.status).toBe(401);

    // Viewer -> 403
    const viewer = await request(app)
      .get('/api/portal/consent-history')
      .set('Authorization', 'Bearer portal-viewer-token-00000000003');
    expect(viewer.status).toBe(403);

    // Admin -> 200
    const admin = await request(app)
      .get('/api/portal/consent-history')
      .set('Authorization', 'Bearer portal-admin-token-000000000001');
    expect(admin.status).toBe(200);
    expect(admin.body.data.items).toHaveLength(1);
    expect(admin.body.data.items[0].policyVersion).toBe('v1.2.0');
  });
});
