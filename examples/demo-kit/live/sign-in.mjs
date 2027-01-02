// Runs the demo identity provider, and lets the local Linea reach it, until Ctrl-C.
import { execFileSync } from "node:child_process"
import { realpathSync } from "node:fs"
import {
  identityProviderPort as port,
  issuer,
  serveIdentityProvider,
} from "./identity-provider.mjs"
import { localComposeFile } from "./local-linea.mjs"

function docker(...args) {
  try {
    const options = { encoding: "utf8", stdio: "pipe" }
    return execFileSync("docker", args, options).trim() // NOSONAR: the user's own docker, from their PATH
  } catch (error) {
    // Its own message holds the whole command, with the relay's source.
    throw new Error(`docker ${args[0]}: ${error.stderr || error.code}`)
  }
}

const relayName = "linea-demos-sign-in"

// Inside its container, Linea's `localhost` is the container. This passes that one port on to this machine.
const relay = `const net = require("node:net")
for (const host of ["127.0.0.1", "::1"]) net.createServer((inside) => {
  const outside = net.connect(${port}, "host.docker.internal")
  inside.pipe(outside).pipe(inside)
  inside.on("error", () => outside.destroy())
  outside.on("error", () => inside.destroy())
}).listen(${port}, host)`

/** Also one that an earlier sign-in left behind. That one is not in use: this process holds the port it passes on to. */
function removeRelay() {
  const label = `label=com.docker.compose.project=${relayName}`
  const id = docker("ps", "--all", "--quiet", "--filter", label)
  if (id) docker("rm", "--force", id)
}

async function startRelay() {
  const composeFile = await localComposeFile()
  const [api, ...others] = docker(
    "ps",
    "--quiet",
    "--filter",
    "label=com.docker.compose.project=linea-dev",
    "--filter",
    "label=com.docker.compose.service=api"
  ).split("\n")
  if (!api || others.length) {
    throw new Error("Choose the Docker context running the local Linea API.")
  }
  const containerComposeFile = docker(
    "inspect",
    "--format",
    '{{index .Config.Labels "com.docker.compose.project.config_files"}}',
    api
  )
  if (realpathSync(containerComposeFile) !== composeFile) {
    throw new Error("This Docker context is running a different Linea API.")
  }
  const image = docker("inspect", "--format", "{{.Config.Image}}", api)
  removeRelay()
  docker(
    "run",
    "--detach",
    "--rm",
    "--name",
    relayName,
    // The image carries the labels of linea dev's own API, which the search above goes by.
    "--label",
    `com.docker.compose.project=${relayName}`,
    "--network",
    `container:${api}`,
    "--no-healthcheck",
    image,
    "node",
    "-e",
    relay
  )
}

try {
  await serveIdentityProvider()
  await startRelay()
} catch (error) {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is in use. Is the sign-in already running?`
      : error.message
  )
  process.exit(1)
}
console.log(
  `The demo identity provider is on ${issuer}. Ctrl-C stops it.\nAfter linea dev starts again, start this again too.`
)
// However this ends, except for a kill that no process can handle.
process.once("exit", () => {
  try {
    removeRelay()
  } catch {
    // The API container or Docker may have already stopped.
  }
})
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.once(signal, () => process.exit())
}
