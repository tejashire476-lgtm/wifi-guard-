import { randomUUID } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import { NotFoundError } from '../utils/errors.js';
import { auditService } from './auditService.js';

export type SecuritySeverity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type InvestigationStatus =
  | 'OPEN'
  | 'INVESTIGATING'
  | 'RESOLVED'
  | 'IGNORED';

export interface SecurityEventStatusChange {
  id: string;
  eventId: string;
  changedByUserId: string;
  previousStatus: InvestigationStatus;
  newStatus: InvestigationStatus;
  note: string | null;
  changedAt: string;
}

export interface SecurityEventRecord {
  id: string;
  category: string;
  severity: SecuritySeverity;
  timestamp: string;
  sourceComponent: string;
  relatedDeviceId: string | null;
  relatedUserId: string | null;
  description: string;
  assessment: string;
  detectionRule: string;
  investigationStatus: InvestigationStatus;
  resolutionStatus: InvestigationStatus;
  resolutionNote: string | null;
  dedupeKey: string | null;
  history: SecurityEventStatusChange[];
}

export interface RecordSecurityEventInput {
  category: string;
  severity: SecuritySeverity;
  sourceComponent: string;
  relatedDeviceId?: string | null;
  relatedUserId?: string | null;
  description: string;
  assessment?: string;
  detectionRule: string;
  dedupeKey?: string;
  dedupeWindowMs?: number;
}

export class SecurityEventService {
  private events: SecurityEventRecord[] = [];
  private recentAuthFailureTimestamps = new Map<string, number[]>();
  private dedupeRegistry = new Map<string, number>();

  public clearForTests() {
    if (process.env.NODE_ENV === 'test') {
      this.events = [];
      this.recentAuthFailureTimestamps.clear();
      this.dedupeRegistry.clear();
    }
  }

  public trackFailureAndEvaluateRule(
    key: string,
    threshold = 3,
    windowMs = 10 * 60 * 1000
  ): number {
    const now = Date.now();
    const prev = this.recentAuthFailureTimestamps.get(key) ?? [];
    const recent = prev.filter((ts) => now - ts <= windowMs);
    recent.push(now);
    this.recentAuthFailureTimestamps.set(key, recent);
    return recent.length >= threshold ? recent.length : recent.length;
  }

  public async record(
    input: RecordSecurityEventInput
  ): Promise<SecurityEventRecord | null> {
    const nowMs = Date.now();
    const windowMs = input.dedupeWindowMs ?? 5 * 60 * 1000;

    if (input.dedupeKey) {
      const lastTs = this.dedupeRegistry.get(input.dedupeKey);
      if (lastTs && nowMs - lastTs < windowMs) {
        return null; // Prevent repeated duplicate alerts for same ongoing event
      }
      this.dedupeRegistry.set(input.dedupeKey, nowMs);
    }

    const record: SecurityEventRecord = {
      id: randomUUID(),
      category: input.category,
      severity: input.severity,
      timestamp: new Date(nowMs).toISOString(),
      sourceComponent: input.sourceComponent,
      relatedDeviceId: input.relatedDeviceId ?? null,
      relatedUserId: input.relatedUserId ?? null,
      description: input.description,
      assessment:
        input.assessment ??
        'Factual telemetry observation; requires authorized operator review before attributing intent.',
      detectionRule: input.detectionRule,
      investigationStatus: 'OPEN',
      resolutionStatus: 'OPEN',
      resolutionNote: null,
      dedupeKey: input.dedupeKey ?? null,
      history: [],
    };

    this.events.unshift(record);
    this.events = this.events.slice(0, 500);

    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      try {
        await supabase.from('security_events').insert({
          id: record.id,
          category: record.category,
          severity: record.severity,
          event_timestamp: record.timestamp,
          source_component: record.sourceComponent,
          related_device_id: record.relatedDeviceId,
          related_user_id: record.relatedUserId,
          description: record.description,
          detection_rule: record.detectionRule,
          investigation_status: record.investigationStatus,
          dedupe_key: record.dedupeKey,
        });
      } catch {
        // Non-blocking if Phase 8 migration not yet applied
      }
    }

    return structuredClone(record);
  }

  public list(options: {
    page: number;
    limit: number;
    severity?: SecuritySeverity;
    status?: InvestigationStatus;
    category?: string;
    from?: string;
    to?: string;
    search?: string;
  }) {
    const q = options.search?.trim().toLowerCase() ?? '';
    const filtered = this.events.filter((evt) => {
      if (options.severity && evt.severity !== options.severity) return false;
      if (options.status && evt.investigationStatus !== options.status) return false;
      if (
        options.category &&
        evt.category.toLowerCase() !== options.category.toLowerCase()
      ) {
        return false;
      }
      if (options.from && evt.timestamp < options.from) return false;
      if (options.to && evt.timestamp > options.to) return false;
      if (!q) return true;
      return (
        evt.description.toLowerCase().includes(q) ||
        evt.detectionRule.toLowerCase().includes(q) ||
        evt.category.toLowerCase().includes(q) ||
        (evt.relatedDeviceId ?? '').toLowerCase().includes(q)
      );
    });

    const start = (options.page - 1) * options.limit;
    return {
      items: filtered
        .slice(start, start + options.limit)
        .map((e) => structuredClone(e)),
      total: filtered.length,
      page: options.page,
      limit: options.limit,
      totalPages: Math.max(1, Math.ceil(filtered.length / options.limit)),
    };
  }

  public getById(eventId: string): SecurityEventRecord {
    const found = this.events.find((e) => e.id === eventId);
    if (!found) {
      throw new NotFoundError('Security event not found');
    }
    return structuredClone(found);
  }

  public async updateStatus(input: {
    eventId: string;
    newStatus: InvestigationStatus;
    actorUserId: string;
    note?: string;
  }): Promise<SecurityEventRecord> {
    const found = this.events.find((e) => e.id === input.eventId);
    if (!found) {
      throw new NotFoundError('Security event not found');
    }

    const previousStatus = found.investigationStatus;
    const change: SecurityEventStatusChange = {
      id: randomUUID(),
      eventId: found.id,
      changedByUserId: input.actorUserId,
      previousStatus,
      newStatus: input.newStatus,
      note: input.note?.trim() || null,
      changedAt: new Date().toISOString(),
    };

    found.investigationStatus = input.newStatus;
    found.resolutionStatus = input.newStatus;
    if (change.note) {
      found.resolutionNote = change.note;
    }
    found.history.unshift(change);

    await auditService.record({
      userId: input.actorUserId,
      eventType: 'SECURITY_EVENT_STATUS_CHANGED',
      actionResult: 'success',
      resourceId: found.id,
      category: 'Security Alerts',
      severity: 'info',
      safeMetadata: {
        previousStatus,
        newStatus: input.newStatus,
        note: change.note,
      },
    });

    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      try {
        await supabase
          .from('security_events')
          .update({
            investigation_status: input.newStatus,
            resolution_note: found.resolutionNote,
            updated_at: change.changedAt,
          })
          .eq('id', found.id);

        await supabase.from('security_event_history').insert({
          id: change.id,
          event_id: found.id,
          changed_by_user_id: input.actorUserId,
          previous_status: previousStatus,
          new_status: input.newStatus,
          note: change.note,
          changed_at: change.changedAt,
        });
      } catch {
        // Non-blocking if Phase 8 migration not yet applied
      }
    }

    return structuredClone(found);
  }

  public getSummary(from?: string, to?: string) {
    const scoped = this.events.filter((e) => {
      if (from && e.timestamp < from) return false;
      if (to && e.timestamp > to) return false;
      return true;
    });

    const bySeverity: Record<SecuritySeverity, number> = {
      INFO: 0,
      LOW: 0,
      MEDIUM: 0,
      HIGH: 0,
      CRITICAL: 0,
    };
    const byStatus: Record<InvestigationStatus, number> = {
      OPEN: 0,
      INVESTIGATING: 0,
      RESOLVED: 0,
      IGNORED: 0,
    };

    for (const evt of scoped) {
      bySeverity[evt.severity] += 1;
      byStatus[evt.investigationStatus] += 1;
    }

    return {
      total: scoped.length,
      bySeverity,
      byStatus,
    };
  }
}

export const securityEventService = new SecurityEventService();
