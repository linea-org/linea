import type { Linter } from "eslint"
import eslint from "@eslint/js"
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended"
import globals from "globals"
import tseslint from "typescript-eslint"
import { documentedPublicExports } from "./documented-exports.js"

const sharedRules = {
  "@typescript-eslint/no-explicit-any": "error",
  "no-console": ["error", { allow: ["warn", "error"] }],
  "max-params": ["warn", 5],
  "max-lines-per-function": [
    "warn",
    { max: 500, skipBlankLines: true, skipComments: true },
  ],
  "@typescript-eslint/no-floating-promises": "warn",
  "@typescript-eslint/no-unsafe-argument": "warn",
  "prettier/prettier": ["error", { endOfLine: "auto" }],
} satisfies Partial<Record<string, Linter.RuleEntry>>

type SharedEslintConfigOptions = {
  ignores?: string[]
  sourceType?: "module" | "commonjs"
  tsconfigRootDir?: string
  globals?: Record<string, boolean>
  rules?: Partial<Record<string, Linter.RuleEntry>>
  parserOptions?: Record<string, unknown>
  /** Source files that `package.json` `exports` publishes; each export needs a doc comment. */
  publicEntryPoints?: string[]
}

// tsup's transient config bundle — build and lint can run concurrently, so eslint can catch it mid-delete.
const alwaysIgnored = ["tsup.config.bundled_*"]

export function createSharedEslintConfig({
  ignores = [],
  sourceType = "module",
  tsconfigRootDir,
  globals: customGlobals = {},
  rules = {},
  parserOptions = {},
  publicEntryPoints = [],
}: SharedEslintConfigOptions = {}) {
  return tseslint.config(
    { ignores: [...alwaysIgnored, ...ignores] },
    eslint.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    eslintPluginPrettierRecommended,
    {
      languageOptions: {
        globals: customGlobals,
        sourceType,
        parserOptions: {
          projectService: true,
          tsconfigRootDir,
          ...parserOptions,
        },
      },
    },
    {
      rules: {
        ...sharedRules,
        ...rules,
      },
    },
    ...(publicEntryPoints.length > 0
      ? [
          {
            files: publicEntryPoints,
            plugins: {
              linea: {
                rules: { "documented-public-exports": documentedPublicExports },
              },
            },
            rules: { "linea/documented-public-exports": "error" as const },
          },
        ]
      : []),
    {
      files: ["**/*.{spec,test,e2e-spec}.{ts,tsx}"],
      rules: { "max-lines-per-function": "off", "max-params": "off" },
    }
  )
}

export { globals }
export { sharedRules as sharedEslintRules }
