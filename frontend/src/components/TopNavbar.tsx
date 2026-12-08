import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Database,
  LogIn,
  LogOut,
  Menu,
  Radio,
  Search,
  Server,
  Shield,
  UserCheck,
} from 'lucide-react';
import { useSupabaseAuth } from '../context/SupabaseAuthContext';
import { DEMO_NOTIFICATIONS } from '../data/demoData';
import {
  fetchNotifications,
  markNotificationRead,
} from '../services/backendApiClient';

interface TopNavbarProps {
  onOpenMobileMenu: () => void;
}

export function TopNavbar({ onOpenMobileMenu }: TopNavbarProps) {
  const navigate = useNavigate();
  const {
    user,
    session,
    connectionState,
    backendOnline,
    backendUser,
    wsStatus,
    wsEvents,
    sessionExpiredNotice,
    setAuthModalOpen,
    signOut,
  } = useSupabaseAuth();
  const [searchValue, setSearchValue] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState(DEMO_NOTIFICATIONS);

  useEffect(() => {
    const token = session?.access_token;
    if (!token || !backendOnline) {
      setNotifications(DEMO_NOTIFICATIONS);
      return;
    }
    let active = true;
    void fetchNotifications(token)
      .then((res) => {
        if (!active) return;
        setNotifications(
          res.items.map((n) => ({
            id: n.id,
            title: n.title,
            message: n.message,
            timestamp: new Date(n.createdAt).toLocaleTimeString(),
            severity:
              n.severity === 'CRITICAL' || n.severity === 'HIGH'
                ? 'critical'
                : n.severity === 'MEDIUM'
                  ? 'warning'
                  : 'info',
            read: n.read,
          }))
        );
      })
      .catch(() => {
        if (active) setNotifications(DEMO_NOTIFICATIONS);
      });
    return () => {
      active = false;
    };
  }, [session?.access_token, backendOnline, wsEvents]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchValue.trim();
    if (!q) return;
    navigate(`/devices?q=${encodeURIComponent(q)}`);
  }

  async function markAllRead() {
    const token = session?.access_token;
    if (token && backendOnline) {
      for (const n of notifications.filter((item) => !item.read)) {
        try {
          await markNotificationRead(token, n.id);
        } catch {
          // ignore
        }
      }
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  const statusMeta =
    connectionState === 'connected'
      ? {
          label: 'Supabase: Connected',
          dotClass: 'bg-emerald-400 shadow-[0_0_8px_#10f48a]',
          pillClass: 'border-emerald-400/25 bg-emerald-400/8 text-emerald-300',
        }
      : connectionState === 'signed_out'
        ? {
            label: 'Supabase: Sign In',
            dotClass: 'bg-sky-400',
            pillClass: 'border-sky-400/25 bg-sky-400/8 text-sky-300',
          }
        : connectionState === 'schema_error'
          ? {
              label: 'Supabase: Schema/RLS Pending',
              dotClass: 'bg-amber-400',
              pillClass: 'border-amber-400/25 bg-amber-400/8 text-amber-300',
            }
          : {
              label: 'Supabase: Key Missing',
              dotClass: 'bg-amber-400',
              pillClass: 'border-amber-400/25 bg-amber-400/8 text-amber-300',
            };

  const userInitials = user?.email ? user.email.slice(0, 2).toUpperCase() : 'WG';

  return (
    <>
      {sessionExpiredNotice && (
        <div className="border-b border-rose-400/35 bg-rose-500/15 px-4 py-2 text-center text-xs text-rose-200">
          {sessionExpiredNotice}
        </div>
      )}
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

          <div className="flex items-center gap-2 lg:hidden">
            <Shield className="h-5 w-5 text-emerald-400" />
            <span className="text-sm font-semibold text-white">WiFi Guard</span>
          </div>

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

        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Backend API & Socket.IO Status Indicator */}
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] xl:flex ${
              backendOnline
                ? 'border-emerald-400/25 bg-emerald-400/8 text-emerald-300'
                : 'border-slate-700 bg-slate-900/70 text-slate-400'
            }`}
            title="Express Backend & Socket.IO Connection Status"
          >
            <Server className="h-3 w-3" />
            <span>{backendOnline ? 'API: Online' : 'API: Offline'}</span>
            <Radio
              className={`h-3 w-3 ${
                wsStatus === 'connected' ? 'text-emerald-400' : 'text-slate-500'
              }`}
            />
          </button>

          {/* Supabase Status Indicator */}
          <button
            type="button"
            onClick={() =>
              connectionState === 'signed_out'
                ? setAuthModalOpen(true)
                : navigate('/settings')
            }
            className={`hidden items-center gap-2 rounded-full border px-3 py-1 text-xs transition hover:brightness-110 md:flex ${statusMeta.pillClass}`}
            title="Click to inspect Supabase connection or sign in"
          >
            <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
            <Database className="h-3 w-3" />
            <span className="font-medium">{statusMeta.label}</span>
          </button>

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
              aria-expanded={notifOpen}
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[10px] font-bold text-slate-950">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="wg-panel absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl p-3 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-semibold text-white">
                    Notifications
                  </span>
                  <button
                    type="button"
                    onClick={() => void markAllRead()}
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

          {/* Admin Profile / Auth */}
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
                {userInitials}
              </div>
              <div className="hidden sm:block">
                <p className="max-w-[130px] truncate text-xs font-medium text-white">
                  {user?.email ?? 'Admin Preview'}
                </p>
                <p className="font-mono text-[10px] text-slate-400">
                  {backendUser
                    ? `Role: ${backendUser.role}`
                    : user
                      ? 'Authenticated'
                      : 'Not Signed In'}
                </p>
              </div>
            </button>

            {profileOpen && (
              <div className="wg-panel absolute right-0 mt-2 w-64 rounded-xl p-3 text-xs shadow-2xl">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                  <UserCheck className="h-4 w-4 text-emerald-400" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {user?.email ?? 'Guest Preview Mode'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {backendUser
                        ? `Server Role: ${backendUser.role}`
                        : user
                          ? 'RLS Auth Active'
                          : 'Sign in for Backend & Cloud'}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 space-y-2 text-[11px] text-slate-300">
                  <div className="flex items-center gap-1.5 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Secret keys isolated server-side
                  </div>
                  {user ? (
                    <button
                      type="button"
                      onClick={async () => {
                        setProfileOpen(false);
                        await signOut();
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-400/10 px-3 py-1.5 font-medium text-rose-200 hover:bg-rose-400/20"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign Out
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setAuthModalOpen(true);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-400/12 px-3 py-1.5 font-medium text-emerald-200 hover:bg-emerald-400/20"
                    >
                      <LogIn className="h-3.5 w-3.5" /> Sign In / Register
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-center font-medium text-slate-200 hover:border-sky-400/40 hover:text-white"
                  >
                    Backend &amp; Security Settings
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
