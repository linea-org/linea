// The Linea that `linea dev` started on this machine, and only that one.
import { readFileSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { Linea } from "@linealabs/sdk/server"

export const apiUrl = "http://localhost:4100"
export const dashboardUrl = "http://localhost:4101"

/** A mistake to explain to the person who ran the script, without a stack. */
export class SetupError extends Error {}

function readDevState() {
  const path = join(homedir(), ".config", "linea", "dev.json")
  try {
    const state = JSON.parse(readFileSync(path, "utf8"))
    if (state.seeded && state.platform) return state
  } catch {
    // Missing or damaged: reported below.
  }
  throw new SetupError(
    `${path} has no local Linea. Start one first: see "Start a local Linea" in packages/cli/README.md.`
  )
}

/**
 * The public API of that Linea, and the Application `linea dev` made in it. Another Linea can hold this port while
 * ours looks healthy, so its health says nothing: only ours knows this key and Workflow.
 */
export async function connect() {
  const { seeded } = readDevState()
  const linea = new Linea({ apiKey: seeded.apiKey, baseUrl: apiUrl })
  try {
    const { applicationId } = await linea.workflows.get(seeded.workflowId)
    return { linea, applicationId }
  } catch (error) {
    throw new SetupError(
      `The Linea that linea dev started does not answer on ${apiUrl}, so nothing was changed. Start it with linea dev. If something else uses that port, stop that first.`,
      { cause: error }
    )
  }
}

/** The Environment's own GitHub Connection that can write issues. The SDK has no method for this public route yet. */
export async function findGitHubConnection(environmentId) {
  const { seeded } = readDevState()
  const response = await fetch(
    `${apiUrl}/v1/environments/${environmentId}/connections`,
    { headers: { authorization: `Bearer ${seeded.apiKey}` } }
  )
  if (!response.ok) {
    throw new SetupError(
      `Reading the Connections of Environment ${environmentId} answered ${response.status}. Check LINEA_ENVIRONMENT_ID.`
    )
  }
  const connections = await response.json()
  const [connection, ...others] = connections.filter(
    ({ provider, status, scopes }) =>
      provider === "github" &&
      status === "active" &&
      scopes.includes("issues:write")
  )
  if (!connection || others.length > 0) {
    throw new SetupError(
      `The store demo needs one active GitHub Connection with Issues set to Read and write in Environment ${environmentId}, and it has ${connection ? others.length + 1 : "none"}. Nothing was changed.`
    )
  }
  return connection
}

/** The local API and its matching Docker Compose project must use the same clone. */
export async function localComposeFile() {
  const { platform } = readDevState()
  await connect()
  return realpathSync(join(platform, "docker", "local", "compose.yml"))
}
