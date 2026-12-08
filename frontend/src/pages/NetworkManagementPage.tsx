import { useState } from 'react';
import { Lock, Network, Plus, Router, ShieldCheck, Trash2, X } from 'lucide-react';
import { DemoBanner } from '../components/DemoBanner';
import { PageHeader } from '../components/PageHeader';
import { RouterIntegrationPanel } from '../components/RouterIntegrationPanel';
import { EmptyState, LoadingState } from '../components/StateViews';
import { StatusBadge } from '../components/StatusBadge';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { DEMO_NETWORKS } from '../data/demoData';
import { useCloudResource } from '../hooks/useCloudResource';
import {
  createWifiNetwork,
  deleteWifiNetwork,
  fetchWifiNetworks,
} from '../services/supabaseDataService';
import type { DemoNetwork } from '../types';

export function NetworkManagementPage() {
  const { user, isConfigured, setAuthModalOpen } = useSupabaseAuth();
  const {
    data: networks,
    setData: setNetworks,
    isLive,
    loading,
    error,
  } = useCloudResource(fetchWifiNetworks, DEMO_NETWORKS);

  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [ssid, setSsid] = useState('');
  const [routerModel, setRouterModel] = useState('OpenWrt 23.05 Compatible');
  const [routerIp, setRouterIp] = useState('192.168.40.1');
  const [subnetCidr, setSubnetCidr] = useState('192.168.40.0/24');
  const [integrationMode, setIntegrationMode] =
    useState<DemoNetwork['integrationMode']>('OpenWrt ubus (HTTPS)');
  const [captivePortalEnabled, setCaptivePortalEnabled] = useState(true);

  async function handleAddNetwork(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !routerIp.trim()) return;
    setActionError(null);

    if (isConfigured && user) {
      setSaving(true);
      try {
        const created = await createWifiNetwork(user.id, {
          name: name.trim(),
          ssid: ssid.trim() || name.trim(),
          routerModel: routerModel.trim(),
          gatewayIp: routerIp.trim(),
          subnetCidr: subnetCidr.trim(),
          integrationMode,
          captivePortalEnabled,
        });
        setNetworks((prev) => [created, ...prev]);
        setName('');
        setSsid('');
        setShowAddForm(false);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Failed to save network to Supabase.'
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    const previewNetwork: DemoNetwork = {
      id: `net-0${networks.length + 1}`,
      name: name.trim(),
      ssid: ssid.trim() || name.trim(),
      routerModel: routerModel.trim(),
      routerIp: routerIp.trim(),
      subnetCidr: subnetCidr.trim(),
      integrationMode,
      integrationStatus: 'Not Configured',
      dhcpStatus: 'Standby',
      lastSync: 'Local UI Draft (Not Synced)',
      configStatus: 'Draft',
      captivePortalEnabled,
    };

    setNetworks((prev) => [previewNetwork, ...prev]);
    setName('');
    setSsid('');
    setShowAddForm(false);
  }

  async function handleDeleteNetwork(networkId: string) {
    setActionError(null);
    if (isLive) {
      try {
        await deleteWifiNetwork(networkId);
        setNetworks((prev) => prev.filter((n) => n.id !== networkId));
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Failed to delete network.'
        );
      }
      return;
    }
    setNetworks((prev) => prev.filter((n) => n.id !== networkId));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Management"
        subtitle="Manage administrator-owned OpenWrt networks and OpenNDS integration readiness."
        actions={
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-400/12 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/20"
          >
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAddForm ? 'Close Form' : 'Add Network'}
          </button>
        }
      />

      <DemoBanner isLiveData={isLive} />

      <RouterIntegrationPanel />

      <div className="flex items-start gap-3 rounded-xl border border-emerald-400/25 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-100">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <p className="leading-relaxed">
          <strong>Credential Isolation Policy:</strong> This dashboard registers network metadata only. Router SSH keys and <code className="font-mono">ubus</code> credentials remain strictly on the backend server via <code className="font-mono">.env</code> configuration.
        </p>
      </div>

      {(error || actionError) && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-400/10 px-4 py-3 text-xs text-rose-200">
          {actionError ?? error}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={handleAddNetwork}
          className="wg-panel-glow space-y-4 rounded-xl p-5"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Router className="h-4 w-4 text-emerald-400" />
              {isConfigured && user
                ? 'Register Wi-Fi Network (Persisted to Supabase)'
                : 'Register Wi-Fi Network (UI Preview Only)'}
            </h2>
            {!user && isConfigured && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="text-[11px] font-medium text-sky-300 hover:underline"
              >
                Sign in to save to Supabase
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Network Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Office-OpenWrt-VLAN"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Broadcast SSID
              </label>
              <input
                type="text"
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                placeholder="e.g., WiFiGuard-Staff"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Router Model
              </label>
              <input
                type="text"
                value={routerModel}
                onChange={(e) => setRouterModel(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Router Gateway IP *
              </label>
              <input
                type="text"
                required
                value={routerIp}
                onChange={(e) => setRouterIp(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-sky-300 focus:border-emerald-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Subnet CIDR *
              </label>
              <input
                type="text"
                required
                value={subnetCidr}
                onChange={(e) => setSubnetCidr(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 focus:border-emerald-400/50 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Backend Integration Mode
              </label>
              <select
                value={integrationMode}
                onChange={(e) =>
                  setIntegrationMode(e.target.value as DemoNetwork['integrationMode'])
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-400/50 focus:outline-none"
              >
                <option value="OpenWrt ubus (HTTPS)">OpenWrt ubus (HTTPS)</option>
                <option value="OpenWrt SSH Key">OpenWrt SSH Key</option>
                <option value="OpenNDS + OpenWrt">OpenNDS + OpenWrt</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 pt-2 sm:flex-row sm:items-center">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={captivePortalEnabled}
                onChange={(e) => setCaptivePortalEnabled(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 accent-emerald-400"
              />
              Enable OpenNDS Captive Portal Consent Gate
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/25 disabled:opacity-50"
              >
                {saving
                  ? 'Saving to Supabase...'
                  : isConfigured && user
                    ? 'Save Network to Cloud'
                    : 'Add Preview Network'}
              </button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState message="Loading networks from Supabase..." />
      ) : networks.length === 0 ? (
        <EmptyState
          title="No networks registered in your Supabase account yet"
          description="Click 'Add Network' above to register your first authorized OpenWrt network and verify persistence."
          action={
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-4 py-2 text-xs font-semibold text-emerald-300"
            >
              Add First Network
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {networks.map((net) => (
            <article
              key={net.id}
              className="wg-panel flex flex-col justify-between rounded-xl p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/25 bg-sky-400/10 text-sky-300">
                      <Network className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{net.name}</h3>
                      <p className="text-[11px] text-slate-400">SSID: {net.ssid}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge
                      label={net.configStatus}
                      tone={
                        net.configStatus === 'Valid'
                          ? 'green'
                          : net.configStatus === 'Draft'
                            ? 'amber'
                            : 'rose'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => void handleDeleteNetwork(net.id)}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      title="Delete network"
                      aria-label={`Delete ${net.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <dl className="mt-4 space-y-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Router Model</dt>
                    <dd className="text-right text-slate-200">{net.routerModel}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Router IP</dt>
                    <dd className="font-mono text-sky-300">{net.routerIp}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Integration Status</dt>
                    <dd>
                      <StatusBadge
                        label={net.integrationStatus}
                        tone={
                          net.integrationStatus === 'Preview Ready'
                            ? 'green'
                            : net.integrationStatus === 'Awaiting Phase 5'
                              ? 'blue'
                              : 'slate'
                        }
                      />
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">DHCP Status</dt>
                    <dd className="text-slate-200">{net.dhcpStatus}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-400">Last Synchronization</dt>
                    <dd className="text-right font-mono text-[11px] text-slate-400">
                      {net.lastSync}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3 text-[11px] text-slate-400">
                <span>{net.integrationMode}</span>
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {net.captivePortalEnabled ? 'OpenNDS Enabled' : 'Direct LAN'}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
