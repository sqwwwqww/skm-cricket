import React, { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  TrendingUp,
  Target,
  Shield,
  Flag,
  CalendarDays,
  Trophy,
  Award,
  Medal,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { useCricketData } from '../../context/DataContext';

export const NAV_GROUPS = [
  {
    id: 'analytics',
    label: 'Analytics',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/players', label: 'Players', icon: Users },
      { to: '/batting', label: 'Batting Statistics', icon: TrendingUp },
      { to: '/bowling', label: 'Bowling Statistics', icon: Target },
      { to: '/fielding', label: 'Fielding Statistics', icon: Shield },
    ],
  },
  {
    id: 'competition',
    label: 'Competition',
    items: [
      { to: '/teams', label: 'Teams', icon: Flag },
      { to: '/matches', label: 'Matches', icon: CalendarDays },
      { to: '/seasons', label: 'Seasons', icon: Trophy },
    ],
  },
  {
    id: 'highlights',
    label: 'Highlights',
    items: [
      { to: '/leaderboards', label: 'Leaderboards', icon: Award },
      { to: '/records', label: 'Records', icon: Medal },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [{ to: '/settings', label: 'Settings', icon: Settings }],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

export function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const { liveMatchCount } = useCricketData();
  const isCollapsed = collapsed && !mobileOpen;

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, setMobileOpen]);

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Sidebar"
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen h-[100dvh] bg-[var(--skm-sidebar-bg)] text-[var(--skm-sidebar-text)] flex flex-col border-r border-[var(--skm-sidebar-border)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 ${
          collapsed ? 'lg:w-[80px]' : 'lg:w-[264px]'
        } ${mobileOpen ? 'translate-x-0 w-[280px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Top Header: Centered SKM emblem + toggle when collapsed; full brand + toggle when expanded */}
        <div
          className={`h-[72px] flex items-center border-b border-[var(--skm-sidebar-border)] shrink-0 ${
            isCollapsed ? 'justify-center px-1.5 gap-1.5' : 'justify-between px-3.5 gap-2.5'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`rounded-xl bg-accent text-accent-contrast font-display font-extrabold flex items-center justify-center shadow-lg shrink-0 select-none transition-all duration-200 ${
                isCollapsed ? 'w-8 h-8 rounded-lg text-[11px] tracking-tight' : 'w-9 h-9 text-sm'
              }`}
              style={{ boxShadow: '0 8px 20px -4px rgb(var(--skm-accent-rgb) / 0.35)' }}
            >
              SKM
            </div>

            {!isCollapsed && (
              <div className="min-w-0 animate-fade-in">
                <div className="font-display font-bold text-[15px] text-[var(--skm-sidebar-text)] tracking-tight truncate">
                  SKM Cricket
                </div>
                <div className="text-xs text-[var(--skm-accent)] opacity-95 font-medium truncate">
                  Society Analytics
                </div>
              </div>
            )}
          </div>

          {/* Desktop Collapse / Expand Toggle */}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className={`hidden lg:inline-flex items-center justify-center bg-white/10 hover:bg-white/15 text-[var(--skm-sidebar-text)] transition-colors shrink-0 border border-white/10 ${
              isCollapsed ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl'
            }`}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4 text-[var(--skm-accent)]" />
            ) : (
              <PanelLeftClose className="w-[18px] h-[18px] text-[var(--skm-accent)]" />
            )}
          </button>

          {/* Mobile Close Button */}
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/10 text-[var(--skm-sidebar-text)] hover:bg-white/15 shrink-0 border border-white/10"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav
          aria-label="Main Navigation"
          className={`flex-1 ${
            isCollapsed ? 'overflow-visible py-3 px-2.5 space-y-1' : 'overflow-y-auto py-3.5 px-3 space-y-3.5'
          }`}
        >
          {NAV_GROUPS.map((group, groupIdx) => (
            <div key={group.id}>
              {!isCollapsed ? (
                <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--skm-sidebar-text-muted)]/75 select-none">
                  {group.label}
                </div>
              ) : (
                groupIdx > 0 && (
                  <div
                    className="my-2 mx-2.5 h-px bg-[var(--skm-sidebar-border)]"
                    role="separator"
                    aria-hidden="true"
                  />
                )
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isMatches = item.to === '/matches';
                  const hasLive = isMatches && liveMatchCount > 0;

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      aria-label={isCollapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `group relative flex items-center gap-3 rounded-xl text-sm font-medium transition-all duration-200 ${
                          isActive
                            ? 'bg-[var(--skm-sidebar-active-bg)] text-[var(--skm-sidebar-active-text)] shadow-[inset_0_0_0_1px_rgb(var(--skm-accent-rgb)/0.3)]'
                            : 'text-[var(--skm-sidebar-text)]/85 hover:text-[var(--skm-sidebar-text)] hover:bg-[var(--skm-sidebar-hover)]'
                        } ${isCollapsed ? 'justify-center px-0 py-2' : 'px-3.5 py-2.5'}`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full"
                              style={{ backgroundColor: 'var(--skm-sidebar-active-text)' }}
                              aria-hidden="true"
                            />
                          )}

                          <div className="relative flex items-center justify-center shrink-0">
                            <Icon
                              className={`w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                                isActive
                                  ? 'text-[var(--skm-sidebar-active-text)]'
                                  : 'text-[var(--skm-sidebar-text-muted)] group-hover:text-[var(--skm-sidebar-text)]'
                              }`}
                            />
                            {isCollapsed && hasLive && (
                              <span
                                className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                                aria-hidden="true"
                              >
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 ring-2 ring-[var(--skm-sidebar-bg)]" />
                              </span>
                            )}
                          </div>

                          {!isCollapsed && (
                            <span className="truncate flex-1 flex items-center justify-between gap-2">
                              <span className="truncate">{item.label}</span>
                              {hasLive && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide shrink-0 shadow-sm"
                                  style={{
                                    backgroundColor: 'var(--skm-sidebar-badge-bg, #E11D48)',
                                    color: 'var(--skm-sidebar-badge-text, #FFFFFF)',
                                  }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full animate-ping"
                                    style={{
                                      backgroundColor: 'var(--skm-sidebar-badge-text, #FFFFFF)',
                                    }}
                                  />
                                  LIVE
                                </span>
                              )}
                            </span>
                          )}

                          {/* Custom styled hover/focus tooltip when sidebar is collapsed */}
                          {isCollapsed && (
                            <span
                              role="tooltip"
                              className="pointer-events-none hidden lg:flex items-center gap-2 absolute left-full top-1/2 -translate-y-1/2 ml-3 z-[60] px-2.5 py-1.5 rounded-lg bg-[var(--skm-sidebar-bg)] text-[var(--skm-sidebar-text)] border border-[var(--skm-sidebar-border)] shadow-xl shadow-black/30 text-xs font-semibold whitespace-nowrap opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-all duration-150"
                            >
                              <span>{item.label}</span>
                              {hasLive && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold"
                                  style={{
                                    backgroundColor: 'var(--skm-sidebar-badge-bg, #E11D48)',
                                    color: 'var(--skm-sidebar-badge-text, #FFFFFF)',
                                  }}
                                >
                                  {liveMatchCount} LIVE
                                </span>
                              )}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {!isCollapsed && (
          <div className="px-4 py-3 border-t border-[var(--skm-sidebar-border)] text-xs text-[var(--skm-sidebar-text-muted)] font-medium shrink-0">
            v1.1 • Supabase Live
          </div>
        )}
      </aside>
    </>
  );
}
