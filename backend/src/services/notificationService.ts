import { randomUUID } from 'node:crypto';
import { tryGetSupabaseAdminClient } from '../config/supabase.js';
import type { WiFiGuardSocketHub } from '../sockets/socketServer.js';
import type { UserRole } from '../types/index.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';
import type { SecuritySeverity } from './securityEventService.js';

export type NotificationCategory =
  | 'router_disconnected'
  | 'router_sync_failed'
  | 'repeated_auth_failures'
  | 'unauthorized_api_access'
  | 'high_severity_security_event'
  | 'monitoring_interruption';

export interface NotificationRecord {
  id: string;
  recipientRole: UserRole;
  category: NotificationCategory;
  severity: SecuritySeverity;
  title: string;
  message: string;
  dedupeKey: string | null;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export class NotificationService {
  private items: NotificationRecord[] = [];
  private dedupeRegistry = new Map<string, number>();
  private socketHub: WiFiGuardSocketHub | null = null;

  public attachSocketHub(hub: WiFiGuardSocketHub) {
    this.socketHub = hub;
  }

  public clearForTests() {
    if (process.env.NODE_ENV === 'test') {
      this.items = [];
      this.dedupeRegistry.clear();
    }
  }

  public async notify(input: {
    recipientRole: UserRole;
    category: NotificationCategory;
    severity: SecuritySeverity;
    title: string;
    message: string;
    dedupeKey?: string;
    dedupeWindowMs?: number;
  }): Promise<NotificationRecord | null> {
    const nowMs = Date.now();
    const windowMs = input.dedupeWindowMs ?? 5 * 60 * 1000;
    if (input.dedupeKey) {
      const prevTs = this.dedupeRegistry.get(input.dedupeKey);
      if (prevTs && nowMs - prevTs < windowMs) {
        return null; // Prevent duplicate ongoing notifications
      }
      this.dedupeRegistry.set(input.dedupeKey, nowMs);
    }

    const record: NotificationRecord = {
      id: randomUUID(),
      recipientRole: input.recipientRole,
      category: input.category,
      severity: input.severity,
      title: input.title,
      message: input.message,
      dedupeKey: input.dedupeKey ?? null,
      read: false,
      readAt: null,
      createdAt: new Date(nowMs).toISOString(),
    };

    this.items.unshift(record);
    this.items = this.items.slice(0, 300);

    // Broadcast via Socket.IO strictly to authorized role room
    if (this.socketHub) {
      this.socketHub.io.to(`role:${record.recipientRole}`).emit('notification:new', {
        eventId: randomUUID(),
        ...record,
      });
      if (
        record.recipientRole === 'admin' &&
        (record.severity === 'HIGH' || record.severity === 'CRITICAL')
      ) {
        this.socketHub.emitSecurityAlert({
          eventType: record.category.toUpperCase(),
          severity: record.severity === 'CRITICAL' ? 'critical' : 'warning',
          summary: record.title,
          timestamp: record.createdAt,
        });
      }
    }

    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      try {
        await supabase.from('notifications').insert({
          id: record.id,
          recipient_role: record.recipientRole,
          category: record.category,
          severity: record.severity,
          title: record.title,
          message: record.message,
          dedupe_key: record.dedupeKey,
          is_read: false,
          created_at: record.createdAt,
        });
      } catch {
        // Non-blocking if Phase 8 migration not yet applied
      }
    }

    return structuredClone(record);
  }

  private canRoleView(userRole: UserRole, targetRole: UserRole): boolean {
    if (userRole === 'admin') return true;
    if (userRole === 'network_operator') {
      return targetRole === 'network_operator' || targetRole === 'viewer';
    }
    return targetRole === 'viewer';
  }

  public listForRole(options: {
    userRole: UserRole;
    page: number;
    limit: number;
    unreadOnly?: boolean;
  }) {
    const visible = this.items.filter((n) => {
      if (!this.canRoleView(options.userRole, n.recipientRole)) return false;
      if (options.unreadOnly && n.read) return false;
      return true;
    });

    const start = (options.page - 1) * options.limit;
    return {
      items: visible
        .slice(start, start + options.limit)
        .map((n) => structuredClone(n)),
      unreadCount: visible.filter((n) => !n.read).length,
      total: visible.length,
      page: options.page,
      limit: options.limit,
    };
  }

  public async markRead(
    notificationId: string,
    userRole: UserRole
  ): Promise<NotificationRecord> {
    const found = this.items.find((n) => n.id === notificationId);
    if (!found) {
      throw new NotFoundError('Notification not found');
    }
    if (!this.canRoleView(userRole, found.recipientRole)) {
      throw new ForbiddenError('Not authorized to modify this notification');
    }

    found.read = true;
    found.readAt = new Date().toISOString();

    const supabase = tryGetSupabaseAdminClient();
    if (supabase) {
      try {
        await supabase
          .from('notifications')
          .update({ is_read: true, read_at: found.readAt })
          .eq('id', found.id);
      } catch {
        // Non-blocking
      }
    }

    return structuredClone(found);
  }
}

export const notificationService = new NotificationService();
