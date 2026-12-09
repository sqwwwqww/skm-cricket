import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileBottomNav } from './MobileBottomNav';

export function AppShell({ children }) {
  const location = useLocation();
  const isOverlayRoute =
    location.pathname === '/overlay' ||
    location.pathname === '/overlay/' ||
    location.pathname === '/overlay/live' ||
    location.pathname === '/overlay/live/' ||
    /^\/matches\/[^/]+\/overlay\/?$/.test(location.pathname);

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('skm_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem('skm_sidebar_collapsed', String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  if (isOverlayRoute) {
    return (
      <main className="w-screen h-screen bg-transparent overflow-hidden">
        {children}
      </main>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] flex bg-surface-page text-ink transition-colors duration-200">
      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar onOpenMobileNav={() => setMobileOpen(true)} />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
        <MobileBottomNav onOpenMore={() => setMobileOpen(true)} />
      </div>
    </div>
  );
}
