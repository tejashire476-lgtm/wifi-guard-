import type { NextFunction, Request, Response } from 'express';
import type {
  InvestigationStatus,
  SecurityEventService,
  SecuritySeverity,
} from '../services/securityEventService.js';
import { getValidatedQuery } from '../validators/schemas.js';

export function createSecurityController(service: SecurityEventService) {
  return {
    listEvents: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          page: number;
          limit: number;
          severity?: SecuritySeverity;
          status?: InvestigationStatus;
          category?: string;
          from?: string;
          to?: string;
          search?: string;
        }>(req);
        return res.status(200).json({
          success: true,
          data: service.list(query),
        });
      } catch (err) {
        return next(err);
      }
    },

    getEventById: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const eventId = String(req.params.id);
        return res.status(200).json({
          success: true,
          data: service.getById(eventId),
        });
      } catch (err) {
        return next(err);
      }
    },

    updateEventStatus: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const eventId = String(req.params.id);
        const { status, note } = req.body as {
          status: InvestigationStatus;
          note?: string;
        };
        const updated = await service.updateStatus({
          eventId,
          newStatus: status,
          actorUserId: req.user!.id,
          note,
        });
        return res.status(200).json({ success: true, data: updated });
      } catch (err) {
        return next(err);
      }
    },
  };
}
