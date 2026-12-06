"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { PublicExecution } from "@linealabs/sdk/user"
import { useLineaUserClient } from "../provider/linea-user-provider.js"

export type ExecutionState = {
  execution: PublicExecution | undefined
  isLoading: boolean
  error: unknown
  refresh: () => Promise<void>
}

const finishedStatuses = new Set(["succeeded", "failed", "cancelled"])

function isFinished(execution: PublicExecution | undefined): boolean {
  return execution !== undefined && finishedStatuses.has(execution.status)
}

export function useExecution(executionId: string): ExecutionState {
  const client = useLineaUserClient()
  const generation = useRef(0)
  const [execution, setExecution] = useState<PublicExecution>()
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<unknown>()
  const load = useCallback(
    async (showLoading: boolean): Promise<PublicExecution | undefined> => {
      const currentGeneration = ++generation.current
      if (showLoading) setIsLoading(true)
      setError(undefined)
      try {
        const handle = await client.getExecution(executionId)
        if (generation.current !== currentGeneration) return undefined
        setExecution(handle.current)
        return handle.current
      } catch (cause) {
        if (generation.current === currentGeneration) setError(cause)
        return undefined
      } finally {
        if (generation.current === currentGeneration) setIsLoading(false)
      }
    },
    [client, executionId]
  )
  const refresh = useCallback(async () => {
    await load(true)
  }, [load])
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    async function follow(): Promise<void> {
      if (isFinished(await load(true)) || !active) return
      try {
        // The stream cannot be filtered to one execution, so match on the event data.
        for await (const update of client.streamEvents({
          eventType: ["execution.completed", "execution.failed"],
          signal: controller.signal,
        })) {
          if (!active) return
          if (update.kind === "reconnecting") continue
          if (
            update.kind === "event" &&
            update.event.data.executionId !== executionId
          ) {
            continue
          }
          // "connected" and "reconciled" also refetch: a run can finish before the
          // first connection opens or while the cursor has expired.
          if (isFinished(await load(false))) return
        }
      } catch (cause) {
        if (active) setError(cause)
      }
    }
    void follow()
    return () => {
      active = false
      generation.current += 1
      controller.abort()
    }
  }, [client, executionId, load])
  return { execution, isLoading, error, refresh }
}
