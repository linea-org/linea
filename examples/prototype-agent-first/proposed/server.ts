// PROPOSED, not part of the Linea SDK: starting an agent by name from your own backend.
import type { AgentRun, RunInput } from "./run.ts"

const pollMs = 300

/** `baseUrl` is the local prototype. The real thing would take an Environment key as well. */
export function createLinea({
  baseUrl = process.env.LINEA_DEV_URL ?? "http://localhost:4114",
} = {}) {
  async function request(path: string, init?: RequestInit): Promise<AgentRun> {
    const response = await fetch(`${baseUrl}${path}`, init).catch(
      (cause: unknown) => {
        throw new Error(`Nothing answers at ${baseUrl}. Is it started?`, {
          cause,
        })
      }
    )
    const body: unknown = await response.json()
    if (!response.ok) throw new Error((body as { error: string }).error)
    return body as AgentRun
  }

  return {
    agent: (name: string) => ({
      /** Resolves when the run has ended or needs a person. It never approves anything itself. */
      async run(input: RunInput): Promise<AgentRun> {
        let run = await request(
          `/proposed/agents/${encodeURIComponent(name)}/runs`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(input),
          }
        )
        while (run.status === "running") {
          await new Promise((resolve) => setTimeout(resolve, pollMs))
          run = await request(`/proposed/runs/${run.id}`)
        }
        return run
      },
    }),
  }
}
