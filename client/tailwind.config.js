/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        desk: v('desk'),        // app background — the desk the cards sit on
        card: v('card'),        // index-card white
        ink: v('ink'),          // ballpoint blue-black text
        steel: v('steel'),      // filing-cabinet grey, secondary text
        rule: v('rule'),        // pale blue ruled lines / borders
        margin: v('margin'),    // the red header line of an index card
        cabinet: v('cabinet'),  // primary actions — enamel cabinet green
        ok: v('ok'),
        warn: v('warn'),
        bad: v('bad'),
      },
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"Atkinson Hyperlegible Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { card: '3px' },
      keyframes: {
        scan: { '0%': { top: '0%' }, '50%': { top: '100%' }, '100%': { top: '0%' } },
        file: { '0%': { transform: 'translateY(-14px) rotate(-1.5deg)', opacity: '0' }, '100%': { transform: 'translateY(0) rotate(0)', opacity: '1' } },
      },
      animation: {
        scan: 'scan 2.4s ease-in-out infinite',
        file: 'file .45s cubic-bezier(.2,.8,.2,1) both',
      },
    },
  },
  plugins: [],
};
