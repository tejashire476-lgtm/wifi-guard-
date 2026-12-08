import { randomUUID } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { auditService } from '../services/auditService.js';
import { notificationService } from '../services/notificationService.js';
import { routerSyncService } from '../services/routerSyncService.js';
import { securityEventService } from '../services/securityEventService.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../utils/errors.js';
import {
  computeOpenNdsHid,
  signPortalSessionToken,
  verifyOpenNdsFasRequest,
  verifyPortalSessionToken,
} from '../portal/openndsAuth.js';

export type PortalSessionStatus =
  | 'pending_consent'
  | 'authenticated'
  | 'disconnected'
  | 'expired'
  | 'rejected';

export interface PortalPolicyDocument {
  id: string;
  policyVersion: string;
  networkName: string;
  welcomeMessage: string;
  adminContact: string;
  retentionDisclosure: string;
  privacyPolicy: {
    collectedInformation: string[];
    purposeOfCollection: string;
    retentionNotice: string;
    accessScope: string;
    userRightsAndRequests: string;
    administratorContact: string;
  };
  networkUsagePolicy: {
    authorizedUse: string;
    prohibitedActivities: string[];
    abusePrevention: string;
    monitoringDisclosure: string;
    fairUsage: string;
    acceptableDeviceUsage: string;
    terminationConditions: string;
  };
  updatedAt: string;
}

export interface PortalSessionRecord {
  sessionId: string;
  networkSessionId: string;
  networkName: string;
  status: PortalSessionStatus;
  openndsVerified: boolean;
  gatewayAuthUrl: string | null;
  policyVersion: string;
  consentRecorded: boolean;
  createdAt: string;
  expiresAt: string;
  disconnectedAt: string | null;
}

export interface PortalConsentRecord {
  consentId: string;
  portalSessionId: string;
  policyVersion: string;
  consentTimestamp: string;
  acceptanceStatus: 'accepted' | 'declined';
  networkSessionId: string;
  scope: 'captive_portal_access_only';
}

const DEFAULT_POLICY_ID = '00000000-0000-4000-8600-000000000001';

export class PortalService {
  private policy: PortalPolicyDocument;
  private sessions = new Map<string, PortalSessionRecord>();
  private consumedFasHashes = new Set<string>();
  private consents: PortalConsentRecord[] = [];
  private sessionTimeoutSeconds: number;

  constructor() {
    const timeoutRaw = Number(process.env.OPENNDS_SESSION_TIMEOUT_SECONDS ?? 3600);
    this.sessionTimeoutSeconds =
      Number.isFinite(timeoutRaw) && timeoutRaw >= 60 ? Math.floor(timeoutRaw) : 3600;

    const configuredAdminContact =
      process.env.PORTAL_ADMIN_CONTACT?.trim() ||
      'Contact your local network administrator';
    const configuredNetworkName =
      process.env.PORTAL_NETWORK_NAME?.trim() ||
      routerSyncService.getConfiguration().routerName ||
      'WiFi Guard Managed Network';

    this.policy = {
      id: DEFAULT_POLICY_ID,
      policyVersion: 'v1.2.0',
      networkName: configuredNetworkName,
      welcomeMessage:
        'Welcome to the WiFi Guard managed network. Review the Privacy Policy and Network Usage Policy below and explicitly accept both before continuing.',
      adminContact: configuredAdminContact,
      retentionDisclosure:
        'Consent and portal session records remain stored only while retained in the active server memory or the operator-configured Supabase database. No automatic time-based deletion schedule is enforced unless configured by the network administrator.',
      privacyPolicy: {
        collectedInformation: [
          'Portal session identifier and OpenNDS verification status',
          'Policy version and acceptance/decline timestamp',
          'Router-observed network session identifier when connected via OpenNDS',
        ],
        purposeOfCollection:
          'To record explicit user consent prior to granting captive portal access, maintain session state, and prevent unauthorized or replayed gateway access.',
        retentionNotice:
          'Records are persisted in the operator-configured database or active backend session store until manually removed by the network administrator; no automated retention expiry is promised unless configured.',
        accessScope:
          'Only authenticated administrators of this WiFi Guard instance can view portal consent history. Guests cannot access other guests’ consent or session records.',
        userRightsAndRequests:
          'You may disconnect at any time to terminate your portal session and contact the network administrator to request information or removal of your network consent record.',
        administratorContact: configuredAdminContact,
      },
      networkUsagePolicy: {
        authorizedUse:
          'Network access is provided solely to authorized guests and staff who accept these terms.',
        prohibitedActivities: [
          'Unauthorized access, scanning, or interference with other devices or external networks',
          'Distribution of malware, phishing, denial-of-service traffic, or unlawful content',
          'Attempting to bypass OpenNDS captive portal controls or spoof MAC/IP identities',
        ],
        abusePrevention:
          'Automated rate limiting and gateway session timeouts are enforced to protect service availability.',
        monitoringDisclosure:
          'High-level connection state, DHCP lease metadata, and captive portal consent events may be logged for network administration. Accepting portal terms does NOT grant permission for remote screen sharing, camera, microphone, or device file access.',
        fairUsage:
          'Use bandwidth responsibly so all connected clients retain reliable network access.',
        acceptableDeviceUsage:
          'Devices connected to this network must not run unauthorized network interception or spoofing tools.',
        terminationConditions:
          'Sessions expire automatically after the configured timeout, when you click Disconnect, or if policy violations occur.',
      },
      updatedAt: new Date().toISOString(),
    };
  }

  public clearForTests() {
    if (process.env.NODE_ENV === 'test') {
      this.sessions.clear();
      this.consumedFasHashes.clear();
      this.consents = [];
    }
  }

  public getConfiguredNetworkName(): string {
    const routerCfg = routerSyncService.getConfiguration();
    return (
      process.env.PORTAL_NETWORK_NAME?.trim() ||
      (routerCfg.integrationType !== 'not_configured'
        ? routerCfg.routerName
        : 'Configured SSID Pending OpenWrt/OpenNDS')
    );
  }

  public getPolicies(): PortalPolicyDocument {
    return structuredClone({
      ...this.policy,
      networkName: this.getConfiguredNetworkName(),
    });
  }

  public updatePolicies(patch: {
    policyVersion?: string;
    welcomeMessage?: string;
    adminContact?: string;
  }): PortalPolicyDocument {
    if (patch.policyVersion) this.policy.policyVersion = patch.policyVersion;
    if (patch.welcomeMessage) this.policy.welcomeMessage = patch.welcomeMessage;
    if (patch.adminContact) {
      this.policy.adminContact = patch.adminContact;
      this.policy.privacyPolicy.administratorContact = patch.adminContact;
    }
    this.policy.updatedAt = new Date().toISOString();
    return this.getPolicies();
  }

  private expireIfNeeded(session: PortalSessionRecord): PortalSessionRecord {
    if (
      session.status !== 'disconnected' &&
      session.status !== 'rejected' &&
      Date.parse(session.expiresAt) <= Date.now()
    ) {
      session.status = 'expired';
    }
    return session;
  }

  /**
   * Initializes or queries guest portal status.
   * When OpenNDS FAS params (`fas`/`iv` or `tok`/`hid`) are provided, verifies signature
   * against OPENNDS_FAS_KEY and prevents replay attacks.
   */
  public async getStatus(input: {
    fas?: string;
    iv?: string;
    tok?: string;
    hid?: string;
    portalToken?: string | null;
    allowLocalPreviewSession?: boolean;
  }) {
    const openndsConfigured = Boolean(process.env.OPENNDS_FAS_KEY?.trim());
    const networkName = this.getConfiguredNetworkName();

    // 1. Existing guest token provided -> return that session's status (no cross-session leak)
    if (input.portalToken) {
      const verified = verifyPortalSessionToken(input.portalToken);
      const existing = this.sessions.get(verified.sid);
      if (!existing) {
        throw new NotFoundError('Portal session not found');
      }
      this.expireIfNeeded(existing);
      return {
        networkName,
        openndsConfigured,
        openndsStatus: openndsConfigured ? 'fas_ready' : 'not_configured',
        session: existing,
        portalSessionToken: input.portalToken,
      };
    }

    // 2. OpenNDS FAS callback/redirect parameters provided
    if (input.fas || (input.tok && input.hid)) {
      const fasCtx = verifyOpenNdsFasRequest({
        fas: input.fas,
        iv: input.iv,
        tok: input.tok,
        hid: input.hid,
      });

      if (this.consumedFasHashes.has(fasCtx.fasTokenHash)) {
        await auditService.record({
          userId: null,
          eventType: 'PORTAL_FAS_REPLAY_BLOCKED',
          actionResult: 'denied',
          resourceId: fasCtx.fasTokenHash.slice(0, 16),
          category: 'Security Alerts',
          severity: 'warning',
        });
        await securityEventService.record({
          category: 'Captive Portal',
          severity: 'HIGH',
          sourceComponent: 'openndsAuth',
          description: `Blocked replayed OpenNDS FAS authentication token (${fasCtx.fasTokenHash.slice(0, 12)}...).`,
          detectionRule: 'RULE_PORTAL_FAS_REPLAY',
          dedupeKey: `fas_replay:${fasCtx.fasTokenHash}`,
        });
        await notificationService.notify({
          recipientRole: 'admin',
          category: 'high_severity_security_event',
          severity: 'HIGH',
          title: 'OpenNDS FAS Replay Attempt Blocked',
          message: 'A previously consumed OpenNDS captive portal token was replayed and rejected.',
          dedupeKey: `notif_fas_replay:${fasCtx.fasTokenHash}`,
        });
        throw new ConflictError('OpenNDS authentication token has already been used');
      }
      this.consumedFasHashes.add(fasCtx.fasTokenHash);

      const sessionId = randomUUID();
      const now = Date.now();
      const expiresAt = new Date(
        now + this.sessionTimeoutSeconds * 1000
      ).toISOString();

      const fasKey = process.env.OPENNDS_FAS_KEY?.trim() ?? '';
      const gatewayAuthUrl =
        fasCtx.gatewayUrl && fasKey
          ? `${fasCtx.gatewayUrl.replace(/\/$/, '')}/?tok=${encodeURIComponent(fasCtx.tok)}&hid=${encodeURIComponent(computeOpenNdsHid(fasCtx.tok, fasKey))}${fasCtx.originUrl ? `&redir=${encodeURIComponent(fasCtx.originUrl)}` : ''}`
          : null;

      const record: PortalSessionRecord = {
        sessionId,
        networkSessionId: `fas:${fasCtx.fasTokenHash.slice(0, 16)}`,
        networkName: fasCtx.gatewayName || networkName,
        status: 'pending_consent',
        openndsVerified: true,
        gatewayAuthUrl,
        policyVersion: this.policy.policyVersion,
        consentRecorded: false,
        createdAt: new Date(now).toISOString(),
        expiresAt,
        disconnectedAt: null,
      };
      this.sessions.set(sessionId, record);

      const portalSessionToken = signPortalSessionToken({
        sid: sessionId,
        nsid: record.networkSessionId,
        exp: Math.floor(now / 1000) + this.sessionTimeoutSeconds,
      });

      await this.persistSessionToSupabase(record, fasCtx.fasTokenHash);

      return {
        networkName: record.networkName,
        openndsConfigured,
        openndsStatus: 'fas_verified',
        session: record,
        portalSessionToken,
      };
    }

    // 3. No OpenNDS FAS context yet: only create an explicitly unverified local preview session if requested
    if (input.allowLocalPreviewSession) {
      const sessionId = randomUUID();
      const now = Date.now();
      const networkSessionId = `local-preview:${sessionId.slice(0, 8)}`;
      const record: PortalSessionRecord = {
        sessionId,
        networkSessionId,
        networkName,
        status: 'pending_consent',
        openndsVerified: false,
        gatewayAuthUrl: null,
        policyVersion: this.policy.policyVersion,
        consentRecorded: false,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + this.sessionTimeoutSeconds * 1000).toISOString(),
        disconnectedAt: null,
      };
      this.sessions.set(sessionId, record);

      const portalSessionToken = signPortalSessionToken({
        sid: sessionId,
        nsid: networkSessionId,
        exp: Math.floor(now / 1000) + this.sessionTimeoutSeconds,
      });

      await this.persistSessionToSupabase(record, null);

      return {
        networkName,
        openndsConfigured,
        openndsStatus: openndsConfigured ? 'awaiting_fas_redirect' : 'not_configured',
        session: record,
        portalSessionToken,
      };
    }

    return {
      networkName,
      openndsConfigured,
      openndsStatus: openndsConfigured ? 'awaiting_fas_redirect' : 'not_configured',
      session: null,
      portalSessionToken: null,
    };
  }

  public getSession(portalToken: string, requestedSessionId?: string): PortalSessionRecord {
    const verified = verifyPortalSessionToken(portalToken);
    if (requestedSessionId && requestedSessionId !== verified.sid) {
      throw new ForbiddenError('Cannot access another guest portal session');
    }
    const session = this.sessions.get(verified.sid);
    if (!session) {
      throw new NotFoundError('Portal session not found');
    }
    return { ...this.expireIfNeeded(session) };
  }

  public async submitConsent(input: {
    portalToken: string;
    accepted: boolean;
    privacyPolicyAccepted: boolean;
    usagePolicyAccepted: boolean;
    policyVersion: string;
    portalSessionId?: string;
  }): Promise<{
    consent: PortalConsentRecord;
    session: PortalSessionRecord;
    note: string;
  }> {
    const verified = verifyPortalSessionToken(input.portalToken);
    if (input.portalSessionId && input.portalSessionId !== verified.sid) {
      throw new ForbiddenError('Cross-session consent submission denied');
    }

    const session = this.sessions.get(verified.sid);
    if (!session) {
      throw new NotFoundError('Portal session not found');
    }
    this.expireIfNeeded(session);

    if (session.status === 'expired') {
      throw new UnauthorizedError('Portal session has expired; please reload the portal');
    }
    if (session.status === 'disconnected') {
      throw new ConflictError('Portal session was already disconnected');
    }

    if (input.policyVersion !== this.policy.policyVersion) {
      throw new ValidationError(
        `Policy version mismatch (expected ${this.policy.policyVersion})`
      );
    }

    if (!input.accepted || !input.privacyPolicyAccepted || !input.usagePolicyAccepted) {
      session.status = 'rejected';
      await auditService.record({
        userId: null,
        eventType: 'PORTAL_CONSENT_REJECTED',
        actionResult: 'denied',
        resourceId: session.sessionId,
        category: 'Consent',
        severity: 'info',
      });
      const portalFails = securityEventService.trackFailureAndEvaluateRule(
        `portal_reject:${session.networkSessionId}`,
        3
      );
      if (portalFails >= 3) {
        await securityEventService.record({
          category: 'Captive Portal',
          severity: 'HIGH',
          sourceComponent: 'portalService',
          description: `Repeated failed/rejected portal consent attempts (${portalFails}) on session ${session.sessionId}.`,
          detectionRule: 'RULE_PORTAL_FAILED_AUTH_REPEATED (>=3 in 10m)',
          dedupeKey: `portal_fail:${session.sessionId}`,
        });
        await notificationService.notify({
          recipientRole: 'admin',
          category: 'repeated_auth_failures',
          severity: 'HIGH',
          title: 'Repeated Portal Consent Failures',
          message: `${portalFails} rejected portal consent submissions detected on session ${session.sessionId.slice(0, 8)}.`,
          dedupeKey: `notif_portal_fail:${session.sessionId}`,
        });
      }
      throw new ValidationError(
        'Explicit acceptance of both Privacy Policy and Network Usage Policy is required'
      );
    }

    // Duplicate consent submission prevention
    const duplicate = this.consents.find(
      (c) =>
        c.portalSessionId === session.sessionId &&
        c.policyVersion === input.policyVersion
    );
    if (duplicate) {
      throw new ConflictError(
        'Consent for this portal session and policy version has already been recorded'
      );
    }

    const consentRecord: PortalConsentRecord = {
      consentId: randomUUID(),
      portalSessionId: session.sessionId,
      policyVersion: input.policyVersion,
      consentTimestamp: new Date().toISOString(),
      acceptanceStatus: 'accepted',
      networkSessionId: session.networkSessionId,
      scope: 'captive_portal_access_only',
    };

    this.consents.unshift(consentRecord);
    session.consentRecorded = true;
    session.status = 'authenticated';

    await this.persistConsentToSupabase(consentRecord, session);

    await auditService.record({
      userId: null,
      eventType: 'PORTAL_CONSENT_ACCEPTED',
      actionResult: 'success',
      resourceId: consentRecord.consentId,
      category: 'Consent',
      severity: 'info',
      safeMetadata: {
        portalSessionId: session.sessionId,
        policyVersion: consentRecord.policyVersion,
        openndsVerified: session.openndsVerified,
        scope: consentRecord.scope,
      },
    });

    return {
      consent: consentRecord,
      session: { ...session },
      note: session.openndsVerified
        ? 'Consent recorded and OpenNDS gateway authorization ready.'
        : 'Consent recorded in backend session (physical OpenNDS gateway redirect pending hardware integration).',
    };
  }

  public async disconnect(portalToken: string, requestedSessionId?: string) {
    const verified = verifyPortalSessionToken(portalToken);
    if (requestedSessionId && requestedSessionId !== verified.sid) {
      throw new ForbiddenError('Cannot disconnect another guest portal session');
    }

    const session = this.sessions.get(verified.sid);
    if (!session) {
      throw new NotFoundError('Portal session not found');
    }

    session.status = 'disconnected';
    session.disconnectedAt = new Date().toISOString();

    await this.persistSessionToSupabase(session, null);

    await auditService.record({
      userId: null,
      eventType: 'PORTAL_SESSION_DISCONNECTED',
      actionResult: 'success',
      resourceId: session.sessionId,
      category: 'Device Connection',
      severity: 'info',
      safeMetadata: { openndsVerified: session.openndsVerified },
    });

    return {
      session: { ...session },
      message:
        'Captive portal session terminated. Note: disconnecting a portal session revokes gateway access and does not turn off your device Wi-Fi radio.',
    };
  }

  public async getConsentHistory(options: {
    page: number;
    limit: number;
    search?: string;
    policyVersion?: string;
    from?: string;
    to?: string;
  }) {
    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      let query = supabase
        .from('portal_consents')
        .select(
          'id, portal_session_id, policy_version, acceptance_status, network_session_id, scope, consented_at, portal_sessions(session_status)',
          { count: 'exact' }
        )
        .order('consented_at', { ascending: false });

      if (options.policyVersion) {
        query = query.eq('policy_version', options.policyVersion);
      }
      if (options.from) query = query.gte('consented_at', options.from);
      if (options.to) query = query.lte('consented_at', options.to);

      const start = (options.page - 1) * options.limit;
      const end = start + options.limit - 1;
      const { data, count, error } = await query.range(start, end);

      if (!error && data) {
        const items = data.map((row) => {
          const sessRel = row.portal_sessions as
            | { session_status?: string }
            | { session_status?: string }[]
            | null;
          const sessionStatus = Array.isArray(sessRel)
            ? (sessRel[0]?.session_status ?? 'unknown')
            : (sessRel?.session_status ?? 'unknown');

          return {
            consentId: String(row.id),
            portalSessionId: String(row.portal_session_id),
            policyVersion: String(row.policy_version),
            consentTimestamp: String(row.consented_at),
            acceptanceStatus: row.acceptance_status as 'accepted' | 'declined',
            networkSessionId: String(row.network_session_id),
            sessionStatus,
            scope: 'captive_portal_access_only' as const,
          };
        });
        return {
          items,
          total: count ?? items.length,
          source: 'supabase' as const,
        };
      }
    }

    const q = options.search?.trim().toLowerCase() ?? '';
    const filtered = this.consents
      .map((c) => ({
        ...c,
        sessionStatus: this.sessions.get(c.portalSessionId)?.status ?? 'unknown',
      }))
      .filter((c) => {
        if (options.policyVersion && c.policyVersion !== options.policyVersion) {
          return false;
        }
        if (options.from && c.consentTimestamp < options.from) return false;
        if (options.to && c.consentTimestamp > options.to) return false;
        if (!q) return true;
        return (
          c.consentId.toLowerCase().includes(q) ||
          c.portalSessionId.toLowerCase().includes(q) ||
          c.policyVersion.toLowerCase().includes(q)
        );
      });

    const start = (options.page - 1) * options.limit;
    return {
      items: filtered.slice(start, start + options.limit),
      total: filtered.length,
      source: 'memory' as const,
    };
  }

  private async persistSessionToSupabase(
    session: PortalSessionRecord,
    fasTokenHash: string | null
  ) {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;
    try {
      await supabase.from('portal_sessions').upsert(
        {
          id: session.sessionId,
          network_session_id: session.networkSessionId,
          fas_token_hash: fasTokenHash,
          session_status: session.status,
          opennds_verified: session.openndsVerified,
          expires_at: session.expiresAt,
          disconnected_at: session.disconnectedAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking if Phase 6 SQL migration has not yet been applied
    }
  }

  private async persistConsentToSupabase(
    consent: PortalConsentRecord,
    session: PortalSessionRecord
  ) {
    const supabase = tryGetSupabaseAdminClient();
    if (!supabase) return;
    try {
      await this.persistSessionToSupabase(session, null);
      await supabase.from('portal_consents').insert({
        id: consent.consentId,
        portal_session_id: consent.portalSessionId,
        policy_version: consent.policyVersion,
        acceptance_status: consent.acceptanceStatus,
        network_session_id: consent.networkSessionId,
        scope: consent.scope,
        consented_at: consent.consentTimestamp,
      });
    } catch {
      // Non-blocking if Phase 6 SQL migration has not yet been applied
    }
  }
}

export const portalService = new PortalService();
