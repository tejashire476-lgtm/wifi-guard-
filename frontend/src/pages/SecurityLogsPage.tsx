import { useMemo, useState } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { DEMO_SECURITY_LOGS } from '../data/demoData';
import type { SecurityLogCategory } from '../types';

const CATEGORIES: Array<'All' | SecurityLogCategory> = [
  'All',
  'Authentication',
  'Device Connection',
  'Consent',
  'Remote Sessions',
  'Security Alerts',
];

export function SecurityLogsPage() {
  const [selectedCategory, setSelectedCategory] = useState<
    'All' | SecurityLogCategory
  >('All');
  const [query, setQuery] = useState('');

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DEMO_SECURITY_LOGS.filter((log) => {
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
  }, [selectedCategory, query]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Audit Logs"
        subtitle="Review authentication, device connection, consent, remote support, and alert records."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Append-Only Audit Model
          </span>
        }
      />

      <DemoBanner
        label="DEVELOPMENT DEMO"
        description="Sample audit trail entries for Phase 2 UI inspection. Production logs are written server-side into immutable Supabase `security_logs`."
      />

      {/* Category Filter Pills & Search */}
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

      {filteredLogs.length === 0 ? (
        <EmptyState
          title="No audit events match your filter"
          description="Select 'All' categories or clear your search term."
          action={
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
