import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { WiFiGuardSocketHub } from '../sockets/socketServer.js';
import type { AuthenticatedUser } from '../types/index.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { auditService } from './auditService.js';
import {
  type MobileDeviceService,
  mobileDeviceService,
} from './mobileDeviceService.js';
import { notificationService } from './notificationService.js';
import { securityEventService } from './securityEventService.js';

export type PairingSessionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'REVOKED';

export interface PairingSessionRecord {
  id: string;
  userId: string;
  requestedByEmail: string | null;
  targetRegistrationId: string | null;
  pairedDeviceId: string | null;
  pairingTokenHash: string;
  status: PairingSessionStatus;
  deviceLabel: string | null;
  manufacturer: string | null;
  model: string | null;
  androidVersion: string | null;
  appVersion: string | null;
  expiresAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PairedDeviceRecord {
  id: string;
  ownerUserId: string;
  pairingSessionId: string;
  registrationId: string;
  deviceLabel: string;
  manufacturer: string;
  model: string;
  androidVersion: string | null;
  appVersion: string | null;
  pairingStatus: 'active' | 'revoked';
  pairedAt: string;
  revokedAt: string | null;
  lastHeartbeatAt: string | null;
}

export interface PairingAuditEvent {
  id: string;
  userId: string;
  pairingSessionId: string | null;
  supportSessionId: string | null;
  registrationId: string | null;
  eventType: string;
  outcome: 'success' | 'rejected' | 'denied' | 'expired' | 'revoked' | 'ended';
  details: Record<string, unknown>;
  createdAt: string;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function secureHashMatch(rawToken: string, storedHashHex: string): boolean {
  const candidate = Buffer.from(sha256Hex(rawToken), 'hex');
  const stored = Buffer.from(storedHashHex, 'hex');
  if (candidate.length !== stored.length) return false;
  return timingSafeEqual(candidate, stored);
}

export class PairingService {
  private readonly sessions = new Map<string, PairingSessionRecord>();
  private readonly pairedDevices = new Map<string, PairedDeviceRecord>();
  private readonly auditEvents: PairingAuditEvent[] = [];
  private socketHub: WiFiGuardSocketHub | null = null;
  private onPairingRevokedCallback:
    | ((pairingSessionId: string, userId: string) => Promise<void>)
    | null = null;

  constructor(
    private readonly mobileService: MobileDeviceService = mobileDeviceService
  ) {}

  public attachSocketHub(hub: WiFiGuardSocketHub) {
    this.socketHub = hub;
  }

  public setOnPairingRevoked(
    callback: (pairingSessionId: string, userId: string) => Promise<void>
  ) {
    this.onPairingRevokedCallback = callback;
  }

  public getAuditEventsForUser(userId: string): PairingAuditEvent[] {
    return this.auditEvents.filter((e) => e.userId === userId);
  }

  public async recordSupportAuditEvent(
    event: Omit<PairingAuditEvent, 'id' | 'createdAt'>
  ): Promise<PairingAuditEvent> {
    const entry: PairingAuditEvent = {
      id: randomUUID(),
      ...event,
      createdAt: new Date().toISOString(),
    };
    this.auditEvents.unshift(entry);
    if (this.auditEvents.length > 500) {
      this.auditEvents.length = 500;
    }

    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      await supabase.from('remote_support_audit_events').insert({
        id: entry.id,
        user_id: entry.userId,
        pairing_session_id: entry.pairingSessionId,
        support_session_id: entry.supportSessionId,
        registration_id: entry.registrationId,
        event_type: entry.eventType,
        outcome: entry.outcome,
        details: entry.details,
        created_at: entry.createdAt,
      });
    }

    return entry;
  }

  private sanitizeSession(session: PairingSessionRecord) {
    return {
      id: session.id,
      userId: session.userId,
      requestedByEmail: session.requestedByEmail,
      targetRegistrationId: session.targetRegistrationId,
      pairedDeviceId: session.pairedDeviceId,
      status: session.status,
      deviceLabel: session.deviceLabel,
      manufacturer: session.manufacturer,
      model: session.model,
      androidVersion: session.androidVersion,
      appVersion: session.appVersion,
      expiresAt: session.expiresAt,
      approvedAt: session.approvedAt,
      rejectedAt: session.rejectedAt,
      revokedAt: session.revokedAt,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    };
  }

  private async persistSession(session: PairingSessionRecord): Promise<void> {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;

    await supabase.from('device_pairing_sessions').upsert(
      {
        id: session.id,
        user_id: session.userId,
        target_registration_id: session.targetRegistrationId,
        paired_device_id: session.pairedDeviceId,
        pairing_token_hash: session.pairingTokenHash,
        status: session.status,
        requested_by_email: session.requestedByEmail,
        device_label: session.deviceLabel,
        manufacturer: session.manufacturer,
        model: session.model,
        android_version: session.androidVersion,
        app_version: session.appVersion,
        expires_at: session.expiresAt,
        approved_at: session.approvedAt,
        rejected_at: session.rejectedAt,
        revoked_at: session.revokedAt,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
      },
      { onConflict: 'id' }
    );
  }

  private async persistPairedDevice(device: PairedDeviceRecord): Promise<void> {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;

    await supabase.from('paired_devices').upsert(
      {
        id: device.id,
        owner_user_id: device.ownerUserId,
        pairing_session_id: device.pairingSessionId,
        registration_id: device.registrationId,
        android_device_label: device.deviceLabel,
        manufacturer: device.manufacturer,
        model: device.model,
        android_version: device.androidVersion,
        app_version: device.appVersion,
        pairing_status: device.pairingStatus,
        paired_at: device.pairedAt,
        revoked_at: device.revokedAt,
        last_heartbeat_at: device.lastHeartbeatAt,
      },
      { onConflict: 'id' }
    );
  }

  private async expireIfNeeded(
    session: PairingSessionRecord
  ): Promise<PairingSessionRecord> {
    if (
      session.status === 'PENDING' &&
      Date.now() > new Date(session.expiresAt).getTime()
    ) {
      const updated: PairingSessionRecord = {
        ...session,
        status: 'EXPIRED',
        updatedAt: new Date().toISOString(),
      };
      this.sessions.set(updated.id, updated);
      await this.persistSession(updated);
      await this.recordSupportAuditEvent({
        userId: updated.userId,
        pairingSessionId: updated.id,
        supportSessionId: null,
        registrationId: updated.targetRegistrationId,
        eventType: 'PAIRING_SESSION_EXPIRED',
        outcome: 'expired',
        details: {},
      });
      await auditService.record({
        userId: updated.userId,
        eventType: 'PAIRING_SESSION_EXPIRED',
        actionResult: 'failure',
        resourceId: updated.id,
        category: 'Device Connection',
        severity: 'info',
      });
      this.socketHub?.io
        .to(`user:${updated.userId}`)
        .emit('pairing:status', this.sanitizeSession(updated));
      return updated;
    }
    return session;
  }

  public async createPairingSession(
    actor: AuthenticatedUser,
    input: { targetRegistrationId?: string; ttlSeconds?: number } = {}
  ) {
    if (input.targetRegistrationId) {
      const overview = await this.mobileService.getDeviceOverview(actor, {
        registrationId: input.targetRegistrationId,
      });
      if (
        !overview.device ||
        overview.device.registrationStatus !== 'active'
      ) {
        throw new ValidationError(
          'Target registered mobile device is not active'
        );
      }
    }

    const ttlSeconds = Math.max(60, Math.min(600, input.ttlSeconds ?? 180));
    const rawToken = randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

    const session: PairingSessionRecord = {
      id: randomUUID(),
      userId: actor.id,
      requestedByEmail: actor.email,
      targetRegistrationId: input.targetRegistrationId ?? null,
      pairedDeviceId: null,
      pairingTokenHash: sha256Hex(rawToken),
      status: 'PENDING',
      deviceLabel: null,
      manufacturer: null,
      model: null,
      androidVersion: null,
      appVersion: null,
      expiresAt,
      approvedAt: null,
      rejectedAt: null,
      revokedAt: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.sessions.set(session.id, session);
    await this.persistSession(session);

    await this.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: session.id,
      supportSessionId: null,
      registrationId: session.targetRegistrationId,
      eventType: 'PAIRING_SESSION_CREATED',
      outcome: 'success',
      details: { ttlSeconds },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'PAIRING_SESSION_CREATED',
      actionResult: 'success',
      resourceId: session.id,
      category: 'Device Connection',
      severity: 'info',
    });

    const qrPayload = JSON.stringify({
      type: 'wifiguard_pair_v1',
      sessionId: session.id,
      pairingToken: rawToken,
      expiresAt: session.expiresAt,
    });

    return {
      session: this.sanitizeSession(session),
      qrPayload,
      ttlSeconds,
    };
  }

  public async getPairingSession(actor: AuthenticatedUser, sessionId: string) {
    const raw = this.sessions.get(sessionId);
    if (!raw) {
      throw new NotFoundError('Pairing session not found');
    }
    if (raw.userId !== actor.id) {
      await auditService.record({
        userId: actor.id,
        eventType: 'PAIRING_CROSS_ACCOUNT_DENIED',
        actionResult: 'denied',
        resourceId: sessionId,
        category: 'Security Alerts',
        severity: 'warning',
      });
      throw new ForbiddenError(
        'You are not authorized to access another user’s pairing session'
      );
    }

    const checked = await this.expireIfNeeded(raw);
    return this.sanitizeSession(checked);
  }

  public async listPairingData(actor: AuthenticatedUser) {
    const checkedSessions = await Promise.all(
      Array.from(this.sessions.values())
        .filter((s) => s.userId === actor.id)
        .map((s) => this.expireIfNeeded(s))
    );

    const pairedDevices = Array.from(this.pairedDevices.values())
      .filter((d) => d.ownerUserId === actor.id)
      .sort((a, b) => b.pairedAt.localeCompare(a.pairedAt));

    return {
      sessions: checkedSessions
        .map((s) => this.sanitizeSession(s))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      pairedDevices,
    };
  }

  public async approvePairingSession(
    actor: AuthenticatedUser,
    sessionId: string,
    input: {
      pairingToken: string;
      registrationId: string;
      deviceLabel?: string;
      userApproved: boolean;
    }
  ) {
    if (!input.userApproved) {
      throw new ValidationError(
        'Explicit device owner approval is required to complete pairing'
      );
    }

    const raw = this.sessions.get(sessionId);
    if (!raw) {
      throw new NotFoundError('Pairing session not found');
    }

    // Strict cross-account check before revealing token/state validity
    if (raw.userId !== actor.id) {
      await this.recordSupportAuditEvent({
        userId: actor.id,
        pairingSessionId: sessionId,
        supportSessionId: null,
        registrationId: input.registrationId,
        eventType: 'PAIRING_CROSS_ACCOUNT_BLOCKED',
        outcome: 'denied',
        details: { targetUserId: raw.userId },
      });
      await securityEventService.record({
        category: 'Authorization',
        severity: 'HIGH',
        sourceComponent: 'pairingService',
        relatedUserId: actor.id,
        description: `Cross-account pairing approval attempt blocked for session ${sessionId}.`,
        detectionRule: 'RULE_CROSS_ACCOUNT_PAIRING_ATTEMPT',
        dedupeKey: `pair_xacct:${actor.id}:${sessionId}`,
      });
      await notificationService.notify({
        recipientRole: 'admin',
        category: 'unauthorized_api_access',
        severity: 'HIGH',
        title: 'Cross-Account Pairing Attempt Blocked',
        message: `User ${actor.email ?? actor.id} attempted to approve another user's pairing session.`,
        dedupeKey: `notif_pair_xacct:${actor.id}:${sessionId}`,
      });
      throw new ForbiddenError(
        'Cross-account pairing approval is forbidden'
      );
    }

    const session = await this.expireIfNeeded(raw);

    if (session.status === 'EXPIRED') {
      throw new AppError(
        410,
        'PAIRING_TOKEN_EXPIRED',
        'Pairing QR token has expired. Generate a new pairing QR code.'
      );
    }

    if (session.status !== 'PENDING') {
      await securityEventService.record({
        category: 'Authorization',
        severity: 'MEDIUM',
        sourceComponent: 'pairingService',
        relatedUserId: actor.id,
        description: `Attempted reuse of ${session.status} pairing session ${sessionId}.`,
        detectionRule: 'RULE_PAIRING_TOKEN_REPLAY',
        dedupeKey: `pair_replay:${sessionId}`,
      });
      throw new ConflictError(
        `Pairing token has already been consumed (${session.status})`
      );
    }

    if (!secureHashMatch(input.pairingToken, session.pairingTokenHash)) {
      await this.recordSupportAuditEvent({
        userId: actor.id,
        pairingSessionId: sessionId,
        supportSessionId: null,
        registrationId: input.registrationId,
        eventType: 'PAIRING_INVALID_TOKEN',
        outcome: 'denied',
        details: {},
      });
      await auditService.record({
        userId: actor.id,
        eventType: 'PAIRING_INVALID_TOKEN',
        actionResult: 'denied',
        resourceId: sessionId,
        category: 'Security Alerts',
        severity: 'warning',
      });
      throw new ForbiddenError('Invalid pairing QR token');
    }

    if (
      session.targetRegistrationId &&
      session.targetRegistrationId !== input.registrationId
    ) {
      throw new ForbiddenError(
        'Pairing session is bound to a different registered mobile device'
      );
    }

    // Verify registered device exists and is owned by actor
    const deviceOverview = await this.mobileService.getDeviceOverview(actor, {
      registrationId: input.registrationId,
    });
    const registeredDevice = deviceOverview.device;
    if (
      !registeredDevice ||
      registeredDevice.registrationStatus !== 'active'
    ) {
      throw new ValidationError(
        'Device must have an active authenticated WiFi Guard mobile registration before pairing'
      );
    }

    const now = new Date().toISOString();
    const label =
      input.deviceLabel?.trim() ||
      `${registeredDevice.manufacturer} ${registeredDevice.model}`;

    const pairedDevice: PairedDeviceRecord = {
      id: randomUUID(),
      ownerUserId: actor.id,
      pairingSessionId: session.id,
      registrationId: registeredDevice.registrationId,
      deviceLabel: label,
      manufacturer: registeredDevice.manufacturer,
      model: registeredDevice.model,
      androidVersion: registeredDevice.androidVersion,
      appVersion: registeredDevice.appVersion,
      pairingStatus: 'active',
      pairedAt: now,
      revokedAt: null,
      lastHeartbeatAt: registeredDevice.lastSyncAt ?? now,
    };

    this.pairedDevices.set(pairedDevice.id, pairedDevice);
    await this.persistPairedDevice(pairedDevice);

    const approvedSession: PairingSessionRecord = {
      ...session,
      targetRegistrationId: registeredDevice.registrationId,
      pairedDeviceId: pairedDevice.id,
      status: 'APPROVED',
      deviceLabel: label,
      manufacturer: registeredDevice.manufacturer,
      model: registeredDevice.model,
      androidVersion: registeredDevice.androidVersion,
      appVersion: registeredDevice.appVersion,
      approvedAt: now,
      updatedAt: now,
    };

    this.sessions.set(approvedSession.id, approvedSession);
    await this.persistSession(approvedSession);

    await this.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: approvedSession.id,
      supportSessionId: null,
      registrationId: registeredDevice.registrationId,
      eventType: 'PAIRING_APPROVED',
      outcome: 'success',
      details: { pairedDeviceId: pairedDevice.id, deviceLabel: label },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'PAIRING_APPROVED',
      actionResult: 'success',
      resourceId: approvedSession.id,
      category: 'Device Connection',
      severity: 'info',
      safeMetadata: { registrationId: registeredDevice.registrationId },
    });

    const sanitized = this.sanitizeSession(approvedSession);
    this.socketHub?.io
      .to(`user:${actor.id}`)
      .emit('pairing:status', { session: sanitized, pairedDevice });

    return {
      session: sanitized,
      pairedDevice,
    };
  }

  public async rejectPairingSession(
    actor: AuthenticatedUser,
    sessionId: string,
    input: { pairingToken: string; reason?: string }
  ) {
    const raw = this.sessions.get(sessionId);
    if (!raw) throw new NotFoundError('Pairing session not found');
    if (raw.userId !== actor.id) {
      throw new ForbiddenError(
        'Cannot reject another user’s pairing session'
      );
    }

    const session = await this.expireIfNeeded(raw);
    if (session.status !== 'PENDING') {
      throw new ConflictError(
        `Cannot reject pairing session in status ${session.status}`
      );
    }
    if (!secureHashMatch(input.pairingToken, session.pairingTokenHash)) {
      throw new ForbiddenError('Invalid pairing QR token');
    }

    const now = new Date().toISOString();
    const rejected: PairingSessionRecord = {
      ...session,
      status: 'REJECTED',
      rejectedAt: now,
      updatedAt: now,
    };

    this.sessions.set(rejected.id, rejected);
    await this.persistSession(rejected);

    await this.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: rejected.id,
      supportSessionId: null,
      registrationId: rejected.targetRegistrationId,
      eventType: 'PAIRING_REJECTED',
      outcome: 'rejected',
      details: { reason: input.reason ?? 'Owner declined pairing request' },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'PAIRING_REJECTED',
      actionResult: 'denied',
      resourceId: rejected.id,
      category: 'Consent',
      severity: 'info',
    });

    const sanitized = this.sanitizeSession(rejected);
    this.socketHub?.io
      .to(`user:${actor.id}`)
      .emit('pairing:status', { session: sanitized });

    return sanitized;
  }

  public async revokePairingSession(
    actor: AuthenticatedUser,
    sessionId: string
  ) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new NotFoundError('Pairing session not found');
    if (session.userId !== actor.id) {
      throw new ForbiddenError(
        'Cannot revoke another user’s pairing session'
      );
    }

    if (session.status === 'REVOKED') {
      return {
        session: this.sanitizeSession(session),
        pairedDevice: session.pairedDeviceId
          ? this.pairedDevices.get(session.pairedDeviceId) ?? null
          : null,
      };
    }

    const now = new Date().toISOString();
    const revokedSession: PairingSessionRecord = {
      ...session,
      status: 'REVOKED',
      revokedAt: now,
      updatedAt: now,
    };
    this.sessions.set(revokedSession.id, revokedSession);
    await this.persistSession(revokedSession);

    let updatedPairedDevice: PairedDeviceRecord | null = null;
    if (session.pairedDeviceId) {
      const existingPd = this.pairedDevices.get(session.pairedDeviceId);
      if (existingPd) {
        updatedPairedDevice = {
          ...existingPd,
          pairingStatus: 'revoked',
          revokedAt: now,
        };
        this.pairedDevices.set(updatedPairedDevice.id, updatedPairedDevice);
        await this.persistPairedDevice(updatedPairedDevice);
      }
    }

    if (this.onPairingRevokedCallback) {
      await this.onPairingRevokedCallback(revokedSession.id, actor.id);
    }

    await this.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: revokedSession.id,
      supportSessionId: null,
      registrationId: revokedSession.targetRegistrationId,
      eventType: 'PAIRING_REVOKED',
      outcome: 'revoked',
      details: { pairedDeviceId: revokedSession.pairedDeviceId },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'PAIRING_REVOKED',
      actionResult: 'success',
      resourceId: revokedSession.id,
      category: 'Device Connection',
      severity: 'warning',
    });

    const sanitized = this.sanitizeSession(revokedSession);
    this.socketHub?.io.to(`user:${actor.id}`).emit('pairing:status', {
      session: sanitized,
      pairedDevice: updatedPairedDevice,
    });

    return {
      session: sanitized,
      pairedDevice: updatedPairedDevice,
    };
  }

  public getActivePairingForRemoteSupport(
    userId: string,
    pairedDeviceId?: string,
    pairingSessionId?: string
  ): { session: PairingSessionRecord; pairedDevice: PairedDeviceRecord } {
    let pairedDevice: PairedDeviceRecord | undefined;

    if (pairedDeviceId) {
      pairedDevice = this.pairedDevices.get(pairedDeviceId);
    } else if (pairingSessionId) {
      const session = this.sessions.get(pairingSessionId);
      if (session?.pairedDeviceId) {
        pairedDevice = this.pairedDevices.get(session.pairedDeviceId);
      }
    }

    if (!pairedDevice) {
      throw new NotFoundError('Paired device not found');
    }
    if (pairedDevice.ownerUserId !== userId) {
      throw new ForbiddenError(
        'Cannot request remote support for another user’s device'
      );
    }
    if (pairedDevice.pairingStatus !== 'active') {
      throw new ConflictError(
        'Pairing has been revoked. Pair the device again before requesting support.'
      );
    }

    const session = this.sessions.get(pairedDevice.pairingSessionId);
    if (!session || session.status !== 'APPROVED') {
      throw new ConflictError('Pairing session is no longer active');
    }

    return { session, pairedDevice };
  }
}

export const pairingService = new PairingService(mobileDeviceService);
