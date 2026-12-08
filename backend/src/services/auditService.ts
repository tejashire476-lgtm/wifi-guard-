import { randomUUID } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { AuditActionResult, AuditRecord } from '../types/index.js';
import { logInfo, logWarn, redactSensitiveData } from '../utils/logger.js';

export interface RecordAuditInput {
  userId?: string | null;
  eventType: string;
  actionResult: AuditActionResult;
  resourceId?: string | null;
  safeMetadata?: Record<string, unknown>;
  category?:
    | 'Authentication'
    | 'Device Connection'
    | 'Consent'
    | 'Remote Sessions'
    | 'Security Alerts';
  severity?: 'info' | 'warning' | 'critical';
  summary?: string;
}

class AuditService {
  private readonly records: AuditRecord[] = [];
  private readonly maxInMemory = 1000;

  public async record(input: RecordAuditInput): Promise<AuditRecord> {
    const cleanMeta = (redactSensitiveData(input.safeMetadata ?? {}) ??
      {}) as Record<string, unknown>;

    const entry: AuditRecord = {
      eventId: randomUUID(),
      userId: input.userId ?? null,
      eventType: input.eventType,
      timestamp: new Date().toISOString(),
      actionResult: input.actionResult,
      resourceId: input.resourceId ?? null,
      safeMetadata: cleanMeta,
    };

    // Append-only in-memory ring buffer
    this.records.unshift(entry);
    if (this.records.length > this.maxInMemory) {
      this.records.pop();
    }

    if (input.actionResult === 'success') {
      logInfo(`audit:${entry.eventType}`, {
        eventId: entry.eventId,
        userId: entry.userId,
        resourceId: entry.resourceId,
      });
    } else {
      logWarn(`audit:${entry.eventType}`, {
        eventId: entry.eventId,
        userId: entry.userId,
        actionResult: entry.actionResult,
        resourceId: entry.resourceId,
      });
    }

    // Persist to Supabase security_logs when server key is configured
    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      try {
        await supabase.from('security_logs').insert({
          id: entry.eventId,
          actor_user_id: entry.userId,
          category: input.category ?? 'Security Alerts',
          event_type: entry.eventType,
          severity:
            input.severity ??
            (entry.actionResult === 'success' ? 'info' : 'warning'),
          status: entry.actionResult === 'denied' ? 'action_required' : 'recorded',
          summary:
            input.summary ??
            `${entry.eventType} (${entry.actionResult})${entry.resourceId ? ` on ${entry.resourceId}` : ''}`,
          metadata: {
            actionResult: entry.actionResult,
            resourceId: entry.resourceId,
            ...cleanMeta,
          },
          created_at: entry.timestamp,
        });
      } catch (err) {
        logWarn('audit:supabase_persist_skipped', {
          reason: err instanceof Error ? err.message : 'unknown',
        });
      }
    }

    return structuredClone(entry);
  }

  public async list(options: {
    page: number;
    limit: number;
    eventType?: string;
    from?: string;
    to?: string;
  }): Promise<{
    items: AuditRecord[];
    total: number;
    source: 'supabase' | 'memory';
  }> {
    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      let query = supabase
        .from('security_logs')
        .select('id, actor_user_id, event_type, created_at, summary, metadata', {
          count: 'exact',
        })
        .order('created_at', { ascending: false });

      if (options.eventType) {
        query = query.eq('event_type', options.eventType);
      }
      if (options.from) {
        query = query.gte('created_at', options.from);
      }
      if (options.to) {
        query = query.lte('created_at', options.to);
      }

      const start = (options.page - 1) * options.limit;
      const end = start + options.limit - 1;
      const { data, count, error } = await query.range(start, end);

      if (!error && data) {
        const mapped: AuditRecord[] = data.map((row) => {
          const meta = (row.metadata ?? {}) as Record<string, unknown>;
          return {
            eventId: String(row.id),
            userId: row.actor_user_id ? String(row.actor_user_id) : null,
            eventType: String(row.event_type),
            timestamp: String(row.created_at),
            actionResult:
              (meta.actionResult as AuditActionResult | undefined) ?? 'success',
            resourceId: meta.resourceId ? String(meta.resourceId) : null,
            safeMetadata: {
              summary: row.summary,
              ...(redactSensitiveData(meta) as Record<string, unknown>),
            },
          };
        });
        return {
          items: mapped,
          total: count ?? mapped.length,
          source: 'supabase',
        };
      }
    }

    let filtered = this.records;
    if (options.eventType) {
      filtered = filtered.filter((r) => r.eventType === options.eventType);
    }
    if (options.from) {
      filtered = filtered.filter((r) => r.timestamp >= options.from!);
    }
    if (options.to) {
      filtered = filtered.filter((r) => r.timestamp <= options.to!);
    }

    const start = (options.page - 1) * options.limit;
    return {
      items: filtered.slice(start, start + options.limit).map((r) => structuredClone(r)),
      total: filtered.length,
      source: 'memory',
    };
  }

  public clearForTests() {
    if (process.env.NODE_ENV === 'test') {
      this.records.length = 0;
    }
  }
}

export const auditService = new AuditService();
