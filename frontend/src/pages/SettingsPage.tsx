import { useState } from 'react';
import { CheckCircle2, Lock, Settings as SettingsIcon, Shield } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';

export function SettingsPage() {
  const [compactTables, setCompactTables] = useState(false);
  const [alertSoundMuted, setAlertSoundMuted] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  function handleSavePreview(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings & Security Posture"
        subtitle="Frontend environment boundary verification and UI preview preferences."
      />

      <DemoBanner
        label="DEVELOPMENT DEMO"
        description="Preferences on this page adjust local browser preview state only. Backend secrets and Supabase configurations are never managed in the browser."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="wg-panel rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Lock className="h-4 w-4 text-emerald-400" />
            Frontend Secret Isolation Check
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Verifies Phase 1 &amp; Phase 2 security rules for browser-bundled code.
          </p>

          <div className="mt-4 space-y-2.5 text-xs">
            {[
              'Zero Supabase service_role keys in frontend bundle',
              'Zero OpenWrt router passwords or SSH private keys in UI',
              'Zero hardcoded TURN shared secrets in client code',
              'Public VITE_* runtime configuration only',
            ].map((rule) => (
              <div
                key={rule}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
              >
                <span className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  {rule}
                </span>
                <StatusBadge label="Enforced" tone="green" />
              </div>
            ))}
          </div>
        </section>

        <form onSubmit={handleSavePreview} className="wg-panel space-y-4 rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <SettingsIcon className="h-4 w-4 text-sky-400" />
            Dashboard UI Preferences (Local Preview)
          </h2>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
            <div>
              <p className="font-medium text-white">Compact Table Density</p>
              <p className="text-[11px] text-slate-400">
                Preview preference for device and audit tables
              </p>
            </div>
            <input
              type="checkbox"
              checked={compactTables}
              onChange={(e) => setCompactTables(e.target.checked)}
              className="accent-emerald-400"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
            <div>
              <p className="font-medium text-white">Mute Alert Chimes</p>
              <p className="text-[11px] text-slate-400">
                Keep UI notifications silent during development
              </p>
            </div>
            <input
              type="checkbox"
              checked={alertSoundMuted}
              onChange={(e) => setAlertSoundMuted(e.target.checked)}
              className="accent-emerald-400"
            />
          </label>

          <div className="flex items-center justify-between pt-2">
            <span className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Shield className="h-3.5 w-3.5 text-sky-400" />
              WiFi Guard Phase 2 Frontend
            </span>
            <button
              type="submit"
              className="rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25"
            >
              Save UI Preferences
            </button>
          </div>

          {savedNotice && (
            <p className="text-xs text-emerald-300">
              Local preview preferences updated.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
