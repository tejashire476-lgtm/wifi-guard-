import { useEffect } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Headphones,
  LayoutDashboard,
  Network,
  QrCode,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

export const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/devices', label: 'Connected Devices', icon: Smartphone },
  { to: '/networks', label: 'Network Management', icon: Network },
  { to: '/captive-portal', label: 'Captive Portal', icon: Wifi },
  { to: '/sessions', label: 'Device Sessions', icon: Clock },
  { to: '/analytics', label: 'Network Analytics', icon: BarChart3 },
  { to: '/security-logs', label: 'Security Logs', icon: ShieldAlert },
  { to: '/android-pairing', label: 'Android Pairing', icon: QrCode },
  { to: '/remote-support', label: 'Remote Support', icon: Headphones },
  { to: '/settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const navContent = (
    <div className="flex h-full flex-col border-r border-sky-400/15 bg-[#060b18]/95 backdrop-blur-md">
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-400/12 text-emerald-300 shadow-[0_0_16px_rgba(16,244,138,0.2)]">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">WiFi Guard</p>
            <p className="text-[10px] font-medium text-sky-300/80">
              Authorized Management
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-500">
          Navigation
        </p>
        <nav className="space-y-1" aria-label="Sidebar Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onCloseMobile}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'border border-emerald-400/30 bg-emerald-400/10 text-emerald-300 shadow-[0_0_20px_-8px_rgba(16,244,138,0.45)]'
                      : 'border border-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/70 hover:text-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-800/80 p-4">
        <div className="rounded-xl border border-sky-400/20 bg-slate-900/70 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
              <Activity className="h-3.5 w-3.5" />
              Consent-First Policy
            </span>
            <span className="font-mono text-[10px] text-slate-400">v1.2</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Explicit user authorization required for every paired device and remote session.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 lg:block">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw]">{navContent}</aside>
        </div>
      )}
    </>
  );
}
