// The one command: builds the SDK packages when they have changed, then runs the local server.
import { execFileSync } from "node:child_process"
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"

const example = join(import.meta.dirname, "../..")
const workspace = join(example, "../..")
process.chdir(example)

const turbo = createRequire(join(workspace, "package.json")).resolve(
  "turbo/bin/turbo"
)
console.log("Building the SDK packages, if they have changed")
try {
  execFileSync(
    process.execPath,
    [turbo, "build", "--filter=linea-prototype-agent-first^..."],
    {
      cwd: workspace,
      encoding: "utf8",
      stdio: "pipe",
      env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1" },
    }
  )
} catch (cause) {
  console.error(`${cause.stdout}\n${cause.stderr}`)
  process.exit(1)
}

const outfile = join(example, "dist/server.mjs")
await build({
  entryPoints: ["proposed/dev/server.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["esbuild"],
  outfile,
  logLevel: "warning",
})
await import(pathToFileURL(outfile).href)
