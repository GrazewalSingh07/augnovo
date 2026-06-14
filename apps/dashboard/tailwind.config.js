/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Auth pages (deep navy)
        'auth-left':    '#080C1A',
        'auth-right':   '#0C1025',

        // Dashboard surfaces (dark charcoal — from Figma API)
        surface:        '#121212',
        sidebar:        '#171717',
        'main-bg':      '#212121',
        card:           '#1C1B1C',
        'card-hover':   '#232223',
        'header-bg':    '#171717',

        // Borders & dividers
        border:         '#2A2E3F',
        'border-soft':  '#2A2A2A',

        // Inputs
        'input-bg':     '#141829',
        'input-border': '#202446',

        // Accent purple
        accent:         '#7B6FFF',
        'accent-dim':   '#6B5FFF',
        'accent-text':  '#A09AFF',

        // Pro plan deep panel
        'pro-bg':       '#151722',

        // Text
        muted:          '#8890B5',
        dim:            '#555980',
        'text-soft':    '#9CA3AF',
      },
      fontFamily: {
        sans: ['"Elms Sans"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
