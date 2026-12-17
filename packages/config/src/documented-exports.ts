import type { Rule } from "eslint"
// TypeScript 7 ships no compiler API. Symbol and checker access stays on the 6.0 API.
import ts from "@typescript/typescript6"

// A comment has to say something the name does not. A linter cannot judge that, so this checks
// the two cheap ways to fail: a one-or-two word comment, and a comment that is the name again.
const minimumWords = 4

// Openers that restate the declaration instead of saying what the thing is for.
const bannedOpeners = [
  /^route definition for\b/i,
  /^zod (schema|enum|object)\b/i,
  /^(the )?type (of|for)\b/i,
]

function nameWords(name: string): string[] {
  const parts: string[] = []
  let current = ""
  for (let index = 0; index < name.length; index += 1) {
    const char = name.charAt(index)
    const previous = name.charAt(index - 1)
    const next = name.charAt(index + 1)
    const isUpper = char >= "A" && char <= "Z"
    const isLower = char >= "a" && char <= "z"
    const isDigit = char >= "0" && char <= "9"
    if (!isUpper && !isLower && !isDigit) {
      if (current) parts.push(current)
      current = ""
      continue
    }
    const startsWord =
      isUpper &&
      current !== "" &&
      (previous < "A" || previous > "Z" || (next >= "a" && next <= "z"))
    if (startsWord) {
      parts.push(current)
      current = ""
    }
    current += char.toLowerCase()
  }
  if (current) parts.push(current)
  return parts
}

function opensWithBannedPhrase(text: string, name: string): boolean {
  if (bannedOpeners.some((opener) => opener.test(text))) return true
  const opening = nameWords(text).slice(0, nameWords(name).length).join(" ")
  return opening === nameWords(name).join(" ")
}

function words(text: string): string[] {
  return text.split(/\s+/).filter((word) => /[a-z]/i.test(word))
}

function squash(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "")
}

function describe(symbol: ts.Symbol, checker: ts.TypeChecker): string {
  const target =
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol
  return ts.displayPartsToString(target.getDocumentationComment(checker))
}

function declaredAt(symbol: ts.Symbol, checker: ts.TypeChecker): string {
  const target =
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol
  const declaration = target.declarations?.[0]
  if (!declaration) return "an unknown location"
  const file = declaration.getSourceFile()
  const { line } = file.getLineAndCharacterOfPosition(declaration.getStart())
  return `${file.fileName.replace(/^.*\/packages\//, "packages/")}:${line + 1}`
}

function sourceFileFor(
  program: ts.Program,
  filename: string
): ts.SourceFile | undefined {
  return (
    program.getSourceFile(filename) ??
    program
      .getSourceFiles()
      .find((file) => file.fileName.endsWith(`/${filename}`))
  )
}

function isWorkspaceDeclaration(
  symbol: ts.Symbol,
  checker: ts.TypeChecker
): boolean {
  const target =
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol
  const declarations = target.declarations ?? []
  return (
    declarations.length > 0 &&
    declarations.every((declaration) => {
      const name = declaration.getSourceFile().fileName
      return !name.includes("/node_modules/") && !name.includes("/typescript/")
    })
  )
}

/**
 * Requires a doc comment on everything an entry point exports, however the entry point gets it
 * (`export *`, `export { x } from`, or a declaration in the file). Apply it to the files that
 * `package.json` `exports` publishes; the comment is looked up where the symbol is declared, so
 * a re-export is covered by the comment next to its declaration.
 */
export const documentedPublicExports: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Require a doc comment that adds information on every export of a public entry point",
    },
    schema: [],
    messages: {
      missing:
        "`{{name}}` is exported here without a doc comment (declared at {{where}}). Say what it is and when to use it.",
      opener:
        "The doc comment on `{{name}}` (declared at {{where}}) opens with a phrase that restates the declaration. Start with what it is for, in plain words.",
      thin: "The doc comment on `{{name}}` (declared at {{where}}) only repeats its name or is too short to help. Say what it is and when to use it.",
    },
  },
  create(context) {
    const services = context.sourceCode.parserServices as
      { program?: ts.Program | null } | undefined
    const program = services?.program
    return {
      Program(node) {
        if (!program) return
        const checker = program.getTypeChecker()
        const sourceFile = sourceFileFor(program, context.filename)
        const moduleSymbol =
          sourceFile && checker.getSymbolAtLocation(sourceFile)
        if (!moduleSymbol) return
        for (const exported of checker.getExportsOfModule(moduleSymbol)) {
          if (!isWorkspaceDeclaration(exported, checker)) continue
          const data = {
            name: exported.name,
            where: declaredAt(exported, checker),
          }
          const comment = describe(exported, checker).trim()
          if (!comment) {
            context.report({ node, messageId: "missing", data })
          } else if (opensWithBannedPhrase(comment, exported.name)) {
            context.report({ node, messageId: "opener", data })
          } else if (
            words(comment).length < minimumWords ||
            squash(comment) === squash(exported.name)
          ) {
            context.report({ node, messageId: "thin", data })
          }
        }
      },
    }
  },
}
