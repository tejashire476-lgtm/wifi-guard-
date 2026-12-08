import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PlugZap,
  RefreshCw,
  Router,
  Wifi,
} from 'lucide-react';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import {
  fetchRouterCapabilities,
  fetchRouterDevices,
  fetchRouterStatus,
  testRouterConnection,
  triggerRouterSync,
  type RouterCapabilitiesResponse,
  type RouterDeviceRecord,
  type RouterStatusResponse,
} from '../services/backendApiClient';
import { StatusBadge } from './StatusBadge';

export function RouterIntegrationPanel() {
  const { session, backendOnline, wsEvents, handleApiError } = useSupabaseAuth();

  const [status, setStatus] = useState<RouterStatusResponse | null>(null);
  const [capabilities, setCapabilities] =
    useState<RouterCapabilitiesResponse | null>(null);
  const [devices, setDevices] = useState<RouterDeviceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  const loadRouterData = useCallback(async () => {
    const token = session?.access_token;
    if (!token || !backendOnline) {
      setStatus(null);
      setDevices([]);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const [st, cap] = await Promise.all([
        fetchRouterStatus(token),
        fetchRouterCapabilities(token),
      ]);
      setStatus(st);
      setCapabilities(cap);

      try {
        const devRes = await fetchRouterDevices(token);
        setDevices(devRes.devices);
      } catch {
        // Viewer role is permitted status/capabilities but restricted from device list
        setDevices([]);
      }
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, backendOnline, handleApiError]);

  useEffect(() => {
    void loadRouterData();
  }, [loadRouterData]);

  // Automatically refresh when verified Socket.IO device or network events arrive
  useEffect(() => {
    const latest = wsEvents[0];
    if (!latest) return;
    if (
      latest.type === 'device:online' ||
      latest.type === 'device:offline' ||
      latest.type === 'device:updated' ||
      latest.type === 'network:status'
    ) {
      void loadRouterData();
    }
  }, [wsEvents, loadRouterData]);

  async function handleTestConnection() {
    const token = session?.access_token;
    if (!token) return;
    setTesting(true);
    setErrorMsg(null);
    setTestNotice(null);
    try {
      const res = await testRouterConnection(token);
      setTestNotice(`${res.status.toUpperCase()}: ${res.message}`);
      await loadRouterData();
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setTesting(false);
    }
  }

  async function handleSyncNow() {
    const token = session?.access_token;
    if (!token) return;
    setSyncing(true);
    setErrorMsg(null);
    setTestNotice(null);
    try {
      const res = await triggerRouterSync(token);
      setDevices(res.devices);
      await loadRouterData();
    } catch (err) {
      setErrorMsg(handleApiError(err));
    } finally {
      setSyncing(false);
    }
  }

  const connTone =
    status?.connectionStatus === 'connected'
      ? 'green'
      : status?.connectionStatus === 'unauthorized' ||
          status?.connectionStatus === 'error'
        ? 'rose'
        : 'amber';

  return (
    <section className="wg-panel-glow space-y-5 rounded-xl p-5">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Router className="h-4 w-4 text-emerald-400" />
            Live Router Telemetry &amp; Synchronization (Phase 5)
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Authorized OpenWrt, Standard Router, and Local OS discovery integration
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!session?.access_token || !backendOnline || loading}
            onClick={() => void loadRouterData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/40 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={!session?.access_token || !backendOnline || testing}
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-400/12 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-400/20 disabled:opacity-50"
          >
            <PlugZap className="h-3.5 w-3.5" />
            {testing ? 'Testing...' : 'Test Router Connection'}
          </button>
          <button
            type="button"
            disabled={!session?.access_token || !backendOnline || syncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-50"
          >
            <Wifi className={`h-3.5 w-3.5 ${syncing ? 'animate-pulse' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      </div>

      {!backendOnline || !session?.access_token ? (
        <p className="text-xs text-slate-400">
          Start the Express backend (`npm run dev` in `backend/`) and sign in to inspect router status, test connectivity, and run live device discovery.
        </p>
      ) : (
        <>
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-400/35 bg-rose-400/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {testNotice && (
            <div className="flex items-start gap-2 rounded-lg border border-sky-400/35 bg-sky-500/10 p-3 text-xs text-sky-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
              <span>{testNotice}</span>
            </div>
          )}

          {status && (
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-slate-400">Router &amp; IP</p>
                <p className="mt-1 font-semibold text-white">{status.routerName}</p>
                <p className="font-mono text-[11px] text-sky-300">
                  {status.routerIp ?? 'Not Configured'} · {status.integrationType}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-slate-400">Connection &amp; Sync</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <StatusBadge label={status.connectionStatus} tone={connTone} dot />
                  <StatusBadge label={`Sync: ${status.syncStatus}`} tone="blue" />
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-slate-400">Discovered Device Counts</p>
                <p className="mt-1 font-mono text-white">
                  Total {status.summary.total} ·{' '}
                  <span className="text-emerald-300">{status.summary.online} online</span> ·{' '}
                  <span className="text-slate-400">{status.summary.offline} offline</span> ·{' '}
                  <span className="text-amber-300">{status.summary.unknown} unknown</span>
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <p className="text-slate-400">Last Synchronization</p>
                <p className="mt-1 font-mono text-[11px] text-slate-200">
                  {status.lastSuccessfulSync
                    ? new Date(status.lastSuccessfulSync).toLocaleString()
                    : 'No successful sync yet'}
                </p>
                {status.lastError && (
                  <p className="mt-1 truncate text-[11px] text-rose-300">
                    {status.lastError}
                  </p>
                )}
              </div>
            </div>
          )}

          {capabilities && capabilities.unsupportedReasons.length > 0 && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
              <strong className="text-slate-200">Router Capability Notes:</strong>{' '}
              {capabilities.unsupportedReasons.join(' ')}
            </div>
          )}

          {devices.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">IP Address</th>
                    <th className="px-3.5 py-2.5">MAC Address</th>
                    <th className="px-3.5 py-2.5">Hostname</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Source</th>
                    <th className="px-3.5 py-2.5">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {devices.map((dev) => (
                    <tr key={dev.id} className="hover:bg-slate-900/50">
                      <td className="px-3.5 py-2.5 font-mono text-sky-300">
                        {dev.ip_address}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-300">
                        {dev.mac_address ?? 'Unavailable'}
                      </td>
                      <td className="px-3.5 py-2.5 text-white">
                        {dev.hostname ?? (
                          <span className="text-slate-500">Unavailable</span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5" title={dev.evidence.status_reason}>
                        <StatusBadge
                          label={dev.connection_status}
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
                      <td className="px-3.5 py-2.5 font-mono text-slate-300">
                        {dev.source}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-400">
                        {dev.last_seen
                          ? new Date(dev.last_seen).toLocaleString()
                          : 'Unconfirmed'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
