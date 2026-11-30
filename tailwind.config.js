/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './client/**/*.{ts,tsx}'],
  safelist: [
    'border-l-4',
    'border-l-indigo-border',
    'border-l-[#C7C5F0]',
    'document-settle',
    'save-flash',
    'recording-pulse',
    'shimmer',
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          DEFAULT: '#F6F3EB',
          card: '#FBF9F4',
          subtle: '#EFECE3',
          border: '#E2DDD1',
          rule: '#D6D0C3',
        },
        ink: {
          DEFAULT: '#202625',
          muted: '#5F6967',
          subtle: '#8C9492',
          light: '#B0B7B5',
        },
        indigo: {
          deep: '#38358E',
          hover: '#2D2A74',
          tint: '#ECEBFA',
          border: '#C7C5F0',
        },
        record: {
          red: '#C93B3B',
          glow: 'rgba(201, 59, 59, 0.25)',
        },
      },
      fontFamily: {
        serif: ['"Instrument Serif"', 'Georgia', 'Cambria', '"Times New Roman"', 'serif'],
        sans: ['"Instrument Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        document: '0 12px 32px -4px rgba(32, 38, 37, 0.08), 0 2px 8px -1px rgba(32, 38, 37, 0.04)',
        elevation: '0 4px 16px -2px rgba(32, 38, 37, 0.06), 0 1px 3px rgba(32, 38, 37, 0.03)',
      },
    },
  },
  plugins: [],
}
