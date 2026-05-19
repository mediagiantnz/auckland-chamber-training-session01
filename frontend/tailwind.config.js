/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Fraunces', 'serif'],
        sans: ['"Inter Tight"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: {
          950: '#0B0F14',
          700: '#2A2F36',
          500: '#5A6470',
          300: '#A6ADB6',
        },
        paper: {
          50: '#FAFAF7',
          100: '#F4F3EE',
          200: '#E8E6DE',
        },
        accent: {
          DEFAULT: '#3498DB',
          600: '#2382C6',
          100: '#E4F1FB',
        },
        line: '#E5E2D8',
      },
      borderRadius: {
        lg: '10px',
        xl: '14px',
        '2xl': '20px',
      },
      boxShadow: {
        soft: '0 1px 0 rgba(11,15,20,0.04), 0 8px 24px -12px rgba(11,15,20,0.12)',
        edge: '0 0 0 1px rgba(11,15,20,0.06)',
      },
    },
  },
  plugins: [],
};
