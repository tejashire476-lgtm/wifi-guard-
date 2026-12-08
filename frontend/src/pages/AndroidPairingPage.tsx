import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import {
  createPairingSession,
  fetchPairingOverview,
  fetchPairingSessionById,
  fetchRegisteredMobileDevices,
  revokePairingSession,
  type MobileCompanionDevice,
  type PairedDeviceEntry,
  type PairingSession,
} from '../services/backendApiClient';

function statusTone(status: string): 'green' | 'amber' | 'rose' | 'blue' | 'slate' {
  switch (status) {
    case 'APPROVED':
    case 'active':
      return 'green';
    case 'PENDING':
      return 'amber';
    case 'REJECTED':
    case 'REVOKED':
    case 'revoked':
    case 'EXPIRED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function AndroidPairingPage() {
  const { session, socket, handleApiError, setAuthModalOpen } = useSupabaseAuth();
  const accessToken = session?.access_token ?? '';

  const [registeredDevices, setRegisteredDevices] = useState<MobileCompanionDevice[]>([]);
  const [selectedRegId, setSelectedRegId] = useState<string>('');
  const [pairedDevices, setPairedDevices] = useState<PairedDeviceEntry[]>([]);
  const [sessions, setSessions] = useState<PairingSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeModalSession, setActiveModalSession] = useState<PairingSession | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrRawPayload, setQrRawPayload] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [overview, mobile] = await Promise.all([
        fetchPairingOverview(accessToken),
        fetchRegisteredMobileDevices(accessToken),
      ]);
      setPairedDevices(overview.pairedDevices);
      setSessions(overview.sessions);
      const activeMobile = mobile.devices.filter((d) => d.registrationStatus === 'active');
      setRegisteredDevices(activeMobile);
      if (!selectedRegId && activeMobile.length > 0) {
        setSelectedRegId(activeMobile[0].registrationId);
      }
    } catch (err) {
      setError(handleApiError(err));
    } finally {
      setLoading(false);
    }
  }, [accessToken, handleApiError, selectedRegId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time Socket.IO status updates from Android approval/rejection/revocation
  useEffect(() => {
    if (!socket) return;
    const onPairingStatus = (payload: { session?: PairingSession; pairedDevice?: PairedDeviceEntry }) => {
      if (payload?.session) {
        setActiveModalSession((prev) =>
          prev && prev.id === payload.session?.id ? payload.session : prev
        );
      }
      void loadData();
    };
    socket.on('pairing:status', onPairingStatus);
    return () => {
      socket.off('pairing:status', onPairingStatus);
    };
  }, [socket, loadData]);

  // Countdown + polling fallback while QR modal is PENDING
  useEffect(() => {
    if (!activeModalSession) return;
    const updateRemaining = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(activeModalSession.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    updateRemaining();

    const secTimer = setInterval(updateRemaining, 1000);
    const pollTimer = setInterval(() => {
      if (!accessToken || activeModalSession.status !== 'PENDING') return;
      void fetchPairingSessionById(accessToken, activeModalSession.id)
        .then((res) => {
          setActiveModalSession(res.session);
          if (res.session.status !== 'PENDING') {
            void loadData();
          }
        })
        .catch(() => undefined);
    }, 3000);

    return () => {
      clearInterval(secTimer);
      clearInterval(pollTimer);
    };
  }, [activeModalSession, accessToken, loadData]);

  async function handleGenerateQr() {
    if (!accessToken) {
      setAuthModalOpen(true);
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const created = await createPairingSession(accessToken, {
        targetRegistrationId: selectedRegId || undefined,
        ttlSeconds: 180,
      });
      const dataUrl = await QRCode.toDataURL(created.qrPayload, {
        width: 240,
        margin: 2,
        color: { dark: '#10E88A', light: '#020617' },
      });
      setQrDataUrl(dataUrl);
      setQrRawPayload(created.qrPayload);
      setActiveModalSession(created.session);
      await loadData();
    } catch (err) {
      setError(handleApiError(err));
    } finally {
      setGenerating(false);
    }
  }

  async function handleRevoke(pairingSessionId: string) {
    if (!accessToken) return;
    setError(null);
    try {
      await revokePairingSession(accessToken, pairingSessionId);
      if (activeModalSession?.id === pairingSessionId) {
        setActiveModalSession((prev) => (prev ? { ...prev, status: 'REVOKED' } : null));
      }
      await loadData();
    } catch (err) {
      setError(handleApiError(err));
    }
  }

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Secure Android Device Pairing"
        subtitle="Generate single-use encrypted QR pairing sessions bound strictly to your authenticated WiFi Guard account."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading || !accessToken}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleGenerateQr()}
              disabled={generating}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/50 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-50"
            >
              <QrCode className="h-4 w-4" />
              {generating ? 'Generating...' : 'Generate Pairing QR'}
            </button>
          </div>
        }
      />

      {!accessToken && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          Sign in with your WiFi Guard account to create live pairing sessions and manage your registered Android devices.
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="wg-panel rounded-xl p-5 lg:col-span-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Pairing Scope & Target Device</h2>
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              Bind Pairing to Registered Mobile Device (Optional)
            </label>
            <select
              value={selectedRegId}
              onChange={(e) => setSelectedRegId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="">Any active Android device owned by me</option>
              {registeredDevices.map((dev) => (
                <option key={dev.id} value={dev.registrationId}>
                  {dev.manufacturer} {dev.model} ({dev.registrationId})
                </option>
              ))}
            </select>
          </div>

          <ol className="space-y-2 text-xs text-slate-300">
            <li className="flex gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>QR tokens use 256-bit cryptographic nonces stored as SHA-256 hashes only.</span>
            </li>
            <li className="flex gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Android app must sign in with the same account and tap Approve.</span>
            </li>
            <li className="flex gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
              <span>Tokens expire in 3 minutes and cannot be replayed once consumed.</span>
            </li>
          </ol>
        </section>

        <section className="wg-panel rounded-xl p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              Paired Android Companion Devices ({pairedDevices.length})
            </h2>
            <span className="text-[11px] text-slate-400">Live Backend State</span>
          </div>

          {pairedDevices.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No Android devices paired yet. Register your companion device in the Android app, then click{' '}
              <strong className="text-emerald-300">Generate Pairing QR</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              {pairedDevices.map((pd) => (
                <div
                  key={pd.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/75 p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">{pd.deviceLabel}</span>
                      <StatusBadge
                        label={pd.pairingStatus.toUpperCase()}
                        tone={statusTone(pd.pairingStatus)}
                        dot={pd.pairingStatus === 'active'}
                      />
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-400">
                      Reg ID: {pd.registrationId} • Android {pd.androidVersion ?? '?'} • App {pd.appVersion ?? '?'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Paired: {new Date(pd.pairedAt).toLocaleString()}
                      {pd.revokedAt ? ` • Revoked: ${new Date(pd.revokedAt).toLocaleString()}` : ''}
                    </p>
                  </div>

                  {pd.pairingStatus === 'active' && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(pd.pairingSessionId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Revoke Pairing
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="wg-panel rounded-xl p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-sky-400" />
          Pairing Session Audit Trail
        </h2>
        {sessions.length === 0 ? (
          <p className="text-xs text-slate-400">No pairing sessions generated yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Session ID</th>
                  <th className="py-2 pr-4">Target Device</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Expires At</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-200">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 pr-4 font-mono text-[11px]">{s.id.slice(0, 8)}…</td>
                    <td className="py-2 pr-4">{s.deviceLabel ?? s.targetRegistrationId ?? 'Any owned device'}</td>
                    <td className="py-2 pr-4">
                      <StatusBadge label={s.status} tone={statusTone(s.status)} />
                    </td>
                    <td className="py-2 pr-4 text-slate-400">{new Date(s.expiresAt).toLocaleString()}</td>
                    <td className="py-2">
                      {(s.status === 'PENDING' || s.status === 'APPROVED') && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(s.id)}
                          className="text-rose-300 hover:underline"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {activeModalSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="wg-panel-glow w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Scan With WiFi Guard Android App</h3>
              <button
                type="button"
                onClick={() => setActiveModalSession(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <StatusBadge
                label={activeModalSession.status}
                tone={statusTone(activeModalSession.status)}
                dot={activeModalSession.status === 'PENDING'}
              />
              <span className="flex items-center gap-1 font-mono text-xs text-slate-300">
                <Clock className="h-3.5 w-3.5 text-sky-400" />
                {mins}:{secs}
              </span>
            </div>

            <div className="mt-4 flex justify-center rounded-xl border border-slate-800 bg-slate-950 p-4">
              {qrDataUrl && activeModalSession.status === 'PENDING' && secondsLeft > 0 ? (
                <img src={qrDataUrl} alt="WiFi Guard Pairing QR" className="h-56 w-56 rounded-lg" />
              ) : (
                <div className="flex h-56 w-56 flex-col items-center justify-center text-center text-xs text-slate-400">
                  <QrCode className="mb-2 h-12 w-12 text-slate-600" />
                  <span>Session status: {activeModalSession.status}</span>
                </div>
              )}
            </div>

            {activeModalSession.status === 'PENDING' && qrRawPayload && (
              <details className="mt-3 rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-[11px] text-slate-400">
                <summary className="cursor-pointer font-medium text-sky-300">
                  Single-use QR JSON payload (emulator fallback)
                </summary>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[10px] text-emerald-300">
                  {qrRawPayload}
                </pre>
              </details>
            )}

            <p className="mt-3 text-[11px] text-slate-400">
              Contains single-use nonce and session ID only. No permanent secrets or service-role keys are embedded.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
