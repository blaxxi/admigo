const colors = require("tailwindcss/colors");

module.exports = {
  content: ["./src/**/*.html"],
  theme: {
    extend: {
      colors: {
        primary: { 500: "#7c3aed", 600: "#6d28d9" },
        gray: colors.stone,
      },
      fontFamily: {
        sans: ["Manrope", "ui-sans-serif", "system-ui"],
      },
      borderRadius: {
        DEFAULT: "0.625rem",
      },
    },
  },
};
