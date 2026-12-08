import { useState } from 'react';
import {
  CheckCircle2,
  Headphones,
  MicOff,
  Monitor,
  ShieldCheck,
  VideoOff,
} from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { DEMO_PAIRED_DEVICES } from '../data/demoData';

export function RemoteSupportPage() {
  const [selectedDeviceId, setSelectedDeviceId] = useState(
    DEMO_PAIRED_DEVICES[0]?.id ?? ''
  );
  const [requestState, setRequestState] = useState<
    'idle' | 'awaiting_android_approval'
  >('idle');

  const selectedDevice = DEMO_PAIRED_DEVICES.find(
    (d) => d.id === selectedDeviceId
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Authorized Remote Support"
        subtitle="Consent-gated WebRTC screen sharing console (Phases 9–10)."
        actions={
          <StatusBadge label="WebRTC Signaling: Phase 9" tone="blue" />
        }
      />

      <DemoBanner
        label="DEVELOPMENT DEMO"
        description="Remote support console preview only. Live WebRTC signaling, TURN relay credentials, and Android MediaProjection streaming are not active in Phase 2."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Session Request & Preconditions */}
        <section className="wg-panel space-y-4 rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Headphones className="h-4 w-4 text-emerald-400" />
            Session Authorization Controls
          </h2>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Select Paired Android Device (Sample)
            </label>
            <select
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                setRequestState('idle');
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
            >
              {DEMO_PAIRED_DEVICES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.id})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
            <p className="font-semibold text-slate-200">Mandatory Guardrails</p>
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Explicit per-session Android tap-to-approve</span>
            </div>
            <div className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>OS MediaProjection dialog required</span>
            </div>
            <div className="flex items-center gap-2 text-sky-300">
              <MicOff className="h-3.5 w-3.5 shrink-0" />
              <span>Microphone auto-activation disabled</span>
            </div>
            <div className="flex items-center gap-2 text-sky-300">
              <VideoOff className="h-3.5 w-3.5 shrink-0" />
              <span>Camera auto-activation disabled</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRequestState('awaiting_android_approval')}
            className="w-full rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/25"
          >
            Preview Support Request Prompt
          </button>

          {requestState === 'awaiting_android_approval' && selectedDevice && (
            <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 p-3 text-xs text-sky-100">
              <p className="font-semibold text-sky-300">
                Preview State: Awaiting Explicit User Approval
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                In Phase 10, <strong>{selectedDevice.label}</strong> will receive a foreground prompt requiring manual acceptance before screen sharing can start.
              </p>
            </div>
          )}
        </section>

        {/* Remote Screen Viewport Placeholder */}
        <section className="wg-panel-glow flex flex-col justify-between rounded-xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                WebRTC Remote Screen Viewport
              </h2>
            </div>
            <StatusBadge label="No Active Stream" tone="slate" />
          </div>

          <div className="my-6 flex min-h-64 flex-col items-center justify-center rounded-xl border border-dashed border-sky-400/30 bg-slate-950/80 p-8 text-center">
            <ShieldCheck className="h-12 w-12 text-emerald-400/80" />
            <h3 className="mt-3 text-sm font-semibold text-white">
              Screen-Share Stream Standby (Phase 2 Preview)
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
              No screen capture is active. Remote viewing begins only after the Android owner approves the request, grants Android&apos;s <code className="font-mono text-sky-300">MediaProjection</code> prompt, and sees the active notification indicator.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-[11px] text-slate-400">
            <span>Encryption: DTLS-SRTP (Planned Phase 9)</span>
            <span>Relay: Ephemeral TURN Credentials Only</span>
          </div>
        </section>
      </div>
    </div>
  );
}
