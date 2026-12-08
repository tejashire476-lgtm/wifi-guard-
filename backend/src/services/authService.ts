import { createHash } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { AuthenticatedUser, Permission, UserRole } from '../types/index.js';
import { ServiceUnavailableError, UnauthorizedError } from '../utils/errors.js';

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    'users:manage',
    'devices:read',
    'devices:history',
    'network:status',
    'network:statistics',
    'network:manage',
    'logs:read',
    'audit:read',
    'dashboard:read',
  ],
  network_operator: [
    'devices:read',
    'devices:history',
    'network:status',
    'network:statistics',
    'dashboard:read',
  ],
  viewer: ['dashboard:read', 'network:status'],
};

const revokedTokenHashes = new Set<string>();

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function revokeAccessTokenSession(token: string): void {
  revokedTokenHashes.add(hashToken(token));
}

export function isAccessTokenRevoked(token: string): boolean {
  return revokedTokenHashes.has(hashToken(token));
}

export function clearRevokedTokensForTests(): void {
  if (process.env.NODE_ENV === 'test') {
    revokedTokenHashes.clear();
  }
}

export function normalizeRole(rawRole: unknown): UserRole {
  if (rawRole === 'admin') return 'admin';
  if (rawRole === 'network_operator' || rawRole === 'support_operator') {
    return 'network_operator';
  }
  return 'viewer';
}

function extractJwtExp(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1] ?? '', 'base64url').toString('utf8')
    ) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

/**
 * Verifies a Supabase JWT access token on the server using SUPABASE_SECRET_KEY
 * and resolves the authoritative user role from public.users.
 */
export async function verifySupabaseAccessToken(
  accessToken: string
): Promise<AuthenticatedUser> {
  if (!accessToken || accessToken.length < 20) {
    throw new UnauthorizedError('Malformed or missing access token');
  }
  if (isAccessTokenRevoked(accessToken)) {
    throw new UnauthorizedError('Session has been terminated');
  }

  const supabase = tryGetSupabaseAdminClient();
  if (!supabase) {
    throw new ServiceUnavailableError(
      'Supabase server credentials are not configured on the backend'
    );
  }

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) {
    throw new UnauthorizedError('Invalid or expired access token');
  }

  const exp = extractJwtExp(accessToken);
  if (exp !== null && exp * 1000 <= Date.now()) {
    throw new UnauthorizedError('Access token has expired');
  }

  // Always resolve role from trusted server database, never from client headers/body
  let role: UserRole = 'viewer';
  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profile?.role) {
    role = normalizeRole(profile.role);
  }

  return {
    id: data.user.id,
    email: data.user.email ?? null,
    role,
    permissions: ROLE_PERMISSIONS[role],
    tokenExpiresAt: exp,
    sessionId: hashToken(accessToken).slice(0, 16),
  };
}
