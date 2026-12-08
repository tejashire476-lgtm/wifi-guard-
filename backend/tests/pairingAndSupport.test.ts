import http from 'node:http';
import { io as createSocketClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { buildSessionIceConfig } from '../src/config/webrtc.js';
import { ROLE_PERMISSIONS } from '../src/services/authService.js';
import { MobileDeviceService } from '../src/services/mobileDeviceService.js';
import { PairingService } from '../src/services/pairingService.js';
import { RemoteSupportService } from '../src/services/remoteSupportService.js';
import { createSocketServer } from '../src/sockets/socketServer.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'p10-owner-a-token-0000000000001': {
    id: 'aaaa1111-1111-4111-8111-111111111111',
    email: 'ownerA@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p10-owner-a',
  },
  'p10-owner-b-token-0000000000002': {
    id: 'bbbb2222-2222-4222-8222-222222222222',
    email: 'ownerB@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p10-owner-b',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid token');
  return user;
};

describe('Phase 10: Secure QR Device Pairing, Ownership & Consent WebRTC Remote Support', () => {
  function setupPlatform() {
    const mobileService = new MobileDeviceService();
    const pairingService = new PairingService(mobileService);
    const remoteSupportService = new RemoteSupportService(pairingService);

    const { app, config } = createApp({
      tokenVerifier: verifier,
      mobileDeviceService: mobileService,
      pairingService,
      remoteSupportService,
      config: {
        nodeEnv: 'test',
        authRateLimitMax: 200,
        rateLimitMax: 500,
      },
    });

    const httpServer = http.createServer(app);
    const socketHub = createSocketServer({
      httpServer,
      corsAllowedOrigins: config.corsAllowedOrigins,
      tokenVerifier: verifier,
      remoteSupportService,
    });
    pairingService.attachSocketHub(socketHub);
    remoteSupportService.attachSocketHub(socketHub);

    return {
      app,
      httpServer,
      socketHub,
      mobileService,
      pairingService,
      remoteSupportService,
    };
  }

  async function registerOwnerADevice(
    app: ReturnType<typeof setupPlatform>['app'],
    regId = 'wg-android-owner-a-01'
  ) {
    await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        registrationId: regId,
        manufacturer: 'Google',
        model: 'Pixel 8 Pro',
        androidVersion: '14',
        sdkVersion: 34,
        appVersion: '1.0.0',
        userApproved: true,
      })
      .expect(201);
    return regId;
  }

  test('rejects unauthenticated pairing/support calls, invalid QR tokens, replay reuse, and cross-account attempts', async () => {
    const { app } = setupPlatform();
    const regId = await registerOwnerADevice(app);

    // 1. Unauthenticated requests blocked
    await request(app).post('/api/pairing/sessions').send({}).expect(401);
    await request(app)
      .post('/api/remote-support/sessions')
      .send({ pairingSessionId: '11111111-1111-4111-8111-111111111111' })
      .expect(401);

    // 2. Owner A creates short-lived pairing session
    const created = await request(app)
      .post('/api/pairing/sessions')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ targetRegistrationId: regId, ttlSeconds: 180 })
      .expect(201);

    const parsedQr = JSON.parse(created.body.data.qrPayload) as {
      type: string;
      sessionId: string;
      pairingToken: string;
      expiresAt: string;
    };
    expect(parsedQr.type).toBe('wifiguard_pair_v1');
    expect(created.body.data.qrPayload).not.toContain('SECRET');

    // 3. Wrong QR token fails with 403
    await request(app)
      .post(`/api/pairing/sessions/${parsedQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        pairingToken: 'wrong-qr-token-value-0000000000',
        registrationId: regId,
        userApproved: true,
      })
      .expect(403);

    // 4. Cross-account approval (Owner B / even Admin!) fails with 403
    await request(app)
      .post(`/api/pairing/sessions/${parsedQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-b-token-0000000000002')
      .send({
        pairingToken: parsedQr.pairingToken,
        registrationId: regId,
        userApproved: true,
      })
      .expect(403);

    // 5. Missing userApproved rejected cleanly with 422
    await request(app)
      .post(`/api/pairing/sessions/${parsedQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        pairingToken: parsedQr.pairingToken,
        registrationId: regId,
        userApproved: false,
      })
      .expect(422);

    // 6. Owner A explicitly approves -> succeeds (200)
    const approved = await request(app)
      .post(`/api/pairing/sessions/${parsedQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        pairingToken: parsedQr.pairingToken,
        registrationId: regId,
        userApproved: true,
      })
      .expect(200);
    expect(approved.body.data.session.status).toBe('APPROVED');

    // 7. Replaying same QR token fails with 409 Conflict
    await request(app)
      .post(`/api/pairing/sessions/${parsedQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        pairingToken: parsedQr.pairingToken,
        registrationId: regId,
        userApproved: true,
      })
      .expect(409);
  });

  test('handles expired QR tokens, pairing rejection, and pairing revocation blocking remote support', async () => {
    const { app, pairingService } = setupPlatform();
    const regId = await registerOwnerADevice(app, 'wg-android-exp-002');

    // Create pairing session and simulate expiry
    const expCreate = await request(app)
      .post('/api/pairing/sessions')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ targetRegistrationId: regId, ttlSeconds: 60 })
      .expect(201);
    const expQr = JSON.parse(expCreate.body.data.qrPayload) as {
      sessionId: string;
      pairingToken: string;
    };

    // Force internal expiration for deterministic test
    const internalSessions = (pairingService as unknown as {
      sessions: Map<string, { expiresAt: string }>;
    }).sessions;
    const targetRec = internalSessions.get(expQr.sessionId);
    expect(targetRec).toBeTruthy();
    targetRec!.expiresAt = new Date(Date.now() - 10_000).toISOString();

    await request(app)
      .post(`/api/pairing/sessions/${expQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        pairingToken: expQr.pairingToken,
        registrationId: regId,
        userApproved: true,
      })
      .expect(410);

    // Reject flow
    const rejCreate = await request(app)
      .post('/api/pairing/sessions')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ targetRegistrationId: regId })
      .expect(201);
    const rejQr = JSON.parse(rejCreate.body.data.qrPayload) as {
      sessionId: string;
      pairingToken: string;
    };
    const rejRes = await request(app)
      .post(`/api/pairing/sessions/${rejQr.sessionId}/reject`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ pairingToken: rejQr.pairingToken, reason: 'User declined' })
      .expect(200);
    expect(rejRes.body.data.session.status).toBe('REJECTED');

    // Approve fresh pairing, start support request, then revoke pairing -> terminates support & blocks new requests
    const liveCreate = await request(app)
      .post('/api/pairing/sessions')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ targetRegistrationId: regId })
      .expect(201);
    const liveQr = JSON.parse(liveCreate.body.data.qrPayload) as {
      sessionId: string;
      pairingToken: string;
    };
    await request(app)
      .post(`/api/pairing/sessions/${liveQr.sessionId}/approve`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({
        pairingToken: liveQr.pairingToken,
        registrationId: regId,
        userApproved: true,
      })
      .expect(200);

    const supportReq = await request(app)
      .post('/api/remote-support/sessions')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ pairingSessionId: liveQr.sessionId })
      .expect(201);
    const supportId = supportReq.body.data.session.id as string;

    // Cross-account access to support session denied
    await request(app)
      .get(`/api/remote-support/sessions/${supportId}`)
      .set('Authorization', 'Bearer p10-owner-b-token-0000000000002')
      .expect(403);

    // Revoke pairing
    await request(app)
      .post(`/api/pairing/sessions/${liveQr.sessionId}/revoke`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .expect(200);

    // Support session automatically ended upon pairing revocation
    const afterRevoke = await request(app)
      .get(`/api/remote-support/sessions/${supportId}`)
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .expect(200);
    expect(afterRevoke.body.data.session.status).toBe('ENDED');

    // Attempting new remote support on revoked pairing fails with 409 Conflict
    await request(app)
      .post('/api/remote-support/sessions')
      .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
      .send({ pairingSessionId: liveQr.sessionId })
      .expect(409);
  });

  test('enforces Socket.IO WebRTC room security, relays authorized signaling, and invalidates ended/expired credentials', async () => {
    const { app, httpServer, socketHub, remoteSupportService } = setupPlatform();
    const regId = await registerOwnerADevice(app, 'wg-android-rtc-003');

    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Expected TCP port');
    const wsUrl = `http://127.0.0.1:${addr.port}`;

    let ownerSocketA1: ClientSocket | null = null;
    let ownerSocketA2: ClientSocket | null = null;
    let attackerSocketB: ClientSocket | null = null;

    try {
      const pairCreate = await request(app)
        .post('/api/pairing/sessions')
        .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
        .send({ targetRegistrationId: regId })
        .expect(201);
      const qr = JSON.parse(pairCreate.body.data.qrPayload) as {
        sessionId: string;
        pairingToken: string;
      };
      await request(app)
        .post(`/api/pairing/sessions/${qr.sessionId}/approve`)
        .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
        .send({
          pairingToken: qr.pairingToken,
          registrationId: regId,
          userApproved: true,
        })
        .expect(200);

      const supportCreate = await request(app)
        .post('/api/remote-support/sessions')
        .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
        .send({ pairingSessionId: qr.sessionId })
        .expect(201);
      const sessionId = supportCreate.body.data.session.id as string;

      // Approve support + MediaProjection consent
      const approved = await request(app)
        .post(`/api/remote-support/sessions/${sessionId}/approve`)
        .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
        .send({
          userApproved: true,
          mediaProjectionGranted: true,
          registrationId: regId,
        })
        .expect(200);
      expect(approved.body.data.session.status).toBe('ACTIVE');
      const cred = approved.body.data.sessionCredential as string;

      ownerSocketA1 = createSocketClient(wsUrl, {
        auth: { token: 'p10-owner-a-token-0000000000001' },
        transports: ['websocket'],
      });
      ownerSocketA2 = createSocketClient(wsUrl, {
        auth: { token: 'p10-owner-a-token-0000000000001' },
        transports: ['websocket'],
      });
      attackerSocketB = createSocketClient(wsUrl, {
        auth: { token: 'p10-owner-b-token-0000000000002' },
        transports: ['websocket'],
      });

      await Promise.all([
        new Promise<void>((res) => ownerSocketA1!.on('connect', res)),
        new Promise<void>((res) => ownerSocketA2!.on('connect', res)),
        new Promise<void>((res) => attackerSocketB!.on('connect', res)),
      ]);

      // Cross-account Socket.IO room join MUST be denied
      const attackerJoin = await new Promise<{ joined: boolean; error?: string }>((res) => {
        attackerSocketB!.emit(
          'webrtc:join',
          { sessionId, sessionCredential: cred },
          res
        );
      });
      expect(attackerJoin.joined).toBe(false);

      // Both authorized sockets join support room
      const join1 = await new Promise<{ joined: boolean }>((res) => {
        ownerSocketA1!.emit('webrtc:join', { sessionId, sessionCredential: cred }, res);
      });
      const join2 = await new Promise<{ joined: boolean }>((res) => {
        ownerSocketA2!.emit('webrtc:join', { sessionId, sessionCredential: cred }, res);
      });
      expect(join1.joined).toBe(true);
      expect(join2.joined).toBe(true);

      // Relay WebRTC offer cleanly
      const offerPromise = new Promise<{ sessionId: string; sdp: string }>((res) => {
        ownerSocketA2!.once('webrtc:offer', res);
      });
      ownerSocketA1.emit('webrtc:offer', {
        sessionId,
        type: 'offer',
        sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n',
      });
      const receivedOffer = await offerPromise;
      expect(receivedOffer.sessionId).toBe(sessionId);

      // End session -> invalidates credentials -> subsequent webrtc:join denied
      await request(app)
        .post(`/api/remote-support/sessions/${sessionId}/end`)
        .set('Authorization', 'Bearer p10-owner-a-token-0000000000001')
        .send({ reason: 'Completed support' })
        .expect(200);

      const postEndJoin = await new Promise<{ joined: boolean; error?: string }>((res) => {
        ownerSocketA1!.emit('webrtc:join', { sessionId, sessionCredential: cred }, res);
      });
      expect(postEndJoin.joined).toBe(false);

      // Verify expired session credential rejection directly
      const checkAuth = await remoteSupportService.authorizeSignalingAccess(
        'aaaa1111-1111-4111-8111-111111111111',
        sessionId,
        cred
      );
      expect(checkAuth.allowed).toBe(false);
    } finally {
      ownerSocketA1?.disconnect();
      ownerSocketA2?.disconnect();
      attackerSocketB?.disconnect();
      socketHub.io.close();
      httpServer.close();
    }
  });

  test('generates ephemeral TURN HMAC credentials without exposing server shared secret', () => {
    const prevUrls = process.env.WEBRTC_TURN_URLS;
    const prevSecret = process.env.WEBRTC_TURN_SHARED_SECRET;
    try {
      process.env.WEBRTC_TURN_URLS = 'turn:turn.wifiguard.test:3478?transport=udp';
      process.env.WEBRTC_TURN_SHARED_SECRET = 'super-secret-coturn-hmac-key-2026';

      const ice = buildSessionIceConfig({
        sessionId: 'sess-123',
        userId: 'user-456',
        ttlSeconds: 300,
      });
      expect(ice.turnConfigured).toBe(true);
      const serialized = JSON.stringify(ice);
      expect(serialized).not.toContain('super-secret-coturn-hmac-key-2026');
      const turnEntry = ice.iceServers.find((s) =>
        s.urls.some((u) => u.startsWith('turn:'))
      );
      expect(turnEntry?.username).toContain(':sess-123:user-456');
      expect(turnEntry?.credential).toBeTruthy();
    } finally {
      process.env.WEBRTC_TURN_URLS = prevUrls;
      process.env.WEBRTC_TURN_SHARED_SECRET = prevSecret;
    }
  });
});
