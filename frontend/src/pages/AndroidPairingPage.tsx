import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { DEMO_PAIRED_DEVICES } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import { fetchPairedDevices } from '../services/supabaseDataService';

const INITIAL_TTL_SECONDS = 180;

export function AndroidPairingPage() {
  const { data: pairedDevices, isLive } = useCloudResource(
    fetchPairedDevices,
    DEMO_PAIRED_DEVICES
  );
  const [secondsRemaining, setSecondsRemaining] = useState(INITIAL_TTL_SECONDS);
  const [tokenSeed, setTokenSeed] = useState('WG-PAIR-DEMO-7A9C');

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  function handleRegeneratePreview() {
    setSecondsRemaining(INITIAL_TTL_SECONDS);
    setTokenSeed(`WG-PAIR-DEMO-${Math.floor(1000 + Math.random() * 9000)}`);
  }

  const mins = String(Math.floor(secondsRemaining / 60)).padStart(2, '0');
  const secs = String(secondsRemaining % 60).padStart(2, '0');
  const isExpired = secondsRemaining === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Android Companion Pairing"
        subtitle="Explicit QR-code device registration and authorization management."
        actions={
          <button
            type="button"
            onClick={handleRegeneratePreview}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reset Preview Token
          </button>
        }
      />

      <DemoBanner isLiveData={isLive} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="wg-panel-glow flex flex-col items-center justify-between rounded-xl p-6 text-center lg:col-span-5">
          <div className="w-full">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-sky-300">
                QR PAIRING PLACEHOLDER
              </span>
              <StatusBadge
                label={isExpired ? 'Expired' : `Expires in ${mins}:${secs}`}
                tone={isExpired ? 'rose' : 'green'}
                dot={!isExpired}
              />
            </div>

            <div className="mx-auto mt-5 flex h-56 w-56 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-400/40 bg-slate-950/90 p-5">
              <QrCode
                className={`h-32 w-32 ${
                  isExpired ? 'text-slate-600' : 'text-emerald-300'
                }`}
              />
              <span className="mt-2 font-mono text-[11px] text-slate-400">
                {isExpired ? 'TOKEN EXPIRED (PREVIEW)' : tokenSeed}
              </span>
            </div>

            <div className="mt-5 text-left">
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1 text-slate-400">
                  <Clock className="h-3.5 w-3.5" /> Pairing Expiration Indicator
                </span>
                <span className="font-mono text-slate-200">
                  {mins}:{secs} / 03:00
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-500 ${
                    isExpired ? 'bg-rose-500' : 'bg-emerald-400'
                  }`}
                  style={{
                    width: `${Math.round((secondsRemaining / INITIAL_TTL_SECONDS) * 100)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
            In production, QR payloads contain a single-use nonce, network ID, and backend HMAC signature — never database or router secrets.
          </p>
        </section>

        <div className="space-y-5 lg:col-span-7">
          <section className="wg-panel rounded-xl p-5">
            <h2 className="text-sm font-semibold text-white">
              Authorized Pairing Instructions
            </h2>
            <ol className="mt-3 space-y-2.5 text-xs text-slate-300">
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-400/12 font-mono text-[11px] text-emerald-300">
                  1
                </span>
                <span>
                  Open the <strong>WiFi Guard Companion</strong> app on the Android device and tap <em>Pair Device</em> (user-initiated camera permission only).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-400/12 font-mono text-[11px] text-emerald-300">
                  2
                </span>
                <span>
                  Scan the short-lived pairing QR code before the expiration timer reaches <code className="font-mono">00:00</code>.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-400/12 font-mono text-[11px] text-emerald-300">
                  3
                </span>
                <span>
                  Review the disclosure screen on Android and explicitly confirm registration. Pairing does <strong>not</strong> grant automatic screen-sharing access.
                </span>
              </li>
            </ol>
          </section>

          <section className="wg-panel rounded-xl p-5">
            <h2 className="mb-3 text-sm font-semibold text-white">
              Registration &amp; Authorization Status
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
                <p className="text-slate-400">Device Registration Status</p>
                <p className="mt-1.5 flex items-center gap-1.5 font-semibold text-sky-300">
                  <Smartphone className="h-4 w-4" />
                  {pairedDevices.length} {isLive ? 'Cloud Devices' : 'Sample Devices'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
                <p className="text-slate-400">Authorization Status</p>
                <p className="mt-1.5 flex items-center gap-1.5 font-semibold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  Per-Session Consent Enforced
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {pairedDevices.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No Android devices paired in Supabase `paired_devices` yet.
                </p>
              ) : (
                pairedDevices.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 p-3.5 text-xs sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-white">{item.label}</p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {item.id} · {item.androidVersion} · Consent {item.consentVersion}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label={item.registrationStatus} tone="blue" />
                      <StatusBadge label={item.authorizationStatus} tone="green" />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 flex items-center gap-2 text-[11px] text-emerald-300/90">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                Users can revoke device pairing or active sessions from the Android app at any instant.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
