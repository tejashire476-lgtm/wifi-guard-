import type { NextFunction, Request, Response } from 'express';
import { auditService } from '../services/auditService.js';
import type {
  AuthenticatedUser,
  Permission,
  TokenVerifierFn,
  UserRole,
} from '../types/index.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      accessToken?: string;
    }
  }
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer') {
    return null;
  }
  return parts[1] || null;
}

export function createRequireAuth(verifier: TokenVerifierFn) {
  return async function requireAuth(
    req: Request,
    _res: Response,
    next: NextFunction
  ) {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      await auditService.record({
        userId: null,
        eventType: 'AUTH_MISSING_TOKEN',
        actionResult: 'denied',
        resourceId: req.originalUrl,
        category: 'Authentication',
        severity: 'warning',
        safeMetadata: { method: req.method, ip: req.ip },
      });
      return next(new UnauthorizedError('Missing Bearer access token'));
    }

    try {
      const user = await verifier(token);
      if (
        user.tokenExpiresAt !== null &&
        user.tokenExpiresAt * 1000 <= Date.now()
      ) {
        await auditService.record({
          userId: user.id,
          eventType: 'AUTH_TOKEN_EXPIRED',
          actionResult: 'denied',
          resourceId: req.originalUrl,
          category: 'Authentication',
          severity: 'warning',
        });
        return next(new UnauthorizedError('Access token has expired'));
      }

      req.user = user;
      req.accessToken = token;
      return next();
    } catch (err) {
      await auditService.record({
        userId: null,
        eventType: 'AUTH_INVALID_TOKEN',
        actionResult: 'failure',
        resourceId: req.originalUrl,
        category: 'Authentication',
        severity: 'warning',
        safeMetadata: { method: req.method, ip: req.ip },
      });
      return next(err);
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async function enforceRole(
    req: Request,
    _res: Response,
    next: NextFunction
  ) {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      await auditService.record({
        userId: req.user.id,
        eventType: 'RBAC_ROLE_DENIED',
        actionResult: 'denied',
        resourceId: req.originalUrl,
        category: 'Security Alerts',
        severity: 'warning',
        safeMetadata: {
          userRole: req.user.role,
          requiredRoles: allowedRoles,
          method: req.method,
        },
      });
      return next(
        new ForbiddenError(
          `Role '${req.user.role}' is not authorized to access this resource`
        )
      );
    }
    return next();
  };
}

export function requirePermission(permission: Permission) {
  return async function enforcePermission(
    req: Request,
    _res: Response,
    next: NextFunction
  ) {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }
    if (!req.user.permissions.includes(permission)) {
      await auditService.record({
        userId: req.user.id,
        eventType: 'RBAC_PERMISSION_DENIED',
        actionResult: 'denied',
        resourceId: req.originalUrl,
        category: 'Security Alerts',
        severity: 'warning',
        safeMetadata: {
          userRole: req.user.role,
          requiredPermission: permission,
          method: req.method,
        },
      });
      return next(
        new ForbiddenError(`Missing required permission: ${permission}`)
      );
    }
    return next();
  };
}
