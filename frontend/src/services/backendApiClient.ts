export const BACKEND_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ||
  'http://localhost:4000';

export interface BackendHealthStatus {
  status: string;
  service: string;
  supabaseConfigured: boolean;
  routerIntegration: string;
  phase5Pending: boolean;
  timestamp: string;
}

export interface BackendVerifiedUser {
  id: string;
  email: string | null;
  role: 'admin' | 'network_operator' | 'viewer';
  permissions: string[];
  tokenExpiresAt: number | null;
  sessionId: string;
}

export class BackendApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    accessToken?: string;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  const response = await fetch(`${BACKEND_API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await response.json().catch(() => null)) as
    | { success?: boolean; data?: T; error?: { code?: string; message?: string } }
    | null;

  if (!response.ok || !payload?.success) {
    throw new BackendApiError(
      response.status,
      payload?.error?.code ?? 'API_ERROR',
      payload?.error?.message ?? `Request failed (${response.status})`
    );
  }

  return payload.data as T;
}

export function fetchBackendHealth() {
  return requestJson<BackendHealthStatus>('/api/health');
}

export function verifyBackendSession(accessToken: string) {
  return requestJson<{ user: BackendVerifiedUser }>('/api/auth/verify', {
    method: 'POST',
    accessToken,
    body: { accessToken },
  });
}

export function logoutBackendSession(accessToken: string) {
  return requestJson<{ loggedOut: boolean }>('/api/auth/logout', {
    method: 'POST',
    accessToken,
  });
}

export function fetchBackendNetworkStatus(accessToken: string) {
  return requestJson<{
    backend: string;
    database: string;
    routerIntegration: string;
    routerTelemetryAvailable: boolean;
    phase5Pending: boolean;
    registeredNetworksCount: number | null;
    checkedAt: string;
  }>('/api/network/status', { accessToken });
}

export function fetchBackendDevices(accessToken: string) {
  return requestJson<{
    items: unknown[];
    total: number;
    routerIntegration: string;
  }>('/api/devices', { accessToken });
}

export function fetchBackendAudit(accessToken: string) {
  return requestJson<{
    items: Array<{
      eventId: string;
      userId: string | null;
      eventType: string;
      timestamp: string;
      actionResult: 'success' | 'failure' | 'denied';
      resourceId: string | null;
      safeMetadata: Record<string, unknown>;
    }>;
    total: number;
    source: string;
  }>('/api/audit', { accessToken });
}

export interface RouterStatusResponse {
  id: string;
  routerName: string;
  routerIp: string | null;
  routerBrand: string;
  routerModel: string;
  integrationType:
    | 'openwrt_ubus'
    | 'openwrt_ssh'
    | 'standard_router'
    | 'local_os_discovery'
    | 'not_configured';
  connectionStatus:
    | 'connected'
    | 'disconnected'
    | 'unauthorized'
    | 'not_configured'
    | 'error';
  configurationStatus: 'configured' | 'draft' | 'invalid' | 'not_configured';
  pollingIntervalSeconds: number;
  lastSuccessfulSync: string | null;
  lastFailedSync: string | null;
  lastError: string | null;
  syncStatus: 'idle' | 'syncing' | 'success' | 'failed' | 'not_configured';
  hardwareVerified: boolean;
  summary: {
    total: number;
    online: number;
    offline: number;
    unknown: number;
  };
}

export interface RouterCapabilitiesResponse {
  dhcpLeases: boolean;
  connectedClients: boolean;
  interfaceStatus: boolean;
  arpNeighbors: boolean;
  trafficStats: boolean;
  captivePortal: boolean;
  unsupportedReasons: string[];
}

export interface RouterDeviceRecord {
  id: string;
  device_name: string | null;
  ip_address: string;
  mac_address: string | null;
  hostname: string | null;
  client_identifier?: string | null;
  connection_status: 'online' | 'offline' | 'unknown';
  source: 'router' | 'dhcp_only' | 'arp_neighbor' | 'combined';
  router_id: string;
  router_name: string;
  last_seen: string | null;
  first_detected: string;
  last_sync: string;
  evidence: {
    dhcp_lease_present: boolean;
    dhcp_lease_status: 'active' | 'expired' | 'unknown' | 'none';
    router_client_connected: boolean;
    arp_recently_observed: boolean;
    status_reason: string;
  };
}

export function fetchRouterStatus(accessToken: string) {
  return requestJson<RouterStatusResponse>('/api/router/status', { accessToken });
}

export function fetchRouterCapabilities(accessToken: string) {
  return requestJson<RouterCapabilitiesResponse>('/api/router/capabilities', {
    accessToken,
  });
}

export function testRouterConnection(accessToken: string) {
  return requestJson<{
    reachable: boolean;
    authenticated: boolean;
    status: string;
    latencyMs: number | null;
    message: string;
    checkedAt: string;
  }>('/api/router/test-connection', {
    method: 'POST',
    accessToken,
  });
}

export function fetchRouterDevices(accessToken: string) {
  return requestJson<{
    devices: RouterDeviceRecord[];
    summary: { total: number; online: number; offline: number; unknown: number };
    lastSuccessfulSync: string | null;
    syncStatus: string;
  }>('/api/router/devices', { accessToken });
}

export function triggerRouterSync(accessToken: string) {
  return requestJson<{
    devices: RouterDeviceRecord[];
    summary: { total: number; online: number; offline: number; unknown: number };
    lastSuccessfulSync: string | null;
    syncStatus: string;
  }>('/api/router/sync', {
    method: 'POST',
    accessToken,
  });
}

export function updateRouterConfiguration(
  accessToken: string,
  patch: {
    routerName?: string;
    routerIp?: string | null;
    routerBrand?: string;
    routerModel?: string;
    integrationType?: RouterStatusResponse['integrationType'];
    pollingIntervalSeconds?: number;
  }
) {
  return requestJson<RouterStatusResponse>('/api/router/configuration', {
    method: 'PATCH',
    accessToken,
    body: patch,
  });
}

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
  status:
    | 'pending_consent'
    | 'authenticated'
    | 'disconnected'
    | 'expired'
    | 'rejected';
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

export async function fetchPortalStatus(options: {
  queryParams?: URLSearchParams;
  portalToken?: string | null;
}) {
  const qs = options.queryParams?.toString();
  const url = `${BACKEND_API_BASE_URL}/api/portal/status${qs ? `?${qs}` : ''}`;
  const headers: Record<string, string> = {};
  if (options.portalToken) {
    headers['x-portal-token'] = options.portalToken;
  }
  const res = await fetch(url, { headers });
  const payload = (await res.json()) as {
    success?: boolean;
    data?: {
      networkName: string;
      openndsConfigured: boolean;
      openndsStatus: string;
      session: PortalSessionRecord | null;
      portalSessionToken: string | null;
    };
    error?: { code?: string; message?: string };
  };
  if (!res.ok || !payload.success || !payload.data) {
    throw new BackendApiError(
      res.status,
      payload.error?.code ?? 'PORTAL_STATUS_ERROR',
      payload.error?.message ?? 'Unable to load portal status'
    );
  }
  return payload.data;
}

export function fetchPortalPolicies() {
  return requestJson<PortalPolicyDocument>('/api/portal/policies');
}

export async function submitPortalConsent(
  portalToken: string,
  body: {
    accepted: boolean;
    privacyPolicyAccepted: boolean;
    usagePolicyAccepted: boolean;
    policyVersion: string;
    portalSessionId?: string;
  }
) {
  const res = await fetch(`${BACKEND_API_BASE_URL}/api/portal/consent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-portal-token': portalToken,
    },
    body: JSON.stringify(body),
  });
  const payload = (await res.json()) as {
    success?: boolean;
    data?: {
      consent: PortalConsentRecord;
      session: PortalSessionRecord;
      note: string;
    };
    error?: { code?: string; message?: string };
  };
  if (!res.ok || !payload.success || !payload.data) {
    throw new BackendApiError(
      res.status,
      payload.error?.code ?? 'PORTAL_CONSENT_ERROR',
      payload.error?.message ?? 'Consent submission failed'
    );
  }
  return payload.data;
}

export async function disconnectPortalSession(
  portalToken: string,
  portalSessionId?: string
) {
  const res = await fetch(`${BACKEND_API_BASE_URL}/api/portal/disconnect`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-portal-token': portalToken,
    },
    body: JSON.stringify({ portalSessionId }),
  });
  const payload = (await res.json()) as {
    success?: boolean;
    data?: { session: PortalSessionRecord; message: string };
    error?: { code?: string; message?: string };
  };
  if (!res.ok || !payload.success || !payload.data) {
    throw new BackendApiError(
      res.status,
      payload.error?.code ?? 'PORTAL_DISCONNECT_ERROR',
      payload.error?.message ?? 'Disconnect failed'
    );
  }
  return payload.data;
}

export function fetchPortalConsentHistory(accessToken: string) {
  return requestJson<{
    items: PortalConsentRecord[];
    total: number;
    source: string;
  }>('/api/portal/consent-history', { accessToken });
}

export interface MonitoringConnectionEvent {
  id: string;
  deviceId: string;
  routerId: string;
  eventType: 'discovered' | 'online' | 'offline' | 'status_changed' | 'removed';
  previousStatus: string | null;
  newStatus: string;
  ipAddress: string;
  macAddress: string | null;
  source: string;
  reason: string;
  occurredAt: string;
}

export interface MonitoringObservationRecord {
  id: string;
  deviceId: string;
  observedIp: string;
  observedMac: string | null;
  observedHostname: string | null;
  connectionStatus: 'online' | 'offline' | 'unknown';
  source: string;
  observedAt: string;
}

export interface MonitoringOverviewResponse {
  summary: {
    totalDiscoveredDevices: number;
    onlineDevices: number;
    offlineDevices: number;
    unknownDevices: number;
    activeNetworkSessions: number;
  };
  router: {
    id: string;
    routerName: string;
    routerIp: string | null;
    integrationType: string;
    connectionStatus: string;
    syncStatus: string;
    lastSuccessfulSync: string | null;
    lastFailedSync: string | null;
    lastError: string | null;
  };
  stale: boolean;
  staleReason: string | null;
  recentEvents: MonitoringConnectionEvent[];
  recentSyncLogs: Array<{
    syncType: 'manual' | 'scheduled';
    status: 'success' | 'failed' | 'skipped';
    devicesDiscovered: number;
    onlineCount: number;
    offlineCount: number;
    unknownCount: number;
    errorMessage: string | null;
    completedAt: string;
  }>;
}

export interface MonitoringDevicesResponse {
  items: RouterDeviceRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stale: boolean;
  staleReason: string | null;
  lastSuccessfulSync: string | null;
}

export function fetchMonitoringOverview(accessToken: string) {
  return requestJson<MonitoringOverviewResponse>('/api/monitoring/overview', {
    accessToken,
  });
}

export function fetchMonitoringDevices(
  accessToken: string,
  params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: 'all' | 'online' | 'offline' | 'unknown';
    routerId?: string;
    sortBy?: 'last_seen' | 'first_detected';
    sortOrder?: 'asc' | 'desc';
  } = {}
) {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.status) qs.set('status', params.status);
  if (params.routerId) qs.set('routerId', params.routerId);
  if (params.sortBy) qs.set('sortBy', params.sortBy);
  if (params.sortOrder) qs.set('sortOrder', params.sortOrder);

  return requestJson<MonitoringDevicesResponse>(
    `/api/monitoring/devices?${qs.toString()}`,
    { accessToken }
  );
}

export function fetchMonitoringDeviceDetail(
  accessToken: string,
  deviceId: string
) {
  return requestJson<{
    device: RouterDeviceRecord;
    observations: MonitoringObservationRecord[];
    connectionEvents: MonitoringConnectionEvent[];
    stale: boolean;
    staleReason: string | null;
  }>(`/api/monitoring/devices/${encodeURIComponent(deviceId)}`, {
    accessToken,
  });
}

export function fetchMonitoringDeviceHistory(
  accessToken: string,
  deviceId: string
) {
  return requestJson<{
    deviceId: string;
    firstDetected: string;
    lastSeen: string | null;
    connectionEvents: MonitoringConnectionEvent[];
    totalConnectionEvents: number;
    observations: MonitoringObservationRecord[];
    totalObservations: number;
    syncLogs: MonitoringOverviewResponse['recentSyncLogs'];
  }>(`/api/monitoring/devices/${encodeURIComponent(deviceId)}/history`, {
    accessToken,
  });
}

export function fetchMonitoringStatus(accessToken: string) {
  return requestJson<{
    monitoringService: string;
    databaseConfigured: boolean;
    routerIntegration: string;
    routerConnectionStatus: string;
    routerAvailable: boolean;
    syncStatus: string;
    pollingIntervalSeconds: number;
    lastSuccessfulSync: string | null;
    lastFailedSync: string | null;
    lastError: string | null;
    stale: boolean;
    staleReason: string | null;
    openndsConfigured: boolean;
    checkedAt: string;
  }>('/api/monitoring/status', { accessToken });
}

// Phase 8 Analytics, Security Events, Notifications & Reports
export interface AnalyticsOverviewResponse {
  dateRange: { preset: string; from: string; to: string };
  metrics: {
    totalDiscoveredDevices: number;
    onlineDevices: number;
    offlineDevices: number;
    unknownDevices: number;
    totalObservedConnections: number;
    newDevicesDiscovered: number;
    securityEventsCount: number;
  };
  routerSyncHealth: {
    routerName: string;
    integrationType: string;
    connectionStatus: string;
    syncStatus: string;
    lastSuccessfulSync: string | null;
    lastFailedSync: string | null;
    successfulSyncsInRange: number;
    failedSyncsInRange: number;
  };
  securitySummary: {
    total: number;
    bySeverity: Record<'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL', number>;
    byStatus: Record<'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'IGNORED', number>;
  };
  historicalDataStatus: string;
  historicalDataNote: string;
}

export interface AnalyticsTrafficResponse {
  dateRange: { preset: string; from: string; to: string };
  trafficSupported: boolean;
  totalTrafficBytes: number | null;
  downloadBytes: number | null;
  uploadBytes: number | null;
  series: Array<{ timestamp: string; downloadBytes: number; uploadBytes: number }>;
  unavailableReason: string | null;
}

export interface SecurityEventRecord {
  id: string;
  category: string;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  timestamp: string;
  sourceComponent: string;
  relatedDeviceId: string | null;
  relatedUserId: string | null;
  description: string;
  assessment: string;
  detectionRule: string;
  investigationStatus: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'IGNORED';
  resolutionNote: string | null;
  history: Array<{
    id: string;
    changedByUserId: string;
    previousStatus: string;
    newStatus: string;
    note: string | null;
    changedAt: string;
  }>;
}

export interface NotificationRecord {
  id: string;
  recipientRole: string;
  category: string;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  message: string;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface GeneratedReportMetadata {
  id: string;
  reportType:
    | 'network_overview'
    | 'device_activity'
    | 'security_events'
    | 'captive_portal';
  format: 'pdf' | 'csv';
  title: string;
  dateFrom: string;
  dateTo: string;
  dataSource: string;
  fileName: string;
  createdAt: string;
  sizeBytes: number;
}

function buildRangeQuery(params: {
  range?: '24h' | '7d' | '30d' | 'custom';
  from?: string;
  to?: string;
}) {
  const qs = new URLSearchParams();
  if (params.range) qs.set('range', params.range);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  return qs.toString();
}

export function fetchAnalyticsOverview(
  accessToken: string,
  params: { range?: '24h' | '7d' | '30d' | 'custom'; from?: string; to?: string }
) {
  return requestJson<AnalyticsOverviewResponse>(
    `/api/analytics/overview?${buildRangeQuery(params)}`,
    { accessToken }
  );
}

export function fetchAnalyticsTraffic(
  accessToken: string,
  params: { range?: '24h' | '7d' | '30d' | 'custom'; from?: string; to?: string }
) {
  return requestJson<AnalyticsTrafficResponse>(
    `/api/analytics/traffic?${buildRangeQuery(params)}`,
    { accessToken }
  );
}

export function fetchAnalyticsDevices(
  accessToken: string,
  params: { search?: string; status?: string; from?: string; to?: string }
) {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.status) qs.set('status', params.status);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  return requestJson<{
    items: Array<{
      deviceId: string;
      ipAddress: string;
      macAddress: string | null;
      hostname: string | null;
      connectionStatus: string;
      firstObserved: string;
      lastObserved: string;
      onlineObservations: number;
      offlineObservations: number;
      measurableSessionDurationSeconds: number | null;
      detectionSource: string;
    }>;
    total: number;
  }>(`/api/analytics/devices?${qs.toString()}`, { accessToken });
}

export function fetchAnalyticsConnections(
  accessToken: string,
  params: { from?: string; to?: string }
) {
  const qs = new URLSearchParams();
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  return requestJson<{
    items: Array<{
      id: string;
      eventType: string;
      deviceId: string | null;
      ipAddress: string | null;
      source: string;
      summary: string;
      timestamp: string;
    }>;
    total: number;
  }>(`/api/analytics/connections?${qs.toString()}`, { accessToken });
}

export function fetchSecurityEvents(
  accessToken: string,
  params: { severity?: string; status?: string; search?: string } = {}
) {
  const qs = new URLSearchParams();
  if (params.severity) qs.set('severity', params.severity);
  if (params.status) qs.set('status', params.status);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  return requestJson<{
    items: SecurityEventRecord[];
    total: number;
  }>(`/api/security/events?${qs.toString()}`, { accessToken });
}

export function updateSecurityEventStatus(
  accessToken: string,
  eventId: string,
  body: { status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'IGNORED'; note?: string }
) {
  return requestJson<SecurityEventRecord>(
    `/api/security/events/${encodeURIComponent(eventId)}/status`,
    {
      method: 'PATCH',
      accessToken,
      body,
    }
  );
}

export function fetchNotifications(accessToken: string) {
  return requestJson<{
    items: NotificationRecord[];
    unreadCount: number;
    total: number;
  }>('/api/notifications', { accessToken });
}

export function markNotificationRead(accessToken: string, id: string) {
  return requestJson<NotificationRecord>(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    {
      method: 'PATCH',
      accessToken,
    }
  );
}

export function generateReport(
  accessToken: string,
  body: {
    reportType: GeneratedReportMetadata['reportType'];
    format: 'pdf' | 'csv';
    range?: '24h' | '7d' | '30d' | 'custom';
    from?: string;
    to?: string;
  }
) {
  return requestJson<GeneratedReportMetadata>('/api/reports/generate', {
    method: 'POST',
    accessToken,
    body,
  });
}

export function fetchReports(accessToken: string) {
  return requestJson<GeneratedReportMetadata[]>('/api/reports', { accessToken });
}

export async function downloadReportBlob(
  accessToken: string,
  reportId: string,
  fileName: string
) {
  const res = await fetch(
    `${BACKEND_API_BASE_URL}/api/reports/${encodeURIComponent(reportId)}/download`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new BackendApiError(
      res.status,
      'REPORT_DOWNLOAD_ERROR',
      `Failed to download report (${res.status})`
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

// Phase 9 & 10 Mobile Companion, Pairing & Remote Support APIs
export interface MobileCompanionDevice {
  id: string;
  userId: string;
  registrationId: string;
  manufacturer: string;
  model: string;
  androidVersion: string;
  appVersion: string;
  registrationStatus: 'active' | 'deregistered';
  syncStatus: string;
  lastSyncAt: string | null;
}

export type PairingSessionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'REVOKED';

export interface PairingSession {
  id: string;
  userId: string;
  requestedByEmail: string | null;
  targetRegistrationId: string | null;
  pairedDeviceId: string | null;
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

export interface PairedDeviceEntry {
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

export type RemoteSupportStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'ACTIVE'
  | 'ENDED'
  | 'EXPIRED';

export interface IceServerConfig {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface RemoteSupportSession {
  id: string;
  userId: string;
  pairingSessionId: string;
  pairedDeviceId: string;
  registrationId: string;
  deviceLabel: string;
  status: RemoteSupportStatus;
  credentialExpiresAt: string;
  screenShareOnly: true;
  mediaProjectionGranted: boolean;
  requestedAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  endReason: string | null;
}

export interface RemoteSupportAuditEntry {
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

export function fetchRegisteredMobileDevices(accessToken: string) {
  return requestJson<{
    device: MobileCompanionDevice | null;
    devices: MobileCompanionDevice[];
  }>('/api/mobile/device', { accessToken });
}

export function createPairingSession(
  accessToken: string,
  body: { targetRegistrationId?: string; ttlSeconds?: number } = {}
) {
  return requestJson<{
    session: PairingSession;
    qrPayload: string;
    ttlSeconds: number;
  }>('/api/pairing/sessions', {
    method: 'POST',
    accessToken,
    body,
  });
}

export function fetchPairingOverview(accessToken: string) {
  return requestJson<{
    sessions: PairingSession[];
    pairedDevices: PairedDeviceEntry[];
  }>('/api/pairing/devices', { accessToken });
}

export function fetchPairingSessionById(accessToken: string, id: string) {
  return requestJson<{ session: PairingSession }>(
    `/api/pairing/sessions/${encodeURIComponent(id)}`,
    { accessToken }
  );
}

export function revokePairingSession(accessToken: string, id: string) {
  return requestJson<{
    session: PairingSession;
    pairedDevice: PairedDeviceEntry | null;
  }>(`/api/pairing/sessions/${encodeURIComponent(id)}/revoke`, {
    method: 'POST',
    accessToken,
  });
}

export function requestRemoteSupportSession(
  accessToken: string,
  body: { pairedDeviceId?: string; pairingSessionId?: string; ttlSeconds?: number }
) {
  return requestJson<{
    session: RemoteSupportSession;
    sessionCredential: string;
    iceServers: IceServerConfig[];
    turnConfigured: boolean;
  }>('/api/remote-support/sessions', {
    method: 'POST',
    accessToken,
    body,
  });
}

export function fetchRemoteSupportSessions(accessToken: string) {
  return requestJson<{ sessions: RemoteSupportSession[] }>(
    '/api/remote-support/sessions',
    { accessToken }
  );
}

export function fetchRemoteSupportSessionDetail(accessToken: string, id: string) {
  return requestJson<{
    session: RemoteSupportSession;
    iceServers: IceServerConfig[];
    turnConfigured: boolean;
  }>(`/api/remote-support/sessions/${encodeURIComponent(id)}`, { accessToken });
}

export function endRemoteSupportSession(
  accessToken: string,
  id: string,
  reason?: string
) {
  return requestJson<{ session: RemoteSupportSession }>(
    `/api/remote-support/sessions/${encodeURIComponent(id)}/end`,
    {
      method: 'POST',
      accessToken,
      body: reason ? { reason } : {},
    }
  );
}

export function fetchRemoteSupportAuditEvents(accessToken: string) {
  return requestJson<{ events: RemoteSupportAuditEntry[] }>(
    '/api/remote-support/audit-events',
    { accessToken }
  );
}

// Phase 11: Cybersecurity Assessment Report & Export
export interface SecurityAuditFindingItem {
  id: string;
  title: string;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  category: string;
  status: 'FIXED' | 'OPEN';
  affectedComponent: string;
  description: string;
  evidence: string;
  reproductionSteps: string;
  impact: string;
  recommendedFix: string;
  verificationResult: string;
  detectedAt: string;
}

export interface SecurityAuditReportResponse {
  findings: SecurityAuditFindingItem[];
  summary: {
    totalFindings: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    informational: number;
    fixedCount: number;
    openCount: number;
    lastScanDate: string;
    assessmentStatus: string;
  };
  tools: Array<{
    tool: string;
    status: 'executed' | 'not_installed';
    details: string;
  }>;
}

export function fetchSecurityAuditReport(
  accessToken: string,
  filters: {
    severity?: string;
    category?: string;
    status?: string;
    from?: string;
    to?: string;
  } = {}
) {
  const params = new URLSearchParams();
  if (filters.severity) params.set('severity', filters.severity);
  if (filters.category) params.set('category', filters.category);
  if (filters.status) params.set('status', filters.status);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  const qs = params.toString();
  return requestJson<SecurityAuditReportResponse>(
    `/api/security/audit-report${qs ? `?${qs}` : ''}`,
    { accessToken }
  );
}

export async function downloadSecurityAuditExport(
  accessToken: string,
  format: 'pdf' | 'csv' | 'json',
  filters: {
    severity?: string;
    category?: string;
    status?: string;
    from?: string;
    to?: string;
  } = {}
) {
  const params = new URLSearchParams({ format });
  if (filters.severity) params.set('severity', filters.severity);
  if (filters.category) params.set('category', filters.category);
  if (filters.status) params.set('status', filters.status);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);

  const res = await fetch(
    `${BACKEND_API_BASE_URL}/api/security/audit-report/export?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new BackendApiError(
      res.status,
      'AUDIT_EXPORT_ERROR',
      `Failed to export security audit report (${res.status})`
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `wifi-guard-phase11-security-audit.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}
