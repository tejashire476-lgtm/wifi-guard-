import type { NextFunction, Request, Response } from 'express';
import { auditService } from '../services/auditService.js';
import type {
  MonitoringDevicesQuery,
  MonitoringService,
} from '../services/monitoringService.js';
import { getValidatedQuery } from '../validators/schemas.js';

export function createMonitoringController(service: MonitoringService) {
  return {
    overview: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const data = service.getOverview();
        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    listDevices: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<MonitoringDevicesQuery>(req);
        const data = service.listDevices(query);

        await auditService.record({
          userId: req.user?.id ?? null,
          eventType: 'MONITORING_DEVICES_VIEWED',
          actionResult: 'success',
          resourceId: 'monitoring/devices',
          category: 'Device Connection',
          severity: 'info',
          safeMetadata: { page: query.page, limit: query.limit, status: query.status },
        });

        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    getDeviceById: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const deviceId = String(req.params.id);
        const data = service.getDeviceById(deviceId);

        await auditService.record({
          userId: req.user?.id ?? null,
          eventType: 'MONITORING_DEVICE_DETAIL_VIEWED',
          actionResult: 'success',
          resourceId: deviceId,
          category: 'Device Connection',
          severity: 'info',
        });

        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    getDeviceHistory: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const deviceId = String(req.params.id);
        const query = getValidatedQuery<{ page: number; limit: number }>(req);
        const data = service.getDeviceHistory(deviceId, query);
        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    status: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const data = service.getStatus();
        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    statistics: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const data = service.getStatistics();
        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },
  };
}
