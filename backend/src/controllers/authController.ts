import type { NextFunction, Request, Response } from 'express';
import { extractBearerToken } from '../middleware/auth.js';
import { auditService } from '../services/auditService.js';
import { revokeAccessTokenSession } from '../services/authService.js';
import type { TokenVerifierFn } from '../types/index.js';
import { UnauthorizedError } from '../utils/errors.js';

export function createAuthController(verifier: TokenVerifierFn) {
  return {
    verify: async (req: Request, res: Response, next: NextFunction) => {
      const headerToken = extractBearerToken(req.headers.authorization);
      const bodyToken =
        typeof req.body?.accessToken === 'string'
          ? req.body.accessToken.trim()
          : null;
      const token = headerToken ?? bodyToken;

      if (!token) {
        await auditService.record({
          userId: null,
          eventType: 'AUTH_LOGIN_FAILED',
          actionResult: 'failure',
          resourceId: '/api/auth/verify',
          category: 'Authentication',
          severity: 'warning',
          safeMetadata: { reason: 'missing_token', ip: req.ip },
        });
        return next(new UnauthorizedError('Access token is required'));
      }

      try {
        const user = await verifier(token);
        await auditService.record({
          userId: user.id,
          eventType: 'AUTH_LOGIN_SUCCESS',
          actionResult: 'success',
          resourceId: user.id,
          category: 'Authentication',
          severity: 'info',
          safeMetadata: { role: user.role, sessionId: user.sessionId },
        });

        return res.status(200).json({
          success: true,
          data: {
            user: {
              id: user.id,
              email: user.email,
              role: user.role,
              permissions: user.permissions,
              tokenExpiresAt: user.tokenExpiresAt,
              sessionId: user.sessionId,
            },
          },
        });
      } catch (err) {
        await auditService.record({
          userId: null,
          eventType: 'AUTH_LOGIN_FAILED',
          actionResult: 'failure',
          resourceId: '/api/auth/verify',
          category: 'Authentication',
          severity: 'warning',
          safeMetadata: { ip: req.ip },
        });
        return next(err);
      }
    },

    logout: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const token = req.accessToken ?? extractBearerToken(req.headers.authorization);
        if (token) {
          revokeAccessTokenSession(token);
        }
        await auditService.record({
          userId: req.user?.id ?? null,
          eventType: 'AUTH_SESSION_TERMINATED',
          actionResult: 'success',
          resourceId: req.user?.sessionId ?? null,
          category: 'Authentication',
          severity: 'info',
        });
        return res.status(200).json({
          success: true,
          data: { loggedOut: true },
        });
      } catch (err) {
        return next(err);
      }
    },

    me: async (req: Request, res: Response) => {
      return res.status(200).json({
        success: true,
        data: {
          user: req.user,
        },
      });
    },
  };
}
