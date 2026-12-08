import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  QrCode,
  Radio,
  RefreshCw,
  Router,
  Server,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { DeviceDetailPanel } from '../components/DeviceDetailPanel';
import { MonitoringDeviceTable } from '../components/MonitoringDeviceTable';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import {
  fetchMonitoringDeviceDetail,
  fetchMonitoringDeviceHistory,
  fetchMonitoringDevices,
  fetchMonitoringOverview,
  fetchMonitoringStatus,
  triggerRouterSync,
  type MonitoringConnectionEvent,
  type MonitoringObservationRecord,
  type MonitoringOverviewResponse,
  type RouterDeviceRecord,
} from '../services/backendApiClient';

export function DashboardPage() {
  const { session, backendOnline, wsStatus, wsEvents, handleApiError } =
    useSupabaseAuth();

  const [overview, setOverview] = useState<MonitoringOverviewResponse | null>(null);
  const [devices, setDevices] = useState<RouterDeviceRecord[]>([]);
  const [totalDevices, setTotalDevices] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'online' | 'offline' | 'unknown'
  >('all');
  const [routerFilter, setRouterFilter] = useState('');
  const [sortBy, setSortBy] = useState<'last_seen' | 'first_detected'>(
    'last_seen'
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [loadingDevices, setLoadingDevices] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [monitoringHealth, setMonitoringHealth] = useState<{
    monitoringService: string;
    routerAvailable: boolean;
    lastFailedSync: string | null;
    pollingIntervalSeconds: number;
  } | null>(null);

  const [selectedDevice, setSelectedDevice] = useState<RouterDeviceRecord | null>(
    null
  );
  const [detailEvents, setDetailEvents] = useState<MonitoringConnectionEvent[]>([]);
  const [detailObservations, setDetailObservations] = useState<
    MonitoringObservationRecord[]
  >([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadMonitoringDashboard = useCallback(async () => {
    const token = session?.access_token;
    if (!token || !backendOnline) {
      setOverview(null);
      setDevices([]);
      setTotalDevices(0);
      setMonitoringHealth(null);
      return;
    }

    setLoadingDevices(true);
    setErrorMsg(null);
    try {
      const [ov, st] = await Promise.all([
        fetchMonitoringOverview(token),
        fetchMonitoringStatus(token),
      ]);
      setOverview(ov);
      setMonitoringHealth(st);

      try {
        const devRes = await fetchMonitoringDevices(token, {
          page,
          limit: 10,
          search,
          status: statusFilter,
          routerId: routerFilter || undefined,
          sortBy,
          sortOrder,
        });
        setDevices(devRes.items);
        setTotalDevices(devRes.total);
        setTotalPages(devRes.totalPages);
      } catch (err) {
        setDevices([]);
        setTotalDevices(0);
        setErrorMsg(handleApiError(err));
      }
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setLoadingDevices(false);
    }
  }, [
    session?.access_token,
    backendOnline,
    page,
    search,
    statusFilter,
    routerFilter,
    sortBy,
    sortOrder,
    handleApiError,
  ]);

  useEffect(() => {
    void loadMonitoringDashboard();
  }, [loadMonitoringDashboard]);

  // Real-time Socket.IO subscription auto-refresh
  useEffect(() => {
    const latest = wsEvents[0];
    if (!latest) return;
    if (
      latest.type === 'device:discovered' ||
      latest.type === 'device:online' ||
      latest.type === 'device:offline' ||
      latest.type === 'device:updated' ||
      latest.type === 'device:removed' ||
      latest.type === 'monitoring:status'
    ) {
      void loadMonitoringDashboard();
    }
  }, [wsEvents, loadMonitoringDashboard]);

  async function handleSelectDevice(device: RouterDeviceRecord) {
    setSelectedDevice(device);
    const token = session?.access_token;
    if (!token || !backendOnline) return;

    setDetailLoading(true);
    try {
      const [detailRes, historyRes] = await Promise.all([
        fetchMonitoringDeviceDetail(token, device.id),
        fetchMonitoringDeviceHistory(token, device.id),
      ]);
      setSelectedDevice(detailRes.device);
      setDetailEvents(historyRes.connectionEvents);
      setDetailObservations(historyRes.observations);
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleManualSync() {
    const token = session?.access_token;
    if (!token) return;
    setSyncing(true);
    setErrorMsg(null);
    try {
      await triggerRouterSync(token);
      await loadMonitoringDashboard();
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setSyncing(false);
    }
  }

  const summary = overview?.summary ?? {
    totalDiscoveredDevices: 0,
    onlineDevices: 0,
    offlineDevices: 0,
    unknownDevices: 0,
    activeNetworkSessions: 0,
  };

  return (
    <div className="space-y-6">
      {/* TOP BAR: Branding, Router Status, Live Monitoring Indicator, Last Sync */}
      <PageHeader
        title="Live Device Monitoring Dashboard"
        subtitle="Real-Time Network Intelligence System — Authorized Router Telemetry"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={`Router: ${overview?.router.connectionStatus ?? 'offline/unverified'}`}
              tone={
                overview?.router.connectionStatus === 'connected'
                  ? 'green'
                  : 'amber'
              }
              dot={overview?.router.connectionStatus === 'connected'}
            />
            <StatusBadge
              label={`Live WS: ${wsStatus}`}
              tone={wsStatus === 'connected' ? 'green' : 'slate'}
              dot={wsStatus === 'connected'}
            />
            <button
              type="button"
              disabled={!session?.access_token || !backendOnline || loadingDevices}
              onClick={() => void loadMonitoringDashboard()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/40 disabled:opacity-45"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingDevices ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              type="button"
              disabled={!session?.access_token || !backendOnline || syncing}
              onClick={() => void handleManualSync()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20 disabled:opacity-45"
            >
              <Router className="h-3.5 w-3.5" />
              {syncing ? 'Syncing...' : 'Sync Router'}
            </button>
            <Link
              to="/android-pairing"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-400/12 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-400/20"
            >
              <QrCode className="h-3.5 w-3.5" />
              Pair Device
            </Link>
          </div>
        }
      />

      <DemoBanner isLiveData={Boolean(overview && !overview.stale)} />

      {/* Stale Data & Error Banners */}
      {overview?.stale && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <span className="font-semibold text-amber-300">
              Stale Data Indicator:
            </span>{' '}
            {overview.staleReason ??
              'Showing last known device information; live router sync has not completed recently.'}
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* OVERVIEW: 5 Summary Cards strictly from backend records */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Total Discovered Devices"
          value={summary.totalDiscoveredDevices}
          subtitle="Observed across authorized router"
          badge={overview ? 'BACKEND' : 'OFFLINE'}
          icon={Smartphone}
          accent="blue"
        />
        <StatCard
          title="Currently Online"
          value={summary.onlineDevices}
          subtitle="Confirmed active association/ARP"
          badge={overview ? 'LIVE' : 'OFFLINE'}
          icon={CheckCircle2}
          accent="green"
        />
        <StatCard
          title="Currently Offline"
          value={summary.offlineDevices}
          subtitle="Expired / disconnected state"
          badge={overview ? 'BACKEND' : 'OFFLINE'}
          icon={WifiOff}
          accent="rose"
        />
        <StatCard
          title="Unknown Status"
          value={summary.unknownDevices}
          subtitle="DHCP lease unconfirmed live"
          badge={overview ? 'BACKEND' : 'OFFLINE'}
          icon={HelpCircle}
          accent="amber"
        />
        <StatCard
          title="Active Network Sessions"
          value={summary.activeNetworkSessions}
          subtitle="Excludes expired DHCP leases"
          badge={overview ? 'BACKEND' : 'OFFLINE'}
          icon={Clock}
          accent="blue"
        />
      </div>

      {/* MAIN SECTION: Live Device Table & Selected Device Detail Panel */}
      <MonitoringDeviceTable
        devices={devices}
        total={totalDevices}
        page={page}
        totalPages={totalPages}
        loading={loadingDevices}
        search={search}
        statusFilter={statusFilter}
        routerFilter={routerFilter}
        routersAvailable={
          overview?.router
            ? [{ id: overview.router.id, name: overview.router.routerName }]
            : []
        }
        sortBy={sortBy}
        sortOrder={sortOrder}
        selectedDeviceId={selectedDevice?.id ?? null}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onStatusFilterChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        onRouterFilterChange={(val) => {
          setRouterFilter(val);
          setPage(1);
        }}
        onSortChange={(by, order) => {
          setSortBy(by);
          setSortOrder(order);
        }}
        onPageChange={(next) => setPage(next)}
        onSelectDevice={(dev) => void handleSelectDevice(dev)}
      />

      {selectedDevice && (
        <DeviceDetailPanel
          device={selectedDevice}
          connectionEvents={detailEvents}
          observations={detailObservations}
          syncLogs={overview?.recentSyncLogs ?? []}
          loading={detailLoading}
          onClose={() => setSelectedDevice(null)}
        />
      )}

      {/* BOTTOM SECTION: Recent Device Activity, Sync Status, Monitoring Service Health */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="wg-panel rounded-xl p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-emerald-400" />
              Recent Device Activity &amp; Socket.IO Events
            </h2>
            <StatusBadge
              label={`${(overview?.recentEvents.length ?? 0) + wsEvents.length} events`}
              tone="blue"
            />
          </div>

          {(!overview?.recentEvents.length && !wsEvents.length) ? (
            <p className="text-xs text-slate-400">
              No verified router device connection events recorded yet.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {(overview?.recentEvents ?? []).slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="font-mono font-semibold text-emerald-300">
                      {ev.eventType.toUpperCase()}
                    </span>{' '}
                    <span className="font-mono text-sky-300">{ev.ipAddress}</span>
                    <p className="text-[11px] text-slate-400">{ev.reason}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">
                    {new Date(ev.occurredAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="wg-panel space-y-3 rounded-xl p-5 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Server className="h-4 w-4 text-sky-400" />
            Monitoring Service &amp; Sync Health
          </h2>

          <div className="space-y-2">
            <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <span className="text-slate-400">Monitoring Service</span>
              <span className="font-mono text-emerald-300">
                {monitoringHealth?.monitoringService ??
                  (backendOnline ? 'online' : 'offline')}
              </span>
            </div>
            <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <span className="text-slate-400">WebSocket Stream</span>
              <span className="inline-flex items-center gap-1 font-mono text-sky-300">
                <Radio className="h-3 w-3" /> {wsStatus}
              </span>
            </div>
            <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <span className="text-slate-400">Last Successful Sync</span>
              <span className="font-mono text-slate-200">
                {overview?.router.lastSuccessfulSync
                  ? new Date(overview.router.lastSuccessfulSync).toLocaleTimeString()
                  : 'Not Available'}
              </span>
            </div>
            <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
              <span className="text-slate-400">Last Failed Sync</span>
              <span className="font-mono text-rose-300">
                {monitoringHealth?.lastFailedSync
                  ? new Date(monitoringHealth.lastFailedSync).toLocaleTimeString()
                  : 'None'}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
