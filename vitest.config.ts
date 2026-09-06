import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // The suite must be green under a non-UTC, non-Western timezone too; the
    // `test-kiribati` CI job runs the same command with TZ=Pacific/Kiritimati.
    globals: false,
    reporters: ["default"],
  },
});
