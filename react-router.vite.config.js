import { reactRouter } from "@react-router/dev/vite";
import { createLogger, defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { fileURLToPath } from "node:url";

// Related: https://github.com/remix-run/remix/issues/2835#issuecomment-1144102176
// Replace the HOST env var with SHOPIFY_APP_URL so that it doesn't break the Vite server.
// The CLI will eventually stop passing in HOST,
// so we can remove this workaround after the next major release.
if (
  process.env.HOST &&
  (!process.env.SHOPIFY_APP_URL ||
    process.env.SHOPIFY_APP_URL === process.env.HOST)
) {
  process.env.SHOPIFY_APP_URL = process.env.HOST;
  delete process.env.HOST;
}

// The API and file-download routes have no page, so the browser build of each is empty by design.
// Vite warns about each one and lists each 0 kB file (over two hundred lines); hide only those lines so real warnings stay visible.
const logger = createLogger();
const warn = logger.warn;
const info = logger.info;
logger.info = (msg, options) => {
  if (/-l0sNRNKZ\.js\s+0\.00 kB/.test(String(msg).replace(/\u001b\[[0-9;]*m/g, ""))) return; // the empty file Vite writes for each such route
  info(msg, options);
};
logger.warn = (msg, options) => {
  if (String(msg).includes("Generated an empty chunk")) return;
  warn(msg, options);
};

const host = new URL(process.env.SHOPIFY_APP_URL || "http://localhost")
  .hostname;
let hmrConfig;

if (host === "localhost") {
  hmrConfig = {
    protocol: "ws",
    host: "localhost",
    port: 64999,
    clientPort: 64999,
  };
} else {
  hmrConfig = {
    protocol: "wss",
    host: host,
    port: parseInt(process.env.FRONTEND_PORT) || 8002,
    clientPort: 443,
  };
}

export default defineConfig({
  customLogger: logger,
  server: {
    allowedHosts: [host],
    cors: {
      preflightContinue: true,
    },
    port: Number(process.env.PORT || 3000),
    hmr: hmrConfig,
    fs: {
      // See https://vitejs.dev/config/server-options.html#server-fs-allow for more information
      allow: ["app", "node_modules"],
    },
  },
  // Every page uses a small JSX runtime that fixes events on Polaris web components (s-* tags); see app/ui/jsx.
  esbuild: { jsx: "automatic", jsxImportSource: "cfs-jsx" },
  resolve: { alias: { "cfs-jsx": fileURLToPath(new URL("./app/ui/jsx", import.meta.url)) } },
  plugins: [reactRouter(), tsconfigPaths()],
  build: {
    assetsInlineLimit: 0,
  },
  optimizeDeps: {
    include: ["@shopify/app-bridge-react"],
  },
});
