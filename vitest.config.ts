import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  define: {
    __CL_BUILD__: JSON.stringify("test")
  },
  resolve: {
    alias: {
      "@core": path.resolve(__dirname, "src/core"),
      "@vault": path.resolve(__dirname, "src/vault"),
      "@browser": path.resolve(__dirname, "src/browser")
    }
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"]
  }
});
