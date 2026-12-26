// @ts-check

import { publicExportsEslintConfig } from "@linealabs/config/eslint"

export default publicExportsEslintConfig({
  tsconfigRootDir: import.meta.dirname,
  files: [
    "src/index.ts",
    "src/user.ts",
    "src/server.ts",
    "src/webhooks.ts",
    "src/testing.ts",
  ],
})
