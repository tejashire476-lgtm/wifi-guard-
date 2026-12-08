import { useState } from 'react';
import { BarChart3, Clock, Download, Info, Smartphone, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { DEMO_DAILY_USAGE, DEMO_HOURLY_ACTIVITY, DEMO_SESSIONS } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import { fetchNetworkUsage } from '../services/supabaseDataService';

export function NetworkAnalyticsPage() {
  const { data: liveUsage, isLive } = useCloudResource(
    fetchNetworkUsage,
    []
  );
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [exportNote, setExportNote] = useState<string | null>(null);

  const hasMeasuredUsage = isLive && liveUsage.length > 0;
  const chartData = hasMeasuredUsage ? liveUsage : DEMO_DAILY_USAGE;

  function handleExportReport() {
    const content =
      exportFormat === 'json'
        ? JSON.stringify(
            {
              source: hasMeasuredUsage
                ? 'Measured Supabase network_usage'
                : 'DEVELOPMENT DEMO — Sample analytics only',
              usage: chartData,
            },
            null,
            2
          )
        : [
            hasMeasuredUsage
              ? '# Measured Supabase network_usage'
              : '# DEVELOPMENT DEMO — Sample analytics only',
            'label,download_mb,upload_mb,connected_devices',
            ...chartData.map(
              (d) => `${d.label},${d.downloadMb},${d.uploadMb},${d.connectedDevices}`
            ),
          ].join('\n');

    const blob = new Blob([content], {
      type: exportFormat === 'json' ? 'application/json' : 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wifi-guard-analytics.${exportFormat}`;
    a.click();
    URL.revokeObjectURL(url);
    setExportNote(`Exported ${exportFormat.toUpperCase()} analytics report.`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Analytics"
        subtitle="Bandwidth trends, connected device volume, and session statistics."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as 'csv' | 'json')}
              aria-label="Export format"
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-200 focus:outline-none"
            >
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </select>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20"
            >
              <Download className="h-3.5 w-3.5" />
              Export Report
            </button>
          </div>
        }
      />

      <DemoBanner isLiveData={hasMeasuredUsage} />

      {exportNote && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-200">
          <Info className="h-4 w-4 text-emerald-400" />
          <span>{exportNote}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Download Volume"
          value={
            hasMeasuredUsage
              ? `${(chartData.reduce((a, b) => a + b.downloadMb, 0) / 1024).toFixed(2)} GB`
              : '26.65 GB'
          }
          subtitle={hasMeasuredUsage ? 'Measured from Supabase' : 'Sample design metric'}
          badge={hasMeasuredUsage ? 'MEASURED' : 'SAMPLE'}
          icon={BarChart3}
          accent="blue"
        />
        <StatCard
          title="Upload Volume"
          value={
            hasMeasuredUsage
              ? `${(chartData.reduce((a, b) => a + b.uploadMb, 0) / 1024).toFixed(2)} GB`
              : '5.92 GB'
          }
          subtitle={hasMeasuredUsage ? 'Measured from Supabase' : 'Sample design metric'}
          badge={hasMeasuredUsage ? 'MEASURED' : 'SAMPLE'}
          icon={TrendingUp}
          accent="green"
        />
        <StatCard
          title="Peak Concurrent Devices"
          value="8"
          subtitle="Sample peak across 7 days"
          icon={Smartphone}
          accent="blue"
        />
        <StatCard
          title="Sample Sessions Logged"
          value={DEMO_SESSIONS.length}
          subtitle="Active, ended & expired"
          icon={Clock}
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="wg-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Daily Usage Visualization (MB)
              </h2>
              <p className="text-xs text-slate-400">
                Download vs upload distribution
              </p>
            </div>
            <StatusBadge
              label={hasMeasuredUsage ? 'Measured' : 'Sample Data'}
              tone={hasMeasuredUsage ? 'green' : 'amber'}
            />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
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
                <Bar dataKey="downloadMb" name="Download MB" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="uploadMb" name="Upload MB" fill="#10f48a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="wg-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Connected Device Trends
              </h2>
              <p className="text-xs text-slate-400">
                Concurrent device trend (sample)
              </p>
            </div>
            <StatusBadge label="Sample Data" tone="amber" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={DEMO_DAILY_USAGE}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1326',
                    borderColor: 'rgba(16, 244, 138, 0.3)',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="connectedDevices"
                  name="Connected Devices (Sample)"
                  stroke="#10f48a"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#10f48a' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="wg-panel rounded-xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Hourly Traffic Profile (Sample)
              </h2>
              <p className="text-xs text-slate-400">
                Historical baseline preview for real-time OpenWrt telemetry
              </p>
            </div>
            <StatusBadge label="Sample Preview" tone="blue" />
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DEMO_HOURLY_ACTIVITY}>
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
                  name="Rx MB (Sample)"
                  stroke="#38bdf8"
                  fill="rgba(56, 189, 248, 0.16)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="wg-panel rounded-xl p-5">
          <h2 className="text-sm font-semibold text-white">
            Sample vs. Measured Data
          </h2>
          <div className="mt-3 space-y-3 text-xs">
            <div className="rounded-lg border border-amber-400/25 bg-amber-400/8 p-3">
              <p className="font-semibold text-amber-300">Sample Preview</p>
              <p className="mt-1 leading-relaxed text-slate-300">
                Displayed whenever `network_usage` has no measured router rows yet.
              </p>
            </div>
            <div className="rounded-lg border border-emerald-400/25 bg-emerald-400/8 p-3">
              <p className="font-semibold text-emerald-300">Measured Data</p>
              <p className="mt-1 leading-relaxed text-slate-300">
                Populated directly from Supabase `network_usage` once authorized OpenWrt telemetry runs.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
