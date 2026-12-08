// Unit tests of main, the preload and the scripts (Node). The renderer and its tests are in
// shared/app-ui.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/main/**/*.test.ts", "src/preload/**/*.test.ts", "scripts/**/*.test.ts"],
    environment: "node",
  },
});
