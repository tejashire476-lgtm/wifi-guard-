import type { NextFunction, Request, Response } from 'express';
import { auditService } from '../services/auditService.js';
import { notificationService } from '../services/notificationService.js';
import { securityEventService } from '../services/securityEventService.js';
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

      const failCount = securityEventService.trackFailureAndEvaluateRule(
        `auth:${req.ip ?? 'unknown'}`,
        5
      );
      const evt = await securityEventService.record({
        category: 'Authentication',
        severity: failCount >= 5 ? 'HIGH' : 'LOW',
        sourceComponent: 'authMiddleware',
        description: `Invalid access token presented on ${req.method} ${req.path} (recent failures: ${failCount}).`,
        detectionRule:
          failCount >= 5
            ? 'RULE_REPEATED_INVALID_AUTH (>=5 in 10m)'
            : 'RULE_INVALID_AUTH_REQUEST',
        dedupeKey: `invalid_auth:${req.ip ?? 'unknown'}:${failCount >= 5 ? 'high' : 'low'}`,
      });
      if (evt && failCount >= 5) {
        await notificationService.notify({
          recipientRole: 'admin',
          category: 'repeated_auth_failures',
          severity: 'HIGH',
          title: 'Repeated Authentication Failures Detected',
          message: `${failCount} invalid authentication requests observed within 10 minutes.`,
          dedupeKey: `notif_auth_fail:${req.ip ?? 'unknown'}`,
        });
      }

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
      await securityEventService.record({
        category: 'Authorization',
        severity: 'MEDIUM',
        sourceComponent: 'rbacMiddleware',
        relatedUserId: req.user.id,
        description: `Role '${req.user.role}' attempted restricted endpoint ${req.method} ${req.path}.`,
        detectionRule: 'RULE_UNAUTHORIZED_ROLE_ACCESS',
        dedupeKey: `rbac:${req.user.id}:${req.path}`,
      });
      await notificationService.notify({
        recipientRole: 'admin',
        category: 'unauthorized_api_access',
        severity: 'MEDIUM',
        title: 'Unauthorized Role Access Attempt',
        message: `User ${req.user.email ?? req.user.id} (${req.user.role}) was denied access to ${req.path}.`,
        dedupeKey: `notif_rbac:${req.user.id}:${req.path}`,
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
