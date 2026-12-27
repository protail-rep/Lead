/** @type {import('tailwindcss').Config} */
export default {
  content: ['./client/index.html', './client/src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Manrope', 'sans-serif'],
        sans: ['"IBM Plex Sans"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      colors: {
        crimson: {
          DEFAULT: '#C40030',
          hover: '#9E0025',
          soft: '#FFF1F3',
        },
      },
    },
  },
  plugins: [],
};
