/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#0B0D10",
        panel: "#12161C",
        elevated: "#181E26",
        subtle: "#232B36",
        primary: "#E6EDF3",
        muted: "#8B949E",
        verified: "#10B981",
        blocked: "#F59E0B",
        mismatch: "#EF4444",
        accent: "#3B82F6"
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Consolas", "monospace"]
      }
    }
  },
  plugins: []
};
