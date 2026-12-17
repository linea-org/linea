import type { OxlintConfig } from "oxlint"

type Severity = "off" | "warn" | "error"
type RuleEntry = Severity | [Severity, object]

// The ESLint recommended rules typescript-eslint leaves enabled. Its TypeScript
// replacements (no-unused-vars, no-undef, and the rest of the disabled base
// rules) are not listed here.
const eslintRecommended = [
  "for-direction",
  "no-array-constructor",
  "no-async-promise-executor",
  "no-case-declarations",
  "no-compare-neg-zero",
  "no-cond-assign",
  "no-constant-binary-expression",
  "no-constant-condition",
  "no-control-regex",
  "no-debugger",
  "no-delete-var",
  "no-dupe-else-if",
  "no-duplicate-case",
  "no-empty",
  "no-empty-character-class",
  "no-empty-pattern",
  "no-empty-static-block",
  "no-ex-assign",
  "no-extra-boolean-cast",
  "no-fallthrough",
  "no-global-assign",
  "no-invalid-regexp",
  "no-irregular-whitespace",
  "no-loss-of-precision",
  "no-misleading-character-class",
  "no-nonoctal-decimal-escape",
  "no-prototype-builtins",
  "no-regex-spaces",
  "no-self-assign",
  "no-shadow-restricted-names",
  "no-sparse-arrays",
  "no-unassigned-vars",
  "no-unexpected-multiline",
  "no-unsafe-finally",
  "no-unsafe-optional-chaining",
  "no-unused-expressions",
  "no-unused-labels",
  "no-unused-private-class-members",
  "no-unused-vars",
  "no-useless-assignment",
  "no-useless-backreference",
  "no-useless-catch",
  "no-useless-escape",
  "no-var",
  "prefer-const",
  "prefer-rest-params",
  "prefer-spread",
  "preserve-caught-error",
  "require-yield",
  "use-isnan",
  "valid-typeof",
] as const

// typescript-eslint recommended-type-checked, minus the base rules above.
const typescriptRecommended = [
  "await-thenable",
  "ban-ts-comment",
  "no-array-delete",
  "no-base-to-string",
  "no-duplicate-enum-values",
  "no-duplicate-type-constituents",
  "no-empty-object-type",
  "no-explicit-any",
  "no-extra-non-null-assertion",
  "no-for-in-array",
  "no-implied-eval",
  "no-misused-new",
  "no-misused-promises",
  "no-namespace",
  "no-non-null-asserted-optional-chain",
  "no-redundant-type-constituents",
  "no-require-imports",
  "no-this-alias",
  "no-unnecessary-type-assertion",
  "no-unnecessary-type-constraint",
  "no-unsafe-assignment",
  "no-unsafe-call",
  "no-unsafe-declaration-merging",
  "no-unsafe-enum-comparison",
  "no-unsafe-function-type",
  "no-unsafe-member-access",
  "no-unsafe-return",
  "no-unsafe-unary-minus",
  "no-wrapper-object-types",
  "only-throw-error",
  "prefer-as-const",
  "prefer-namespace-keyword",
  "prefer-promise-reject-errors",
  "require-await",
  "restrict-plus-operands",
  "restrict-template-expressions",
  "triple-slash-reference",
  "unbound-method",
] as const

const sharedRules: Record<string, RuleEntry> = {
  ...Object.fromEntries(
    eslintRecommended.map((rule) => [`eslint/${rule}`, "error"])
  ),
  ...Object.fromEntries(
    typescriptRecommended.map((rule) => [`typescript/${rule}`, "error"])
  ),
  "typescript/no-floating-promises": "warn",
  "typescript/no-unsafe-argument": "warn",
  "eslint/no-console": ["error", { allow: ["warn", "error"] }],
  "eslint/max-params": ["warn", { max: 5 }],
  "eslint/max-lines-per-function": [
    "warn",
    { max: 500, skipBlankLines: true, skipComments: true },
  ],
}

export type LineaOxlintOptions = {
  ignorePatterns?: string[]
  env?: { browser?: boolean; node?: boolean }
  rules?: Record<string, RuleEntry>
}

// Formatting stays in `pnpm format:check`. These are the rules ESLint was running.
export function createLineaOxlintConfig({
  ignorePatterns = [],
  env,
  rules = {},
}: LineaOxlintOptions = {}): OxlintConfig {
  return {
    plugins: ["eslint", "typescript"] as const,
    categories: { correctness: "off" } as const,
    ignorePatterns: ["tsup.config.bundled_*", ...ignorePatterns],
    env,
    rules: { ...sharedRules, ...rules },
    overrides: [
      {
        files: ["**/*.{spec,test,e2e-spec}.{ts,tsx}"],
        rules: {
          "eslint/max-lines-per-function": "off",
          "eslint/max-params": "off",
        },
      },
    ],
  }
}
