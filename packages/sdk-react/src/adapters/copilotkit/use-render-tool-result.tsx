"use client"

import { useCopilotKit, useRenderTool } from "@copilotkit/react-core/v2"
import type { LineaUser } from "@linealabs/sdk/user"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { z } from "zod"
import { useUserChanges } from "../../hooks/use-user-changes.js"
import { useOptionalLineaUser } from "../../provider/linea-user-provider.js"
import { ownerOfCall, watchToolCalls } from "./tool-call-owners.js"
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

type ToolCall<Parameters> = Readonly<{
  toolCallId: string
  parameters: Partial<Parameters>
  text: string | undefined
}>

// A tool may answer with JSON or with plain text, and plain text such as an order number can read as JSON too.
function readResult<Result>(
  schema: z.ZodType<Result>,
  text: string
): z.ZodSafeParseResult<Result> {
  const asText = schema.safeParse(text)
  try {
    const asJson = schema.safeParse(JSON.parse(text))
    return !asJson.success && asText.success ? asText : asJson
  } catch {
    return asText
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
    user: ownerOfCall(client, toolCallId),
  }))
  const isCurrent =
    useUserChanges(client) === first.user && client === first.client
  const parsed = useMemo(
    () => (text === undefined ? undefined : readResult(schema, text)),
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
  const { copilotkit } = useCopilotKit()
  useEffect(() => {
    if (client) watchToolCalls(client, copilotkit)
  }, [client, copilotkit])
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
