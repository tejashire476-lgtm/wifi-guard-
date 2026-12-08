import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Menu,
  Search,
  Shield,
  UserCheck,
} from 'lucide-react';
import { DEMO_NOTIFICATIONS } from '../data/demoData';

interface TopNavbarProps {
  onOpenMobileMenu: () => void;
}

export function TopNavbar({ onOpenMobileMenu }: TopNavbarProps) {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState(DEMO_NOTIFICATIONS);

  const unreadCount = notifications.filter((n) => !n.read).length;

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchValue.trim();
    if (!q) return;
    navigate(`/devices?q=${encodeURIComponent(q)}`);
  }

  function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-sky-400/15 bg-[#060b18]/90 px-4 backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg border border-slate-800 bg-slate-900/80 p-2 text-slate-300 hover:border-sky-400/40 hover:text-white lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Mobile/Tablet Logo Indicator */}
        <div className="flex items-center gap-2 lg:hidden">
          <Shield className="h-5 w-5 text-emerald-400" />
          <span className="text-sm font-semibold text-white">WiFi Guard</span>
        </div>

        {/* Global Search */}
        <form onSubmit={handleSearchSubmit} className="hidden sm:block">
          <div className="relative w-64 md:w-80">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search device, IP, MAC..."
              aria-label="Global device search"
              className="w-full rounded-lg border border-slate-800 bg-slate-900/80 py-1.5 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
            />
          </div>
        </form>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* System Status Indicator */}
        <div
          className="hidden items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/8 px-3 py-1 text-xs md:flex"
          title="Phase 2 UI Preview Mode — No live router or database connected"
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10f48a]" />
          <span className="font-medium text-emerald-300">System: UI Preview</span>
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((o) => !o);
              setProfileOpen(false);
            }}
            className="relative rounded-lg border border-slate-800 bg-slate-900/80 p-2 text-slate-300 transition hover:border-sky-400/40 hover:text-white"
            aria-label="Toggle notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-bold text-slate-950">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="wg-panel absolute right-0 mt-2 w-80 rounded-xl p-3 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-semibold text-white">
                  Notifications (Preview)
                </span>
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] text-sky-300 hover:underline"
                >
                  Mark all read
                </button>
              </div>
              <div className="mt-2 space-y-2">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-lg border p-2.5 text-xs ${
                      n.read
                        ? 'border-slate-800/70 bg-slate-900/40 text-slate-400'
                        : 'border-sky-400/25 bg-sky-500/8 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{n.title}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {n.timestamp}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {n.message}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Admin Profile */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((o) => !o);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-left transition hover:border-sky-400/40"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-sky-400/30 bg-sky-400/15 text-xs font-semibold text-sky-300">
              TA
            </div>
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-white">Tejas (Admin)</p>
              <p className="font-mono text-[10px] text-slate-400">Local Preview</p>
            </div>
          </button>

          {profileOpen && (
            <div className="wg-panel absolute right-0 mt-2 w-60 rounded-xl p-3 text-xs shadow-2xl">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <UserCheck className="h-4 w-4 text-emerald-400" />
                <div>
                  <p className="font-semibold text-white">Administrator</p>
                  <p className="text-[11px] text-slate-400">
                    Supabase Auth connects in Phase 4
                  </p>
                </div>
              </div>
              <div className="mt-2.5 space-y-1.5 text-[11px] text-slate-300">
                <div className="flex items-center gap-1.5 text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  No secrets stored in browser
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    navigate('/settings');
                  }}
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-center font-medium text-slate-200 hover:border-sky-400/40 hover:text-white"
                >
                  Open Security Settings
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
