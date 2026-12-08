import type { NextFunction, Request, Response } from 'express';
import {
  type PairingService,
  pairingService,
} from '../services/pairingService.js';
import { UnauthorizedError } from '../utils/errors.js';

export function createPairingController(
  service: PairingService = pairingService
) {
  return {
    createSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const result = await service.createPairingSession(req.user, req.body);
        return res.status(201).json({
          success: true,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },

    listAll: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const data = await service.listPairingData(req.user);
        return res.status(200).json({
          success: true,
          data,
        });
      } catch (err) {
        return next(err);
      }
    },

    getSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const session = await service.getPairingSession(
          req.user,
          req.params.id ? String(req.params.id) : ''
        );
        return res.status(200).json({
          success: true,
          data: { session },
        });
      } catch (err) {
        return next(err);
      }
    },

    approveSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const result = await service.approvePairingSession(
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
        const session = await service.rejectPairingSession(
          req.user,
          req.params.id ? String(req.params.id) : '',
          req.body
        );
        return res.status(200).json({
          success: true,
          data: { session },
        });
      } catch (err) {
        return next(err);
      }
    },

    revokeSession: async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) throw new UnauthorizedError('Authentication required');
        const result = await service.revokePairingSession(
          req.user,
          req.params.id ? String(req.params.id) : ''
        );
        return res.status(200).json({
          success: true,
          data: result,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
