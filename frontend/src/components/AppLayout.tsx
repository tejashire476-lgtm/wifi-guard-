import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopNavbar } from './TopNavbar';

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="wg-grid-bg flex min-h-screen bg-[#050814] text-slate-100">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopNavbar onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          <Outlet />
        </main>
        <footer className="border-t border-slate-800/70 px-4 py-3 text-center text-[11px] text-slate-400 sm:px-6">
          WiFi Guard — Network Visibility. Device Security. User-Controlled Protection.
        </footer>
      </div>
    </div>
  );
}
