// Type-checks every TypeScript sample in the READMEs and in SDK doc comments against the built
// packages, and refuses placeholder ids that the API would reject. Run `pnpm build` first.
import { execFileSync } from "node:child_process"
import {
  copyFileSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join, resolve } from "node:path"

const repository = resolve(import.meta.dirname, "..")
// sdk-react depends on the SDK, React and CopilotKit, so samples from every README resolve there.
const host = join(repository, "packages/sdk-react")

const readmes = globSync(
  ["README.md", "packages/*/README.md", "examples/**/README.md"],
  { cwd: repository, exclude: (path) => path.includes("node_modules") }
)
const sources = globSync("packages/{sdk,sdk-react}/src/**/*.{ts,tsx}", {
  cwd: repository,
  exclude: (path) => path.includes(".spec."),
})

function markdownSamples(file) {
  const lines = readFileSync(join(repository, file), "utf8").split("\n")
  const samples = []
  let open
  lines.forEach((line, index) => {
    if (open && line.trim() === "```") {
      samples.push({ file, line: open.line, code: open.code.join("\n") })
      open = undefined
    } else if (open) open.code.push(line)
    else if (/^```(ts|tsx)\s*$/.test(line.trim()))
      open = { line: index + 1, code: [] }
  })
  return samples
}

function docSamples(file) {
  const text = readFileSync(join(repository, file), "utf8")
  return [...text.matchAll(/\/\*\*[\s\S]*?\*\//g)].flatMap((comment) => {
    const start = text.slice(0, comment.index).split("\n").length
    const lines = comment[0]
      .replace(/\*\/$/, "")
      .split("\n")
      .map((line) => line.replace(/^\s*\* ?/, ""))
    const samples = []
    let open
    lines.forEach((line, index) => {
      if (line.startsWith("@")) open = undefined
      if (line.trim() === "@example") {
        open = { file, line: start + index, code: "" }
        samples.push(open)
      } else if (open) open.code += `${line}\n`
    })
    return samples
  })
}

const idKeys =
  "environmentId|workflowId|agentId|applicationId|conversationId|executionId|approvalRequestId|connectionId"
const badIds = [
  [
    new RegExp(
      `\\b(?:${idKeys})\\s*[:=]\\s*"(?![0-9a-f]{8}-[0-9a-f-]{27}")[^"]*"`
    ),
    "ids are UUIDs",
  ],
  [/"(?:wf|env|app|workflow|agent|sub|conv)_\w+"/, "ids are UUIDs"],
  [
    /\bexternalSubjectId\s*:\s*"/,
    "an External Subject id comes from subjects.provision",
  ],
]

const samples = [
  ...readmes.flatMap(markdownSamples),
  ...sources.flatMap(docSamples),
]
const problems = samples.flatMap(({ file, line, code }) =>
  badIds
    .filter(([pattern]) => pattern.test(code))
    .map(
      ([pattern, why]) => `${file}:${line} ${code.match(pattern)[0]}: ${why}`
    )
)

const directory = mkdtempSync(join(host, ".samples-"))
try {
  // Copied next to the samples so that its imports resolve like theirs.
  copyFileSync(
    join(import.meta.dirname, "sample-globals.ts"),
    join(directory, "globals.ts")
  )
  for (const { file, line, code } of samples) {
    // A sample without imports is a fragment of a function body, which may `return`.
    const source = /^(?:import|export|"use client")\b/m.test(code)
      ? code
      : `export async function sample() {\n${code}\n}`
    writeFileSync(
      join(directory, `${file.replaceAll("/", "__")}__L${line}.tsx`),
      `${source}\nexport {}\n`
    )
  }
  writeFileSync(
    join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        target: "ES2022",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "bundler",
        jsx: "react-jsx",
        types: ["node"],
        skipLibCheck: true,
      },
      include: ["*.ts", "*.tsx"],
    })
  )
  try {
    execFileSync(
      process.execPath,
      [join(host, "node_modules/typescript/bin/tsc"), "-p", directory],
      { cwd: directory, stdio: "pipe", encoding: "utf8" }
    )
  } catch (error) {
    problems.push(
      error.stdout
        .replace(/__/g, "/")
        .replace(/\/L(\d+)\.tsx/g, " sample at line $1,")
    )
  }
} finally {
  rmSync(directory, { recursive: true, force: true })
}

if (problems.length > 0) {
  console.error(problems.join("\n"))
  process.exit(1)
}
console.log(`${samples.length} code samples type-check`)
