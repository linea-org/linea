import { defineConfig } from "oxlint"
import { createLineaOxlintConfig } from "./src/oxlint.ts"

export default defineConfig({
  ...createLineaOxlintConfig({ ignorePatterns: ["dist/**"] }),
  options: { typeAware: true },
})
