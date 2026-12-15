import { existsSync } from "node:fs";
import type { IncomingHttpHeaders } from "node:http";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
const DEV_PROXY = "src/app/dev-proxy.ts";
const DEV_REQUEST_HEADER = "x-admigo-dev";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

interface DevProxy {
  readonly headers?: () => Record<string, string> | Promise<Record<string, string>>;
}

export function loopbackHost(host: string | boolean | undefined): boolean {
  return host === undefined || host === false || (typeof host === "string" && LOOPBACK.has(host));
}

function hostnameOf(host: string): string | undefined {
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return undefined;
  }
}

export function signsProxyRequest(headers: IncomingHttpHeaders): boolean {
  const { host, origin } = headers;
  const site = headers["sec-fetch-site"];
  if (headers[DEV_REQUEST_HEADER] !== "1" || host === undefined) return false;
  if (site !== undefined && site !== "same-origin") return false;
  if (!LOOPBACK.has(hostnameOf(host) ?? "")) return false;
  return origin === undefined || origin === `http://${host}` || origin === `https://${host}`;
}

function devProxyHeaders(prefix: string): Plugin {
  return {
    name: "admigo-dev-proxy-headers",
    apply: "serve",
    configureServer(server) {
      const module = resolve(server.config.root, DEV_PROXY);
      const loopback = loopbackHost(server.config.server.host);
      if (!loopback && existsSync(module))
        server.config.logger.warn(
          `${DEV_PROXY} is ignored: the dev server listens beyond this machine (server.host), so proxied requests are not signed.`,
        );
      server.middlewares.use((request, _response, next) => {
        if (!request.url?.startsWith(prefix)) return next();
        const signs = loopback && signsProxyRequest(request.headers) && existsSync(module);
        delete request.headers[DEV_REQUEST_HEADER];
        if (!signs) return next();
        server
          .ssrLoadModule(module)
          .then(async (loaded: DevProxy) => {
            for (const [name, value] of Object.entries((await loaded.headers?.()) ?? {}))
              request.headers[name.toLowerCase()] = value;
            next();
          })
          .catch(next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const prefix = env.VITE_API_URL?.startsWith("/") ? env.VITE_API_URL : undefined;
  const target = env.API_PROXY_TARGET;
  const routes = (env.API_PROXY_ROUTES ?? "")
    .split(",")
    .map((route) => route.trim())
    .filter((route) => route.startsWith("/"));
  return {
    plugins: [react(), ...(prefix && target ? [devProxyHeaders(prefix)] : [])],
    build: { assetsInlineLimit: 0 },
    server: {
      port: 5173,
      ...(prefix &&
        target && {
          proxy: {
            [prefix]: {
              target,
              changeOrigin: true,
              rewrite: (path: string) => path.slice(prefix.length),
            },
            ...Object.fromEntries(
              routes.map((route) => [
                route,
                { target: new URL(target).origin, changeOrigin: true },
              ]),
            ),
          },
        }),
    },
  };
});
