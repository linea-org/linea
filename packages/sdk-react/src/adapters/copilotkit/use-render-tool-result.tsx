"use client"

import { useRenderTool } from "@copilotkit/react-core/v2"
import type { LineaUser } from "@linealabs/sdk/user"
import { useMemo, useState, type ReactNode } from "react"
import { z } from "zod"
import {
  countUserChanges,
  useUserChanges,
} from "../../hooks/use-user-changes.js"
import { useOptionalLineaUser } from "../../provider/linea-user-provider.js"
import {
  useLatestStore,
  useStoreValue,
  type LatestStore,
} from "./use-latest-store.js"

/** What `render` receives. `result` is there once the tool has answered with the shape you asked for; any other answer is `failed`. */
export type ToolResultPresentation<Result, Parameters> =
  | {
      status: "loading"
      parameters: Partial<Parameters>
      result: undefined
      error: undefined
    }
  | {
      status: "complete"
      parameters: Parameters
      result: Result
      error: undefined
    }
  | {
      status: "failed"
      parameters: Parameters
      result: undefined
      error: unknown
    }

/** The tool's `name`, the shape of its `result`, and how to draw it. */
export type RenderToolResultOptions<Result, Parameters> = {
  name: string
  result: z.ZodType<Result>
  parameters?: z.ZodType<Parameters>
  agentId?: string
  render: (
    presentation: ToolResultPresentation<Result, Parameters>
  ) => ReactNode
}

// Which user each tool call was first drawn for, as CopilotKit keeps its messages when the user changes.
const drawnFor = new WeakMap<LineaUser, Map<string, number>>()

function userOfCall(client: LineaUser | undefined, toolCallId: string): number {
  const user = countUserChanges(client)
  if (!client) return user
  const calls = drawnFor.get(client) ?? new Map<string, number>()
  drawnFor.set(client, calls)
  const known = calls.get(toolCallId)
  if (known === undefined) calls.set(toolCallId, user)
  return known ?? user
}

type ToolCall<Parameters> = Readonly<{
  toolCallId: string
  parameters: Partial<Parameters>
  text: string | undefined
}>

// A tool may answer with JSON or with plain text.
function readResult(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function ToolResult<Result, Parameters>({
  toolCallId,
  parameters,
  text,
  store,
}: ToolCall<Parameters> & {
  store: LatestStore<
    RenderToolResultOptions<Result, Parameters> & {
      client: LineaUser | undefined
    }
  >
}): ReactNode {
  const { client, result: schema, render } = useStoreValue(store)
  const [first] = useState(() => ({
    client,
    user: userOfCall(client, toolCallId),
  }))
  const isCurrent =
    useUserChanges(client) === first.user && client === first.client
  const parsed = useMemo(
    () => (text === undefined ? undefined : schema.safeParse(readResult(text))),
    [schema, text]
  )
  if (!isCurrent) return null
  if (!parsed) {
    return render({
      status: "loading",
      parameters,
      result: undefined,
      error: undefined,
    })
  }
  // CopilotKit has all the parameters by the time there is a result.
  const complete = parameters as Parameters
  return parsed.success
    ? render({
        status: "complete",
        parameters: complete,
        result: parsed.data,
        error: undefined,
      })
    : render({
        status: "failed",
        parameters: complete,
        result: undefined,
        error: parsed.error,
      })
}

/**
 * Draws the result of one of your agent's own tools as a component in a CopilotKit chat.
 * CopilotKit's `useRenderTool` passes the result as text. This checks it against a schema first, and keeps the component's state when `render` changes.
 *
 * @example
 * import { useRenderToolResult } from "@linealabs/sdk-react/copilotkit"
 * import { z } from "zod"
 *
 * const order = z.object({ number: z.string(), total: z.string() })
 *
 * export function OrderTool() {
 *   useRenderToolResult({
 *     name: "show_order",
 *     result: order,
 *     render: ({ status, result }) => {
 *       if (status === "loading") return <p>Loading order</p>
 *       if (status === "failed") return <p>The order could not be shown</p>
 *       return <p>{`Order ${result.number}: ${result.total}`}</p>
 *     },
 *   })
 *   return null
 * }
 */
export function useRenderToolResult<
  Result,
  Parameters = Record<string, unknown>,
>(options: RenderToolResultOptions<Result, Parameters>): void {
  const client = useOptionalLineaUser()
  const store = useLatestStore({ ...options, client })
  const { name, agentId } = options
  useRenderTool(
    {
      name,
      agentId,
      parameters: options.parameters ?? z.record(z.string(), z.unknown()),
      render: (call) => (
        <ToolResult
          store={store}
          toolCallId={call.toolCallId}
          parameters={call.parameters as Partial<Parameters>}
          text={call.status === "complete" ? call.result : undefined}
        />
      ),
    },
    [agentId, store]
  )
}
