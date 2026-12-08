import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  Shield,
  ShieldCheck,
  Wifi,
  XCircle,
} from 'lucide-react';
import {
  disconnectPortalSession,
  fetchPortalPolicies,
  fetchPortalStatus,
  submitPortalConsent,
  type PortalPolicyDocument,
  type PortalSessionRecord,
} from '../services/backendApiClient';

const STORAGE_KEY_TOKEN = 'wg_guest_portal_token';

export function GuestPortalPage() {
  const [searchParams] = useSearchParams();
  const [policy, setPolicy] = useState<PortalPolicyDocument | null>(null);
  const [session, setSession] = useState<PortalSessionRecord | null>(null);
  const [portalToken, setPortalToken] = useState<string | null>(() =>
    sessionStorage.getItem(STORAGE_KEY_TOKEN)
  );
  const [networkName, setNetworkName] = useState<string>(
    'Checking configured network...'
  );
  const [openndsStatus, setOpenndsStatus] = useState<string>('checking');
  const [acceptedCheckbox, setAcceptedCheckbox] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function initPortal() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const fas = searchParams.get('fas');
        const iv = searchParams.get('iv');
        const tok = searchParams.get('tok');
        const hid = searchParams.get('hid');

        const query = new URLSearchParams();
        if (fas) query.set('fas', fas);
        if (iv) query.set('iv', iv);
        if (tok) query.set('tok', tok);
        if (hid) query.set('hid', hid);

        const existingToken = fas || (tok && hid) ? null : portalToken;
        if (!existingToken && !fas && !(tok && hid)) {
          query.set('initPreview', 'true');
        }

        const [policyDoc, statusRes] = await Promise.all([
          fetchPortalPolicies(),
          fetchPortalStatus({
            queryParams: query,
            portalToken: existingToken,
          }),
        ]);

        if (!active) return;
        setPolicy(policyDoc);
        setNetworkName(statusRes.networkName);
        setOpenndsStatus(statusRes.openndsStatus);
        setSession(statusRes.session);
        if (statusRes.portalSessionToken) {
          setPortalToken(statusRes.portalSessionToken);
          sessionStorage.setItem(STORAGE_KEY_TOKEN, statusRes.portalSessionToken);
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to reach WiFi Guard portal backend.'
        );
        setNetworkName('Backend Portal Service Unavailable');
      } finally {
        if (active) setLoading(false);
      }
    }
    void initPortal();
    return () => {
      active = false;
    };
  }, [searchParams, portalToken]);

  async function handleAcceptAndContinue() {
    if (!portalToken || !policy || !acceptedCheckbox) return;
    setSubmitting(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const result = await submitPortalConsent(portalToken, {
        accepted: true,
        privacyPolicyAccepted: true,
        usagePolicyAccepted: true,
        policyVersion: policy.policyVersion,
        portalSessionId: session?.sessionId,
      });
      setSession(result.session);
      setStatusNote(result.note);

      if (result.session.gatewayAuthUrl) {
        window.location.assign(result.session.gatewayAuthUrl);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Consent submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDisconnect() {
    if (!portalToken) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await disconnectPortalSession(
        portalToken,
        session?.sessionId
      );
      setSession(result.session);
      setStatusNote(result.message);
      sessionStorage.removeItem(STORAGE_KEY_TOKEN);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Disconnect failed');
    } finally {
      setSubmitting(false);
    }
  }

  const connectionStatusLabel =
    session?.status === 'authenticated'
      ? 'Portal session authenticated'
      : session?.status === 'disconnected'
        ? 'Portal session disconnected'
        : session?.status === 'expired'
          ? 'Portal session expired'
          : 'Portal authentication required';

  return (
    <div className="wg-grid-bg flex min-h-screen flex-col items-center justify-center bg-[#050814] px-4 py-8 text-slate-100">
      <main className="wg-panel-glow w-full max-w-lg rounded-2xl p-6 sm:p-8">
        {/* Branding Header */}
        <header className="flex items-center gap-3 border-b border-slate-800 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-400/12 text-emerald-300 shadow-[0_0_18px_rgba(16,244,138,0.2)]">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <p className="font-mono text-xs font-bold tracking-widest text-emerald-300">
              WIFI GUARD
            </p>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              Welcome to the Network
            </h1>
          </div>
        </header>

        {/* Honest Network & Connection Context */}
        <section className="mt-5 space-y-2 rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Network name:</span>
            <span className="flex items-center gap-1.5 font-semibold text-white">
              <Wifi className="h-3.5 w-3.5 text-sky-400" />
              {networkName}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Connection status:</span>
            <span
              className={`font-medium ${
                session?.status === 'authenticated'
                  ? 'text-emerald-300'
                  : session?.status === 'disconnected' ||
                      session?.status === 'expired'
                    ? 'text-rose-300'
                    : 'text-amber-300'
              }`}
            >
              {connectionStatusLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">OpenNDS gateway verification:</span>
            <span className="font-mono text-[11px] text-sky-300">
              {session?.openndsVerified
                ? 'Verified via OpenNDS FAS'
                : openndsStatus === 'not_configured'
                  ? 'OpenNDS Hardware Pending'
                  : 'Awaiting OpenNDS Redirect'}
            </span>
          </div>
        </section>

        {loading ? (
          <p className="mt-6 text-center text-xs text-slate-400">
            Loading portal policies and session status...
          </p>
        ) : (
          <>
            {policy && (
              <p className="mt-5 text-sm leading-relaxed text-slate-300">
                {policy.welcomeMessage}
              </p>
            )}

            {/* Policy Links */}
            <nav
              aria-label="Portal policy documents"
              className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <Link
                to="/portal/privacy"
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/75 px-4 py-3 text-xs font-medium text-sky-300 transition hover:border-sky-400/40 hover:text-sky-200"
              >
                <span className="flex items-center gap-2">
                  <Lock className="h-4 w-4" /> Privacy Policy
                </span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/portal/usage"
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/75 px-4 py-3 text-xs font-medium text-emerald-300 transition hover:border-emerald-400/40 hover:text-emerald-200"
              >
                <span className="flex items-center gap-2">
                  <FileText className="h-4 w-4" /> Network Usage Policy
                </span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </nav>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusNote && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                {session?.status === 'disconnected' ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                )}
                <span>{statusNote}</span>
              </div>
            )}

            {/* Explicit Consent Checkbox & Actions */}
            {session?.status !== 'authenticated' &&
              session?.status !== 'disconnected' && (
                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={acceptedCheckbox}
                    onChange={(e) => setAcceptedCheckbox(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-400"
                  />
                  <span className="leading-relaxed">
                    I have read and explicitly accept the{' '}
                    <Link to="/portal/privacy" className="text-sky-300 underline">
                      Privacy Policy
                    </Link>{' '}
                    and{' '}
                    <Link to="/portal/usage" className="text-emerald-300 underline">
                      Network Usage Policy
                    </Link>{' '}
                    ({policy?.policyVersion ?? 'v1.2.0'}) for Wi-Fi network access only.
                  </span>
                </label>
              )}

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              {session?.status !== 'authenticated' &&
                session?.status !== 'disconnected' && (
                  <button
                    type="button"
                    disabled={
                      !acceptedCheckbox || !portalToken || submitting
                    }
                    onClick={() => void handleAcceptAndContinue()}
                    className="flex-1 rounded-xl border border-emerald-400/45 bg-emerald-400/20 px-4 py-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {submitting ? 'Authorizing...' : 'Accept & Continue'}
                  </button>
                )}

              <button
                type="button"
                disabled={!portalToken || submitting || session?.status === 'disconnected'}
                onClick={() => void handleDisconnect()}
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-medium text-slate-200 transition hover:border-rose-400/40 hover:text-rose-200 disabled:opacity-45"
              >
                Disconnect
              </button>
            </div>

            <footer className="mt-6 flex items-start gap-2 border-t border-slate-800/80 pt-4 text-[11px] leading-relaxed text-slate-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Portal acceptance authorizes Wi-Fi access only and does not grant remote device, screen, camera, or microphone access.
              </span>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
