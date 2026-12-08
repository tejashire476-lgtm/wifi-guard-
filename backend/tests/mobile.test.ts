import request from 'supertest';
import { createApp } from '../src/app.js';
import { ROLE_PERMISSIONS } from '../src/services/authService.js';
import { MobileDeviceService } from '../src/services/mobileDeviceService.js';
import { SecurityEventService } from '../src/services/securityEventService.js';
import type { AuthenticatedUser, TokenVerifierFn } from '../src/types/index.js';
import { UnauthorizedError } from '../src/utils/errors.js';

const FUTURE_EXP = Math.floor(Date.now() / 1000) + 3600;
const PAST_EXP = Math.floor(Date.now() / 1000) - 120;

const TEST_USERS: Record<string, AuthenticatedUser> = {
  'p9-admin-token-000000000000001': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@wifiguard.test',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p9-admin',
  },
  'p9-operator-token-000000000002': {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'operator@wifiguard.test',
    role: 'network_operator',
    permissions: ROLE_PERMISSIONS.network_operator,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p9-op',
  },
  'p9-viewer-token-00000000000003': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'viewer@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: FUTURE_EXP,
    sessionId: 'p9-viewer',
  },
  'p9-expired-token-0000000000004': {
    id: '44444444-4444-4444-8444-444444444444',
    email: 'expired@wifiguard.test',
    role: 'viewer',
    permissions: ROLE_PERMISSIONS.viewer,
    tokenExpiresAt: PAST_EXP,
    sessionId: 'p9-exp',
  },
};

const verifier: TokenVerifierFn = async (token) => {
  const user = TEST_USERS[token];
  if (!user) throw new UnauthorizedError('Invalid token');
  return user;
};

describe('Phase 9: Android Companion Mobile API & Security Isolation', () => {
  function buildTestServer() {
    const mobileService = new MobileDeviceService();
    const securityService = new SecurityEventService();
    const { app } = createApp({
      tokenVerifier: verifier,
      mobileDeviceService: mobileService,
      securityEventService: securityService,
      config: {
        nodeEnv: 'test',
        authRateLimitMax: 100,
        rateLimitMax: 500,
      },
    });
    return { app, mobileService, securityService };
  }

  test('rejects unauthenticated and expired sessions on mobile endpoints', async () => {
    const { app } = buildTestServer();

    const noAuth = await request(app).get('/api/mobile/device');
    expect(noAuth.status).toBe(401);

    const invalidAuth = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer invalid-token-value-12345')
      .send({});
    expect(invalidAuth.status).toBe(401);

    const expired = await request(app)
      .get('/api/mobile/device/status')
      .set('Authorization', 'Bearer p9-expired-token-0000000000004');
    expect(expired.status).toBe(401);
  });

  test('enforces explicit user approval, rejects IMEI/unknown fields, and prevents duplicate registrations', async () => {
    const { app } = buildTestServer();

    const rejectedNoApproval = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-viewer-token-00000000000003')
      .send({
        registrationId: 'wg-android-device-001',
        manufacturer: 'Google',
        model: 'Pixel 8',
        androidVersion: '14',
        sdkVersion: 34,
        appVersion: '1.0.0',
        userApproved: false,
      });
    expect(rejectedNoApproval.status).toBe(422);

    const rejectedImei = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-viewer-token-00000000000003')
      .send({
        registrationId: 'wg-android-device-001',
        manufacturer: 'Google',
        model: 'Pixel 8',
        androidVersion: '14',
        appVersion: '1.0.0',
        userApproved: true,
        imei: '351234567890123',
      });
    expect(rejectedImei.status).toBe(422);

    const created = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-viewer-token-00000000000003')
      .send({
        registrationId: 'wg-android-device-001',
        manufacturer: 'Google',
        model: 'Pixel 8',
        androidVersion: '14',
        sdkVersion: 34,
        appVersion: '1.0.0',
        userApproved: true,
        telemetry: {
          batteryLevel: 84,
          chargingStatus: 'discharging',
          batteryHealth: 'good',
          availableStorage: 64000000000,
          totalStorage: 128000000000,
          networkStatus: 'connected',
          connectionType: 'wifi',
          internetAvailable: true,
        },
      });
    expect(created.status).toBe(201);
    expect(created.body.data.device.registrationStatus).toBe('active');
    expect(created.body.data.device.usedStorage).toBe(64000000000);
    expect(created.body.data.device.storageUsagePercent).toBe(50);

    const duplicateSameId = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-viewer-token-00000000000003')
      .send({
        registrationId: 'wg-android-device-001',
        manufacturer: 'Google',
        model: 'Pixel 8',
        androidVersion: '14',
        appVersion: '1.0.0',
        userApproved: true,
      });
    expect(duplicateSameId.status).toBe(409);

    const duplicateSameModel = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-viewer-token-00000000000003')
      .send({
        registrationId: 'wg-android-device-002',
        manufacturer: 'google',
        model: 'pixel 8',
        androidVersion: '14',
        appVersion: '1.0.0',
        userApproved: true,
      });
    expect(duplicateSameModel.status).toBe(409);
  });

  test('enforces strict device ownership isolation across users', async () => {
    const { app } = buildTestServer();

    const reg = await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-viewer-token-00000000000003')
      .send({
        registrationId: 'wg-owner-only-reg-001',
        manufacturer: 'Samsung',
        model: 'Galaxy S24',
        androidVersion: '14',
        sdkVersion: 34,
        appVersion: '1.0.0',
        userApproved: true,
      });
    expect(reg.status).toBe(201);

    // Operator cannot view, update, sync, deregister, or inspect history of Viewer's device
    const otherOverview = await request(app)
      .get('/api/mobile/device?registrationId=wg-owner-only-reg-001')
      .set('Authorization', 'Bearer p9-operator-token-000000000002');
    expect(otherOverview.status).toBe(403);

    const otherStatus = await request(app)
      .get('/api/mobile/device/status?registrationId=wg-owner-only-reg-001')
      .set('Authorization', 'Bearer p9-operator-token-000000000002');
    expect(otherStatus.status).toBe(403);

    const otherPatch = await request(app)
      .patch('/api/mobile/device/status')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-owner-only-reg-001',
        batteryLevel: 12,
      });
    expect(otherPatch.status).toBe(403);

    const otherSync = await request(app)
      .post('/api/mobile/device/sync')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-owner-only-reg-001',
        batteryLevel: 12,
      });
    expect(otherSync.status).toBe(403);

    const otherDelete = await request(app)
      .delete('/api/mobile/device/registration?registrationId=wg-owner-only-reg-001')
      .set('Authorization', 'Bearer p9-operator-token-000000000002');
    expect(otherDelete.status).toBe(403);

    const otherHistory = await request(app)
      .get('/api/mobile/device/history?registrationId=wg-owner-only-reg-001')
      .set('Authorization', 'Bearer p9-operator-token-000000000002');
    expect(otherHistory.status).toBe(403);

    // Admin cannot mutate/deregister another user's phone either
    const adminMutate = await request(app)
      .patch('/api/mobile/device/status')
      .set('Authorization', 'Bearer p9-admin-token-000000000000001')
      .send({
        registrationId: 'wg-owner-only-reg-001',
        batteryLevel: 50,
      });
    expect(adminMutate.status).toBe(403);

    // Admin may audit via server-side permission query
    const adminAuditRead = await request(app)
      .get(
        '/api/mobile/device?userId=33333333-3333-4333-8333-333333333333'
      )
      .set('Authorization', 'Bearer p9-admin-token-000000000000001');
    expect(adminAuditRead.status).toBe(200);
    expect(adminAuditRead.body.data.device.registrationId).toBe(
      'wg-owner-only-reg-001'
    );
  });

  test('supports status update, manual/background sync, storage validation, deregistration, and history audit', async () => {
    const { app } = buildTestServer();

    await request(app)
      .post('/api/mobile/register')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-op-pixel-9001',
        manufacturer: 'Google',
        model: 'Pixel 7a',
        androidVersion: '14',
        sdkVersion: 34,
        appVersion: '1.0.0',
        userApproved: true,
      })
      .expect(201);

    const invalidStorage = await request(app)
      .patch('/api/mobile/device/status')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-op-pixel-9001',
        availableStorage: 2000,
        totalStorage: 1000,
      });
    expect(invalidStorage.status).toBe(422);

    const updatedStatus = await request(app)
      .patch('/api/mobile/device/status')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-op-pixel-9001',
        batteryLevel: 65,
        chargingStatus: 'charging',
        batteryHealth: 'good',
        availableStorage: 32000000000,
        totalStorage: 128000000000,
        networkStatus: 'connected',
        connectionType: 'wifi',
        internetAvailable: true,
      });
    expect(updatedStatus.status).toBe(200);
    expect(updatedStatus.body.data.device.batteryLevel).toBe(65);
    expect(updatedStatus.body.data.device.storageUsagePercent).toBe(75);

    const syncRes = await request(app)
      .post('/api/mobile/device/sync')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-op-pixel-9001',
        batteryLevel: 68,
        syncTrigger: 'background',
      });
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.syncStatus).toBe('success');
    expect(syncRes.body.data.syncedAt).toBeTruthy();

    const deregister = await request(app)
      .delete('/api/mobile/device/registration?registrationId=wg-op-pixel-9001')
      .set('Authorization', 'Bearer p9-operator-token-000000000002');
    expect(deregister.status).toBe(200);
    expect(deregister.body.data.device.registrationStatus).toBe('deregistered');

    const syncAfterDereg = await request(app)
      .post('/api/mobile/device/sync')
      .set('Authorization', 'Bearer p9-operator-token-000000000002')
      .send({
        registrationId: 'wg-op-pixel-9001',
        batteryLevel: 70,
      });
    expect(syncAfterDereg.status).toBe(409);

    const historyRes = await request(app)
      .get('/api/mobile/device/history?registrationId=wg-op-pixel-9001')
      .set('Authorization', 'Bearer p9-operator-token-000000000002');
    expect(historyRes.status).toBe(200);
    const eventTypes = historyRes.body.data.history.map(
      (h: { eventType: string }) => h.eventType
    );
    expect(eventTypes).toEqual(
      expect.arrayContaining([
        'registered',
        'status_updated',
        'synced',
        'deregistered',
      ])
    );
  });
});
