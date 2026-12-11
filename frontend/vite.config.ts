import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // termul-off-chain is linked from ../off-chain: one Mesh copy for both.
  resolve: { dedupe: ["@meshsdk/core"] },
  // Serve ../off-chain/dist and ../deployments in dev.
  server: { fs: { allow: [".."] } },
});
