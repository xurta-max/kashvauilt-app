/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        vault: {
          bg: '#06110B',
          card: '#0D2116',
          border: '#193B28',
          green: '#10B981',
          gold: '#F59E0B',
          goldLight: '#FCD34D',
        },
      },
    },
  },
  plugins: [],
};
