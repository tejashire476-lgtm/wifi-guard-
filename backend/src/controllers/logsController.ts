import type { NextFunction, Request, Response } from 'express';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { auditService } from '../services/auditService.js';
import { NotFoundError, ServiceUnavailableError } from '../utils/errors.js';
import { getValidatedQuery } from '../validators/schemas.js';

export const logsController = {
  listLogs: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = getValidatedQuery<{
        page: number;
        limit: number;
        from?: string;
        to?: string;
        eventType?: string;
        severity?: 'info' | 'warning' | 'critical';
      }>(req);

      const supabase = tryGetSupabaseAdminClient();
      if (!supabase) {
        throw new ServiceUnavailableError(
          'Security logs database is not configured on the backend (SUPABASE_SECRET_KEY missing).'
        );
      }

      let dbQuery = supabase
        .from('security_logs')
        .select(
          'id, actor_user_id, network_id, device_id, category, event_type, severity, status, summary, created_at',
          { count: 'exact' }
        )
        .order('created_at', { ascending: false });

      if (query.eventType) dbQuery = dbQuery.eq('event_type', query.eventType);
      if (query.severity) dbQuery = dbQuery.eq('severity', query.severity);
      if (query.from) dbQuery = dbQuery.gte('created_at', query.from);
      if (query.to) dbQuery = dbQuery.lte('created_at', query.to);

      const start = (query.page - 1) * query.limit;
      const end = start + query.limit - 1;
      const { data, count, error } = await dbQuery.range(start, end);

      if (error) {
        throw new ServiceUnavailableError('Failed to fetch security logs');
      }

      await auditService.record({
        userId: req.user!.id,
        eventType: 'ADMIN_LOGS_VIEWED',
        actionResult: 'success',
        resourceId: 'security_logs',
        category: 'Security Alerts',
        severity: 'info',
      });

      return res.status(200).json({
        success: true,
        data: {
          items: data ?? [],
          total: count ?? 0,
          page: query.page,
          limit: query.limit,
        },
      });
    } catch (err) {
      return next(err);
    }
  },

  getLogById: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logId = String(req.params.id);
      const supabase = tryGetSupabaseAdminClient();
      if (!supabase) {
        throw new ServiceUnavailableError(
          'Security logs database is not configured on the backend.'
        );
      }

      const { data, error } = await supabase
        .from('security_logs')
        .select(
          'id, actor_user_id, network_id, device_id, category, event_type, severity, status, summary, metadata, created_at'
        )
        .eq('id', logId)
        .maybeSingle();

      if (error) {
        throw new ServiceUnavailableError('Failed to fetch security log entry');
      }
      if (!data) {
        throw new NotFoundError('Security log entry not found');
      }

      return res.status(200).json({ success: true, data });
    } catch (err) {
      return next(err);
    }
  },

  listAudit: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = getValidatedQuery<{
        page: number;
        limit: number;
        eventType?: string;
        from?: string;
        to?: string;
      }>(req);

      const result = await auditService.list(query);
      return res.status(200).json({
        success: true,
        data: {
          ...result,
          page: query.page,
          limit: query.limit,
        },
      });
    } catch (err) {
      return next(err);
    }
  },
};
