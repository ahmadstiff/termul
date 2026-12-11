import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Vitest reads this file too, so tests resolve `@/` the same way.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    // termul-off-chain is installed from ../off-chain: one Mesh copy for both.
    dedupe: ["@meshsdk/core"],
  },
  // Serve ../deployments in dev.
  server: { fs: { allow: [".."] } },
});
