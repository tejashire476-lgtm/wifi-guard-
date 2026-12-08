import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Server, ShieldAlert } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, LoadingState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { DEMO_SECURITY_LOGS } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import {
  fetchBackendAudit,
  fetchSecurityEvents,
  updateSecurityEventStatus,
  type SecurityEventRecord,
} from '../services/backendApiClient';
import { fetchSecurityLogs } from '../services/supabaseDataService';
import type { DemoSecurityLog, SecurityLogCategory } from '../types';

const CATEGORIES: Array<'All' | SecurityLogCategory> = [
  'All',
  'Authentication',
  'Device Connection',
  'Consent',
  'Remote Sessions',
  'Security Alerts',
];

export function SecurityLogsPage() {
  const { session, backendOnline, handleApiError } = useSupabaseAuth();
  const { data: supabaseLogs, isLive, loading } = useCloudResource(
    fetchSecurityLogs,
    DEMO_SECURITY_LOGS
  );
  const [backendAuditLogs, setBackendAuditLogs] = useState<DemoSecurityLog[] | null>(
    null
  );
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRecord[]>([]);
  const [backendAuditError, setBackendAuditError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<
    'All' | SecurityLogCategory
  >('All');
  const [query, setQuery] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const loadBackendSecurity = useCallback(async () => {
    if (!session?.access_token || !backendOnline) {
      setBackendAuditLogs(null);
      setSecurityEvents([]);
      setBackendAuditError(null);
      return;
    }

    try {
      const [auditRes, eventsRes] = await Promise.all([
        fetchBackendAudit(session.access_token),
        fetchSecurityEvents(session.access_token),
      ]);
      setBackendAuditError(null);
      setSecurityEvents(eventsRes.items);
      setBackendAuditLogs(
        auditRes.items.map((item) => ({
          id: item.eventId,
          category: 'Security Alerts',
          eventType: item.eventType,
          timestamp: item.timestamp.slice(0, 19).replace('T', ' '),
          device: item.resourceId ?? 'Backend API',
          user: item.userId ?? 'anonymous',
          description: `${item.eventType} (${item.actionResult})`,
          severity: item.actionResult === 'success' ? 'info' : 'warning',
          status: item.actionResult === 'denied' ? 'action_required' : 'recorded',
        }))
      );
    } catch (err) {
      setBackendAuditError(handleApiError(err));
    }
  }, [session?.access_token, backendOnline, handleApiError]);

  useEffect(() => {
    void loadBackendSecurity();
  }, [loadBackendSecurity]);

  async function handleChangeEventStatus(
    eventId: string,
    nextStatus: SecurityEventRecord['investigationStatus']
  ) {
    if (!session?.access_token) return;
    try {
      const updated = await updateSecurityEventStatus(
        session.access_token,
        eventId,
        {
          status: nextStatus,
          note: statusNote.trim() || undefined,
        }
      );
      setSecurityEvents((prev) =>
        prev.map((e) => (e.id === updated.id ? updated : e))
      );
      setStatusNote('');
    } catch (err) {
      setBackendAuditError(handleApiError(err));
    }
  }

  const logs = backendAuditLogs ?? supabaseLogs;

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (selectedCategory !== 'All' && log.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        log.eventType.toLowerCase().includes(q) ||
        log.device.toLowerCase().includes(q) ||
        log.user.toLowerCase().includes(q) ||
        log.description.toLowerCase().includes(q)
      );
    });
  }, [logs, selectedCategory, query]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security Events & Audit Logs"
        subtitle="Investigate rule-based security events, update resolution status, and review append-only audit logs."
        actions={
          <div className="flex items-center gap-2">
            {backendAuditLogs && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-300">
                <Server className="h-3.5 w-3.5" />
                Live Backend Security API
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Append-Only Audit Model
            </span>
          </div>
        }
      />

      <DemoBanner isLiveData={isLive || Boolean(backendAuditLogs)} />

      {backendAuditError && (
        <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs text-amber-200">
          Security API notice: {backendAuditError}
        </div>
      )}

      {/* Phase 8: Security Event Investigation Workflow (Admin Only) */}
      {securityEvents.length > 0 && (
        <section className="wg-panel-glow space-y-3 rounded-xl p-5">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Security Event Investigation Queue ({securityEvents.length})
              </h2>
              <p className="text-xs text-slate-400">
                Detected facts separated from assessment. Status transitions are audited.
              </p>
            </div>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Optional investigation note..."
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
          </div>

          <div className="space-y-3">
            {securityEvents.map((evt) => (
              <div
                key={evt.id}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      label={evt.severity}
                      tone={
                        evt.severity === 'CRITICAL' || evt.severity === 'HIGH'
                          ? 'rose'
                          : evt.severity === 'MEDIUM'
                            ? 'amber'
                            : 'blue'
                      }
                    />
                    <span className="font-semibold text-white">{evt.category}</span>
                    <span className="font-mono text-[11px] text-sky-300">
                      {evt.detectionRule}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge label={evt.investigationStatus} tone="green" />
                    <select
                      value={evt.investigationStatus}
                      onChange={(e) =>
                        void handleChangeEventStatus(
                          evt.id,
                          e.target.value as SecurityEventRecord['investigationStatus']
                        )
                      }
                      aria-label={`Change status for ${evt.id}`}
                      className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="INVESTIGATING">INVESTIGATING</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="IGNORED">IGNORED</option>
                    </select>
                  </div>
                </div>
                <p className="text-slate-200">{evt.description}</p>
                <p className="text-[11px] text-slate-400">
                  <strong>Assessment:</strong> {evt.assessment} · Source:{' '}
                  <code className="font-mono">{evt.sourceComponent}</code> ·{' '}
                  {new Date(evt.timestamp).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="wg-panel space-y-3 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                selectedCategory === category
                  ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by event type, device, user, or description..."
            aria-label="Filter security logs"
            className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading security logs..." />
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          title={
            isLive && logs.length === 0
              ? 'No audit events recorded yet'
              : 'No audit events match your filter'
          }
          description={
            isLive && logs.length === 0
              ? 'Server-side security events will appear here.'
              : "Select 'All' categories or clear your search term."
          }
          action={
            logs.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setQuery('');
                }}
                className="rounded-lg border border-sky-400/35 bg-sky-400/10 px-3.5 py-1.5 text-xs font-medium text-sky-300"
              >
                Reset Log Filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="wg-panel overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Event Description</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-900/50">
                    <td className="px-4 py-3.5">
                      <span className="font-mono font-semibold text-sky-300">
                        {log.eventType}
                      </span>
                      <p className="text-[11px] text-slate-500">{log.category}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-white">
                      {log.device}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {log.user}
                    </td>
                    <td className="max-w-xs px-4 py-3.5 leading-relaxed text-slate-300">
                      {log.description}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={log.severity}
                        tone={
                          log.severity === 'critical'
                            ? 'rose'
                            : log.severity === 'warning'
                              ? 'amber'
                              : 'blue'
                        }
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={log.status.replace('_', ' ')}
                        tone={
                          log.status === 'action_required'
                            ? 'amber'
                            : log.status === 'acknowledged'
                              ? 'blue'
                              : 'green'
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
