import type { AbstractAgent, useCopilotKit } from "@copilotkit/react-core/v2"
import type { LineaUser } from "@linealabs/sdk/user"
import { countUserChanges } from "../../hooks/use-user-changes.js"

type Core = ReturnType<typeof useCopilotKit>["copilotkit"]

/** Which user each tool call belongs to, as CopilotKit does not know and keeps its messages when the user changes. */
type Owners = {
  calls: Map<string, number>
  watched: WeakSet<Core | AbstractAgent>
}

const ownersOf = new WeakMap<LineaUser, Owners>()

function owners(client: LineaUser): Owners {
  const known = ownersOf.get(client)
  if (known) return known
  const started: Owners = { calls: new Map(), watched: new WeakSet() }
  ownersOf.set(client, started)
  return started
}

/** The user a tool call belongs to. One that {@link watchToolCalls} did not see arrive is of whoever it is first drawn for. */
export function ownerOfCall(
  client: LineaUser | undefined,
  toolCallId: string
): number {
  const user = countUserChanges(client)
  if (!client) return user
  const { calls } = owners(client)
  const owner = calls.get(toolCallId) ?? user
  calls.set(toolCallId, owner)
  return owner
}

function watchAgent(client: LineaUser, agent: AbstractAgent): void {
  const { calls, watched } = owners(client)
  if (watched.has(agent)) return
  watched.add(agent)
  // A run can go on after its user has left, also next to one of the next user, and what it adds is still theirs.
  const runUsers = new Map<string, number>()
  const claim = ({ input }: { input?: { runId: string } } = {}) => {
    const runUser = input && runUsers.get(input.runId)
    const user = runUser ?? countUserChanges(client)
    for (const message of agent.messages) {
      if (message.role !== "assistant") continue
      for (const { id } of message.toolCalls ?? []) {
        if (!calls.has(id)) calls.set(id, user)
      }
    }
  }
  claim()
  agent.subscribe({
    onRunInitialized: ({ input }) => {
      runUsers.set(input.runId, countUserChanges(client))
    },
    onMessagesChanged: claim,
    onRunFinalized: ({ input }) => {
      claim({ input })
      runUsers.delete(input.runId)
    },
  })
}

/** Notes the owner of every tool call as it arrives, also while the chat is closed or has not drawn it. */
export function watchToolCalls(client: LineaUser, core: Core): void {
  const { watched } = owners(client)
  if (watched.has(core)) return
  watched.add(core)
  const watchAgents = () => {
    for (const agent of Object.values(core.agents)) watchAgent(client, agent)
  }
  watchAgents()
  core.subscribe({
    onAgentsChanged: watchAgents,
    onAgentRunStarted: ({ agent }) => watchAgent(client, agent),
  })
}
