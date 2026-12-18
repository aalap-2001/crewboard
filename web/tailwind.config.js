import colors from "tailwindcss/colors";

/** Change `brand` to colors.teal (and BRAND.color in functions/src/email/brand.ts) to rebrand. */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: { brand: colors.indigo },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
        display: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
      },
      // Tighter corners for a more business-like look (pills and avatars stay fully round).
      borderRadius: { md: "0.375rem", lg: "0.5rem", xl: "0.625rem", "2xl": "0.75rem", "3xl": "1rem" },
    },
  },
  plugins: [],
};
