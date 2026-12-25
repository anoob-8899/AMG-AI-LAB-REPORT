import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        amg: {
          canvas: "#F0F2F1",
          card: "#F8F9F8",
          cardHover: "#F3F5F4",
          border: "#E6EAE8",
          divider: "#EAECEB",
          deepTeal: "#123C40",
          deepTealDark: "#0E2F33",
          teal: "#388E83",
          tealDark: "#2A736A",
          softTeal: "#E5EEEB",
          softTealHover: "#D9E7E3",
          mintText: "#A8D5D0",
          text: "#202928",
          textMuted: "#64736F",
          textSubtle: "#869490",
          warning: "#D5AE63",
          alert: "#BF6652",
          track: "#DFE4E2",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(18, 60, 64, 0.04)",
        subtle: "0 2px 6px rgba(18, 60, 64, 0.05)",
      },
      borderRadius: {
        card: "12px",
        tile: "8px",
      },
    },
  },
  plugins: [],
};

export default config;
