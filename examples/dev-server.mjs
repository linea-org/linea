// Shared by the browser examples. `build` writes a static site to dist/; `start` serves it with esbuild, rebuilding on every request.
import { execFileSync } from "node:child_process"
import { copyFileSync, existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"

// esbuild is each example's own dependency, so resolve it from the example, not from this shared file.
const esbuildPath = createRequire(join(process.cwd(), "package.json")).resolve(
  "esbuild"
)
const { build, context } = await import(pathToFileURL(esbuildPath).href)

const [command, ...flags] = process.argv.slice(2)
if (command !== "build" && command !== "start") {
  console.error(
    "Usage: node ../dev-server.mjs build|start [--demo|--live] [--port=N]"
  )
  process.exit(2)
}

// The demo-* examples answer the SDK in the page, so they need no Environment.
const demo = flags.includes("--demo")
// The same demos on a real Linea, as demo-kit/live/setup.mjs prepared it.
const live = flags.includes("--live") ? readLiveConfig() : null
const defaultPort =
  flags.find((flag) => flag.startsWith("--port="))?.slice("--port=".length) ??
  4100

const example = basename(process.cwd())
const environmentId = process.env.LINEA_ENVIRONMENT_ID ?? ""
const apiUrl = process.env.LINEA_API_URL?.trim() || "https://api.getlinea.app"
const port = Number(process.env.PORT ?? defaultPort)
const host = "127.0.0.1"
// Must be `localhost`, not 127.0.0.1: it is the origin the Environment trusts and the identity provider redirects to.
const origin = `http://localhost:${port}`

function readLiveConfig() {
  const path = join(import.meta.dirname, "demo-kit", "live.local.json")
  try {
    return JSON.parse(readFileSync(path, "utf8"))
  } catch {
    // Never on demo data instead: whoever asked for live mode must know that it did not start.
    console.error(
      `Live mode needs a Linea, and ${path} does not describe one. Nothing was started.\nPrepare the local Linea with: pnpm --filter linea-demo-kit live:setup\nSee examples/demo-kit/README.md.`
    )
    process.exit(1)
  }
}

if (command === "start" && !demo && !live && !environmentId) {
  console.error(
    [
      `${example} needs a Linea Environment before it can start. This value is not set:`,
      "  LINEA_ENVIRONMENT_ID  the Environment ID, shown in the Linea UI",
      "",
      "Optional:",
      "  LINEA_API_URL  the Linea API to call (default: https://api.getlinea.app); http is accepted for localhost only",
      "  PORT           where to listen (default: 4100)",
      "",
      `In that Environment's trust settings, add ${origin} to Allowed browser origins and Allowed redirect origins,`,
      `configure your identity provider and register ${origin}/ as a redirect URI there.`,
      "The Linea SDK packages are not published yet and the hosted API is early access, so there is no local stand-in.",
      "See examples/README.md.",
    ].join("\n")
  )
  process.exit(1)
}

// Only `start` builds the linked SDK packages, as `pnpm build` already does; a packed copy installs tarballs instead.
const workspaceRoot = join(import.meta.dirname, "..")
if (
  command === "start" &&
  existsSync(join(workspaceRoot, "pnpm-workspace.yaml"))
) {
  const name = JSON.parse(readFileSync("package.json", "utf8")).name
  // Run pnpm by the absolute path it started us from, never by a PATH lookup.
  const pnpmCli = process.env.npm_execpath
  if (!pnpmCli) {
    console.error(
      `Start ${example} through pnpm (pnpm --filter ${name} start) so the SDK packages can be built first.`
    )
    process.exit(1)
  }
  const pnpmIsJavaScript = /\.[cm]?js$/.test(pnpmCli)
  execFileSync(
    pnpmIsJavaScript ? process.execPath : pnpmCli,
    [
      ...(pnpmIsJavaScript ? [pnpmCli] : []),
      "--filter",
      `${name}^...`,
      "build",
    ],
    { cwd: workspaceRoot, stdio: "inherit" }
  )
}

const entryPoint = ["src/main.tsx", "src/main.ts"].find((file) =>
  existsSync(file)
)
if (!entryPoint)
  throw new Error(`${example} has no src/main.ts or src/main.tsx`)

// CopilotKit's A2UI package needs zod 3's API, served by `zod/v3` with or without this repository's zod override.
const zodThreeForA2ui = {
  name: "zod-3-for-a2ui",
  setup({ onResolve, resolve }) {
    onResolve({ filter: /^zod$/ }, ({ importer, kind, resolveDir }) =>
      /[\\/]@a2ui[\\/]web_core[\\/]/.test(importer)
        ? resolve("zod/v3", { kind, resolveDir })
        : undefined
    )
  },
}

const options = {
  plugins: [zodThreeForA2ui],
  entryPoints: [entryPoint],
  bundle: true,
  format: "esm",
  target: "es2022",
  platform: "browser",
  loader: { ".ttf": "dataurl", ".woff": "dataurl", ".woff2": "dataurl" },
  // Public values only: both end up in the browser bundle.
  define: {
    LINEA_ENVIRONMENT_ID: JSON.stringify(environmentId),
    LINEA_API_URL: JSON.stringify(apiUrl),
    "globalThis.LINEA_LIVE": JSON.stringify(live),
  },
  entryNames: "main",
}

if (command === "build") {
  await build({ ...options, outdir: "dist", logLevel: "warning" })
  copyFileSync(join("public", "index.html"), join("dist", "index.html"))
  console.log(`Built ${example} into dist/`)
} else {
  const server = await (
    await context({
      ...options,
      outdir: "public",
      write: false,
      logLevel: "warning",
    })
  ).serve({ host, port, servedir: "public" })
  console.log(
    `Serving ${example} at ${origin} (listening on ${server.hosts[0]}:${server.port})`
  )
  console.log(
    demo
      ? "Using demo data: no Linea API is called"
      : `Calling ${live?.apiUrl ?? apiUrl}`
  )
}
