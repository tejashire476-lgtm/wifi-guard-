import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Clock,
  HardDriveDownload,
  Network,
  QrCode,
  Radio,
  ShieldAlert,
  Smartphone,
  Wifi,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { RouterIntegrationPanel } from '../components/RouterIntegrationPanel';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import {
  DEMO_DEVICES,
  DEMO_HOURLY_ACTIVITY,
  DEMO_NETWORKS,
  DEMO_SECURITY_LOGS,
  DEMO_SESSIONS,
} from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import { fetchBackendNetworkStatus } from '../services/backendApiClient';
import {
  fetchDevices,
  fetchDeviceSessions,
  fetchSecurityLogs,
  fetchWifiNetworks,
} from '../services/supabaseDataService';

export function DashboardPage() {
  const { session, backendOnline, wsStatus, wsEvents, handleApiError } =
    useSupabaseAuth();
  const { data: devices, isLive: liveDevices } = useCloudResource(
    fetchDevices,
    DEMO_DEVICES
  );
  const { data: networks, isLive: liveNetworks } = useCloudResource(
    fetchWifiNetworks,
    DEMO_NETWORKS
  );
  const { data: sessions } = useCloudResource(fetchDeviceSessions, DEMO_SESSIONS);
  const { data: logs } = useCloudResource(fetchSecurityLogs, DEMO_SECURITY_LOGS);

  const [backendStatus, setBackendStatus] = useState<{
    database: string;
    routerIntegration: string;
    phase5Pending: boolean;
  } | null>(null);

  useEffect(() => {
    if (!session?.access_token || !backendOnline) {
      setBackendStatus(null);
      return;
    }
    let active = true;
    void fetchBackendNetworkStatus(session.access_token)
      .then((res) => {
        if (active) setBackendStatus(res);
      })
      .catch((err) => {
        if (active) handleApiError(err);
      });
    return () => {
      active = false;
    };
  }, [session?.access_token, backendOnline, handleApiError]);

  const isLive = liveDevices || liveNetworks;
  const onlineDevices = devices.filter((d) => d.status === 'online').length;
  const activeSessions = sessions.filter((s) => s.status === 'active').length;
  const totalUsageGb = (
    devices.reduce((acc, d) => acc + d.rxMb + d.txMb, 0) / 1024
  ).toFixed(2);
  const alertsCount = logs.filter(
    (l) => l.severity === 'warning' || l.severity === 'critical'
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Network Overview"
        subtitle="Smart Wi-Fi Monitoring & Authorized Device Management"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={`WebSocket: ${wsStatus}`}
              tone={wsStatus === 'connected' ? 'green' : 'slate'}
              dot={wsStatus === 'connected'}
            />
            <Link
              to="/android-pairing"
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/20"
            >
              <QrCode className="h-4 w-4" />
              Generate Pairing QR
            </Link>
          </div>
        }
      />

      <DemoBanner isLiveData={isLive} />

      <RouterIntegrationPanel />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Connected Devices"
          value={`${onlineDevices} / ${devices.length}`}
          subtitle={isLive ? 'From Supabase `devices`' : 'Sample online vs observed'}
          badge={isLive ? 'CLOUD' : 'SAMPLE'}
          icon={Smartphone}
          accent="green"
        />
        <StatCard
          title="Active Sessions"
          value={activeSessions}
          subtitle={isLive ? 'From Supabase `device_sessions`' : 'Sample active sessions'}
          badge={isLive ? 'CLOUD' : 'SAMPLE'}
          icon={Clock}
          accent="blue"
        />
        <StatCard
          title="Total Network Usage"
          value={`${totalUsageGb} GB`}
          subtitle="Aggregate Rx + Tx traffic"
          badge={isLive ? 'CLOUD' : 'SAMPLE'}
          icon={HardDriveDownload}
          accent="blue"
        />
        <StatCard
          title="Security Alerts"
          value={alertsCount}
          subtitle={isLive ? 'From Supabase `security_logs`' : 'Warning & critical notices'}
          badge={isLive ? 'CLOUD' : 'SAMPLE'}
          icon={ShieldAlert}
          accent="amber"
        />
      </div>

      {/* Authenticated WebSocket Live Event Feed (Only verified backend events) */}
      <section className="wg-panel rounded-xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Radio className="h-4 w-4 text-emerald-400" />
              Authenticated Socket.IO Live Feed
            </h2>
            <p className="text-xs text-slate-400">
              Displays only verified events emitted by the Express backend (no simulated events)
            </p>
          </div>
          <StatusBadge
            label={wsStatus}
            tone={
              wsStatus === 'connected'
                ? 'green'
                : wsStatus === 'error'
                  ? 'rose'
                  : 'slate'
            }
            dot={wsStatus === 'connected'}
          />
        </div>
        {wsEvents.length === 0 ? (
          <p className="text-xs text-slate-400">
            {wsStatus === 'connected'
              ? 'Connected to authenticated Socket.IO room. Waiting for verified backend events.'
              : 'Sign in with the Express backend running to subscribe to authenticated Socket.IO updates.'}
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {wsEvents.slice(0, 4).map((evt, idx) => (
              <div
                key={`${evt.type}-${evt.receivedAt}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2"
              >
                <span className="font-mono font-semibold text-emerald-300">
                  {evt.type}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {evt.receivedAt}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="wg-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Device Connection Activity
              </h2>
              <p className="text-xs text-slate-400">
                Sample active devices observed across today&apos;s intervals
              </p>
            </div>
            <StatusBadge label="Sample Chart" tone="blue" />
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={DEMO_HOURLY_ACTIVITY}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1326',
                    borderColor: 'rgba(56, 189, 248, 0.3)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="connectedDevices"
                  name="Connected Devices (Sample)"
                  fill="#10f48a"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="wg-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Network Usage (Rx / Tx MB)
              </h2>
              <p className="text-xs text-slate-400">
                Sample throughput visualization until Phase 5 router telemetry connects
              </p>
            </div>
            <StatusBadge label="Sample Chart" tone="blue" />
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DEMO_HOURLY_ACTIVITY}>
                <defs>
                  <linearGradient id="rxGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="txGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10f48a" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10f48a" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1326',
                    borderColor: 'rgba(56, 189, 248, 0.3)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="downloadMb"
                  name="Download MB (Sample)"
                  stroke="#38bdf8"
                  fill="url(#rxGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="uploadMb"
                  name="Upload MB (Sample)"
                  stroke="#10f48a"
                  fill="url(#txGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="wg-panel rounded-xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Recent Connected Devices
              </h2>
              <p className="text-xs text-slate-400">
                {isLive ? 'Loaded from Supabase `devices`' : 'Preview list of wireless clients'}
              </p>
            </div>
            <Link
              to="/devices"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {devices.length === 0 ? (
            <p className="text-xs text-slate-400">No devices synced in Supabase yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {devices.slice(0, 4).map((device) => (
                <div
                  key={device.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <Link
                      to={`/devices/${device.id}`}
                      className="text-sm font-medium text-white hover:text-emerald-300"
                    >
                      {device.name}
                    </Link>
                    <p className="font-mono text-xs text-slate-400">
                      {device.localIp} · {device.macAddress ?? 'MAC Randomized / Unavailable'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={device.status === 'online' ? 'Online' : 'Offline'}
                      tone={device.status === 'online' ? 'green' : 'slate'}
                      dot
                    />
                    <StatusBadge
                      label={`Consent: ${device.consentStatus}`}
                      tone={
                        device.consentStatus === 'granted'
                          ? 'blue'
                          : device.consentStatus === 'pending'
                            ? 'amber'
                            : 'rose'
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-5">
          <section className="wg-panel rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Network Status Panel</h2>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            {backendStatus && (
              <div className="mb-3 rounded-lg border border-sky-400/25 bg-sky-500/8 p-2.5 text-[11px] text-slate-200">
                <p>
                  Backend DB: <strong className="text-sky-300">{backendStatus.database}</strong>
                </p>
                <p className="mt-0.5">
                  Router Integration:{' '}
                  <strong className="text-amber-300">{backendStatus.routerIntegration}</strong>
                </p>
              </div>
            )}
            <div className="space-y-2.5 text-xs">
              {networks.length === 0 ? (
                <p className="text-slate-400">No networks registered in Supabase yet.</p>
              ) : (
                networks.slice(0, 3).map((net) => (
                  <div
                    key={net.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2"
                  >
                    <div>
                      <p className="font-medium text-slate-100">{net.name}</p>
                      <p className="font-mono text-[11px] text-slate-400">{net.routerIp}</p>
                    </div>
                    <StatusBadge
                      label={net.integrationStatus}
                      tone={
                        net.integrationStatus === 'Preview Ready'
                          ? 'green'
                          : net.integrationStatus === 'Awaiting Phase 5'
                            ? 'blue'
                            : 'slate'
                      }
                    />
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="wg-panel rounded-xl p-5">
            <h2 className="mb-3 text-sm font-semibold text-white">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Link
                to="/devices"
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-slate-200 transition hover:border-emerald-400/35 hover:text-emerald-300"
              >
                <Smartphone className="h-4 w-4 text-emerald-400" />
                Inspect Devices
              </Link>
              <Link
                to="/networks"
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-slate-200 transition hover:border-sky-400/35 hover:text-sky-300"
              >
                <Network className="h-4 w-4 text-sky-400" />
                Manage Networks
              </Link>
              <Link
                to="/captive-portal"
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-slate-200 transition hover:border-sky-400/35 hover:text-sky-300"
              >
                <Wifi className="h-4 w-4 text-sky-400" />
                Captive Portal
              </Link>
              <Link
                to="/security-logs"
                className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-slate-200 transition hover:border-amber-400/35 hover:text-amber-300"
              >
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Audit Logs
              </Link>
            </div>
          </section>
        </div>
      </div>

      <section className="wg-panel rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Recent Security &amp; Consent Events
            </h2>
            <p className="text-xs text-slate-400">
              Immutable audit entries in Supabase `security_logs`
            </p>
          </div>
          <Link
            to="/security-logs"
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200"
          >
            Full Audit Log <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-400">No security logs recorded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {logs.slice(0, 3).map((log) => (
              <div
                key={log.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/50 px-4 py-3 sm:flex-row sm:items-center"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-sky-300">
                      {log.eventType}
                    </span>
                    <span className="text-xs text-slate-400">· {log.device}</span>
                  </div>
                  <p className="text-xs text-slate-300">{log.description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-[11px] text-slate-400">
                    {log.timestamp}
                  </span>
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
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
