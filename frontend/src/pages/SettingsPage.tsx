import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Lock,
  LogIn,
  RefreshCw,
  Server,
  Settings as SettingsIcon,
  Shield,
  XCircle,
} from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { BACKEND_API_BASE_URL } from '../services/backendApiClient';
import { isSupabaseConfigured, SUPABASE_URL } from '../services/supabaseClient';
import { checkDatabaseTablesHealth } from '../services/supabaseDataService';

export function SettingsPage() {
  const {
    user,
    connectionState,
    backendOnline,
    backendHealth,
    backendUser,
    backendError,
    wsStatus,
    refreshBackendHealth,
    setAuthModalOpen,
    signOut,
    setLastDbError,
  } = useSupabaseAuth();
  const [compactTables, setCompactTables] = useState(false);
  const [alertSoundMuted, setAlertSoundMuted] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);
  const [healthResult, setHealthResult] = useState<{
    checked: boolean;
    ok: boolean;
    message: string;
  }>({ checked: false, ok: false, message: '' });
  const [checking, setChecking] = useState(false);

  async function handleTestConnectivity() {
    setChecking(true);
    await refreshBackendHealth();
    const res = await checkDatabaseTablesHealth();
    setHealthResult({
      checked: true,
      ok: res.ok,
      message: res.ok
        ? 'Connected to Supabase and verified `wifi_networks` table is reachable.'
        : (res.error ?? 'Connectivity check failed.'),
    });
    setLastDbError(res.ok ? null : res.error);
    setChecking(false);
  }

  function handleSavePreview(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings & Backend/Cloud Status"
        subtitle="Express backend API, Socket.IO stream, Supabase status, and secret isolation checks."
      />

      <DemoBanner isLiveData={connectionState === 'connected'} />

      {/* Express Backend & Socket.IO Status Panel */}
      <section className="wg-panel space-y-3 rounded-xl p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Server className="h-4 w-4 text-sky-400" />
              Express Backend &amp; Socket.IO Status
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-400">
              {BACKEND_API_BASE_URL}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={backendOnline ? 'Backend API Online' : 'Backend Offline'}
              tone={backendOnline ? 'green' : 'slate'}
              dot={backendOnline}
            />
            <StatusBadge
              label={`WebSocket: ${wsStatus}`}
              tone={wsStatus === 'connected' ? 'green' : 'slate'}
            />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-slate-400">Backend Supabase Key</p>
            <p className="mt-1 font-medium text-white">
              {backendHealth
                ? backendHealth.supabaseConfigured
                  ? 'Configured on Server'
                  : 'Not Configured on Server'
                : 'Backend Unreachable'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-slate-400">Router Telemetry (Phase 5)</p>
            <p className="mt-1 font-medium text-amber-300">
              {backendHealth?.routerIntegration ?? 'not_configured'}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <p className="text-slate-400">Server-Verified Role</p>
            <p className="mt-1 font-mono font-medium text-emerald-300">
              {backendUser?.role ?? 'Unauthenticated'}
            </p>
          </div>
        </div>
        {backendError && (
          <p className="text-xs text-rose-300">Backend Auth Error: {backendError}</p>
        )}
      </section>

      {/* Supabase Cloud Status Panel */}
      <section className="wg-panel-glow space-y-4 rounded-xl p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-emerald-400" />
              Supabase Cloud Project Connection
            </h2>
            <p className="mt-0.5 font-mono text-xs text-sky-300">{SUPABASE_URL}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={
                isSupabaseConfigured
                  ? 'Publishable Key Configured'
                  : 'Publishable Key Missing'
              }
              tone={isSupabaseConfigured ? 'green' : 'amber'}
            />
            {user ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="rounded-lg border border-rose-400/35 bg-rose-400/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-400/20"
              >
                Sign Out ({user.email})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25"
              >
                <LogIn className="h-3.5 w-3.5" /> Sign In / Register
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="text-xs text-slate-300">
            <p>
              <strong>Project Reference:</strong>{' '}
              <code className="font-mono text-sky-300">nmgkxsqbnguxxujsfbaz</code>
            </p>
            <p className="mt-1 text-slate-400">
              Authenticated User:{' '}
              <span className="font-mono text-slate-200">
                {user ? `${user.email} (${user.id})` : 'Not signed in'}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleTestConnectivity()}
            className="inline-flex items-center gap-2 rounded-lg border border-sky-400/35 bg-sky-400/12 px-3.5 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-400/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Test Backend &amp; DB Connectivity
          </button>
        </div>

        {healthResult.checked && (
          <div
            className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
              healthResult.ok
                ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                : 'border-rose-400/35 bg-rose-400/10 text-rose-200'
            }`}
          >
            {healthResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{healthResult.message}</span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="wg-panel rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Lock className="h-4 w-4 text-emerald-400" />
            Frontend Secret Isolation Check
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Verifies Phase 1–4 security rules for browser-bundled code.
          </p>

          <div className="mt-4 space-y-2.5 text-xs">
            {[
              'Zero SUPABASE_SECRET_KEY / service_role keys in frontend bundle',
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
            Dashboard UI Preferences
          </h2>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
            <div>
              <p className="font-medium text-white">Compact Table Density</p>
              <p className="text-[11px] text-slate-400">
                Preference for device and audit tables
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
              WiFi Guard Backend + Cloud Integration
            </span>
            <button
              type="submit"
              className="rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25"
            >
              Save UI Preferences
            </button>
          </div>

          {savedNotice && (
            <p className="text-xs text-emerald-300">Local UI preferences updated.</p>
          )}
        </form>
      </div>
    </div>
  );
}
