/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#F3F0FF",
          100: "#E8E2FE",
          500: "#6342F5",
          700: "#4A25AA",
          900: "#2C166B",
        },
        surface: {
          canvas: "#F6F7FB",
          card: "#FFFFFF",
          border: "#E6E8F0",
        },
      },
    },
  },
  plugins: [],
};
