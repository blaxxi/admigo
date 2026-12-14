import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const DEV_PORT = 5173;

export default defineConfig({
    plugins: [react()],
    optimizeDeps: {
        include: ["@admigo/ui", "@admigo/core", "@admigo/core/primitives", "@admigo/core/openapi"],
        force: true,
    },
    server: { port: DEV_PORT, strictPort: true },
});
