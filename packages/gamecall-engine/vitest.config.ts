import { defineConfig } from "vitest/config";

// The parity test values 400 fourth downs. CI runs every package at once, so 5 seconds is tight.
export default defineConfig({ test: { testTimeout: 60_000 } });
