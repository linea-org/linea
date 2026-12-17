import type { Linter } from "eslint"
import { documentedPublicExports } from "./documented-exports.js"
import { typescript6Parser } from "./typescript6-parser.js"

type PublicExportsEslintOptions = {
  tsconfigRootDir: string
  files: string[]
}

// The only ESLint check left. Oxlint runs everything else on TypeScript 7.
export function publicExportsEslintConfig({
  tsconfigRootDir,
  files,
}: PublicExportsEslintOptions): Linter.Config[] {
  return [
    {
      files,
      languageOptions: {
        parser: typescript6Parser,
        parserOptions: { tsconfigRootDir },
      },
      plugins: {
        linea: {
          rules: { "documented-public-exports": documentedPublicExports },
        },
      },
      rules: { "linea/documented-public-exports": "error" as const },
    },
  ]
}
