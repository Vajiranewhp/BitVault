/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        neon: {
          cyan:   '#00F5FF',
          purple: '#BF00FF',
          pink:   '#FF00C8',
        },
        dark: {
          900: '#050510',
          800: '#0A0A1F',
          700: '#0F0F2D',
          600: '#14143D',
          500: '#1A1A52',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      animation: {
        'pulse-slow':   'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'glow-pulse':   'glowPulse 2s ease-in-out infinite',
        'countdown':    'countdown 1s ease-in-out infinite',
        'float':        'float 6s ease-in-out infinite',
        'shimmer':      'shimmer 2.5s linear infinite',
      },
      keyframes: {
        glowPulse: {
          '0%, 100%': { opacity: '1' },
          '50%':      { opacity: '0.6' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':      { transform: 'translateY(-12px)' },
        },
        shimmer: {
          '0%':   { backgroundPosition: '-200% center' },
          '100%': { backgroundPosition: '200% center' },
        },
      },
      boxShadow: {
        'neon-cyan':   '0 0 20px #00F5FF55, 0 0 60px #00F5FF22',
        'neon-purple': '0 0 20px #BF00FF55, 0 0 60px #BF00FF22',
        'neon-pink':   '0 0 20px #FF00C855, 0 0 60px #FF00C822',
        'card':        '0 4px 32px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
}
