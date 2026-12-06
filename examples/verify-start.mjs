// Used by the pack tests: runs a browser example's own build and start scripts from an installed copy, so they cannot silently rot.
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { cpSync, existsSync, readFileSync } from "node:fs"
import { createServer } from "node:net"
import { basename, join } from "node:path"

const environmentId = "80000000-0000-4000-8000-000000000008"

function withoutLinea(env) {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !name.startsWith("LINEA_"))
  )
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once("error", reject)
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function waitFor(url, child, output, attemptsLeft = 100) {
  if (child.exitCode !== null) {
    throw new Error(`start exited early (${child.exitCode}):\n${output()}`)
  }
  if (attemptsLeft === 0) throw new Error(`start never listened:\n${output()}`)
  const response = await fetch(url).catch(() => undefined)
  if (response) return response
  await new Promise((resolve) => setTimeout(resolve, 100))
  return waitFor(url, child, output, attemptsLeft - 1)
}

// Only sources: a copy that carries node_modules (linked back to the checkout) or a stale dist would not prove a clean install.
export function copyExampleSource(example, destination) {
  cpSync(example, destination, {
    recursive: true,
    filter: (source) => {
      const name = basename(source)
      return (
        name !== "node_modules" &&
        name !== "dist" &&
        name !== ".turbo" &&
        !name.endsWith(".tsbuildinfo")
      )
    },
  })
}

/**
 * @param {{ directory: string, pnpmCommand: string, pnpmArguments: (a: string[]) => string[], rootMarkup: string, bundleIncludes: string[] }} options
 */
export async function verifyBrowserExample(options) {
  const { directory, pnpmCommand, pnpmArguments, rootMarkup, bundleIncludes } =
    options
  const run = (script, env) =>
    spawnSync(pnpmCommand, pnpmArguments(["run", script]), {
      cwd: directory,
      env,
      encoding: "utf8",
    })

  execFileSync(pnpmCommand, pnpmArguments(["run", "build"]), {
    cwd: directory,
    env: withoutLinea(process.env),
    stdio: "inherit",
  })
  const bundle = readFileSync(join(directory, "dist/main.js"), "utf8")
  for (const text of bundleIncludes) {
    if (!bundle.includes(text)) {
      throw new Error(`${directory} bundle does not contain ${text}`)
    }
  }
  if (!existsSync(join(directory, "dist/index.html"))) {
    throw new Error(`${directory} build wrote no index.html`)
  }

  // A clean checkout has no Environment: start must say exactly what is missing.
  const unconfigured = run("start", withoutLinea(process.env))
  if (
    unconfigured.status === 0 ||
    !unconfigured.stderr.includes("LINEA_ENVIRONMENT_ID") ||
    !unconfigured.stderr.includes("examples/README.md")
  ) {
    throw new Error(
      `start without LINEA_ENVIRONMENT_ID gave status ${unconfigured.status}:\n${unconfigured.stderr}`
    )
  }

  const port = await freePort()
  const child = spawn(pnpmCommand, pnpmArguments(["run", "start"]), {
    cwd: directory,
    env: {
      ...withoutLinea(process.env),
      LINEA_ENVIRONMENT_ID: environmentId,
      PORT: String(port),
    },
    // Its own process group, so the whole pnpm > node chain can be stopped.
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  })
  let log = ""
  child.stdout.on("data", (chunk) => (log += chunk))
  child.stderr.on("data", (chunk) => (log += chunk))
  try {
    const origin = `http://127.0.0.1:${port}`
    const page = await waitFor(`${origin}/`, child, () => log)
    const html = await page.text()
    if (!page.ok || !html.includes(rootMarkup)) {
      throw new Error(`start served an unexpected page:\n${html}`)
    }
    const script = await (await fetch(`${origin}/main.js`)).text()
    for (const text of [...bundleIncludes, environmentId]) {
      if (!script.includes(text)) {
        throw new Error(`served main.js does not contain ${text}`)
      }
    }
  } finally {
    process.kill(-child.pid, "SIGTERM")
  }
}
