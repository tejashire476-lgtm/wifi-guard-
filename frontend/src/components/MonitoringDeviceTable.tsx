import { ChevronLeft, ChevronRight, Eye, Search } from 'lucide-react';
import type { RouterDeviceRecord } from '../services/backendApiClient';
import { EmptyState, LoadingState } from './StateViews';
import { StatusBadge } from './StatusBadge';

interface MonitoringDeviceTableProps {
  devices: RouterDeviceRecord[];
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
  search: string;
  statusFilter: 'all' | 'online' | 'offline' | 'unknown';
  routerFilter: string;
  routersAvailable: Array<{ id: string; name: string }>;
  sortBy: 'last_seen' | 'first_detected';
  sortOrder: 'asc' | 'desc';
  selectedDeviceId: string | null;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: 'all' | 'online' | 'offline' | 'unknown') => void;
  onRouterFilterChange: (val: string) => void;
  onSortChange: (
    by: 'last_seen' | 'first_detected',
    order: 'asc' | 'desc'
  ) => void;
  onPageChange: (nextPage: number) => void;
  onSelectDevice: (device: RouterDeviceRecord) => void;
}

function fmtShort(ts: string | null): string {
  if (!ts) return 'Not Available';
  const ms = Date.parse(ts);
  return Number.isFinite(ms) ? new Date(ms).toLocaleString() : ts;
}

export function MonitoringDeviceTable({
  devices,
  total,
  page,
  totalPages,
  loading,
  search,
  statusFilter,
  routerFilter,
  routersAvailable,
  sortBy,
  sortOrder,
  selectedDeviceId,
  onSearchChange,
  onStatusFilterChange,
  onRouterFilterChange,
  onSortChange,
  onPageChange,
  onSelectDevice,
}: MonitoringDeviceTableProps) {
  return (
    <section className="wg-panel space-y-4 rounded-xl p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Live Connected-Device Monitoring Table
          </h2>
          <p className="text-xs text-slate-400">
            Actual devices discovered by authorized router telemetry (never simulated)
          </p>
        </div>
        <span className="font-mono text-xs text-slate-400">
          {total} total records
        </span>
      </div>

      {/* Search, Filters & Sort Controls */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="relative lg:col-span-4">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search IP, hostname, or MAC..."
            aria-label="Search monitored devices"
            className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 lg:col-span-4">
          {(['all', 'online', 'offline', 'unknown'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => onStatusFilterChange(status)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium uppercase transition ${
                statusFilter === status
                  ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:justify-end">
          <select
            value={routerFilter}
            onChange={(e) => onRouterFilterChange(e.target.value)}
            aria-label="Filter by router"
            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="">All Routers</option>
            {routersAvailable.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [by, order] = e.target.value.split(':') as [
                'last_seen' | 'first_detected',
                'asc' | 'desc',
              ];
              onSortChange(by, order);
            }}
            aria-label="Sort monitored devices"
            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="last_seen:desc">Sort: Last Seen (Newest)</option>
            <option value="last_seen:asc">Sort: Last Seen (Oldest)</option>
            <option value="first_detected:desc">Sort: First Detected (Newest)</option>
            <option value="first_detected:asc">Sort: First Detected (Oldest)</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Querying monitored devices from backend..." />
      ) : devices.length === 0 ? (
        <EmptyState
          title="No monitored devices available"
          description="No router devices match the current filters, or router synchronization has not run yet. Run Sync Now once an authorized router is configured."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3.5 py-3">Device Name</th>
                <th className="px-3.5 py-3">Hostname</th>
                <th className="px-3.5 py-3">IP Address</th>
                <th className="px-3.5 py-3">MAC Address</th>
                <th className="px-3.5 py-3">Connection Status</th>
                <th className="px-3.5 py-3">Connection Source</th>
                <th className="px-3.5 py-3">First Detected</th>
                <th className="px-3.5 py-3">Last Seen</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {devices.map((dev) => {
                const isSelected = dev.id === selectedDeviceId;
                return (
                  <tr
                    key={dev.id}
                    className={`transition hover:bg-slate-900/60 ${
                      isSelected ? 'bg-emerald-500/8' : ''
                    }`}
                  >
                    <td className="px-3.5 py-3 font-medium text-white">
                      {dev.device_name ?? dev.hostname ?? 'Not Available'}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-300">
                      {dev.hostname ?? (
                        <span className="text-slate-500">Not Available</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-sky-300">
                      {dev.ip_address}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-300">
                      {dev.mac_address ?? (
                        <span className="text-slate-500">Not Available</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <StatusBadge
                        label={dev.connection_status.toUpperCase()}
                        tone={
                          dev.connection_status === 'online'
                            ? 'green'
                            : dev.connection_status === 'offline'
                              ? 'slate'
                              : 'amber'
                        }
                        dot={dev.connection_status === 'online'}
                      />
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-300">
                      {dev.source}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[11px] text-slate-400">
                      {fmtShort(dev.first_detected)}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-[11px] text-slate-300">
                      {fmtShort(dev.last_seen)}
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectDevice(dev)}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-400/35 bg-sky-400/12 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-400/20"
                      >
                        <Eye className="h-3 w-3" /> Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
        <span>
          Page <strong className="text-white">{page}</strong> of{' '}
          <strong className="text-white">{totalPages}</strong>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-sky-400/40 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-slate-200 hover:border-sky-400/40 disabled:opacity-40"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
