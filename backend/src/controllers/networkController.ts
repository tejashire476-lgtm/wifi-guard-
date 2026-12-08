import type { NextFunction, Request, Response } from 'express';
import {
  getNetworkStatisticsForUser,
  getNetworkStatusSummary,
} from '../services/networkService.js';

export const networkController = {
  status: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await getNetworkStatusSummary(req.user!.id);
      return res.status(200).json({ success: true, data: status });
    } catch (err) {
      return next(err);
    }
  },

  statistics: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const stats = await getNetworkStatisticsForUser(req.user!.id);
      return res.status(200).json({ success: true, data: stats });
    } catch (err) {
      return next(err);
    }
  },
};
