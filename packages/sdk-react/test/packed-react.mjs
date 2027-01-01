import { execFileSync } from "node:child_process"
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  copyExampleSource,
  verifyBrowserExample,
} from "../../../examples/verify-start.mjs"

const repository = resolve(import.meta.dirname, "../../..")
const temporary = mkdtempSync(join(tmpdir(), "linealabs-sdk-react-"))
const pnpmCli = process.env.npm_execpath
if (!pnpmCli) throw new Error("pnpm executable path is unavailable")
const pnpmIsJavaScript = /\.[cm]?js$/.test(pnpmCli)
const pnpmCommand = pnpmIsJavaScript ? process.execPath : pnpmCli
const pnpmArguments = (arguments_) =>
  pnpmIsJavaScript ? [pnpmCli, ...arguments_] : arguments_
const consumers = [
  {
    directory: "react",
    example: "examples/sdk-react",
    expected: "Linea approvals",
  },
  {
    directory: "copilotkit",
    example: "examples/sdk-react-copilotkit",
    expected: "linea_approval_request",
  },
]
try {
  cpSync(
    resolve(repository, "examples/dev-server.mjs"),
    join(temporary, "examples", "dev-server.mjs")
  )
  for (const packageName of ["@linealabs/sdk", "@linealabs/sdk-react"]) {
    execFileSync(
      pnpmCommand,
      pnpmArguments([
        "--filter",
        packageName,
        "pack",
        "--pack-destination",
        temporary,
      ]),
      { cwd: repository, stdio: "inherit" }
    )
  }
  const archives = readdirSync(temporary).filter((file) =>
    file.endsWith(".tgz")
  )
  const sdkArchive = archives.find(
    (file) =>
      file.startsWith("linealabs-sdk-") &&
      !file.startsWith("linealabs-sdk-react-")
  )
  const reactArchive = archives.find((file) =>
    file.startsWith("linealabs-sdk-react-")
  )
  if (!sdkArchive || !reactArchive) {
    throw new Error("Packed archives are missing")
  }
  const verifyConsumer = async (consumer) => {
    // Kept under examples/ because the example's scripts use the shared ../dev-server.mjs.
    const consumerDirectory = join(temporary, "examples", consumer.directory)
    copyExampleSource(resolve(repository, consumer.example), consumerDirectory)
    const packageJson = JSON.parse(
      readFileSync(join(consumerDirectory, "package.json"), "utf8")
    )
    packageJson.dependencies["@linealabs/sdk"] =
      `file:${join(temporary, sdkArchive)}`
    packageJson.dependencies["@linealabs/sdk-react"] =
      `file:${join(temporary, reactArchive)}`
    packageJson.pnpm = {
      overrides: {
        "@linealabs/sdk": `file:${join(temporary, sdkArchive)}`,
      },
    }
    writeFileSync(
      join(consumerDirectory, "package.json"),
      JSON.stringify(packageJson, null, 2)
    )
    // Without a lockfile the install floats to versions published minutes ago that cannot install yet.
    writeFileSync(
      join(consumerDirectory, ".npmrc"),
      "minimum-release-age=1440\n"
    )
    execFileSync(
      pnpmCommand,
      pnpmArguments([
        "install",
        "--ignore-scripts",
        "--no-lockfile",
        "--strict-peer-dependencies",
      ]),
      { cwd: consumerDirectory, stdio: "inherit" }
    )
    // Server Components rely on the directive being in the published entry files.
    for (const entry of [
      "index.js",
      "index.cjs",
      "ui.js",
      "ui.cjs",
      "copilotkit.js",
      "copilotkit.cjs",
    ]) {
      const source = readFileSync(
        join(
          consumerDirectory,
          "node_modules/@linealabs/sdk-react/dist",
          entry
        ),
        "utf8"
      )
      if (!source.startsWith('"use client";')) {
        throw new Error(`${entry} is missing the "use client" directive`)
      }
    }
    execFileSync(pnpmCommand, pnpmArguments(["run", "typecheck"]), {
      cwd: consumerDirectory,
      stdio: "inherit",
    })
    // The examples skip library checks for their dependencies' sake, so check ours on their own.
    writeFileSync(
      join(consumerDirectory, "linea-types.ts"),
      [
        "@linealabs/sdk/user",
        "@linealabs/sdk-react",
        "@linealabs/sdk-react/ui",
        "@linealabs/sdk-react/copilotkit",
      ]
        .map(
          (entry, index) =>
            `import * as entry${index} from "${entry}"\nexport { entry${index} }\n`
        )
        .join("")
    )
    writeFileSync(
      join(consumerDirectory, "tsconfig.linea.json"),
      JSON.stringify({
        extends: "./tsconfig.json",
        compilerOptions: { skipLibCheck: false, types: [] },
        include: ["linea-types.ts"],
      })
    )
    execFileSync(
      pnpmCommand,
      pnpmArguments(["exec", "tsc", "--project", "tsconfig.linea.json"]),
      { cwd: consumerDirectory, stdio: "inherit" }
    )
    await verifyBrowserExample({
      directory: consumerDirectory,
      pnpmCommand,
      pnpmArguments,
      rootMarkup: 'id="root"',
      bundleIncludes: [consumer.expected],
    })
  }
  // One at a time: the installs and dev servers must not compete.
  await consumers.reduce(
    (previous, consumer) => previous.then(() => verifyConsumer(consumer)),
    Promise.resolve()
  )
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
