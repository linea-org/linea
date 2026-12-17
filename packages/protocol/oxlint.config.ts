import { createLineaOxlintConfig } from "@linealabs/config/oxlint"
import { defineConfig } from "oxlint"

export default defineConfig({
  ...createLineaOxlintConfig({
    ignorePatterns: ["dist/**", "eslint.config.js", "scripts/**"],
    rules: {
      "eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*", "react", "react-native"],
              message:
                "@linealabs/protocol runtime code must remain browser-safe.",
            },
          ],
        },
      ],
    },
  }),
  options: { typeAware: true },
})
