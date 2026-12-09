import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, CalendarDays, Users, TrendingUp, Menu } from 'lucide-react';
import { useCricketData } from '../../context/DataContext';

const MOBILE_TABS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/matches', label: 'Matches', icon: CalendarDays },
  { to: '/players', label: 'Players', icon: Users },
  { to: '/batting', label: 'Batting', icon: TrendingUp },
];

export function MobileBottomNav({ onOpenMore }) {
  const { liveMatchCount } = useCricketData();

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--skm-topbar-bg)] backdrop-blur-md border-t border-[var(--skm-topbar-border)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <div className="grid grid-cols-5 h-16 px-1">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `group relative flex flex-col items-center justify-center gap-0.5 pt-1 text-[11px] font-semibold transition-colors ${
                  isActive ? 'text-accent-text' : 'text-ink-muted hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-6 rounded-full bg-accent"
                      aria-hidden="true"
                    />
                  )}
                  <div
                    className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-colors duration-200 ${
                      isActive ? 'bg-accent/15 text-accent-text' : 'group-hover:bg-surface-hover'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                    {tab.to === '/matches' && liveMatchCount > 0 && (
                      <span className="absolute top-0.5 right-2 flex h-2 w-2" aria-hidden="true">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500 ring-1 ring-[var(--skm-surface)]" />
                      </span>
                    )}
                  </div>
                  <span className="truncate max-w-full px-1">{tab.label}</span>
                </>
              )}
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-label="Open more navigation links"
          className="group relative flex flex-col items-center justify-center gap-0.5 pt-1 text-[11px] font-semibold text-ink-muted hover:text-ink transition-colors"
        >
          <div className="flex items-center justify-center w-11 h-7 rounded-full group-hover:bg-surface-hover transition-colors duration-200">
            <Menu className="w-[18px] h-[18px]" />
          </div>
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}
