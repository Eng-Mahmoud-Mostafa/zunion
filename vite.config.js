import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import darkTheme from "./scripts/dark-theme.mjs";
import screenUnits from "./scripts/screen-units.mjs";

export default defineConfig({
  plugins: [react()],
  css: { postcss: { plugins: [screenUnits(), darkTheme()] } },
  server: {
    host: "127.0.0.1",
    port: 5195,
    proxy: {
      "/api": "http://127.0.0.1:4000",
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 5195,
    proxy: {
      "/api": "http://127.0.0.1:4000",
    },
  },
});
