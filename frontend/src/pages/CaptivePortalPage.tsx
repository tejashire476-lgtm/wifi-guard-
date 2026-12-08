import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Eye, Save, ShieldAlert, ShieldCheck, Wifi, XCircle } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { DEFAULT_PORTAL_CONFIG, DEMO_NETWORKS } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import {
  fetchPortalConsentHistory,
  type PortalConsentRecord,
} from '../services/backendApiClient';
import {
  fetchWifiNetworks,
  savePortalConfigToNetwork,
} from '../services/supabaseDataService';
import type { CaptivePortalConfig } from '../types';

export function CaptivePortalPage() {
  const { user, session, isConfigured, backendOnline } = useSupabaseAuth();
  const { data: networks, isLive } = useCloudResource(
    fetchWifiNetworks,
    DEMO_NETWORKS
  );
  const [selectedNetworkId, setSelectedNetworkId] = useState('');
  const [config, setConfig] = useState<CaptivePortalConfig>(DEFAULT_PORTAL_CONFIG);
  const [visitorAcceptedBox, setVisitorAcceptedBox] = useState(false);
  const [previewFeedback, setPreviewFeedback] = useState<
    'idle' | 'accepted' | 'declined'
  >('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [consentHistory, setConsentHistory] = useState<PortalConsentRecord[]>([]);

  useEffect(() => {
    if (!session?.access_token || !backendOnline) {
      setConsentHistory([]);
      return;
    }
    let active = true;
    void fetchPortalConsentHistory(session.access_token)
      .then((res) => {
        if (active) setConsentHistory(res.items);
      })
      .catch(() => {
        if (active) setConsentHistory([]);
      });
    return () => {
      active = false;
    };
  }, [session?.access_token, backendOnline]);

  const activeNetworkId = selectedNetworkId || networks[0]?.id || '';

  function updateField<K extends keyof CaptivePortalConfig>(
    key: K,
    value: CaptivePortalConfig[K]
  ) {
    setConfig((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSavePortalConfig() {
    setSaveMessage(null);
    if (!isConfigured || !user || !isLive) {
      setSaveMessage('Preview updated locally. Sign in with Supabase configured to persist to a network.');
      return;
    }
    if (!activeNetworkId) {
      setSaveMessage('Create a network on the Network Management page first.');
      return;
    }
    setSaving(true);
    try {
      await savePortalConfigToNetwork(activeNetworkId, config);
      setSaveMessage('Saved captive portal configuration to Supabase `wifi_networks`.');
    } catch (err) {
      setSaveMessage(
        err instanceof Error ? err.message : 'Failed to save captive portal config.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Captive Portal Configuration"
        subtitle="Configure OpenNDS visitor consent disclosure, policy versioning, and live preview."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={`Policy ${config.policyVersion}`} tone="blue" />
            <Link
              to="/portal"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-400/12 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-400/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Guest Portal
            </Link>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSavePortalConfig()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : isLive ? 'Save to Supabase' : 'Save Preview'}
            </button>
          </div>
        }
      />

      <DemoBanner isLiveData={isLive} />

      {saveMessage && (
        <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200">
          {saveMessage}
        </div>
      )}

      <div className="flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/8 px-4 py-3 text-xs text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <p className="leading-relaxed">
          <strong>Consent Integrity Rule:</strong> Captive portal acceptance records Wi-Fi onboarding consent only. It must never display deceptive data-limit notices or claim/grant remote screen-sharing permission.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="wg-panel space-y-4 rounded-xl p-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-sm font-semibold text-white">
              Portal Policy &amp; Button Configuration
            </h2>
            {networks.length > 0 && (
              <select
                value={activeNetworkId}
                onChange={(e) => setSelectedNetworkId(e.target.value)}
                aria-label="Target network"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
              >
                {networks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Portal Display Network
              </label>
              <input
                type="text"
                value={config.networkName}
                onChange={(e) => updateField('networkName', e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Policy Version
              </label>
              <input
                type="text"
                value={config.policyVersion}
                onChange={(e) => updateField('policyVersion', e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300 focus:border-sky-400/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Network Welcome Message
            </label>
            <textarea
              rows={2}
              value={config.welcomeMessage}
              onChange={(e) => updateField('welcomeMessage', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400/50 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Privacy Policy Editor
            </label>
            <textarea
              rows={3}
              value={config.privacyPolicy}
              onChange={(e) => updateField('privacyPolicy', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400/50 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Network Usage Policy Editor
            </label>
            <textarea
              rows={3}
              value={config.usagePolicy}
              onChange={(e) => updateField('usagePolicy', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-400/50 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Continue Button Label
              </label>
              <input
                type="text"
                value={config.continueButtonLabel}
                onChange={(e) => updateField('continueButtonLabel', e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                {config.continueActionNote}
              </p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Disconnect Button Label
              </label>
              <input
                type="text"
                value={config.disconnectButtonLabel}
                onChange={(e) => updateField('disconnectButtonLabel', e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-rose-400/50 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                {config.disconnectActionNote}
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
            <p className="font-semibold text-slate-200">Consent-Recording Settings</p>
            <label className="flex items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={config.requireExplicitCheckbox}
                onChange={(e) =>
                  updateField('requireExplicitCheckbox', e.target.checked)
                }
                className="accent-emerald-400"
              />
              Require explicit opt-in checkbox before enabling Continue button
            </label>
            <label className="flex items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={config.recordTimestamp}
                onChange={(e) => updateField('recordTimestamp', e.target.checked)}
                className="accent-emerald-400"
              />
              Record UTC acceptance timestamp in `consent_records`
            </label>
            <label className="flex items-center gap-2 text-slate-300">
              <input
                type="checkbox"
                checked={config.recordPolicyVersion}
                onChange={(e) => updateField('recordPolicyVersion', e.target.checked)}
                className="accent-emerald-400"
              />
              Bind policy version ({config.policyVersion}) to every consent record
            </label>
          </div>
        </section>

        <section className="wg-panel-glow flex flex-col justify-between rounded-xl p-5">
          <div>
            <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Eye className="h-4 w-4 text-sky-400" />
                Visitor-Facing Captive Portal Preview
              </h2>
              <StatusBadge label="Interactive Mockup" tone="green" />
            </div>

            <div className="mx-auto max-w-md rounded-2xl border border-slate-700/80 bg-[#040711] p-6 shadow-2xl">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-400/12 text-emerald-300">
                  <Wifi className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {config.networkName}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    Policy {config.policyVersion} · Consent Gate
                  </p>
                </div>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-200">
                {config.welcomeMessage}
              </p>

              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    Privacy Notice
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {config.privacyPolicy}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    Network Usage Policy
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {config.usagePolicy}
                  </p>
                </div>
              </div>

              {config.requireExplicitCheckbox && (
                <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={visitorAcceptedBox}
                    onChange={(e) => setVisitorAcceptedBox(e.target.checked)}
                    className="mt-0.5 accent-emerald-400"
                  />
                  <span>
                    I have read and explicitly agree to the Privacy Notice and Network Usage Policy ({config.policyVersion}).
                  </span>
                </label>
              )}

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={config.requireExplicitCheckbox && !visitorAcceptedBox}
                  onClick={() => setPreviewFeedback('accepted')}
                  className="w-full rounded-lg border border-emerald-400/40 bg-emerald-400/20 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {config.continueButtonLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFeedback('declined')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-300 hover:border-rose-400/40 hover:text-rose-200"
                >
                  {config.disconnectButtonLabel}
                </button>
              </div>

              {previewFeedback === 'accepted' && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Preview Result: Consent accepted ({config.policyVersion}). No remote screen-sharing permission granted.
                  </span>
                </div>
              )}

              {previewFeedback === 'declined' && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-200">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>
                    Preview Result: Visitor declined and remains disconnected from the network.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>
              Remote screen sharing requires separate Android app pairing and per-session MediaProjection consent.
            </span>
          </div>
        </section>
      </div>

      {/* Admin Portal Consent History (Loaded from GET /api/portal/consent-history) */}
      <section className="wg-panel rounded-xl p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Recorded Portal Consents (Admin Only)
            </h2>
            <p className="text-xs text-slate-400">
              Minimum consent records returned by `GET /api/portal/consent-history`
            </p>
          </div>
          <StatusBadge label={`${consentHistory.length} records`} tone="blue" />
        </div>
        {consentHistory.length === 0 ? (
          <p className="text-xs text-slate-400">
            No portal consent submissions recorded in this session yet (or sign in as Admin with backend running).
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Consent ID</th>
                  <th className="py-2 pr-4">Portal Session</th>
                  <th className="py-2 pr-4">Policy Version</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {consentHistory.map((item) => (
                  <tr key={item.consentId}>
                    <td className="py-2.5 pr-4 font-mono text-sky-300">
                      {item.consentId}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">
                      {item.portalSessionId}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-emerald-300">
                      {item.policyVersion}
                    </td>
                    <td className="py-2.5 pr-4">
                      <StatusBadge label={item.acceptanceStatus} tone="green" />
                    </td>
                    <td className="py-2.5 font-mono text-slate-400">
                      {item.consentTimestamp}
                    </td>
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
