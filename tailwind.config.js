/**
 * Paleta de alto contraste pensada para uso bajo luz solar directa (RNF-07):
 * texto casi negro sobre fondos claros, colores de estado saturados y bordes marcados.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        campo: {
          50: '#f1f8ec',
          100: '#dcefd0',
          200: '#b8dea3',
          500: '#3f8f1f',
          600: '#2f7414',
          700: '#235a0e',
          800: '#1a440b',
          900: '#112d07',
        },
        tierra: { 100: '#f4ebdd', 500: '#8a5a2b', 700: '#5c3a19' },
        tinta: '#0b1209',
        alerta: '#b45309',
        peligro: '#b91c1c',
        info: '#1d4ed8',
      },
      fontSize: { base: ['17px', '24px'] },
    },
  },
  plugins: [],
};
