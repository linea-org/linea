// Reads the agent files afresh, so an edit counts from the next message on.
import { createHash } from "node:crypto"
import { existsSync, globSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { build } from "esbuild"
import type { Agent } from "../agent.ts"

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

export async function loadAgent(name: string): Promise<Agent> {
  const names: string[] = []
  for (const file of globSync("agents/*.ts")) {
    const agent = await load(file).catch((cause: unknown) => {
      const text = cause instanceof Error ? cause.message : String(cause)
      throw new Error(`${file}: ${text}`, { cause })
    })
    if (agent.name === name) return agent
    names.push(agent.name)
  }
  throw new Error(
    `There is no agent named "${name}" in agents/. Found: ${names.join(", ") || "none"}.`
  )
}
