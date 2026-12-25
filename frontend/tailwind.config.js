export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F6F5',
        paper: '#FFFFFF',
        rule: '#DCE2DF',
        ink: '#11181C',
        accent: '#0F5C4D',
        safe: '#1F6E54',
        amber: '#B86B14',
        crimson: '#9E1C2E',
      },
      fontFamily: {
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['"Newsreader"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
