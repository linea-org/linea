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
const temporary = mkdtempSync(join(tmpdir(), "linealabs-sdk-browser-"))
const pnpmCli = process.env.npm_execpath
if (!pnpmCli) throw new Error("pnpm executable path is unavailable")
const pnpmIsJavaScript = /\.(?:c|m)?js$/.test(pnpmCli)
const pnpmCommand = pnpmIsJavaScript ? process.execPath : pnpmCli
const pnpmArguments = (arguments_) =>
  pnpmIsJavaScript ? [pnpmCli, ...arguments_] : arguments_
try {
  execFileSync(
    pnpmCommand,
    pnpmArguments([
      "--filter",
      "@linealabs/sdk",
      "pack",
      "--pack-destination",
      temporary,
    ]),
    { cwd: repository, stdio: "inherit" }
  )
  const archives = readdirSync(temporary).filter((file) =>
    file.endsWith(".tgz")
  )
  const sdkArchive = archives.find((file) => file.startsWith("linealabs-sdk-"))
  if (!sdkArchive) throw new Error("Packed archives are missing")
  // The example keeps its place under examples/ because its scripts use the shared ../dev-server.mjs.
  const exampleDirectory = join(temporary, "examples", "sdk-browser")
  copyExampleSource(
    resolve(repository, "examples/sdk-browser"),
    exampleDirectory
  )
  cpSync(
    resolve(repository, "examples/dev-server.mjs"),
    join(temporary, "examples", "dev-server.mjs")
  )
  const packageJson = JSON.parse(
    readFileSync(join(exampleDirectory, "package.json"), "utf8")
  )
  packageJson.dependencies["@linealabs/sdk"] =
    `file:${join(temporary, sdkArchive)}`
  writeFileSync(
    join(exampleDirectory, "package.json"),
    JSON.stringify(packageJson, null, 2)
  )
  // Without a lockfile the install floats to whatever the registry lists, including versions published minutes ago and not yet installable.
  writeFileSync(join(exampleDirectory, ".npmrc"), "minimum-release-age=1440\n")
  execFileSync(
    pnpmCommand,
    pnpmArguments(["install", "--ignore-scripts", "--no-lockfile"]),
    { cwd: exampleDirectory, stdio: "inherit" }
  )
  execFileSync(pnpmCommand, pnpmArguments(["run", "typecheck"]), {
    cwd: exampleDirectory,
    stdio: "inherit",
  })
  await verifyBrowserExample({
    directory: exampleDirectory,
    pnpmCommand,
    pnpmArguments,
    rootMarkup: 'id="app"',
    bundleIncludes: ["/v1/user/approval-requests"],
  })
  const bundle = readFileSync(join(exampleDirectory, "dist/main.js"), "utf8")
  if (!bundle.includes("/v1/user/approval-requests")) {
    throw new Error("Packed browser example omitted the public approval route")
  }
  for (const route of [
    "/v1/user/connections/authorizations/{authorizationId}",
    "/v1/user/connections/{connectionId}/authorizations",
    "/v1/user/connections/{connectionId}/uses",
  ]) {
    if (!bundle.includes(route)) {
      throw new Error(`Packed browser example omitted ${route}`)
    }
  }
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
