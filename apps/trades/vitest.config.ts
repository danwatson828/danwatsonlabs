import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The app's lib runs at build time on the server; tests run it the same way, with "server-only"
// (which throws outside a server component) swapped for an empty module.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/empty.ts", import.meta.url)),
    },
  },
  test: { include: ["lib/**/*.test.ts"], testTimeout: 180_000, hookTimeout: 180_000 },
});
