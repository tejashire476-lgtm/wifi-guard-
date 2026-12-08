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
