import type { NextFunction, Request, Response } from 'express';
import {
  type MobileDeviceService,
  mobileDeviceService,
} from '../services/mobileDeviceService.js';
import { UnauthorizedError } from '../utils/errors.js';
import { getValidatedQuery } from '../validators/schemas.js';

export function createMobileController(
  service: MobileDeviceService = mobileDeviceService
) {
  return {
    register: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const device = await service.registerDevice(req.user, req.body);
        return res.status(201).json({
          success: true,
          data: { device },
        });
      } catch (err) {
        return next(err);
      }
    },

    getDevice: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const query = getValidatedQuery<{
          registrationId?: string;
          userId?: string;
        }>(req);
        const result = await service.getDeviceOverview(req.user, query);
        return res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    getStatus: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const query = getValidatedQuery<{ registrationId?: string }>(req);
        const device = await service.getDeviceStatus(
          req.user,
          query?.registrationId
        );
        return res.status(200).json({
          success: true,
          data: { device },
        });
      } catch (err) {
        return next(err);
      }
    },

    updateStatus: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const device = await service.updateDeviceStatus(req.user, req.body);
        return res.status(200).json({
          success: true,
          data: { device },
        });
      } catch (err) {
        return next(err);
      }
    },

    sync: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const result = await service.syncDevice(req.user, req.body);
        return res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    deregister: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const query = getValidatedQuery<{ registrationId?: string }>(req);
        const regId =
          query?.registrationId ??
          (typeof req.body?.registrationId === 'string'
            ? req.body.registrationId
            : undefined);
        const device = await service.deregisterDevice(req.user, regId);
        return res.status(200).json({
          success: true,
          data: { device },
        });
      } catch (err) {
        return next(err);
      }
    },

    getHistory: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const query = getValidatedQuery<{
          registrationId?: string;
          userId?: string;
          limit?: number;
        }>(req);
        const entries = await service.getDeviceHistory(req.user, query);
        return res.status(200).json({
          success: true,
          data: {
            history: entries,
            total: entries.length,
          },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
