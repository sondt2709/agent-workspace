// Unit tests: the host code, the bridge contract and the source checks run in Node; the renderer
// runs in jsdom.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "host",
          include: ["src/host/**/*.test.ts", "src/bridge/**/*.test.ts", "src/checks/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        plugins: [react()],
        test: {
          name: "renderer",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: ["src/host/**", "src/bridge/**", "src/checks/**"],
          environment: "jsdom",
        },
      },
    ],
  },
});
