"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  LineaUserApiError,
  type Execution,
  type UserEventUpdate,
} from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { pollIntervalMs } from "./follow-timing.js"

/**
 * What {@link useExecution} returns: the Execution (undefined until loaded),
 * `isLoading`, the last `error` and `refresh`.
 */
export type ExecutionState = {
  execution: Execution | undefined
  isLoading: boolean
  error: unknown
  refresh: () => Promise<void>
}

const finishedStatuses = new Set(["succeeded", "failed", "cancelled"])
// A polled run that reads the same is read less often, down to this rate.
const longestPollMs = pollIntervalMs * 8
// A read that fails right after a finish event is retried on this schedule, then left to refresh().
const retryDelaysMs = [250, 500, 1_000]

type LoadResult =
  | { outcome: "loaded"; execution: Execution }
  | { outcome: "failed" }
  | { outcome: "superseded" }

function isFinished(execution: Execution | undefined): boolean {
  return execution !== undefined && finishedStatuses.has(execution.status)
}

// The API allows a few concurrent streams per session, so with many running executions some
// cannot open one.
function isStreamLimit(cause: unknown): boolean {
  return cause instanceof LineaUserApiError && cause.code === "rate_limited"
}

// Reconnect notices and other runs' events never need a refetch. The stream
// cannot be filtered to one execution, so match on the event data.
function isIrrelevant(update: UserEventUpdate, executionId: string): boolean {
  if (update.kind === "reconnecting") return true
  return (
    update.kind === "event" && update.event.data.executionId !== executionId
  )
}

function pause(durationMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timeout = setTimeout(finish, durationMs)
    function finish() {
      clearTimeout(timeout)
      signal.removeEventListener("abort", finish)
      resolve()
    }
    signal.addEventListener("abort", finish, { once: true })
  })
}

/**
 * Follows one Execution by id until it succeeds, fails or is cancelled. It
 * reloads when a finish event for it arrives. When the session has no event
 * stream to spare it polls instead, less often while the Execution reads the
 * same.
 *
 * @example
 * const { execution, isLoading } = useExecution("5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10")
 * if (isLoading) return <p>Loading</p>
 * return <p>{execution?.status}</p>
 */
export function useExecution(executionId: string): ExecutionState {
  const client = useLineaUser()
  const generation = useRef(0)
  const following = useRef<AbortController>(undefined)
  const [execution, setExecution] = useState<Execution>()
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<unknown>()
  const load = useCallback(
    async (showLoading: boolean): Promise<LoadResult> => {
      const currentGeneration = ++generation.current
      if (showLoading) setIsLoading(true)
      setError(undefined)
      try {
        const handle = await client.executions.get(executionId)
        if (generation.current !== currentGeneration) {
          return { outcome: "superseded" }
        }
        setExecution(handle.current)
        return { outcome: "loaded", execution: handle.current }
      } catch (cause) {
        if (generation.current !== currentGeneration) {
          return { outcome: "superseded" }
        }
        setError(cause)
        return { outcome: "failed" }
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
    following.current = controller
    let active = true
    // Reads again while the read fails; true once the run is known to be finished.
    async function sync(): Promise<boolean> {
      for (let attempt = 0; ; attempt += 1) {
        const result = await load(false)
        if (result.outcome === "loaded") return isFinished(result.execution)
        const delay = retryDelaysMs[attempt]
        if (result.outcome === "superseded" || delay === undefined) return false
        await pause(delay, controller.signal)
        if (!active) return false
      }
    }
    async function followEvents(): Promise<void> {
      for await (const update of client.events.stream({
        eventType: [
          "execution.completed",
          "execution.failed",
          "execution.cancelled",
        ],
        signal: controller.signal,
      })) {
        if (!active || controller.signal.aborted) return
        if (isIrrelevant(update, executionId)) continue
        // "connected" and "reconciled" also refetch: a run can finish before the
        // first connection opens or while the cursor has expired.
        if (await sync()) return
      }
    }
    // Reads on a timer until the run is finished or following stops. The wait doubles while
    // the run reads the same or cannot be read, and a change brings back the shortest one.
    async function poll(seen: string | undefined): Promise<void> {
      let delayMs = pollIntervalMs
      let previous = seen
      while (active && !controller.signal.aborted) {
        await pause(delayMs, controller.signal)
        if (!active || controller.signal.aborted) return
        const result = await load(false)
        if (result.outcome === "loaded" && isFinished(result.execution)) return
        const current =
          result.outcome === "loaded"
            ? JSON.stringify(result.execution)
            : previous
        delayMs =
          current === previous
            ? Math.min(delayMs * 2, longestPollMs)
            : pollIntervalMs
        previous = current
      }
    }
    async function follow(): Promise<void> {
      try {
        const first = await load(true)
        if (!active) return
        if (first.outcome === "loaded" && isFinished(first.execution)) return
        try {
          await followEvents()
        } catch (cause) {
          if (!isStreamLimit(cause)) throw cause
          await poll(
            first.outcome === "loaded"
              ? JSON.stringify(first.execution)
              : undefined
          )
        }
      } catch (cause) {
        // Aborting the connection ourselves (finished run, unmount) is not a failure.
        if (active && !controller.signal.aborted) setError(cause)
      } finally {
        // Finished, failed or unmounted: the connection must not outlive following.
        controller.abort()
      }
    }
    void follow()
    return () => {
      active = false
      generation.current += 1
      controller.abort()
    }
  }, [client, executionId, load])
  // A finished result from refresh() also ends following.
  useEffect(() => {
    if (execution?.id === executionId && isFinished(execution)) {
      following.current?.abort()
    }
  }, [execution, executionId])
  return { execution, isLoading, error, refresh }
}
