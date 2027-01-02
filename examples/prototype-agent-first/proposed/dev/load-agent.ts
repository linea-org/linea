// Reads the agent files afresh, so an edit counts from the next message on.
import { createHash } from "node:crypto"
import { existsSync, globSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import type { Agent } from "../agent.ts"
import { RequestError } from "./request-error.ts"

async function load(file: string): Promise<Agent> {
  const { outputFiles } = await build({
    entryPoints: [file],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    logLevel: "silent",
  })
  const [{ contents } = { contents: new Uint8Array() }] = outputFiles
  const hash = createHash("sha256").update(contents).digest("hex").slice(0, 16)
  const directory = join(process.cwd(), "dist", "agents")
  const compiled = join(directory, `${hash}.mjs`)
  if (!existsSync(compiled)) {
    mkdirSync(directory, { recursive: true })
    writeFileSync(compiled, contents)
  }
  const { default: agent } = (await import(pathToFileURL(compiled).href)) as {
    default?: Agent
  }
  if (!agent?.name) throw new Error("has no `export default defineAgent(...)`")
  if (agent.model !== "scripted") {
    throw new Error('can only use model: "scripted" in this prototype')
  }
  return agent
}

/** The simulated API starts a Conversation with a Workflow's id, so each agent's name gets an id of its own. */
export function workflowIdOf(name: string): string {
  const hex = createHash("sha256").update(name).digest("hex")
  const parts = [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(12, 15)}`]
  return [...parts, `8${hex.slice(15, 18)}`, hex.slice(18, 30)].join("-")
}

/** Every agent in `agents/`, by name. Throws when a file is broken or a name is used twice. */
export async function loadAgents(): Promise<Map<string, Agent>> {
  const agents = new Map<string, Agent>()
  for (const file of globSync("agents/*.ts")) {
    const agent = await load(file).catch((cause: unknown) => {
      const text = cause instanceof Error ? cause.message : String(cause)
      throw new Error(`${file}: ${text}`, { cause })
    })
    if (agents.has(agent.name)) {
      throw new Error(`${file}: another agent is already named "${agent.name}"`)
    }
    agents.set(agent.name, agent)
  }
  return agents
}

export async function loadAgent(name: string): Promise<Agent> {
  const agents = await loadAgents()
  const agent = agents.get(name)
  if (agent) return agent
  const names = [...agents.keys()].join(", ") || "none"
  throw new RequestError(
    404,
    `There is no agent named "${name}" in agents/. Found: ${names}.`
  )
}

export async function loadAgentOf(workflowId: string): Promise<Agent> {
  for (const [name, agent] of await loadAgents()) {
    if (workflowIdOf(name) === workflowId) return agent
  }
  throw new Error("The agent of this conversation is no longer in agents/")
}
