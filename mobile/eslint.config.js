import { config } from "@aw/config/eslint";
import globals from "globals";

export default [
  ...config(import.meta.dirname),
  { ignores: ["dist/", "android/"] },
  { files: ["web/src/**/*.{ts,tsx}"], languageOptions: { globals: globals.browser } },
];
