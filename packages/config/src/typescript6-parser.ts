import ts from "@typescript/typescript6"

// typescript-eslint refuses TypeScript 7.0, and this check only needs a program.
// The parser is the TypeScript 6 API, kept off the `typescript` package name so
// the rest of the repo can depend on TypeScript 7 directly.

type ParserOptions = {
  tsconfigRootDir?: string
  parserOptions?: { tsconfigRootDir?: string }
}

const programs = new Map<string, ts.Program>()

function rootDirOf(options: ParserOptions): string {
  const rootDir =
    options.tsconfigRootDir ?? options.parserOptions?.tsconfigRootDir
  if (!rootDir) {
    throw new Error("Public-export lint requires parserOptions.tsconfigRootDir")
  }
  return rootDir
}

function programFor(rootDir: string): ts.Program {
  const cached = programs.get(rootDir)
  if (cached) return cached

  const configPath = ts.findConfigFile(
    rootDir,
    (fileName) => ts.sys.fileExists(fileName),
    "tsconfig.json"
  )
  if (!configPath) throw new Error(`No tsconfig.json from ${rootDir}`)
  const read = ts.readConfigFile(configPath, (fileName) =>
    ts.sys.readFile(fileName)
  )
  if (read.error) {
    throw new Error(
      ts.flattenDiagnosticMessageText(read.error.messageText, "\n")
    )
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, rootDir)
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
  })
  programs.set(rootDir, program)
  return program
}

const location = { line: 1, column: 0 }

export const typescript6Parser = {
  meta: { name: "linea-typescript6-parser", version: "0.0.1" },
  parseForESLint(_text: string, options: ParserOptions) {
    return {
      ast: {
        type: "Program",
        body: [],
        sourceType: "module",
        comments: [],
        tokens: [],
        loc: { start: location, end: location },
        range: [0, 0],
      },
      services: { program: programFor(rootDirOf(options)) },
    }
  },
}
