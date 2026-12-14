import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const DEV_PORT = 5176;
const API_URL = process.env.FLEETWATCH_API_URL ?? "http://localhost:8070";
const KEYCLOAK_URL = process.env.FLEETWATCH_KEYCLOAK_URL ?? "http://localhost:8082";
const proxy = { "/graphql": { target: API_URL, changeOrigin: true } };

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ["@admigo/ui", "@admigo/core", "@admigo/core/primitives", "@admigo/core/graphql"],
    exclude: ["maplibre-gl"],
    force: true,
  },
  server: {
    port: DEV_PORT,
    strictPort: true,
    proxy: { ...proxy, "/realms": { target: KEYCLOAK_URL, changeOrigin: true } },
  },
  preview: { proxy },
});
