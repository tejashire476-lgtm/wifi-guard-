import type { NextFunction, Request, Response } from 'express';
import {
  type AuditFindingStatus,
  securityAuditReportService,
} from '../services/securityAuditReportService.js';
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

    getAuditReport: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const query = getValidatedQuery<{
          severity?: SecuritySeverity;
          category?: string;
          status?: AuditFindingStatus;
          from?: string;
          to?: string;
        }>(req);
        return res.status(200).json({
          success: true,
          data: securityAuditReportService.getAuditReport(query),
        });
      } catch (err) {
        return next(err);
      }
    },

    exportAuditReport: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const query = getValidatedQuery<{
          format: 'pdf' | 'csv' | 'json';
          severity?: SecuritySeverity;
          category?: string;
          status?: AuditFindingStatus;
          from?: string;
          to?: string;
        }>(req);
        const exported = await securityAuditReportService.exportReport(
          query.format,
          query
        );
        res.setHeader('Content-Type', exported.contentType);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${exported.fileName}"`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(exported.buffer);
      } catch (err) {
        return next(err);
      }
    },
  };
}
