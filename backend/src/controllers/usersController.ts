import type { NextFunction, Request, Response } from 'express';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { auditService } from '../services/auditService.js';
import { NotFoundError, ServiceUnavailableError } from '../utils/errors.js';

export const usersController = {
  updateRole: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role } = req.body as {
        userId: string;
        role: 'admin' | 'network_operator' | 'viewer';
      };

      const supabase = tryGetSupabaseAdminClient();
      if (!supabase) {
        throw new ServiceUnavailableError(
          'User management requires Supabase server configuration.'
        );
      }

      const { data, error } = await supabase
        .from('users')
        .update({ role, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select('id, email, full_name, role, updated_at')
        .maybeSingle();

      if (error) {
        throw new ServiceUnavailableError('Unable to update user role');
      }
      if (!data) {
        throw new NotFoundError('Target user not found');
      }

      await auditService.record({
        userId: req.user!.id,
        eventType: 'ADMIN_USER_ROLE_UPDATED',
        actionResult: 'success',
        resourceId: userId,
        category: 'Security Alerts',
        severity: 'warning',
        safeMetadata: { newRole: role },
      });

      return res.status(200).json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  },
};
