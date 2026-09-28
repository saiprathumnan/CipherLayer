import { defineConfig } from "vite";
import { crx } from "@crxjs/vite-plugin";
import path from "node:path";
import manifest from "./manifest.config";

// "MMDD-HHMM" in local time — short enough to read off a screenshot.
const pad = (n: number): string => String(n).padStart(2, "0");
const now = new Date();
const BUILD_STAMP = `${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

export default defineConfig({
  plugins: [crx({ manifest })],
  define: {
    __CL_BUILD__: JSON.stringify(BUILD_STAMP)
  },
  resolve: {
    alias: {
      "@core": path.resolve(__dirname, "src/core"),
      "@vault": path.resolve(__dirname, "src/vault"),
      "@browser": path.resolve(__dirname, "src/browser")
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: path.resolve(__dirname, "src/popup/index.html")
      }
    }
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: { port: 5173 }
  }
});
