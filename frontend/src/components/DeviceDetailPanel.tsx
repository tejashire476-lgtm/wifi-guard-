import { Activity, Clock, Cpu, History, Router, X } from 'lucide-react';
import type {
  MonitoringConnectionEvent,
  MonitoringObservationRecord,
  MonitoringOverviewResponse,
  RouterDeviceRecord,
} from '../services/backendApiClient';
import { StatusBadge } from './StatusBadge';

interface DeviceDetailPanelProps {
  device: RouterDeviceRecord;
  connectionEvents: MonitoringConnectionEvent[];
  observations: MonitoringObservationRecord[];
  syncLogs: MonitoringOverviewResponse['recentSyncLogs'];
  loading: boolean;
  onClose: () => void;
}

function fmtTimestamp(value: string | null | undefined): string {
  if (!value) return 'Not Available';
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString() : value;
}

export function DeviceDetailPanel({
  device,
  connectionEvents,
  observations,
  syncLogs,
  loading,
  onClose,
}: DeviceDetailPanelProps) {
  const statusUpper = device.connection_status.toUpperCase();
  const statusTone =
    device.connection_status === 'online'
      ? 'green'
      : device.connection_status === 'offline'
        ? 'slate'
        : 'amber';

  return (
    <aside className="wg-panel-glow space-y-5 rounded-xl p-5">
      <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/30 bg-sky-400/12 text-sky-300">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">
              {device.device_name ?? device.hostname ?? 'Unnamed Device'}
            </h3>
            <p className="font-mono text-[11px] text-slate-400">
              Device ID: {device.id}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            label={statusUpper}
            tone={statusTone}
            dot={device.connection_status === 'online'}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close device detail panel"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Required 10 Metadata Fields */}
      <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Device ID</dt>
          <dd className="mt-1 truncate font-mono text-sky-300">{device.id}</dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Hostname</dt>
          <dd className="mt-1 font-mono text-white">
            {device.hostname ?? 'Not Available'}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">IP Address</dt>
          <dd className="mt-1 font-mono text-sky-300">{device.ip_address}</dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">MAC Address</dt>
          <dd className="mt-1 font-mono text-white">
            {device.mac_address ?? 'Not Available'}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Connection Status</dt>
          <dd className="mt-1 font-semibold text-white">{statusUpper}</dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">First Seen</dt>
          <dd className="mt-1 font-mono text-[11px] text-slate-200">
            {fmtTimestamp(device.first_detected)}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Last Seen</dt>
          <dd className="mt-1 font-mono text-[11px] text-slate-200">
            {fmtTimestamp(device.last_seen)}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Last Synchronization</dt>
          <dd className="mt-1 font-mono text-[11px] text-slate-200">
            {fmtTimestamp(device.last_sync)}
          </dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Detection Source</dt>
          <dd className="mt-1 font-mono text-emerald-300">{device.source}</dd>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
          <dt className="text-slate-400">Router Name</dt>
          <dd className="mt-1 flex items-center gap-1.5 text-white">
            <Router className="h-3.5 w-3.5 text-sky-400" />
            <span className="truncate">{device.router_name || 'Not Available'}</span>
          </dd>
        </div>
      </dl>

      <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300">
        <strong className="text-sky-300">Status Evidence:</strong>{' '}
        {device.evidence.status_reason} (DHCP Lease:{' '}
        <code className="font-mono">{device.evidence.dhcp_lease_status}</code>,
        Router Client:{' '}
        <code className="font-mono">
          {String(device.evidence.router_client_connected)}
        </code>
        , ARP Observed:{' '}
        <code className="font-mono">
          {String(device.evidence.arp_recently_observed)}
        </code>
        )
      </div>

      {loading ? (
        <p className="text-xs text-slate-400">
          Loading device connection &amp; observation history...
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Actual Connection Events */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/55 p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-white">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              Actual Connection Events ({connectionEvents.length})
            </h4>
            {connectionEvents.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                No connection state transitions recorded yet.
              </p>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1 text-[11px]">
                {connectionEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-slate-800/80 bg-slate-900/60 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-emerald-300">
                        {ev.eventType.toUpperCase()} ({ev.newStatus.toUpperCase()})
                      </span>
                      <span className="font-mono text-slate-400">
                        {fmtTimestamp(ev.occurredAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-300">{ev.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Periodic Observation Snapshots + Sync Logs */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/55 p-4">
            <h4 className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-white">
              <History className="h-3.5 w-3.5 text-sky-400" />
              Periodic Router Observations ({observations.length})
            </h4>
            {observations.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                No periodic observation snapshots recorded yet.
              </p>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1 text-[11px]">
                {observations.map((obs) => (
                  <div
                    key={obs.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2"
                  >
                    <div>
                      <span className="font-mono text-sky-300">
                        {obs.observedIp}
                      </span>{' '}
                      <span className="text-slate-400">
                        · {obs.connectionStatus.toUpperCase()} ({obs.source})
                      </span>
                    </div>
                    <span className="flex items-center gap-1 font-mono text-slate-400">
                      <Clock className="h-3 w-3" />
                      {fmtTimestamp(obs.observedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {syncLogs.length > 0 && (
              <p className="mt-2.5 text-[11px] text-slate-400">
                Latest router sync: <span className="font-mono">{syncLogs[0]?.status}</span> at{' '}
                {fmtTimestamp(syncLogs[0]?.completedAt)}
              </p>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
