// Bundles the tests, because demo-kit is written for a bundler, and runs them.
import { spawnSync } from "node:child_process"
import { build } from "esbuild"

await build({
  entryPoints: {
    "runtime.test": "proposed/dev/runtime.test.ts",
    "server.test": "proposed/dev/server.test.ts",
    "server-under-test": "proposed/dev/server.ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["esbuild"],
  outdir: "dist/test",
  outExtension: { ".js": ".mjs" },
  logLevel: "warning",
})
const { status } = spawnSync(
  process.execPath,
  ["--test", "dist/test/runtime.test.mjs", "dist/test/server.test.mjs"],
  { stdio: "inherit" }
)
process.exit(status ?? 1)
