import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Menu,
  Search,
  Bell,
  ShieldCheck,
  User,
  Calendar,
  Layers,
  X,
  AlertTriangle,
  Users,
  Flag,
  Trophy,
  CalendarDays,
  Sun,
  Moon,
} from 'lucide-react';
import { useCricketData } from '../../context/DataContext';
import { useFilters } from '../../context/FilterContext';
import { useTheme } from '../../context/ThemeContext';
import { compareSeasonsNewestFirst } from '../../lib/seasonUtils';
import { ThemeSelector } from '../ui/ThemeSelector';

export function Topbar({ onOpenMobileNav }) {
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const {
    seasons,
    categories,
    players,
    teams,
    matches,
    openFlagsCount,
    pendingDuplicatesCount,
    session,
  } = useCricketData();

  const {
    seasonId,
    setSeasonId,
    categoryId,
    setCategoryId,
    searchQuery,
    setSearchQuery,
  } = useFilters();

  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [notifOpen, setNotifOpen] = useState(false);

  const searchRef = useRef(null);
  const searchContainerRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onMouseDownOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setSearchOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onMouseDownOutside);
    return () => document.removeEventListener('mousedown', onMouseDownOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return {
      players: players.filter((p) => p.full_name.toLowerCase().includes(q)).slice(0, 5),
      teams: teams.filter((t) => t.name.toLowerCase().includes(q)).slice(0, 4),
      seasons: seasons
        .filter((s) => s.display_name.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
        .slice(0, 4),
      matches: matches.filter((m) => m.title.toLowerCase().includes(q)).slice(0, 4),
    };
  }, [searchQuery, players, teams, seasons, matches]);

  const closeSearch = (clear = false) => {
    if (clear) setSearchQuery('');
    setSearchOpen(false);
    setActiveIndex(-1);
  };

  const flatSearchItems = useMemo(() => {
    if (!searchResults) return [];
    const items = [];
    searchResults.players.forEach((p) => {
      items.push({
        id: `player-${p.id}`,
        group: 'players',
        label: p.full_name,
        trailing: 'Profile →',
        onSelect: () => {
          navigate(`/players/${p.id}`);
          closeSearch(true);
        },
      });
    });
    searchResults.teams.forEach((t) => {
      items.push({
        id: `team-${t.id}`,
        group: 'teams',
        label: t.name,
        onSelect: () => {
          navigate(`/teams?team=${t.id}`);
          closeSearch(true);
        },
      });
    });
    searchResults.seasons.forEach((s) => {
      items.push({
        id: `season-${s.id}`,
        group: 'seasons',
        label: s.display_name,
        onSelect: () => {
          setSeasonId(s.id);
          navigate('/seasons');
          closeSearch(true);
        },
      });
    });
    searchResults.matches.forEach((m) => {
      items.push({
        id: `match-${m.id}`,
        group: 'matches',
        label: m.title,
        onSelect: () => {
          navigate(`/matches?match=${m.id}`);
          closeSearch(true);
        },
      });
    });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchResults, navigate, setSeasonId]);

  const isDropdownOpen = searchOpen && searchQuery.trim() !== '';
  const hasResults = flatSearchItems.length > 0;

  useEffect(() => {
    setActiveIndex(-1);
  }, [searchQuery]);

  useEffect(() => {
    if (!isDropdownOpen || activeIndex < 0 || !flatSearchItems[activeIndex]) return;
    const el = document.getElementById(`search-option-${flatSearchItems[activeIndex].id}`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isDropdownOpen, flatSearchItems]);

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (isDropdownOpen) {
        e.preventDefault();
        closeSearch(false);
      } else {
        searchRef.current?.blur();
      }
      return;
    }

    if (!searchQuery.trim()) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!searchOpen) setSearchOpen(true);
      if (flatSearchItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatSearchItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!searchOpen) setSearchOpen(true);
      if (flatSearchItems.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? flatSearchItems.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && isDropdownOpen && activeIndex >= 0 && flatSearchItems[activeIndex]) {
      e.preventDefault();
      flatSearchItems[activeIndex].onSelect();
    }
  };

  const totalNotifs = openFlagsCount + pendingDuplicatesCount;
  const sortedSeasons = useMemo(
    () => [...seasons].sort(compareSeasonsNewestFirst),
    [seasons]
  );

  const groupedSections = useMemo(() => {
    if (!hasResults) return [];
    const meta = {
      players: { title: 'Players', Icon: Users },
      teams: { title: 'Teams', Icon: Flag },
      seasons: { title: 'Seasons', Icon: Trophy },
      matches: { title: 'Matches', Icon: CalendarDays },
    };
    const sections = [];
    let cursor = 0;
    ['players', 'teams', 'seasons', 'matches'].forEach((key) => {
      const slice = flatSearchItems.filter((item) => item.group === key);
      if (slice.length > 0) {
        sections.push({
          key,
          ...meta[key],
          items: slice.map((item) => ({ ...item, flatIdx: cursor++ })),
        });
      }
    });
    return sections;
  }, [flatSearchItems, hasResults]);

  const activeOptionId =
    isDropdownOpen && activeIndex >= 0 && flatSearchItems[activeIndex]
      ? `search-option-${flatSearchItems[activeIndex].id}`
      : undefined;

  return (
    <header className="sticky top-0 z-30 bg-[var(--skm-topbar-bg)] backdrop-blur-md border-b border-[var(--skm-topbar-border)] transition-colors">
      <div className="min-h-[68px] xl:min-h-[72px] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2.5 py-2 xl:py-2.5">
        {/* Left: Mobile Menu + Society Title */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 -ml-1 rounded-xl text-ink hover:bg-surface-hover"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-accent animate-pulse-soft shrink-0" />
            <span className="font-display font-bold text-ink text-base tracking-tight whitespace-nowrap">
              SKM <span className="hidden 2xl:inline">Society </span>Cricket
            </span>
            <span className="hidden 2xl:inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--skm-badge-bg)] text-[var(--skm-badge-text)] border border-accent/25">
              Official Archive
            </span>
          </div>
        </div>

        {/* Center: Season & Category Selectors + Global Search */}
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 basis-full w-full xl:w-auto xl:basis-auto xl:flex-1 justify-end xl:justify-center order-3 xl:order-2 min-w-0">
          {/* Season Selector */}
          <div className="relative hidden sm:flex items-center shrink-0">
            <Calendar className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none" />
            <select
              value={seasonId}
              onChange={(e) => setSeasonId(e.target.value)}
              aria-label="Select Season"
              className="h-10 max-w-[160px] xl:max-w-[140px] 2xl:max-w-[170px] truncate pl-9 pr-8 bg-surface-muted hover:bg-surface-hover border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors cursor-pointer"
            >
              <option value="all">All Seasons</option>
              {sortedSeasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.display_name} ({s.year || 'N/A'})
                </option>
              ))}
            </select>
          </div>

          {/* Compact Category Selector for md–lg viewports (768px–1279px) */}
          <div className="relative hidden md:flex xl:hidden items-center shrink-0">
            <Layers className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none" />
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Select Category"
              className="h-10 max-w-[148px] truncate pl-9 pr-8 bg-surface-muted hover:bg-surface-hover border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-colors cursor-pointer"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id} disabled={!cat.is_active}>
                  {cat.name} {!cat.is_active ? '(Inactive)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Category Pill Bar for xl+ viewports */}
          <div
            role="group"
            aria-label="Filter by category"
            className="hidden xl:flex items-center bg-surface-muted p-1 rounded-xl border border-line h-10 shrink-0"
          >
            <button
              type="button"
              onClick={() => setCategoryId('all')}
              aria-pressed={categoryId === 'all'}
              className={`px-2 2xl:px-2.5 py-1 rounded-lg text-xs 2xl:text-sm font-medium transition-all ${
                categoryId === 'all'
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              All
            </button>
            {categories.map((cat) => {
              const disabled = !cat.is_active;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => !disabled && setCategoryId(cat.id)}
                  disabled={disabled}
                  aria-pressed={categoryId === cat.id}
                  title={
                    disabled
                      ? `${cat.name} division activates once data is imported`
                      : `Filter ${cat.name}`
                  }
                  className={`px-2 2xl:px-2.5 py-1 rounded-lg text-xs 2xl:text-sm font-medium transition-all flex items-center gap-1.5 ${
                    categoryId === cat.id
                      ? 'bg-accent text-accent-contrast shadow-sm'
                      : disabled
                        ? 'text-ink-muted/50 cursor-not-allowed opacity-60'
                        : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>

          {/* Global Search */}
          <div
            ref={searchContainerRef}
            className="relative flex-1 min-w-[140px] xl:min-w-[160px] xl:max-w-[230px] 2xl:max-w-[260px]"
            onBlur={(e) => {
              if (!searchContainerRef.current?.contains(e.relatedTarget)) {
                setSearchOpen(false);
                setActiveIndex(-1);
              }
            }}
          >
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-label="Global search"
              aria-expanded={isDropdownOpen}
              aria-controls="global-search-listbox"
              aria-autocomplete="list"
              aria-activedescendant={activeOptionId}
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={handleSearchKeyDown}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search players, teams..."
              className="w-full h-10 pl-9 pr-8 2xl:pr-[72px] bg-surface-muted focus:bg-surface border border-line rounded-xl text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveIndex(-1);
                  searchRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <kbd className="hidden 2xl:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[11px] font-mono text-ink-muted bg-surface border border-line rounded pointer-events-none">
                Ctrl K
              </kbd>
            )}

            {/* Global Search Dropdown */}
            {isDropdownOpen && (
              <div
                id="global-search-listbox"
                role="listbox"
                aria-label="Global search results"
                className="absolute left-0 right-0 top-full mt-2 bg-surface border border-line rounded-xl shadow-xl shadow-black/15 dark:shadow-black/45 overflow-hidden z-50 max-h-96 overflow-y-auto animate-fade-in"
              >
                {!hasResults ? (
                  <div className="p-4 text-sm text-ink-muted text-center">
                    No results found for "{searchQuery}"
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {groupedSections.map((section) => {
                      const SectionIcon = section.Icon;
                      return (
                        <div key={section.key} className="p-2">
                          <div className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                            <SectionIcon className="w-3.5 h-3.5" /> {section.title}
                          </div>
                          {section.items.map((item) => {
                            const isSelected = item.flatIdx === activeIndex;
                            return (
                              <button
                                key={item.id}
                                id={`search-option-${item.id}`}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onMouseDown={(e) => e.preventDefault()}
                                onMouseEnter={() => setActiveIndex(item.flatIdx)}
                                onClick={item.onSelect}
                                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center justify-between gap-2 ${
                                  isSelected
                                    ? 'bg-accent/15 text-accent-text'
                                    : 'text-ink hover:bg-accent/10 hover:text-accent-text'
                                }`}
                              >
                                <span className="truncate">{item.label}</span>
                                {item.trailing && (
                                  <span className="text-xs text-ink-muted shrink-0">
                                    {item.trailing}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Color Theme Selector, Dark Mode Toggle, Notifications & Admin/Profile */}
        <div className="flex items-center gap-2 order-2 xl:order-3 shrink-0">
          {/* Color Theme Selector */}
          <ThemeSelector />

          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl border border-line bg-surface-muted hover:bg-surface-hover text-ink text-sm font-medium transition-colors"
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline text-xs font-semibold">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-ink-muted" />
                <span className="hidden sm:inline text-xs font-semibold">Dark</span>
              </>
            )}
          </button>

          {/* Notifications (visible to signed-in Admins/Scorers only) */}
          {session && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex items-center justify-center w-10 h-10 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-hover border border-transparent hover:border-line transition-colors"
                title="Data Quality & Admin Notifications"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
              >
                <Bell className="w-5 h-5" />
                {totalNotifs > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-accent text-accent-contrast text-[11px] font-bold flex items-center justify-center shadow-sm">
                    {totalNotifs > 99 ? '99+' : totalNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Data Integrity Alerts"
                  className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface border border-line rounded-xl shadow-xl shadow-black/15 dark:shadow-black/45 p-4 z-50 animate-fade-in"
                >
                  <div className="flex items-center justify-between pb-2.5 border-b border-line">
                    <span className="text-sm font-semibold text-ink">Data Integrity Alerts</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--skm-badge-bg)] text-[var(--skm-badge-text)]">
                      {totalNotifs} open
                    </span>
                  </div>
                  <div className="py-3 space-y-2.5 text-sm">
                    <div className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-muted border border-line">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          {openFlagsCount} historical flags pending review
                        </p>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Includes invalid date "2022-26-22" and category/label anomalies preserved from Excel.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5 p-3 rounded-lg bg-surface-muted border border-line">
                      <div className="w-7 h-7 rounded-lg bg-accent/15 text-accent-text flex items-center justify-center shrink-0">
                        <Layers className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-ink">
                          {pendingDuplicatesCount} potential duplicate names
                        </p>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Review spelling variants before merging player identities.
                        </p>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(false);
                      navigate('/settings');
                    }}
                    className="w-full py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-accent-contrast text-sm font-semibold transition-colors"
                  >
                    Open Admin Review Queue
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Profile / Admin Pill */}
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="flex items-center gap-2 h-10 pl-2 pr-3 rounded-xl border border-line bg-surface-muted hover:bg-surface-hover transition-colors"
            title={session ? 'Admin Signed In' : 'Public Mode — Click for Admin Settings'}
          >
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                session ? 'bg-accent text-accent-contrast' : 'bg-brand text-white'
              }`}
            >
              {session ? <ShieldCheck className="w-4 h-4" /> : <User className="w-4 h-4" />}
            </div>
            <span className="hidden sm:inline text-sm font-medium text-ink">
              {session ? 'Admin' : 'Public'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
