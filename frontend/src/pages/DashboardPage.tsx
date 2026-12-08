import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Clock,
  HardDriveDownload,
  Network,
  QrCode,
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
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import {
  DEMO_DEVICES,
  DEMO_HOURLY_ACTIVITY,
  DEMO_NETWORKS,
  DEMO_SECURITY_LOGS,
  DEMO_SESSIONS,
} from '../data/demoData';

export function DashboardPage() {
  const onlineDevices = DEMO_DEVICES.filter((d) => d.status === 'online').length;
  const activeSessions = DEMO_SESSIONS.filter((s) => s.status === 'active').length;
  const totalUsageGb = (
    DEMO_DEVICES.reduce((acc, d) => acc + d.rxMb + d.txMb, 0) / 1024
  ).toFixed(2);
  const alertsCount = DEMO_SECURITY_LOGS.filter(
    (l) => l.severity === 'warning' || l.severity === 'critical'
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Network Overview"
        subtitle="Smart Wi-Fi Monitoring & Authorized Device Management"
        actions={
          <Link
            to="/android-pairing"
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/20"
          >
            <QrCode className="h-4 w-4" />
            Generate Pairing QR
          </Link>
        }
      />

      <DemoBanner />

      {/* 4 Statistics Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Connected Devices"
          value={`${onlineDevices} / ${DEMO_DEVICES.length}`}
          subtitle="Sample online devices vs total observed"
          icon={Smartphone}
          accent="green"
        />
        <StatCard
          title="Active Sessions"
          value={activeSessions}
          subtitle="Sample active DHCP / portal sessions"
          icon={Clock}
          accent="blue"
        />
        <StatCard
          title="Total Network Usage"
          value={`${totalUsageGb} GB`}
          subtitle="Sample aggregate Rx + Tx traffic"
          icon={HardDriveDownload}
          accent="blue"
        />
        <StatCard
          title="Security Alerts"
          value={alertsCount}
          subtitle="Warning & critical audit notices (sample)"
          icon={ShieldAlert}
          accent="amber"
        />
      </div>

      {/* Charts Row */}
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
            <StatusBadge label="Sample Data" tone="blue" />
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
                Sample throughput visualization — not live router telemetry
              </p>
            </div>
            <StatusBadge label="Sample Data" tone="blue" />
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

      {/* Recent Devices & Security Events */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="wg-panel rounded-xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Recent Connected Devices (Sample)
              </h2>
              <p className="text-xs text-slate-400">
                Preview list of authorized &amp; guest wireless clients
              </p>
            </div>
            <Link
              to="/devices"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-800/80">
            {DEMO_DEVICES.slice(0, 4).map((device) => (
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
        </section>

        {/* Network Status Panel + Quick Actions */}
        <div className="space-y-5">
          <section className="wg-panel rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Network Status Panel</h2>
              <Activity className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="space-y-2.5 text-xs">
              {DEMO_NETWORKS.map((net) => (
                <div
                  key={net.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2"
                >
                  <div>
                    <p className="font-medium text-slate-100">{net.name}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      {net.routerIp}
                    </p>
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
              ))}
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

      {/* Recent Security Events */}
      <section className="wg-panel rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Recent Security &amp; Consent Events (Sample)
            </h2>
            <p className="text-xs text-slate-400">
              Preview of immutable audit entries planned for Supabase `security_logs`
            </p>
          </div>
          <Link
            to="/security-logs"
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200"
          >
            Full Audit Log <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="space-y-2.5">
          {DEMO_SECURITY_LOGS.slice(0, 3).map((log) => (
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
      </section>
    </div>
  );
}
