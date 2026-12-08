import type { NextFunction, Request, Response } from 'express';
import {
  resolveDateWindow,
  type AnalyticsDatePreset,
  type AnalyticsService,
} from '../services/analyticsService.js';
import type { DeviceConnectionStatus } from '../router/types.js';
import { getValidatedQuery } from '../validators/schemas.js';

export function createAnalyticsController(service: AnalyticsService) {
  return {
    overview: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          range?: AnalyticsDatePreset;
          from?: string;
          to?: string;
        }>(req);
        const window = resolveDateWindow(query);
        return res.status(200).json({
          success: true,
          data: service.getOverview(window),
        });
      } catch (err) {
        return next(err);
      }
    },

    traffic: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          range?: AnalyticsDatePreset;
          from?: string;
          to?: string;
        }>(req);
        const window = resolveDateWindow(query);
        const data = await service.getTrafficAnalytics(window);
        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    devices: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          search?: string;
          ipAddress?: string;
          macAddress?: string;
          hostname?: string;
          status?: 'all' | DeviceConnectionStatus;
          from?: string;
          to?: string;
          page: number;
          limit: number;
        }>(req);
        return res.status(200).json({
          success: true,
          data: service.getDeviceSessionHistory(query),
        });
      } catch (err) {
        return next(err);
      }
    },

    connections: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          from?: string;
          to?: string;
          page: number;
          limit: number;
        }>(req);
        return res.status(200).json({
          success: true,
          data: service.getConnectionTimeline(query),
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
