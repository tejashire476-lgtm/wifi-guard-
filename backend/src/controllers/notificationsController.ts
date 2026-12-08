import type { NextFunction, Request, Response } from 'express';
import type { NotificationService } from '../services/notificationService.js';
import { getValidatedQuery } from '../validators/schemas.js';

export function createNotificationsController(service: NotificationService) {
  return {
    list: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = getValidatedQuery<{
          page: number;
          limit: number;
          unreadOnly?: boolean;
        }>(req);
        return res.status(200).json({
          success: true,
          data: service.listForRole({
            userRole: req.user!.role,
            ...query,
          }),
        });
      } catch (err) {
        return next(err);
      }
    },

    markRead: async (req: Request, res: Response, next: NextFunction) => {
      try {
        const id = String(req.params.id);
        const updated = await service.markRead(id, req.user!.role);
        return res.status(200).json({ success: true, data: updated });
      } catch (err) {
        return next(err);
      }
    },
  };
}
