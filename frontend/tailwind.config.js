/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          cream: 'var(--brand-cream)',
          canvas: 'var(--brand-canvas)',
          surface: 'var(--brand-surface)',
          subtle: 'var(--brand-subtle)',
          border: 'var(--brand-border)',
          'border-strong': 'var(--brand-border-strong)',
          espresso: 'var(--brand-espresso)',
          ink: 'var(--brand-ink-secondary)',
          muted: 'var(--brand-ink-muted)',
          copper: 'var(--brand-copper)',
          'copper-hover': 'var(--brand-copper-hover)',
          ochre: 'var(--brand-ochre)',
          sun: 'var(--brand-sun)',
          blush: 'var(--brand-blush)',
          mist: 'var(--brand-mist)',
          slate: 'var(--brand-slate)',
          olive: 'var(--brand-olive)',
          terracotta: 'var(--brand-terracotta)',
        },
      },
    },
  },
  plugins: [],
};
