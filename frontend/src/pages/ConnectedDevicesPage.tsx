import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, ExternalLink, History, RefreshCw, Search } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, LoadingState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { DEMO_DEVICES } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import { fetchDevices } from '../services/supabaseDataService';
import type { DemoDevice, DeviceStatus } from '../types';

type SortKey = 'name' | 'localIp' | 'deviceType' | 'status';

export function ConnectedDevicesPage() {
  const [searchParams] = useSearchParams();
  const { data: devices, isLive, loading, reload } = useCloudResource(
    fetchDevices,
    DEMO_DEVICES
  );

  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | DeviceStatus>('all');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [simulatingRefresh, setSimulatingRefresh] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setQuery(q);
  }, [searchParams]);

  function handleRefresh() {
    if (isLive) {
      void reload();
      return;
    }
    setSimulatingRefresh(true);
    setTimeout(() => setSimulatingRefresh(false), 450);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  const filteredDevices = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = devices.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.localIp.toLowerCase().includes(q) ||
        (d.macAddress ?? '').toLowerCase().includes(q) ||
        (d.hostname ?? '').toLowerCase().includes(q) ||
        d.deviceType.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a: DemoDevice, b: DemoDevice) => {
      const valA = a[sortKey].toLowerCase();
      const valB = b[sortKey].toLowerCase();
      return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
    });
  }, [devices, query, statusFilter, sortKey, sortAsc]);

  const busy = loading || simulatingRefresh;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Connected Devices"
        subtitle="Inspect observed Wi-Fi clients, local IPs, MAC addresses, and authorization state."
        actions={
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-sky-400/40 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            {isLive ? 'Refresh Cloud Data' : 'Simulate Refresh'}
          </button>
        }
      />

      <DemoBanner isLiveData={isLive} />

      <div className="wg-panel flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by device name, IP, MAC, or hostname..."
            aria-label="Search connected devices"
            className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400/50 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'online', 'offline'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition ${
                statusFilter === status
                  ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {busy ? (
        <LoadingState
          message={
            isLive
              ? 'Loading devices from Supabase...'
              : 'Refreshing sample device list...'
          }
        />
      ) : filteredDevices.length === 0 ? (
        <EmptyState
          title={
            isLive && devices.length === 0
              ? 'No devices synced in Supabase yet'
              : 'No devices match your filter'
          }
          description={
            isLive && devices.length === 0
              ? 'Devices will appear here automatically once authorized OpenWrt router telemetry populates the `devices` table.'
              : 'Try clearing the search term or switching the online/offline status filter.'
          }
          action={
            devices.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                }}
                className="rounded-lg border border-sky-400/35 bg-sky-400/10 px-3.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-400/20"
              >
                Reset Filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="wg-panel overflow-hidden rounded-xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-[11px] text-slate-400">
            <span>
              Showing <strong className="text-white">{filteredDevices.length}</strong>{' '}
              {isLive ? 'cloud devices' : 'sample devices'}
            </span>
            <span className="font-mono text-emerald-300/90">
              {isLive ? 'LIVE SUPABASE TABLE' : 'DEVELOPMENT DEMO TABLE'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      Device Name <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('localIp')}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      Local IP Address <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">MAC Address</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('deviceType')}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      Device Type <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      Connection Status <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Connection Time</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredDevices.map((device) => (
                  <tr key={device.id} className="transition hover:bg-slate-900/55">
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/devices/${device.id}`}
                        className="font-medium text-white hover:text-emerald-300"
                      >
                        {device.name}
                      </Link>
                      <p className="text-[11px] text-slate-400">{device.networkName}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-sky-300">
                      {device.localIp}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {device.macAddress ?? (
                        <span className="text-slate-500">Unavailable (Randomized)</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-300">{device.deviceType}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={device.status === 'online' ? 'Online' : 'Offline'}
                        tone={device.status === 'online' ? 'green' : 'slate'}
                        dot
                      />
                    </td>
                    <td className="px-4 py-3.5 text-slate-300">
                      {device.connectionTime}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          to={`/devices/${device.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-400/20"
                        >
                          Details <ExternalLink className="h-3 w-3" />
                        </Link>
                        <Link
                          to={`/sessions?device=${encodeURIComponent(device.name)}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-slate-500 hover:text-white"
                        >
                          <History className="h-3 w-3" /> History
                        </Link>
                      </div>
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
