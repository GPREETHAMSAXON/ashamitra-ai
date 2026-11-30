/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Digital Public Infrastructure palette: deep slate, teal, warm off-white
        ink: { DEFAULT: '#0f1b2a', soft: '#334155', muted: '#56606f' }, // muted ≥ 5.2:1 on every surface (WCAG AA)
        surface: { DEFAULT: '#faf8f4', raised: '#ffffff', sunk: '#f1ede4' },
        teal: { DEFAULT: '#0f766e', dark: '#115e59', light: '#ccfbf1' },
        critical: { DEFAULT: '#b91c1c', bg: '#fee2e2' },
        watch: { DEFAULT: '#b45309', bg: '#fef3c7' },
        stable: { DEFAULT: '#15803d', bg: '#dcfce7' },
      },
      fontFamily: {
        sans: ['"Noto Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
