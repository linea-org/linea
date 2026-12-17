import { createLineaOxlintConfig } from "@linealabs/config/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig({
  ...createLineaOxlintConfig({
    ignorePatterns: ["dist/**", "eslint.config.js", "test/*.mjs"],
    env: { node: true, browser: true },
    rules: { "typescript/require-await": "off" },
  }),
  options: { typeAware: true },
})
