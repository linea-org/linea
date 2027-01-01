// @ts-check

import { publicExportsEslintConfig } from "@linealabs/config/eslint"

export default publicExportsEslintConfig({
  tsconfigRootDir: import.meta.dirname,
  files: ["src/index.ts", "src/ui.ts", "src/copilotkit.ts"],
})
