import type { NextFunction, Request, Response } from 'express';
import { auditService } from '../services/auditService.js';
import {
  getDeviceByIdForUser,
  getDeviceHistoryForUser,
  listDevicesForUser,
} from '../services/deviceService.js';
import { getValidatedQuery } from '../validators/schemas.js';

export const devicesController = {
  list: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = getValidatedQuery<{
        page: number;
        limit: number;
        search?: string;
        status: 'all' | 'online' | 'offline';
      }>(req);

      const result = await listDevicesForUser({
        userId: req.user!.id,
        ...query,
      });

      await auditService.record({
        userId: req.user!.id,
        eventType: 'DEVICE_LIST_ACCESSED',
        actionResult: 'success',
        resourceId: 'devices',
        category: 'Device Connection',
        severity: 'info',
        safeMetadata: { page: query.page, limit: query.limit },
      });

      return res.status(200).json({ success: true, data: result });
    } catch (err) {
      return next(err);
    }
  },

  getById: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deviceId = String(req.params.id);
      const device = await getDeviceByIdForUser(deviceId, req.user!.id);

      await auditService.record({
        userId: req.user!.id,
        eventType: 'DEVICE_DETAILS_ACCESSED',
        actionResult: 'success',
        resourceId: deviceId,
        category: 'Device Connection',
        severity: 'info',
      });

      return res.status(200).json({ success: true, data: device });
    } catch (err) {
      return next(err);
    }
  },

  history: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deviceId = String(req.params.id);
      const query = getValidatedQuery<{
        page: number;
        limit: number;
        from?: string;
        to?: string;
      }>(req);

      const history = await getDeviceHistoryForUser(
        deviceId,
        req.user!.id,
        query
      );

      await auditService.record({
        userId: req.user!.id,
        eventType: 'DEVICE_HISTORY_ACCESSED',
        actionResult: 'success',
        resourceId: deviceId,
        category: 'Device Connection',
        severity: 'info',
      });

      return res.status(200).json({ success: true, data: history });
    } catch (err) {
      return next(err);
    }
  },
};
