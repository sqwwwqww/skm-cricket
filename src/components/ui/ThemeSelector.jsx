import React, { useEffect, useRef, useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

function MiniDashboardPreview({ themeOption, isDark }) {
  const preview = themeOption.preview || {};
  const modeTokens = isDark ? themeOption.dark : themeOption.light;

  const sidebarColor = (isDark && modeTokens?.['--skm-sidebar-bg']) || preview.sidebar || '#071B2B';
  const bgColor = (isDark && modeTokens?.['--skm-bg']) || preview.bg || '#F4F8F7';
  const cardColor = (isDark && modeTokens?.['--skm-surface']) || preview.card || '#FFFFFF';
  const topbarColor = (isDark && modeTokens?.['--skm-surface']) || preview.topbar || '#FFFFFF';
  const accentColor = (isDark && modeTokens?.['--skm-accent']) || preview.accent || '#00B894';
  const borderColor = (isDark && modeTokens?.['--skm-border']) || 'rgba(15, 23, 42, 0.1)';
  const mutedLineColor = modeTokens?.['--skm-text-muted'] || (isDark ? '#94A3B8' : '#64748B');

  return (
    <div
      className="w-16 h-11 rounded-lg overflow-hidden shrink-0 flex border shadow-sm"
      style={{ backgroundColor: bgColor, borderColor }}
      aria-hidden="true"
    >
      {/* Mini Sidebar */}
      <div
        className="w-4 h-full flex flex-col gap-1 p-1 shrink-0"
        style={{ backgroundColor: sidebarColor }}
      >
        <span
          className="w-2 h-2 rounded-sm block"
          style={{ backgroundColor: accentColor }}
        />
        <span className="w-2 h-0.5 rounded-full bg-white/40 block mt-0.5" />
        <span className="w-2 h-0.5 rounded-full bg-white/25 block" />
        <span className="w-2 h-0.5 rounded-full bg-white/25 block" />
      </div>

      {/* Mini Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mini Topbar */}
        <div
          className="h-2.5 w-full flex items-center justify-end px-1 border-b"
          style={{ backgroundColor: topbarColor, borderColor }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
        </div>

        {/* Mini Cards */}
        <div className="flex-1 p-1 grid grid-cols-2 gap-1">
          <div
            className="rounded-[3px] p-0.5 flex flex-col justify-between border"
            style={{ backgroundColor: cardColor, borderColor }}
          >
            <span
              className="w-3 h-1 rounded-full block"
              style={{ backgroundColor: accentColor }}
            />
            <span
              className="w-4 h-0.5 rounded-full block"
              style={{ backgroundColor: mutedLineColor, opacity: 0.4 }}
            />
          </div>
          <div
            className="rounded-[3px] p-0.5 flex flex-col justify-between border"
            style={{ backgroundColor: cardColor, borderColor }}
          >
            <span
              className="w-2.5 h-1 rounded-full block"
              style={{ backgroundColor: mutedLineColor, opacity: 0.35 }}
            />
            <span
              className="w-3.5 h-1 rounded-full block"
              style={{ backgroundColor: accentColor, opacity: 0.75 }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ThemeSelector() {
  const { colorTheme, setColorTheme, themes, isDark, currentThemeConfig } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeSwatches = currentThemeConfig?.swatches || ['#071B2B', '#00B894'];

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center gap-1.5 h-10 px-2.5 sm:px-3 rounded-xl border text-sm font-medium transition-colors ${
          open
            ? 'border-accent bg-accent/10 text-accent-text'
            : 'border-line bg-surface-muted hover:bg-surface-hover text-ink'
        }`}
        title={`Color Theme: ${currentThemeConfig?.name || 'Themes'}`}
        aria-label="Select color theme"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <Palette className="w-4 h-4 text-accent-text shrink-0" />
        <span className="hidden sm:inline text-xs font-semibold">Themes</span>
        <span className="hidden md:inline-flex items-center -space-x-1 ml-0.5" aria-hidden="true">
          {activeSwatches.slice(0, 2).map((hex, i) => (
            <span
              key={`${hex}-${i}`}
              className="w-2.5 h-2.5 rounded-full ring-1 ring-surface"
              style={{ backgroundColor: hex }}
            />
          ))}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Color themes"
          style={{
            backgroundColor: 'var(--skm-surface)',
            borderColor: 'var(--skm-border)',
            boxShadow: isDark
              ? '0 20px 40px -12px rgba(0, 0, 0, 0.65)'
              : '0 20px 40px -12px rgb(var(--skm-primary-rgb) / 0.18)',
          }}
          className="fixed inset-x-3 top-16 mx-auto max-w-[360px] max-h-[calc(100dvh-5rem)] overflow-y-auto sm:inset-auto sm:mx-0 sm:max-w-none sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[340px] bg-surface border border-line rounded-2xl p-3 z-50 animate-fade-in"
        >
          <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-line">
            <div>
              <div className="text-sm font-display font-bold text-ink">Dashboard Theme</div>
              <div className="text-[11px] text-ink-muted">
                Independent of {isDark ? 'Dark' : 'Light'} Mode
              </div>
            </div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--skm-badge-bg)] text-[var(--skm-badge-text)]">
              {themes.length} Themes
            </span>
          </div>

          <div className="space-y-1.5">
            {themes.map((t) => {
              const isActive = t.id === colorTheme;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => {
                    setColorTheme(t.id);
                    setOpen(false);
                  }}
                  className={`w-full text-left p-2 rounded-xl border transition-all duration-200 flex items-center gap-3 group ${
                    isActive
                      ? 'border-accent bg-accent/10 shadow-sm'
                      : 'border-transparent hover:border-line-strong hover:bg-surface-hover'
                  }`}
                >
                  <MiniDashboardPreview themeOption={t} isDark={isDark} />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink truncate">
                        {t.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted truncate mt-0.5">
                      {t.subtitle}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      {(t.swatches || [t.primary, t.accent]).map((swatch, idx) => (
                        <span
                          key={`${t.id}-swatch-${idx}`}
                          className="inline-flex items-center gap-1"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-line-strong shadow-sm"
                            style={{ backgroundColor: swatch }}
                            title={swatch}
                          />
                        </span>
                      ))}
                    </div>
                  </div>

                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all ${
                      isActive
                        ? 'bg-accent text-accent-contrast scale-100'
                        : 'bg-surface-muted text-transparent group-hover:text-ink-muted/40 scale-90'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
