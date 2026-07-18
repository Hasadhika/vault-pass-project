import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tsConfigPaths from "vite-tsconfig-paths";
import type { Plugin } from "vite";

// Inject Content-Security-Policy headers in dev SSR responses.
// NOTE: In development, TanStack Start injects inline bootstrap scripts and
// Vite uses a WebSocket for HMR — both require relaxed script-src and
// connect-src. Production deployments should tighten these using nonces.
const cspPlugin: Plugin = {
  name: "csp-headers",
  configureServer(server) {
    server.middlewares.use((_req, res, next) => {
      res.setHeader(
        "Content-Security-Policy",
        [
          "default-src 'self'",
          // 'unsafe-inline' needed for TanStack Start's inline bootstrap scripts.
          // 'unsafe-eval' needed for Vite's dev HMR module system.
          "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
          // Tailwind/shadcn injects style tags at runtime.
          "style-src 'self' 'unsafe-inline'",
          // Supabase REST + realtime + Vite HMR websocket.
          "connect-src 'self' https://*.supabase.co wss://*.supabase.co ws://localhost:* ws://[::]:*",
          "img-src 'self' data:",
          "font-src 'self'",
          "object-src 'none'",
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; "),
      );
      next();
    });
  },
};

// Workaround: @tanstack/start-server-core@1.169.x imports this virtual module during dev
// SSR but @tanstack/react-start@1.168.x's plugin doesn't register it.
const injectedHeadScriptsShim: Plugin = {
  name: "tanstack-start-injected-head-scripts-shim",
  resolveId(id) {
    if (id === "tanstack-start-injected-head-scripts:v")
      return "\0tanstack-start-injected-head-scripts:v";
    return null;
  },
  load(id) {
    if (id === "\0tanstack-start-injected-head-scripts:v")
      return "export const injectedHeadScripts = undefined;";
    return null;
  },
};

export default defineConfig({
  plugins: [
    cspPlugin,
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      server: { entry: "server" },
      spa: { enabled: true, prerender: { outputPath: "/index" } },
    }),
    react(),
    injectedHeadScriptsShim,
  ],
  resolve: {
    alias: { "@": `${process.cwd()}/src` },
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  server: { host: "::", port: 8080 },
});
