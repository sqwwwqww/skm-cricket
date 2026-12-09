/**
 * Theme 1: Emerald Green + Midnight Navy (Default)
 * Crisp high-contrast cricket analytics palette in Light & Dark modes.
 */
export const emeraldNavyTheme = {
  id: 'emerald-navy',
  name: 'Emerald & Midnight',
  subtitle: 'Midnight Navy · Emerald Green',
  primary: '#071B2B',
  accent: '#00B894',
  swatches: ['#071B2B', '#00B894'],
  preview: {
    sidebar: '#071B2B',
    topbar: '#FFFFFF',
    bg: '#F4F8F7',
    card: '#FFFFFF',
    accent: '#00B894',
    accentText: '#062019',
  },
  light: {
    '--skm-primary': '#071B2B',
    '--skm-primary-rgb': '7 27 43',

    '--skm-accent': '#00B894',
    '--skm-accent-rgb': '0 184 148',
    '--skm-accent-hover': '#009E7F',
    '--skm-accent-hover-rgb': '0 158 127',
    '--skm-accent-contrast': '#062019',
    '--skm-accent-contrast-rgb': '6 32 25',
    '--skm-accent-text': '#00755E',

    '--skm-bg': '#F4F8F7',
    '--skm-surface': '#FFFFFF',
    '--skm-surface-muted': '#EBF2F0',
    '--skm-surface-hover': '#E3EEEC',

    '--skm-border': '#D4E2DF',
    '--skm-border-strong': '#B6CCC7',

    '--skm-text': '#071B2B',
    '--skm-text-muted': '#475E6E',

    '--skm-sidebar-bg': '#071B2B',
    '--skm-sidebar-border': '#112D44',
    '--skm-sidebar-text': '#E6F1F5',
    '--skm-sidebar-text-muted': '#8FA8BD',
    '--skm-sidebar-hover': '#0E293F',
    '--skm-sidebar-active-bg': 'rgba(0, 184, 148, 0.16)',
    '--skm-sidebar-active-text': '#34E2BF',
    '--skm-sidebar-badge-bg': '#00B894',
    '--skm-sidebar-badge-text': '#062019',

    '--skm-topbar-bg': 'rgba(255, 255, 255, 0.90)',
    '--skm-topbar-border': '#D4E2DF',

    '--skm-badge-bg': '#DFF7F1',
    '--skm-badge-text': '#006B55',

    '--skm-shadow-card': '0 1px 3px rgba(7, 27, 43, 0.06), 0 1px 2px rgba(7, 27, 43, 0.04)',

    '--skm-chart-1': '#00B894',
    '--skm-chart-2': '#3B82F6',
    '--skm-chart-3': '#6366F1',
    '--skm-chart-4': '#D97706',
    '--skm-chart-grid': '#DCE8E5',
    '--skm-chart-axis': '#475E6E',
    '--skm-chart-tooltip-bg': '#071B2B',
    '--skm-chart-tooltip-border': '#163854',
    '--skm-chart-tooltip-text': '#F1F7F9',
  },
  dark: {
    '--skm-primary': '#071B2B',
    '--skm-primary-rgb': '7 27 43',

    '--skm-accent': '#00B894',
    '--skm-accent-rgb': '0 184 148',
    '--skm-accent-hover': '#1AD1AB',
    '--skm-accent-hover-rgb': '26 209 171',
    '--skm-accent-contrast': '#062019',
    '--skm-accent-contrast-rgb': '6 32 25',
    '--skm-accent-text': '#34E2BF',

    '--skm-bg': '#06111C',
    '--skm-surface': '#0D1F30',
    '--skm-surface-muted': '#12293E',
    '--skm-surface-hover': '#17334D',

    '--skm-border': '#1B3752',
    '--skm-border-strong': '#294D6E',

    '--skm-text': '#ECF4F8',
    '--skm-text-muted': '#94AFC4',

    '--skm-sidebar-bg': '#051320',
    '--skm-sidebar-border': '#122B42',
    '--skm-sidebar-text': '#DCEAF2',
    '--skm-sidebar-text-muted': '#7E9BB3',
    '--skm-sidebar-hover': '#0C2338',
    '--skm-sidebar-active-bg': 'rgba(0, 184, 148, 0.18)',
    '--skm-sidebar-active-text': '#34E2BF',
    '--skm-sidebar-badge-bg': '#00B894',
    '--skm-sidebar-badge-text': '#062019',

    '--skm-topbar-bg': 'rgba(9, 24, 38, 0.90)',
    '--skm-topbar-border': '#1B3752',

    '--skm-badge-bg': 'rgba(0, 184, 148, 0.16)',
    '--skm-badge-text': '#34E2BF',

    '--skm-shadow-card': '0 2px 8px rgba(2, 8, 16, 0.45), 0 1px 2px rgba(2, 8, 16, 0.3)',

    '--skm-chart-1': '#00D4AA',
    '--skm-chart-2': '#38BDF8',
    '--skm-chart-3': '#818CF8',
    '--skm-chart-4': '#FBBF24',
    '--skm-chart-grid': '#1B3752',
    '--skm-chart-axis': '#94AFC4',
    '--skm-chart-tooltip-bg': '#051320',
    '--skm-chart-tooltip-border': '#254A6B',
    '--skm-chart-tooltip-text': '#ECF4F8',
  },
};

export default emeraldNavyTheme;
