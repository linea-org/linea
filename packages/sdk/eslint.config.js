//  @ts-check

import { createSharedEslintConfig, globals } from "@linealabs/config/eslint"

export default createSharedEslintConfig({
  ignores: ["eslint.config.js", "dist/**", "test/*.mjs"],
  publicEntryPoints: [
    "src/index.ts",
    "src/user.ts",
    "src/server.ts",
    "src/webhooks.ts",
  ],
  globals: {
    ...globals.node,
    ...globals.browser,
  },
  rules: {
    "import/no-cycle": "off",
    "import/order": "off",
    "sort-imports": "off",
    "@typescript-eslint/array-type": "off",
    "@typescript-eslint/require-await": "off",
    "pnpm/json-enforce-catalog": "off",
  },
})
