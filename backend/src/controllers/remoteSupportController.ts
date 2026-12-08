import type { NextFunction, Request, Response } from 'express';
import {
  type PairingService,
  pairingService,
} from '../services/pairingService.js';
import {
  type RemoteSupportService,
  remoteSupportService,
} from '../services/remoteSupportService.js';
import { UnauthorizedError } from '../utils/errors.js';

export function createRemoteSupportController(
  service: RemoteSupportService = remoteSupportService,
  pairingSvc: PairingService = pairingService
) {
  return {
    createSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const result = await service.requestSession(req.user, req.body);
        return res.status(201).json({
          success: true,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    listSessions: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const sessions = await service.listSessions(req.user);
        return res.status(200).json({
          success: true,
          data: { sessions },
        });
      } catch (err) {
        return next(err);
      }
    },

    getSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const data = await service.getSession(req.user, req.params.id ? String(req.params.id) : '');
        return res.status(200).json({
          success: true,
          data,
        });
      } catch (err) {
        return next(err);
      }
    },

    approveSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const result = await service.approveSession(
          req.user,
          req.params.id ? String(req.params.id) : '',
          req.body
        );
        return res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    rejectSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const session = await service.rejectSession(
          req.user,
          req.params.id ? String(req.params.id) : '',
          req.body?.reason
        );
        return res.status(200).json({
          success: true,
          data: { session },
        });
      } catch (err) {
        return next(err);
      }
    },

    endSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const session = await service.endSession(
          req.user,
          req.params.id ? String(req.params.id) : '',
          req.body?.reason
        );
        return res.status(200).json({
          success: true,
          data: { session },
        });
      } catch (err) {
        return next(err);
      }
    },

    listAuditEvents: async (
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const events = pairingSvc.getAuditEventsForUser(req.user.id);
        return res.status(200).json({
          success: true,
          data: { events },
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
