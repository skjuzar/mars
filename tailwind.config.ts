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
        brand: {
          50: "#f0f7f4",
          100: "#d9ece3",
          200: "#b5d9c8",
          300: "#85bea5",
          400: "#549d7f",
          500: "#348063",
          600: "#24664e",
          700: "#1d513f",
          800: "#194134",
          900: "#15362b",
        },
        gold: {
          50: "#fdfaf0",
          100: "#f9f1d4",
          200: "#f2dfa6",
          300: "#e8c66d",
          400: "#deaa3d",
          500: "#cf9123",
          600: "#b0721b",
        },
      },
    },
  },
  plugins: [],
};
export default config;
