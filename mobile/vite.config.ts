// Builds the WebView page of the phone app into dist/ (the `webDir` of Capacitor).
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(import.meta.dirname, "web"),
  base: "./",
  plugins: [react()],
  build: { outDir: resolve(import.meta.dirname, "dist"), emptyOutDir: true },
});
