import { config } from "@aw/config/eslint";
import pluginQuery from "@tanstack/eslint-plugin-query";
import globals from "globals";

export default [
  ...config(import.meta.dirname),
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/host/**", "src/checks/**"],
    languageOptions: { globals: globals.browser },
  },
  ...pluginQuery.configs["flat/recommended"],
];
