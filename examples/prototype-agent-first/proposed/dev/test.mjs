// Bundles the tests, because demo-kit is written for a bundler, and runs them.
import { spawnSync } from "node:child_process"
import { build } from "esbuild"

await build({
  entryPoints: ["proposed/dev/runtime.test.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "dist/runtime.test.mjs",
  logLevel: "warning",
})
const { status } = spawnSync(
  process.execPath,
  ["--test", "dist/runtime.test.mjs"],
  { stdio: "inherit" }
)
process.exit(status ?? 1)
