/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        brand: 'rgb(var(--skm-primary-rgb) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--skm-accent-rgb) / <alpha-value>)',
          hover: 'rgb(var(--skm-accent-hover-rgb) / <alpha-value>)',
          contrast: 'rgb(var(--skm-accent-contrast-rgb) / <alpha-value>)',
          text: 'var(--skm-accent-text)',
        },
        surface: {
          DEFAULT: 'var(--skm-surface)',
          muted: 'var(--skm-surface-muted)',
          hover: 'var(--skm-surface-hover)',
          page: 'var(--skm-bg)',
        },
        ink: {
          DEFAULT: 'var(--skm-text)',
          muted: 'var(--skm-text-muted)',
        },
        line: {
          DEFAULT: 'var(--skm-border)',
          strong: 'var(--skm-border-strong)',
        },
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'fade-in': 'fade-in 0.25s ease-out forwards',
        'pulse-soft': 'pulse-soft 2.2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
