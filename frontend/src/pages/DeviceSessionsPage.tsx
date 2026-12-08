import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Calendar, Search } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, LoadingState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { DEMO_SESSIONS } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import { fetchDeviceSessions } from '../services/supabaseDataService';
import type { DemoSession } from '../types';

export function DeviceSessionsPage() {
  const [searchParams] = useSearchParams();
  const { data: sessions, isLive, loading } = useCloudResource(
    fetchDeviceSessions,
    DEMO_SESSIONS
  );

  const [query, setQuery] = useState(searchParams.get('device') ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | DemoSession['status']>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const filteredSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const sessionDay = s.startTime.slice(0, 10);
      if (startDate && sessionDay < startDate) return false;
      if (endDate && sessionDay > endDate) return false;
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.deviceName.toLowerCase().includes(q) ||
        s.ipAddress.toLowerCase().includes(q) ||
        s.consentRecordId.toLowerCase().includes(q)
      );
    });
  }, [sessions, query, statusFilter, startDate, endDate]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Device Sessions"
        subtitle="Track DHCP/network connection intervals alongside linked consent records."
      />

      <DemoBanner isLiveData={isLive} />

      <div className="wg-panel grid grid-cols-1 gap-3 rounded-xl p-4 lg:grid-cols-12">
        <div className="relative lg:col-span-4">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search session ID, device, IP..."
            aria-label="Search sessions"
            className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-2 pr-3 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
          {(['all', 'active', 'ended', 'expired'] as const).map((status) => (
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

        <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:justify-end">
          <Calendar className="h-4 w-4 text-slate-400" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-400/50 focus:outline-none"
          />
          <span className="text-xs text-slate-500">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-400/50 focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading sessions from Supabase..." />
      ) : filteredSessions.length === 0 ? (
        <EmptyState
          title={
            isLive && sessions.length === 0
              ? 'No device sessions recorded in Supabase yet'
              : 'No sessions match your criteria'
          }
          description={
            isLive && sessions.length === 0
              ? 'Sessions will appear once router DHCP/ARP telemetry writes to `device_sessions`.'
              : 'Adjust the search text, session status filter, or date range.'
          }
          action={
            sessions.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                  setStartDate('');
                  setEndDate('');
                }}
                className="rounded-lg border border-sky-400/35 bg-sky-400/10 px-3.5 py-1.5 text-xs font-medium text-sky-300"
              >
                Reset Filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="wg-panel overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Session ID</th>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">IP Address</th>
                  <th className="px-4 py-3">Start Time</th>
                  <th className="px-4 py-3">End Time</th>
                  <th className="px-4 py-3">Session Status</th>
                  <th className="px-4 py-3">Consent Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredSessions.map((session) => (
                  <tr key={session.id} className="hover:bg-slate-900/50">
                    <td className="px-4 py-3.5 font-mono text-sky-300">
                      {session.id}
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        to={`/devices/${session.deviceId}`}
                        className="font-medium text-white hover:text-emerald-300"
                      >
                        {session.deviceName}
                      </Link>
                      <p className="text-[11px] text-slate-400">
                        {session.networkName}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-200">
                      {session.ipAddress}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {session.startTime}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-400">
                      {session.endTime ?? 'Ongoing'}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={session.status}
                        tone={
                          session.status === 'active'
                            ? 'green'
                            : session.status === 'ended'
                              ? 'blue'
                              : 'amber'
                        }
                        dot={session.status === 'active'}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        label={session.consentRecordId}
                        tone={session.consentGranted ? 'green' : 'amber'}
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
