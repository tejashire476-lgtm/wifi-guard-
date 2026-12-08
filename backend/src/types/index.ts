export type UserRole = 'admin' | 'network_operator' | 'viewer';

export type Permission =
  | 'users:manage'
  | 'devices:read'
  | 'devices:history'
  | 'network:status'
  | 'network:statistics'
  | 'network:manage'
  | 'logs:read'
  | 'audit:read'
  | 'dashboard:read';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  role: UserRole;
  permissions: Permission[];
  tokenExpiresAt: number | null;
  sessionId: string;
}

export type AuditActionResult = 'success' | 'failure' | 'denied';

export interface AuditRecord {
  eventId: string;
  userId: string | null;
  eventType: string;
  timestamp: string;
  actionResult: AuditActionResult;
  resourceId: string | null;
  safeMetadata: Record<string, unknown>;
}

export type TokenVerifierFn = (accessToken: string) => Promise<AuthenticatedUser>;
