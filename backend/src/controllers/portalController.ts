import type { NextFunction, Request, Response } from 'express';
import type { PortalService } from '../services/portalService.js';
import { UnauthorizedError } from '../utils/errors.js';
import { getValidatedQuery } from '../validators/schemas.js';

function extractPortalToken(req: Request): string | null {
  const headerVal = req.headers['x-portal-token'];
  if (typeof headerVal === 'string' && headerVal.trim()) {
    return headerVal.trim();
  }
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    return token || null;
  }
  return null;
}

export function createPortalController(service: PortalService) {
  return {
    getStatus: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          fas?: string;
          iv?: string;
          tok?: string;
          hid?: string;
          initPreview?: boolean;
        }>(req);

        const result = await service.getStatus({
          fas: query.fas,
          iv: query.iv,
          tok: query.tok,
          hid: query.hid,
          portalToken: extractPortalToken(req),
          allowLocalPreviewSession: Boolean(query.initPreview),
        });

        return res.status(200).json({ success: true, data: result });
      } catch (err) {
        return next(err);
      }
    },

    getPolicies: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const policies = service.getPolicies();
        return res.status(200).json({ success: true, data: policies });
      } catch (err) {
        return next(err);
      }
    },

    updatePolicies: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const updated = service.updatePolicies(req.body);
        return res.status(200).json({ success: true, data: updated });
      } catch (err) {
        return next(err);
      }
    },

    submitConsent: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const portalToken = extractPortalToken(req);
        if (!portalToken) {
          return next(
            new UnauthorizedError('Portal session token is required to submit consent')
          );
        }

        const body = req.body as {
          accepted: boolean;
          privacyPolicyAccepted: boolean;
          usagePolicyAccepted: boolean;
          policyVersion: string;
          portalSessionId?: string;
        };

        const result = await service.submitConsent({
          portalToken,
          ...body,
        });

        return res.status(201).json({ success: true, data: result });
      } catch (err) {
        return next(err);
      }
    },

    getSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const portalToken = extractPortalToken(req);
        if (!portalToken) {
          return next(new UnauthorizedError('Portal session token is required'));
        }
        const query = getValidatedQuery<{ sessionId?: string }>(req);
        const session = service.getSession(portalToken, query.sessionId);
        return res.status(200).json({ success: true, data: session });
      } catch (err) {
        return next(err);
      }
    },

    disconnect: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const portalToken = extractPortalToken(req);
        if (!portalToken) {
          return next(new UnauthorizedError('Portal session token is required'));
        }
        const body = (req.body ?? {}) as { portalSessionId?: string };
        const result = await service.disconnect(portalToken, body.portalSessionId);
        return res.status(200).json({ success: true, data: result });
      } catch (err) {
        return next(err);
      }
    },

    getConsentHistory: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const query = getValidatedQuery<{
          page: number;
          limit: number;
          search?: string;
          policyVersion?: string;
          from?: string;
          to?: string;
        }>(req);
        const history = await service.getConsentHistory(query);
        return res.status(200).json({ success: true, data: history });
      } catch (err) {
        return next(err);
      }
    },
  };
}
