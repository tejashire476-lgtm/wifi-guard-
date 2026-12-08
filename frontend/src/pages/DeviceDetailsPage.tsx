import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Network,
  Radio,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { EmptyState, LoadingState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { DEMO_DEVICES, DEMO_SESSIONS } from '../data/demoData';
import { fetchDeviceById } from '../services/supabaseDataService';
import type { DemoDevice } from '../types';

export function DeviceDetailsPage() {
  const { id } = useParams();
  const { isConfigured, user } = useSupabaseAuth();
  const [device, setDevice] = useState<DemoDevice | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) {
        setLoading(false);
        return;
      }
      if (isConfigured && user) {
        try {
          const liveDevice = await fetchDeviceById(id);
          if (active) {
            setDevice(liveDevice);
            setIsLive(true);
            setLoading(false);
          }
          return;
        } catch {
          // fallback handled below
        }
      }
      if (active) {
        setDevice(DEMO_DEVICES.find((d) => d.id === id) ?? null);
        setIsLive(false);
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, isConfigured, user]);

  if (loading) {
    return <LoadingState message="Loading device profile..." />;
  }

  if (!device) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Device Profile"
          subtitle="Detailed device metadata and consent status"
        />
        <EmptyState
          title="Device not found"
          description="Select an existing device from the Connected Devices directory."
          action={
            <Link
              to="/devices"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-400/10 px-3.5 py-2 text-xs font-medium text-sky-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Devices
            </Link>
          }
        />
      </div>
    );
  }

  const deviceSessions = isLive
    ? []
    : DEMO_SESSIONS.filter((s) => s.deviceId === device.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title={device.name}
        subtitle={`Device ID: ${device.id} · ${device.deviceType} (${device.vendor})`}
        actions={
          <Link
            to="/devices"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/40"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Devices
          </Link>
        }
      />

      <DemoBanner isLiveData={isLive} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="wg-panel rounded-xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cpu className="h-4 w-4 text-emerald-400" />
              Device &amp; Addressing Information
            </h2>
            <StatusBadge
              label={device.status === 'online' ? 'Online' : 'Offline'}
              tone={device.status === 'online' ? 'green' : 'slate'}
              dot
            />
          </div>

          <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-slate-400">Local IP Address</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-sky-300">
                {device.localIp}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-slate-400">MAC Address</dt>
              <dd className="mt-1 font-mono text-sm text-white">
                {device.macAddress ?? 'Unavailable (OS MAC Randomization)'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-slate-400">Hostname</dt>
              <dd className="mt-1 font-mono text-sm text-white">
                {device.hostname ?? 'Unavailable'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-slate-400">Last Observed</dt>
              <dd className="mt-1 text-sm font-medium text-white">
                {device.connectionTime}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-slate-400">Network</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-medium text-white">
                <Network className="h-3.5 w-3.5 text-sky-400" />
                {device.networkName}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-slate-400">Traffic (Rx / Tx)</dt>
              <dd className="mt-1 font-mono text-sm text-emerald-300">
                {device.rxMb} MB ↓ / {device.txMb} MB ↑
              </dd>
            </div>
          </dl>
        </section>

        <div className="space-y-5">
          <section className="wg-panel rounded-xl p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Consent &amp; Pairing Status
            </h2>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <span className="text-slate-300">Consent Status</span>
                <StatusBadge
                  label={`${device.consentStatus} (${device.consentPolicyVersion})`}
                  tone={
                    device.consentStatus === 'granted'
                      ? 'green'
                      : device.consentStatus === 'pending'
                        ? 'amber'
                        : 'rose'
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <span className="text-slate-300">Authorized Pairing</span>
                <StatusBadge
                  label={
                    device.pairingStatus === 'paired'
                      ? 'Paired (QR)'
                      : device.pairingStatus === 'expired'
                        ? 'Expired'
                        : 'Not Paired'
                  }
                  tone={device.pairingStatus === 'paired' ? 'blue' : 'slate'}
                />
              </div>
              <div className="flex items-start gap-2 rounded-lg border border-emerald-400/20 bg-emerald-400/8 p-3 text-[11px] text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  Remote support always requires an additional per-session prompt on the Android device.
                </span>
              </div>
            </div>
          </section>

          <section className="wg-panel-glow rounded-xl p-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
              <Radio className="h-4 w-4 text-sky-400" />
              Real-Time Router Telemetry Slot
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              OpenWrt <code className="font-mono text-sky-300">ubus</code> /{' '}
              <code className="font-mono text-sky-300">hostapd</code> live RSSI and packet stream will bind here in Phase 5 &amp; Phase 8.
            </p>
          </section>
        </div>
      </div>

      <section className="wg-panel rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Smartphone className="h-4 w-4 text-sky-400" />
            Device Session History
          </h2>
          <Link
            to={`/sessions?device=${encodeURIComponent(device.name)}`}
            className="text-xs text-sky-300 hover:underline"
          >
            Open in Device Sessions
          </Link>
        </div>
        {deviceSessions.length === 0 ? (
          <p className="text-xs text-slate-400">No sessions recorded for this device yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Session ID</th>
                  <th className="py-2 pr-4">IP Address</th>
                  <th className="py-2 pr-4">Start Time</th>
                  <th className="py-2 pr-4">End Time</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Consent Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {deviceSessions.map((session) => (
                  <tr key={session.id}>
                    <td className="py-3 pr-4 font-mono text-sky-300">{session.id}</td>
                    <td className="py-3 pr-4 font-mono text-slate-200">{session.ipAddress}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300">{session.startTime}</td>
                    <td className="py-3 pr-4 font-mono text-slate-400">
                      {session.endTime ?? 'Active'}
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={session.status}
                        tone={
                          session.status === 'active'
                            ? 'green'
                            : session.status === 'ended'
                              ? 'blue'
                              : 'amber'
                        }
                      />
                    </td>
                    <td className="py-3 text-slate-300">{session.consentRecordId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
