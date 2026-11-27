/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'Segoe UI', 'Arial', 'sans-serif'],
      },
      colors: {
        brand: {
          red: '#E3262B',
          deep: '#981C23',
          soft: '#FFF0F0',
        },
        ink: '#222225',
        muted: '#747477',
        line: '#E9E5E5',
        canvas: '#F7F6F6',
      },
      boxShadow: {
        card: '0 4px 18px rgba(33, 17, 20, 0.03)',
      },
    },
  },
  plugins: [],
};
