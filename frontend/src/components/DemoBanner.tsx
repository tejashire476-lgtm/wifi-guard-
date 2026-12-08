import { Database, FlaskConical, KeyRound, LogIn } from 'lucide-react';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { DEMO_BANNER_TEXT } from '../data/demoData';

interface DemoBannerProps {
  label?: string;
  description?: string;
  isLiveData?: boolean;
}

export function DemoBanner({
  label = 'DEVELOPMENT DEMO',
  description = DEMO_BANNER_TEXT,
  isLiveData = false,
}: DemoBannerProps) {
  const { connectionState, lastDbError, setAuthModalOpen } = useSupabaseAuth();

  if (isLiveData && connectionState === 'connected') {
    return (
      <div
        role="status"
        className="flex flex-col gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/8 px-4 py-3 text-xs text-emerald-100 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5 sm:items-center">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-400/15 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-emerald-300">
            <Database className="h-3.5 w-3.5" />
            LIVE SUPABASE CLOUD
          </span>
          <p className="leading-relaxed text-slate-200">
            Connected to Supabase project <code className="font-mono text-emerald-300">nmgkxsqbnguxxujsfbaz</code> with Row Level Security active.
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-emerald-300/85">
          PERSISTENCE ACTIVE
        </span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-xl border border-sky-400/25 bg-sky-500/8 px-4 py-3 text-xs text-sky-100 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5 sm:items-center">
        <span className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-400/12 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-amber-300 sm:mt-0">
          {connectionState === 'missing_key' ? (
            <KeyRound className="h-3.5 w-3.5" />
          ) : (
            <FlaskConical className="h-3.5 w-3.5" />
          )}
          {connectionState === 'missing_key'
            ? 'PUBLISHABLE KEY NEEDED'
            : connectionState === 'signed_out'
              ? 'SIGN IN FOR LIVE DB'
              : label}
        </span>
        <p className="leading-relaxed text-slate-300">
          {connectionState === 'missing_key'
            ? 'Set VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local to connect live cloud data. Showing sample preview data.'
            : connectionState === 'signed_out'
              ? 'Supabase is configured. Sign in to load/persist live RLS-protected cloud records (currently showing sample preview data).'
              : connectionState === 'schema_error' && lastDbError
                ? `Supabase error: ${lastDbError}. Run SQL migrations in Supabase SQL Editor, then refresh.`
                : description}
        </p>
      </div>
      {connectionState === 'signed_out' ? (
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-3 py-1.5 font-semibold text-emerald-300 hover:bg-emerald-400/25"
        >
          <LogIn className="h-3.5 w-3.5" /> Sign In
        </button>
      ) : (
        <span className="shrink-0 font-mono text-[11px] text-sky-300/80">
          SAMPLE PREVIEW FALLBACK
        </span>
      )}
    </div>
  );
}
