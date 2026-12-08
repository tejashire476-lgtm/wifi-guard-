import type { NextFunction, Request, Response } from 'express';
import type { AnalyticsDatePreset } from '../services/analyticsService.js';
import type {
  ReportFormat,
  ReportService,
  ReportType,
} from '../services/reportService.js';

export function createReportsController(service: ReportService) {
  return {
    generate: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as {
          reportType: ReportType;
          format: ReportFormat;
          range?: AnalyticsDatePreset;
          from?: string;
          to?: string;
        };
        const created = await service.generate({
          userId: req.user!.id,
          userEmail: req.user!.email,
          userRole: req.user!.role,
          ...body,
        });
        return res.status(201).json({ success: true, data: created });
      } catch (err) {
        return next(err);
      }
    },

    list: async (req: Request, res: Response, next: NextFunction) => {
      try {
        return res.status(200).json({
          success: true,
          data: service.listForRole(req.user!.role, req.user!.id),
        });
      } catch (err) {
        return next(err);
      }
    },

    download: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id);
        const report = service.getDownloadable(id, req.user!.role, req.user!.id);
        res.setHeader(
          'Content-Type',
          report.format === 'pdf'
            ? 'application/pdf'
            : 'text/csv; charset=utf-8'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${report.fileName}"`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(report.contentBuffer);
      } catch (err) {
        return next(err);
      }
    },
  };
}
