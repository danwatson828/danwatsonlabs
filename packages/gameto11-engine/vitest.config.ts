import { defineConfig } from "vitest/config";

// Several tests play tens of thousands of games. Fast locally, but CI runners are slower and
// run every package at once, so the default 5-second limit is too tight.
export default defineConfig({ test: { testTimeout: 60_000 } });
