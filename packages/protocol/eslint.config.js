// @ts-check

import { publicExportsEslintConfig } from "@linealabs/config/eslint"

export default publicExportsEslintConfig({
  tsconfigRootDir: import.meta.dirname,
  files: [
    "src/index.ts",
    "src/errors.ts",
    "src/events.ts",
    "src/operations.ts",
    "src/resources.ts",
    "src/shared.ts",
    "src/webhooks.ts",
  ],
})
