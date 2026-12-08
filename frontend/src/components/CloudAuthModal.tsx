import { useState } from 'react';
import { KeyRound, LogIn, ShieldCheck, X } from 'lucide-react';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { SUPABASE_URL } from '../services/supabaseClient';

export function CloudAuthModal() {
  const {
    isConfigured,
    authModalOpen,
    setAuthModalOpen,
    signIn,
    signUp,
  } = useSupabaseAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  if (!authModalOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    if (mode === 'signin') {
      const { error } = await signIn(email.trim(), password);
      if (error) {
        setFeedback({ type: 'error', text: error });
      }
    } else {
      const { error, needsConfirmation } = await signUp(
        email.trim(),
        password,
        fullName.trim()
      );
      if (error) {
        setFeedback({ type: 'error', text: error });
      } else if (needsConfirmation) {
        setFeedback({
          type: 'success',
          text: 'Account created! Please check your email to confirm your Supabase account, then sign in.',
        });
      }
    }
    setSubmitting(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="wg-panel-glow w-full max-w-md rounded-2xl p-6">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-400/12 text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Supabase Cloud Authentication
              </h2>
              <p className="font-mono text-[10px] text-slate-400">
                {SUPABASE_URL}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close authentication modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isConfigured ? (
          <div className="mt-4 space-y-3 text-xs text-slate-300">
            <div className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-amber-100">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold">Publishable Key Required</p>
                <p className="mt-1 leading-relaxed text-slate-300">
                  Set <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
                  <code className="font-mono">frontend/.env.local</code> and restart Vite before signing in.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
            <div className="flex gap-2 rounded-lg border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setFeedback(null);
                }}
                className={`flex-1 rounded-md py-1.5 font-medium transition ${
                  mode === 'signin'
                    ? 'bg-emerald-400/15 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setFeedback(null);
                }}
                className={`flex-1 rounded-md py-1.5 font-medium transition ${
                  mode === 'signup'
                    ? 'bg-sky-400/15 text-sky-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="mb-1 block font-medium text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Administrator Name"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-emerald-400/50 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block font-medium text-slate-300">Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-emerald-400/50 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-300">
                Password *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-emerald-400/50 focus:outline-none"
              />
            </div>

            {feedback && (
              <div
                className={`rounded-lg border p-2.5 text-xs ${
                  feedback.type === 'error'
                    ? 'border-rose-400/35 bg-rose-400/10 text-rose-200'
                    : 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/15 py-2.5 font-semibold text-emerald-300 transition hover:bg-emerald-400/25 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {submitting
                ? 'Authenticating...'
                : mode === 'signin'
                  ? 'Sign In to WiFi Guard Cloud'
                  : 'Create Supabase User'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
