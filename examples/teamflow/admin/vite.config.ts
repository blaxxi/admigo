import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const DEV_PORT = 5174;
const REST_URL = process.env.TEAMFLOW_REST_URL ?? "http://localhost:8090";
const AUTH_URL = process.env.TEAMFLOW_AUTH_URL ?? "http://localhost:9999";

function proxyTo(target: string, prefix: string) {
  return {
    target,
    changeOrigin: true,
    rewrite: (path: string) => path.slice(prefix.length) || "/",
  };
}

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ["@admigo/ui", "@admigo/core", "@admigo/core/primitives", "@admigo/core/postgrest"],
    force: true,
  },
  server: {
    port: DEV_PORT,
    strictPort: true,
    proxy: {
      "/rest": proxyTo(REST_URL, "/rest"),
      "/auth": proxyTo(AUTH_URL, "/auth"),
    },
  },
  preview: {
    proxy: {
      "/rest": proxyTo(REST_URL, "/rest"),
      "/auth": proxyTo(AUTH_URL, "/auth"),
    },
  },
});
