// Runs the demo identity provider, and lets the local Linea reach it, until Ctrl-C.
import { execFileSync } from "node:child_process"
import { realpathSync } from "node:fs"
import {
  identityProviderPort as port,
  issuer,
  serveIdentityProvider,
} from "./identity-provider.mjs"
import { localComposeFile } from "./local-linea.mjs"

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim() // NOSONAR: the user's own docker, from their PATH

const relayName = "linea-demos-sign-in"

// Inside its container, Linea's `localhost` is the container. This passes that one port on to this machine.
const relay = `const net = require("node:net")
for (const host of ["127.0.0.1", "::1"]) net.createServer((inside) => {
  const outside = net.connect(${port}, "host.docker.internal")
  inside.pipe(outside).pipe(inside)
  inside.on("error", () => outside.destroy())
  outside.on("error", () => inside.destroy())
}).listen(${port}, host)`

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
  return docker(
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

const server = await serveIdentityProvider()
let relayId
try {
  relayId = await startRelay()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
console.log(
  `The demo identity provider is on ${issuer}. Ctrl-C stops it.\nAfter linea dev starts again, start this again too.`
)
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server.close()
    server.closeAllConnections()
    try {
      docker("rm", "--force", relayId)
    } catch {
      // The API container or Docker may have already stopped.
    }
  })
}
