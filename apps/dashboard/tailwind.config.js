/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}', '../widget/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Auth pages (deep navy)
        'auth-left':    '#080C1A',
        'auth-right':   '#0C1025',

        // Dashboard surfaces (dark charcoal)
        surface:        '#121212',
        sidebar:        '#171717',
        'main-bg':      '#212121',
        card:           '#2A2A2A',
        'card-hover':   '#313131',
        'header-bg':    '#1A1A1A',

        // Borders & dividers
        border:         '#363636',
        'border-soft':  '#2F2F2F',

        // Inputs
        'input-bg':     '#1E1E1E',
        'input-border': '#363636',

        // Accent purple
        accent:         '#7B6FFF',
        'accent-dim':   '#6B5FFF',
        'accent-text':  '#A09AFF',

        // Pro plan deep panel
        'pro-bg':       '#151722',

        // Text
        muted:          '#CACACD',
        // Client portal neutrals (secondary / tertiary text on dark surfaces)
        silver:         '#A3A3AE',
        steel:          '#85858F',
        dim:            '#FFFFFF',
        'text-soft':    '#9CA3AF',
      },
      fontFamily: {
        sans: ['"Elms Sans"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
