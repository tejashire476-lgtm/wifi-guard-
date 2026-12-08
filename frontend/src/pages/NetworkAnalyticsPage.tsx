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

export function NetworkAnalyticsPage() {
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [exportNote, setExportNote] = useState<string | null>(null);

  function handleExportSample() {
    const content =
      exportFormat === 'json'
        ? JSON.stringify(
            {
              notice: 'DEVELOPMENT DEMO — Sample analytics only (not measured router data)',
              dailyUsage: DEMO_DAILY_USAGE,
            },
            null,
            2
          )
        : [
            '# DEVELOPMENT DEMO — Sample analytics only (not measured router data)',
            'date,download_mb,upload_mb,connected_devices',
            ...DEMO_DAILY_USAGE.map(
              (d) => `${d.label},${d.downloadMb},${d.uploadMb},${d.connectedDevices}`
            ),
          ].join('\n');

    const blob = new Blob([content], {
      type: exportFormat === 'json' ? 'application/json' : 'text/csv',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wifi-guard-sample-analytics.${exportFormat}`;
    a.click();
    URL.revokeObjectURL(url);
    setExportNote(`Exported sample ${exportFormat.toUpperCase()} preview report.`);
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
              <option value="csv">CSV (Sample)</option>
              <option value="json">JSON (Sample)</option>
            </select>
            <button
              type="button"
              onClick={handleExportSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20"
            >
              <Download className="h-3.5 w-3.5" />
              Export Sample Report
            </button>
          </div>
        }
      />

      <DemoBanner
        label="SAMPLE ANALYTICS ONLY"
        description="All charts and counters below display static sample data for Phase 2 layout preview. Actual measured router traffic from OpenWrt/nlbwmon is not connected."
      />

      {exportNote && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-2.5 text-xs text-emerald-200">
          <Info className="h-4 w-4 text-emerald-400" />
          <span>{exportNote}</span>
        </div>
      )}

      {/* Session & Usage Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="7-Day Sample Download"
          value="26.65 GB"
          subtitle="Sample design metric (not measured)"
          icon={BarChart3}
          accent="blue"
        />
        <StatCard
          title="7-Day Sample Upload"
          value="5.92 GB"
          subtitle="Sample design metric (not measured)"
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
          subtitle="Includes active, ended & expired"
          icon={Clock}
          accent="amber"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="wg-panel rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Daily Usage Visualization (MB)
              </h2>
              <p className="text-xs text-slate-400">
                Sample 7-day download vs upload distribution
              </p>
            </div>
            <StatusBadge label="Sample Data" tone="amber" />
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={DEMO_DAILY_USAGE}>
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
                <Bar dataKey="downloadMb" name="Download MB (Sample)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="uploadMb" name="Upload MB (Sample)" fill="#10f48a" radius={[4, 4, 0, 0]} />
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
                Sample concurrent device trend over 7 days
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

      {/* Historical Analytics & Measured vs Sample Distinction */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="wg-panel rounded-xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Hourly Traffic Profile (Sample)
              </h2>
              <p className="text-xs text-slate-400">
                Historical baseline preview for Phase 8 real-time chart integration
              </p>
            </div>
            <StatusBadge label="Preview Only" tone="blue" />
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
              <p className="font-semibold text-amber-300">Current: Sample Preview</p>
              <p className="mt-1 leading-relaxed text-slate-300">
                Static mock series from `src/data/demoData.ts` used exclusively to validate responsive charts and CSV/JSON export UI.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <p className="font-semibold text-sky-300">
                Future (Phase 5 &amp; 8): Measured Data
              </p>
              <p className="mt-1 leading-relaxed text-slate-400">
                Real interface &amp; per-device Rx/Tx byte counters queried from authorized OpenWrt routers and persisted in Supabase `network_usage`.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
