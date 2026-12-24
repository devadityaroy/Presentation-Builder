module.exports = {
  theme: {
    extend: {
      colors: {
        primary: "var(--accent)",
        secondary: "var(--success)",
        neutralInk: "var(--txt)",
        warning: "var(--warning)",
        error: "var(--error)",
      },
      fontFamily: {
        display: ["Manrope", "sans-serif"],
        body: ["DM Sans", "sans-serif"],
      },
    },
  },
  content: ["./src/**/*.jsx"],
};
