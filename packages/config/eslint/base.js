import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

/** Shared lint config for TS libraries (packages/*). */
export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", ".turbo/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,
);
