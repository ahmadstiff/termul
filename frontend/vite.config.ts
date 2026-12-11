import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// Vitest reads this file too, so tests resolve `@/` the same way.
export default defineConfig({
  // Two pages: the landing page at / and the app at /app/.
  input: {
    landing: fileURLToPath(new URL("./index.html", import.meta.url)),
    app: fileURLToPath(new URL("./app/index.html", import.meta.url)),
  },
  // Mesh's dependencies expect Node's Buffer, crypto, stream, events and vm.
  plugins: [react(), tailwindcss(), nodePolyfills({ include: ["buffer", "crypto", "stream", "events", "vm"] })],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    // termul-off-chain's files are symlinks into ../off-chain, so its imports
    // resolve from ../off-chain/node_modules; resolve these from here instead.
    dedupe: ["@meshsdk/core", "vite-plugin-node-polyfills"],
  },
  // Serve ../deployments in dev.
  server: { fs: { allow: [".."] } },
});
