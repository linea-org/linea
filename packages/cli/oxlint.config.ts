import { createLineaOxlintConfig } from "@linealabs/config/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig({
  ...createLineaOxlintConfig({
    ignorePatterns: ["dist/**"],
    env: { node: true },
  }),
  options: { typeAware: true },
})
