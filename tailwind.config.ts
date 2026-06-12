import type { Config } from "tailwindcss";

// ── "Engineering instrument" design tokens ───────────────────────────────────
// Warm paper, near-black ink, a flat ink-navy chrome, hairline structure, and
// restrained status colour used as small marks (not fills). Mirrors kak.pen.
const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: '#F5F5F1',
        panel: '#FFFFFF',
        hairline: '#E6E5DF',
        line: '#ECEBE4',
        ink: {
          DEFAULT: '#191917',
          soft: '#3A3A33',
          muted: '#75746C',
          faint: '#9C9B93',
          ghost: '#AEADA4',
        },
        navy: {
          DEFAULT: '#13202B',
          700: '#1A2A37',
          600: '#21557E',
        },
        accent: '#21557E',
        steel: '#2C6AD1',
        status: {
          ok: '#2E7D52',
          revise: '#A9742A',
          reject: '#9F3E33',
          info: '#6B6A62',
        },
        // legacy brand tokens kept for any un-migrated references
        pgesco: { navy: '#1F4E79', blue: '#2E75B6' },
      },
      fontFamily: {
        sans: ['var(--font-plex-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-plex-mono)', 'ui-monospace', 'monospace'],
      },
      borderColor: {
        DEFAULT: '#E6E5DF',
      },
      animation: {
        'fade-in': 'pgesco-fade-in 0.4s ease-out both',
        'rise-in': 'pgesco-rise-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
export default config;
