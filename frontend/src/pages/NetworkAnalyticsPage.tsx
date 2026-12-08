import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Clock,
  Download,
  FileText,
  History,
  Server,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { EmptyState, LoadingState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import {
  downloadReportBlob,
  fetchAnalyticsConnections,
  fetchAnalyticsDevices,
  fetchAnalyticsOverview,
  fetchAnalyticsTraffic,
  fetchNotifications,
  fetchPortalConsentHistory,
  fetchReports,
  fetchSecurityEvents,
  generateReport,
  markNotificationRead,
  type AnalyticsOverviewResponse,
  type AnalyticsTrafficResponse,
  type GeneratedReportMetadata,
  type NotificationRecord,
  type PortalConsentRecord,
  type SecurityEventRecord,
} from '../services/backendApiClient';

export function NetworkAnalyticsPage() {
  const { session, backendOnline, wsEvents, handleApiError } = useSupabaseAuth();

  const [range, setRange] = useState<'24h' | '7d' | '30d' | 'custom'>('7d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [deviceSearch, setDeviceSearch] = useState('');

  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [traffic, setTraffic] = useState<AnalyticsTrafficResponse | null>(null);
  const [deviceSessions, setDeviceSessions] = useState<
    Array<{
      deviceId: string;
      ipAddress: string;
      macAddress: string | null;
      hostname: string | null;
      connectionStatus: string;
      firstObserved: string;
      lastObserved: string;
      onlineObservations: number;
      offlineObservations: number;
      measurableSessionDurationSeconds: number | null;
      detectionSource: string;
    }>
  >([]);
  const [timeline, setTimeline] = useState<
    Array<{
      id: string;
      eventType: string;
      ipAddress: string | null;
      source: string;
      summary: string;
      timestamp: string;
    }>
  >([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRecord[]>([]);
  const [consents, setConsents] = useState<PortalConsentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [reports, setReports] = useState<GeneratedReportMetadata[]>([]);

  const [reportType, setReportType] =
    useState<GeneratedReportMetadata['reportType']>('network_overview');
  const [reportFormat, setReportFormat] = useState<'pdf' | 'csv'>('pdf');
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    const token = session?.access_token;
    if (!token || !backendOnline) {
      setOverview(null);
      setTraffic(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const rangeParams = {
      range,
      from: range === 'custom' && customFrom ? new Date(customFrom).toISOString() : undefined,
      to: range === 'custom' && customTo ? new Date(customTo).toISOString() : undefined,
    };

    try {
      const [ovRes, notifRes] = await Promise.all([
        fetchAnalyticsOverview(token, rangeParams),
        fetchNotifications(token),
      ]);
      setOverview(ovRes);
      setNotifications(notifRes.items);

      // Role-scoped endpoints gracefully handle Viewer / Operator restrictions
      const results = await Promise.allSettled([
        fetchAnalyticsTraffic(token, rangeParams),
        fetchAnalyticsDevices(token, { search: deviceSearch }),
        fetchAnalyticsConnections(token, {}),
        fetchSecurityEvents(token, {}),
        fetchPortalConsentHistory(token),
        fetchReports(token),
      ]);

      if (results[0].status === 'fulfilled') setTraffic(results[0].value);
      if (results[1].status === 'fulfilled') setDeviceSessions(results[1].value.items);
      if (results[2].status === 'fulfilled') setTimeline(results[2].value.items);
      if (results[3].status === 'fulfilled') setSecurityEvents(results[3].value.items);
      if (results[4].status === 'fulfilled') setConsents(results[4].value.items);
      if (results[5].status === 'fulfilled') setReports(results[5].value);
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setLoading(false);
    }
  }, [
    session?.access_token,
    backendOnline,
    range,
    customFrom,
    customTo,
    deviceSearch,
    handleApiError,
  ]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    if (wsEvents[0]?.type === 'notification:new') {
      void loadAnalytics();
    }
  }, [wsEvents, loadAnalytics]);

  async function handleGenerateReport() {
    const token = session?.access_token;
    if (!token) return;
    setGenerating(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const created = await generateReport(token, {
        reportType,
        format: reportFormat,
        range,
        from:
          range === 'custom' && customFrom
            ? new Date(customFrom).toISOString()
            : undefined,
        to:
          range === 'custom' && customTo
            ? new Date(customTo).toISOString()
            : undefined,
      });
      setReports((prev) => [created, ...prev]);
      setNoticeMsg(`Generated ${created.format.toUpperCase()} report: ${created.fileName}`);
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setGenerating(false);
    }
  }

  async function handleMarkRead(id: string) {
    const token = session?.access_token;
    if (!token) return;
    try {
      await markNotificationRead(token, id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
    } catch (err) {
      setErrorMsg(handleApiError(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Analytics, Intelligence & Reports"
        subtitle="Actual collected network statistics, session durations, connection timeline, notifications, and PDF/CSV reports."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(['24h', '7d', '30d', 'custom'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setRange(preset)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium uppercase transition ${
                  range === preset
                    ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        }
      />

      <DemoBanner isLiveData={Boolean(overview)} />

      {range === 'custom' && (
        <div className="wg-panel flex flex-wrap items-center gap-3 rounded-xl p-4 text-xs">
          <span className="text-slate-300">Custom Range:</span>
          <input
            type="datetime-local"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            aria-label="Custom range start"
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
          />
          <span className="text-slate-500">to</span>
          <input
            type="datetime-local"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            aria-label="Custom range end"
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
          />
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          {noticeMsg}
        </div>
      )}

      {!backendOnline || !session?.access_token ? (
        <EmptyState
          title="Sign in with Express Backend Online for Live Analytics"
          description="Network analytics, traffic accounting checks, investigation events, and PDF/CSV reports are calculated strictly from real stored backend records."
        />
      ) : loading && !overview ? (
        <LoadingState message="Calculating analytics from stored backend records..." />
      ) : (
        <>
          {/* 1. Network Overview */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Discovered / Online"
              value={`${overview?.metrics.totalDiscoveredDevices ?? 0} / ${overview?.metrics.onlineDevices ?? 0}`}
              subtitle={`Offline: ${overview?.metrics.offlineDevices ?? 0} · Unknown: ${overview?.metrics.unknownDevices ?? 0}`}
              badge="ACTUAL"
              icon={Smartphone}
              accent="green"
            />
            <StatCard
              title="Observed Connections"
              value={overview?.metrics.totalObservedConnections ?? 0}
              subtitle={`New devices in window: ${overview?.metrics.newDevicesDiscovered ?? 0}`}
              badge="ACTUAL"
              icon={Activity}
              accent="blue"
            />
            <StatCard
              title="Router Sync Health"
              value={overview?.routerSyncHealth.syncStatus ?? 'not_configured'}
              subtitle={`OK: ${overview?.routerSyncHealth.successfulSyncsInRange ?? 0} · Failed: ${overview?.routerSyncHealth.failedSyncsInRange ?? 0}`}
              badge="ROUTER"
              icon={Server}
              accent="blue"
            />
            <StatCard
              title="Security Events"
              value={overview?.metrics.securityEventsCount ?? 0}
              subtitle={overview?.historicalDataNote ?? ''}
              badge="RULES"
              icon={ShieldAlert}
              accent="amber"
            />
          </div>

          {/* 2. Traffic Analytics (Never fabricates values) */}
          <section className="wg-panel rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <BarChart3 className="h-4 w-4 text-sky-400" />
                  Traffic Analytics
                </h2>
                <p className="text-xs text-slate-400">
                  Displayed only when router exposes verified traffic-accounting data
                </p>
              </div>
              <StatusBadge
                label={traffic?.trafficSupported ? 'Measured' : 'Unavailable'}
                tone={traffic?.trafficSupported ? 'green' : 'amber'}
              />
            </div>

            {!traffic?.trafficSupported ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300">
                <p className="font-semibold text-amber-300">
                  Traffic Metrics: Not Available
                </p>
                <p className="mt-1 text-slate-400">
                  {traffic?.unavailableReason ??
                    'Router traffic accounting is not supported or not configured.'}
                </p>
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={traffic.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="timestamp" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="downloadBytes"
                      name="Download Bytes"
                      stroke="#38bdf8"
                      fill="rgba(56,189,248,0.18)"
                    />
                    <Area
                      type="monotone"
                      dataKey="uploadBytes"
                      name="Upload Bytes"
                      stroke="#10f48a"
                      fill="rgba(16,244,138,0.15)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* 3. Device Activity & Session History */}
          <section className="wg-panel space-y-3 rounded-xl p-5">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Clock className="h-4 w-4 text-emerald-400" />
                  Device Session History
                </h2>
                <p className="text-xs text-slate-400">
                  Session duration is reported only when closed online-to-offline transitions are measured (never inferred from DHCP leases).
                </p>
              </div>
              <input
                type="search"
                value={deviceSearch}
                onChange={(e) => setDeviceSearch(e.target.value)}
                placeholder="Filter by IP, MAC, hostname..."
                className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>

            {deviceSessions.length === 0 ? (
              <p className="text-xs text-slate-400">
                No observed device activity records match the current filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">IP Address</th>
                      <th className="py-2 pr-3">MAC</th>
                      <th className="py-2 pr-3">Hostname</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Obs (On/Off)</th>
                      <th className="py-2 pr-3">Measured Duration</th>
                      <th className="py-2">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {deviceSessions.map((d) => (
                      <tr key={d.deviceId}>
                        <td className="py-2.5 pr-3 font-mono text-sky-300">
                          {d.ipAddress}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {d.macAddress ?? 'Not Available'}
                        </td>
                        <td className="py-2.5 pr-3 text-white">
                          {d.hostname ?? 'Not Available'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge
                            label={d.connectionStatus.toUpperCase()}
                            tone={
                              d.connectionStatus === 'online'
                                ? 'green'
                                : d.connectionStatus === 'offline'
                                  ? 'slate'
                                  : 'amber'
                            }
                          />
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {d.onlineObservations} / {d.offlineObservations}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300">
                          {d.measurableSessionDurationSeconds !== null
                            ? `${d.measurableSessionDurationSeconds}s`
                            : 'Not Reliably Measurable'}
                        </td>
                        <td className="py-2.5 font-mono text-slate-400">
                          {d.detectionSource}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 4. Connection History & 5. Security Events Summary */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="wg-panel rounded-xl p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <History className="h-4 w-4 text-sky-400" />
                Connection History Timeline
              </h2>
              {timeline.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No verified connection or sync transitions recorded yet.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
                  {timeline.slice(0, 12).map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                    >
                      <div className="flex justify-between gap-2">
                        <span className="font-mono font-semibold text-emerald-300">
                          {item.eventType}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {new Date(item.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-300">{item.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="wg-panel rounded-xl p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Bell className="h-4 w-4 text-amber-400" />
                Notifications &amp; Alerts ({notifications.filter((n) => !n.read).length} unread)
              </h2>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No active alerts or notifications for your role.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`rounded-lg border p-2.5 ${
                        n.read
                          ? 'border-slate-800 bg-slate-950/40 text-slate-400'
                          : 'border-amber-400/30 bg-amber-400/8 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{n.title}</span>
                        <StatusBadge
                          label={n.severity}
                          tone={
                            n.severity === 'CRITICAL' || n.severity === 'HIGH'
                              ? 'rose'
                              : 'amber'
                          }
                        />
                      </div>
                      <p className="mt-1 text-[11px]">{n.message}</p>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className="mt-1.5 text-[11px] text-sky-300 hover:underline"
                        >
                          Mark as read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 6. Captive Portal Consents & 7. Security Events Preview */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="wg-panel rounded-xl p-5">
              <h2 className="mb-2 text-sm font-semibold text-white">
                Captive Portal Consent Records (Admin)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Portal acceptance applies strictly to Wi-Fi network access, never remote device access.
              </p>
              {consents.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No portal consent records visible (or requires Admin role).
                </p>
              ) : (
                <div className="max-h-52 space-y-2 overflow-y-auto text-xs">
                  {consents.slice(0, 8).map((c) => (
                    <div
                      key={c.consentId}
                      className="flex justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                    >
                      <div>
                        <p className="font-mono text-sky-300">{c.consentId}</p>
                        <p className="text-[11px] text-slate-400">
                          Session {c.portalSessionId.slice(0, 8)} · Policy {c.policyVersion}
                        </p>
                      </div>
                      <StatusBadge label={c.acceptanceStatus} tone="green" />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="wg-panel rounded-xl p-5">
              <h2 className="mb-2 text-sm font-semibold text-white">
                Security Events Summary (Admin)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Manage full investigation statuses in the Security Logs view.
              </p>
              {securityEvents.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No security events recorded (or requires Admin role).
                </p>
              ) : (
                <div className="max-h-52 space-y-2 overflow-y-auto text-xs">
                  {securityEvents.slice(0, 8).map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                    >
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-white">{ev.category}</span>
                        <StatusBadge
                          label={`${ev.severity} · ${ev.investigationStatus}`}
                          tone={
                            ev.severity === 'CRITICAL' || ev.severity === 'HIGH'
                              ? 'rose'
                              : 'amber'
                          }
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-300">{ev.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 8. Reports Center (PDF & CSV) */}
          <section className="wg-panel-glow space-y-4 rounded-xl p-5">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="h-4 w-4 text-emerald-400" />
                  Reports Center (PDF &amp; CSV)
                </h2>
                <p className="text-xs text-slate-400">
                  Generate and download authorized reports from actual backend records
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reportType}
                  onChange={(e) =>
                    setReportType(
                      e.target.value as GeneratedReportMetadata['reportType']
                    )
                  }
                  aria-label="Report type"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                >
                  <option value="network_overview">Network Overview Report</option>
                  <option value="device_activity">Device Activity Report</option>
                  <option value="security_events">Security Events Report (Admin)</option>
                  <option value="captive_portal">Captive Portal Report (Admin)</option>
                </select>
                <select
                  value={reportFormat}
                  onChange={(e) =>
                    setReportFormat(e.target.value as 'pdf' | 'csv')
                  }
                  aria-label="Report format"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                >
                  <option value="pdf">PDF</option>
                  <option value="csv">CSV</option>
                </select>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerateReport()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {generating ? 'Generating...' : 'Generate Report'}
                </button>
              </div>
            </div>

            {reports.length === 0 ? (
              <p className="text-xs text-slate-400">No reports generated yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-white">{rep.title}</p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {rep.fileName} · {rep.format.toUpperCase()} · {rep.sizeBytes} bytes ·{' '}
                        {new Date(rep.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadReportBlob(
                          session.access_token,
                          rep.id,
                          rep.fileName
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-400/12 px-3 py-1.5 font-medium text-sky-300 hover:bg-sky-400/20"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
