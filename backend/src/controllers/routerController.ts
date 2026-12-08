import type { NextFunction, Request, Response } from 'express';
import type { RouterSyncService } from '../services/routerSyncService.js';

export function createRouterController(service: RouterSyncService) {
  return {
    status: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const status = service.getStatusSummary();
        return res.status(200).json({ success: true, data: status });
      } catch (err) {
        return next(err);
      }
    },

    getConfiguration: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const config = service.getConfiguration();
        return res.status(200).json({ success: true, data: config });
      } catch (err) {
        return next(err);
      }
    },

    updateConfiguration: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const updated = service.updateConfiguration(req.body);
        return res.status(200).json({ success: true, data: updated });
      } catch (err) {
        return next(err);
      }
    },

    testConnection: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const result = await service.testConnection(req.user?.id);
        return res.status(200).json({ success: true, data: result });
      } catch (err) {
        return next(err);
      }
    },

    getCapabilities: async (
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const capabilities = await service.getCapabilities();
        return res.status(200).json({ success: true, data: capabilities });
      } catch (err) {
        return next(err);
      }
    },

    getDhcpLeases: async (
      _req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const leases = service.getDhcpLeases();
        return res.status(200).json({ success: true, data: leases });
      } catch (err) {
        return next(err);
      }
    },

    importDhcpLeases: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        const body = req.body as {
          leases: Array<{
            ipAddress: string;
            macAddress?: string | null;
            hostname?: string | null;
            expiresAt?: string | null;
          }>;
        };
        const result = service.importStandardDhcpLeases(body.leases);
        return res.status(200).json({ success: true, data: result });
      } catch (err) {
        return next(err);
      }
    },

    getDevices: async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const data = service.getDevices();
        return res.status(200).json({ success: true, data });
      } catch (err) {
        return next(err);
      }
    },

    sync: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await service.syncNow('manual', req.user?.id);
        return res.status(200).json({ success: true, data: result });
      } catch (err) {
        return next(err);
      }
    },
  };
}
