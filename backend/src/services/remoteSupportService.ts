import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { buildSessionIceConfig, type IceServerEntry } from '../config/webrtc.js';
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
  type PairingService,
  pairingService,
} from './pairingService.js';

export type RemoteSupportStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'ACTIVE'
  | 'ENDED'
  | 'EXPIRED';

export interface RemoteSupportSessionRecord {
  id: string;
  userId: string;
  pairingSessionId: string;
  pairedDeviceId: string;
  registrationId: string;
  deviceLabel: string;
  status: RemoteSupportStatus;
  sessionTokenHash: string;
  credentialExpiresAt: string;
  credentialInvalidated: boolean;
  screenShareOnly: true;
  mediaProjectionGranted: boolean;
  requestedAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  createdAt: string;
  updatedAt: string;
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

export class RemoteSupportService {
  private readonly sessions = new Map<string, RemoteSupportSessionRecord>();
  private socketHub: WiFiGuardSocketHub | null = null;

  constructor(private readonly pairingSvc: PairingService = pairingService) {
    this.pairingSvc.setOnPairingRevoked(async (pairingSessionId, userId) => {
      await this.terminateSessionsForRevokedPairing(pairingSessionId, userId);
    });
  }

  public attachSocketHub(hub: WiFiGuardSocketHub) {
    this.socketHub = hub;
  }

  private sanitizeSession(session: RemoteSupportSessionRecord) {
    return {
      id: session.id,
      userId: session.userId,
      pairingSessionId: session.pairingSessionId,
      pairedDeviceId: session.pairedDeviceId,
      registrationId: session.registrationId,
      deviceLabel: session.deviceLabel,
      status: session.status,
      credentialExpiresAt: session.credentialExpiresAt,
      screenShareOnly: session.screenShareOnly,
      mediaProjectionGranted: session.mediaProjectionGranted,
      requestedAt: session.requestedAt,
      approvedAt: session.approvedAt,
      rejectedAt: session.rejectedAt,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      endReason: session.endReason,
    };
  }

  private async persistSession(
    session: RemoteSupportSessionRecord
  ): Promise<void> {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;

    await supabase.from('remote_support_sessions').upsert(
      {
        id: session.id,
        user_id: session.userId,
        pairing_session_id: session.pairingSessionId,
        paired_device_id: session.pairedDeviceId,
        registration_id: session.registrationId,
        status: session.status,
        session_token_hash: session.sessionTokenHash,
        credential_expires_at: session.credentialExpiresAt,
        screen_share_only: true,
        media_projection_granted: session.mediaProjectionGranted,
        requested_at: session.requestedAt,
        approved_at: session.approvedAt,
        rejected_at: session.rejectedAt,
        started_at: session.startedAt,
        ended_at: session.endedAt,
        end_reason: session.endReason,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
      },
      { onConflict: 'id' }
    );
  }

  private async expireIfNeeded(
    session: RemoteSupportSessionRecord
  ): Promise<RemoteSupportSessionRecord> {
    if (
      (session.status === 'REQUESTED' ||
        session.status === 'APPROVED' ||
        session.status === 'ACTIVE') &&
      Date.now() > new Date(session.credentialExpiresAt).getTime()
    ) {
      const updated: RemoteSupportSessionRecord = {
        ...session,
        status: 'EXPIRED',
        credentialInvalidated: true,
        endedAt: session.endedAt ?? new Date().toISOString(),
        endReason: session.endReason ?? 'Session credential expired',
        updatedAt: new Date().toISOString(),
      };
      this.sessions.set(updated.id, updated);
      await this.persistSession(updated);
      await this.pairingSvc.recordSupportAuditEvent({
        userId: updated.userId,
        pairingSessionId: updated.pairingSessionId,
        supportSessionId: updated.id,
        registrationId: updated.registrationId,
        eventType: 'REMOTE_SUPPORT_EXPIRED',
        outcome: 'expired',
        details: {},
      });
      this.emitStateChange(updated);
      return updated;
    }
    return session;
  }

  private emitStateChange(session: RemoteSupportSessionRecord) {
    const payload = this.sanitizeSession(session);
    this.socketHub?.io.to(`user:${session.userId}`).emit('support:state', payload);
    this.socketHub?.io
      .to(`support:${session.id}`)
      .emit('support:state', payload);
  }

  public async requestSession(
    actor: AuthenticatedUser,
    input: {
      pairedDeviceId?: string;
      pairingSessionId?: string;
      ttlSeconds?: number;
    }
  ): Promise<{
    session: ReturnType<RemoteSupportService['sanitizeSession']>;
    sessionCredential: string;
    iceServers: IceServerEntry[];
    turnConfigured: boolean;
  }> {
    const { session: pairingSession, pairedDevice } =
      this.pairingSvc.getActivePairingForRemoteSupport(
        actor.id,
        input.pairedDeviceId,
        input.pairingSessionId
      );

    const ttlSeconds = Math.max(120, Math.min(1800, input.ttlSeconds ?? 600));
    const rawSessionCredential = randomBytes(24).toString('base64url');
    const now = new Date();
    const id = randomUUID();
    const ice = buildSessionIceConfig({
      sessionId: id,
      userId: actor.id,
      ttlSeconds,
    });

    const record: RemoteSupportSessionRecord = {
      id,
      userId: actor.id,
      pairingSessionId: pairingSession.id,
      pairedDeviceId: pairedDevice.id,
      registrationId: pairedDevice.registrationId,
      deviceLabel: pairedDevice.deviceLabel,
      status: 'REQUESTED',
      sessionTokenHash: sha256Hex(rawSessionCredential),
      credentialExpiresAt: ice.credentialExpiresAt,
      credentialInvalidated: false,
      screenShareOnly: true,
      mediaProjectionGranted: false,
      requestedAt: now.toISOString(),
      approvedAt: null,
      rejectedAt: null,
      startedAt: null,
      endedAt: null,
      endReason: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.sessions.set(record.id, record);
    await this.persistSession(record);

    await this.pairingSvc.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: record.pairingSessionId,
      supportSessionId: record.id,
      registrationId: record.registrationId,
      eventType: 'REMOTE_SUPPORT_REQUESTED',
      outcome: 'success',
      details: { turnConfigured: ice.turnConfigured },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'REMOTE_SUPPORT_REQUESTED',
      actionResult: 'success',
      resourceId: record.id,
      category: 'Remote Sessions',
      severity: 'info',
    });

    const sanitized = this.sanitizeSession(record);
    this.socketHub?.io.to(`user:${actor.id}`).emit('support:request', {
      ...sanitized,
      requestedByEmail: actor.email,
    });

    return {
      session: sanitized,
      sessionCredential: rawSessionCredential,
      iceServers: ice.iceServers,
      turnConfigured: ice.turnConfigured,
    };
  }

  public async listSessions(actor: AuthenticatedUser) {
    const list = await Promise.all(
      Array.from(this.sessions.values())
        .filter((s) => s.userId === actor.id)
        .map((s) => this.expireIfNeeded(s))
    );
    return list
      .map((s) => this.sanitizeSession(s))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  }

  public async getSession(actor: AuthenticatedUser, sessionId: string) {
    const raw = this.sessions.get(sessionId);
    if (!raw) throw new NotFoundError('Remote support session not found');
    if (raw.userId !== actor.id) {
      throw new ForbiddenError(
        'You are not authorized to access another user’s remote support session'
      );
    }
    const checked = await this.expireIfNeeded(raw);
    const ice = buildSessionIceConfig({
      sessionId: checked.id,
      userId: actor.id,
    });
    return {
      session: this.sanitizeSession(checked),
      iceServers: checked.credentialInvalidated ? [] : ice.iceServers,
      turnConfigured: ice.turnConfigured,
    };
  }

  public async approveSession(
    actor: AuthenticatedUser,
    sessionId: string,
    input: {
      userApproved: boolean;
      mediaProjectionGranted?: boolean;
      registrationId?: string;
    }
  ) {
    if (!input.userApproved) {
      throw new ValidationError(
        'Explicit device owner approval is required for remote screen sharing'
      );
    }

    const raw = this.sessions.get(sessionId);
    if (!raw) throw new NotFoundError('Remote support session not found');
    if (raw.userId !== actor.id) {
      throw new ForbiddenError(
        'Cannot approve another user’s remote support session'
      );
    }

    const session = await this.expireIfNeeded(raw);
    if (session.status === 'EXPIRED') {
      throw new AppError(
        410,
        'SUPPORT_SESSION_EXPIRED',
        'Support session request has expired'
      );
    }
    if (
      session.status !== 'REQUESTED' &&
      !(session.status === 'APPROVED' && input.mediaProjectionGranted)
    ) {
      throw new ConflictError(
        `Cannot approve support session in status ${session.status}`
      );
    }
    if (input.registrationId && input.registrationId !== session.registrationId) {
      throw new ForbiddenError(
        'Support session is bound to a different Android registration'
      );
    }

    // Re-verify pairing is still active before activating WebRTC
    this.pairingSvc.getActivePairingForRemoteSupport(
      actor.id,
      session.pairedDeviceId,
      session.pairingSessionId
    );

    const now = new Date().toISOString();
    const freshCredential = randomBytes(24).toString('base64url');
    const ice = buildSessionIceConfig({
      sessionId: session.id,
      userId: actor.id,
    });

    const isActive = Boolean(input.mediaProjectionGranted);
    const updated: RemoteSupportSessionRecord = {
      ...session,
      status: isActive ? 'ACTIVE' : 'APPROVED',
      mediaProjectionGranted: isActive,
      sessionTokenHash: sha256Hex(freshCredential),
      credentialExpiresAt: ice.credentialExpiresAt,
      credentialInvalidated: false,
      approvedAt: session.approvedAt ?? now,
      startedAt: isActive ? session.startedAt ?? now : session.startedAt,
      updatedAt: now,
    };

    this.sessions.set(updated.id, updated);
    await this.persistSession(updated);

    await this.pairingSvc.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: updated.pairingSessionId,
      supportSessionId: updated.id,
      registrationId: updated.registrationId,
      eventType: isActive ? 'REMOTE_SUPPORT_ACTIVE' : 'REMOTE_SUPPORT_APPROVED',
      outcome: 'success',
      details: { mediaProjectionGranted: isActive },
    });
    await auditService.record({
      userId: actor.id,
      eventType: isActive ? 'REMOTE_SUPPORT_ACTIVE' : 'REMOTE_SUPPORT_APPROVED',
      actionResult: 'success',
      resourceId: updated.id,
      category: 'Consent',
      severity: 'info',
    });

    this.emitStateChange(updated);

    return {
      session: this.sanitizeSession(updated),
      sessionCredential: freshCredential,
      iceServers: ice.iceServers,
      turnConfigured: ice.turnConfigured,
    };
  }

  public async rejectSession(
    actor: AuthenticatedUser,
    sessionId: string,
    reason?: string
  ) {
    const raw = this.sessions.get(sessionId);
    if (!raw) throw new NotFoundError('Remote support session not found');
    if (raw.userId !== actor.id) {
      throw new ForbiddenError(
        'Cannot reject another user’s remote support session'
      );
    }

    const session = await this.expireIfNeeded(raw);
    if (session.status !== 'REQUESTED' && session.status !== 'APPROVED') {
      throw new ConflictError(
        `Cannot reject support session in status ${session.status}`
      );
    }

    const now = new Date().toISOString();
    const rejected: RemoteSupportSessionRecord = {
      ...session,
      status: 'REJECTED',
      credentialInvalidated: true,
      rejectedAt: now,
      endedAt: now,
      endReason: reason?.trim() || 'Rejected by Android device owner',
      updatedAt: now,
    };

    this.sessions.set(rejected.id, rejected);
    await this.persistSession(rejected);

    await this.pairingSvc.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: rejected.pairingSessionId,
      supportSessionId: rejected.id,
      registrationId: rejected.registrationId,
      eventType: 'REMOTE_SUPPORT_REJECTED',
      outcome: 'rejected',
      details: { reason: rejected.endReason },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'REMOTE_SUPPORT_REJECTED',
      actionResult: 'denied',
      resourceId: rejected.id,
      category: 'Consent',
      severity: 'info',
    });

    this.emitStateChange(rejected);
    return this.sanitizeSession(rejected);
  }

  public async endSession(
    actor: AuthenticatedUser,
    sessionId: string,
    reason?: string
  ) {
    const raw = this.sessions.get(sessionId);
    if (!raw) throw new NotFoundError('Remote support session not found');
    if (raw.userId !== actor.id) {
      throw new ForbiddenError(
        'Cannot terminate another user’s remote support session'
      );
    }

    if (raw.status === 'ENDED' || raw.status === 'REJECTED' || raw.status === 'EXPIRED') {
      return this.sanitizeSession(raw);
    }

    const now = new Date().toISOString();
    const ended: RemoteSupportSessionRecord = {
      ...raw,
      status: 'ENDED',
      credentialInvalidated: true,
      endedAt: now,
      endReason: reason?.trim() || 'Session ended by authorized participant',
      updatedAt: now,
    };

    this.sessions.set(ended.id, ended);
    await this.persistSession(ended);

    await this.pairingSvc.recordSupportAuditEvent({
      userId: actor.id,
      pairingSessionId: ended.pairingSessionId,
      supportSessionId: ended.id,
      registrationId: ended.registrationId,
      eventType: 'REMOTE_SUPPORT_ENDED',
      outcome: 'ended',
      details: { reason: ended.endReason },
    });
    await auditService.record({
      userId: actor.id,
      eventType: 'REMOTE_SUPPORT_ENDED',
      actionResult: 'success',
      resourceId: ended.id,
      category: 'Remote Sessions',
      severity: 'info',
    });

    this.emitStateChange(ended);
    return this.sanitizeSession(ended);
  }

  private async terminateSessionsForRevokedPairing(
    pairingSessionId: string,
    userId: string
  ) {
    const now = new Date().toISOString();
    for (const session of this.sessions.values()) {
      if (
        session.pairingSessionId === pairingSessionId &&
        session.userId === userId &&
        (session.status === 'REQUESTED' ||
          session.status === 'APPROVED' ||
          session.status === 'ACTIVE')
      ) {
        const ended: RemoteSupportSessionRecord = {
          ...session,
          status: 'ENDED',
          credentialInvalidated: true,
          endedAt: now,
          endReason: 'Pairing revoked by owner',
          updatedAt: now,
        };
        this.sessions.set(ended.id, ended);
        await this.persistSession(ended);
        await this.pairingSvc.recordSupportAuditEvent({
          userId,
          pairingSessionId,
          supportSessionId: ended.id,
          registrationId: ended.registrationId,
          eventType: 'REMOTE_SUPPORT_TERMINATED_ON_REVOKE',
          outcome: 'revoked',
          details: {},
        });
        this.emitStateChange(ended);
      }
    }
  }

  public async authorizeSignalingAccess(
    userId: string,
    sessionId: string,
    sessionCredential?: string
  ): Promise<{ allowed: boolean; reason?: string }> {
    const raw = this.sessions.get(sessionId);
    if (!raw) {
      return { allowed: false, reason: 'Support session not found' };
    }
    if (raw.userId !== userId) {
      await auditService.record({
        userId,
        eventType: 'WEBRTC_UNAUTHORIZED_ROOM_JOIN',
        actionResult: 'denied',
        resourceId: sessionId,
        category: 'Security Alerts',
        severity: 'warning',
      });
      return { allowed: false, reason: 'Cross-user room access denied' };
    }

    const session = await this.expireIfNeeded(raw);
    if (
      session.credentialInvalidated ||
      (session.status !== 'APPROVED' && session.status !== 'ACTIVE')
    ) {
      return {
        allowed: false,
        reason: `Support session is ${session.status} and signaling is disabled`,
      };
    }

    if (
      sessionCredential !== undefined &&
      !secureHashMatch(sessionCredential, session.sessionTokenHash)
    ) {
      return { allowed: false, reason: 'Invalid or expired session credential' };
    }

    try {
      this.pairingSvc.getActivePairingForRemoteSupport(
        userId,
        session.pairedDeviceId,
        session.pairingSessionId
      );
    } catch {
      return { allowed: false, reason: 'Pairing is no longer active' };
    }

    return { allowed: true };
  }
}

export const remoteSupportService = new RemoteSupportService(pairingService);
