/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Vietnamese government-style palette
        primary: {
          50:  '#e8eef5',
          100: '#c5d5e8',
          200: '#9fb9d8',
          300: '#789dc9',
          400: '#5c87bd',
          500: '#3f71b2',
          600: '#2d5a94',
          700: '#1b3a5c',  // Main navy
          800: '#142d47',
          900: '#0d1f30',
        },
        accent: {
          50:  '#fdf6e3',
          100: '#faeab8',
          200: '#f7dc8a',
          300: '#f4ce5c',
          400: '#e8c040',
          500: '#c4a35a',  // Gold/amber
          600: '#a8893e',
          700: '#8a6e28',
          800: '#6b5518',
          900: '#4a3c0e',
        },
        danger: {
          500: '#dc2626',
          600: '#b91c1c',
        },
        success: {
          500: '#16a34a',
          600: '#15803d',
        },
        warning: {
          500: '#d97706',
        },
        neutral: {
          50:  '#f8f9fa',
          100: '#f1f3f5',
          200: '#e9ecef',
          300: '#dee2e6',
          400: '#ced4da',
          500: '#adb5bd',
          600: '#6c757d',
          700: '#495057',
          800: '#343a40',
          900: '#212529',
        },
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'Inter', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '4px',
        DEFAULT: '6px',
        md: '8px',
        lg: '10px',
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(0,0,0,0.10), 0 1px 2px -1px rgba(0,0,0,0.10)',
        panel: '0 4px 6px -1px rgba(0,0,0,0.08), 0 2px 4px -2px rgba(0,0,0,0.08)',
      },
    },
  },
  plugins: [],
};
