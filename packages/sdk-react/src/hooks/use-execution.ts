"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  LineaUserApiError,
  LineaUserSessionError,
  type Execution,
  type UserEventUpdate,
} from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { pollIntervalMs } from "./follow-timing.js"
import { isStreamLimit } from "./stream-limit.js"
import { useUserChanges } from "./use-user-changes.js"

/**
 * What {@link useExecution} returns; `execution` is undefined until loaded.
 * `error` stays until a read works, so a run that does not exist has a `LineaUserApiError` with `status` 404 and is not loading.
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

function isSessionEnd(cause: unknown): boolean {
  return (
    cause instanceof LineaUserSessionError ||
    (cause instanceof LineaUserApiError && cause.status === 401)
  )
}

function isSameRefusal(known: unknown, cause: unknown): boolean {
  return (
    known instanceof LineaUserApiError &&
    cause instanceof LineaUserApiError &&
    known.code === cause.code
  )
}

// The stream cannot be filtered to one execution, so match on the event data.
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
 * Follows one Execution until it finishes. The event stream reports the finish at once.
 * The API has no event for `running` or `paused`, so the hook also polls, less often while nothing changes.
 *
 * @example
 * const { execution, isLoading } = useExecution("5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10")
 * if (isLoading) return <p>Loading</p>
 * return <p>{execution?.status}</p>
 */
export function useExecution(executionId: string): ExecutionState {
  const client = useLineaUser()
  const user = useUserChanges(client)
  const generation = useRef(0)
  const following = useRef<AbortController>(undefined)
  const hasLoaded = useRef(false)
  const [execution, setExecution] = useState<Execution>()
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<unknown>()
  // Counts the times the same user came back after the session had ended.
  const [returns, setReturns] = useState(0)
  // Reset while rendering, so the previous user's data is never shown to the next one.
  const [shownUser, setShownUser] = useState(user)
  if (shownUser !== user) {
    setShownUser(user)
    setExecution(undefined)
    setIsLoading(true)
    setError(undefined)
  }
  const load = useCallback(
    async (showLoading: boolean, reportFailure = true): Promise<LoadResult> => {
      const currentGeneration = ++generation.current
      if (showLoading) {
        setIsLoading(true)
        setError(undefined)
      }
      try {
        const handle = await client.executions.get(executionId)
        if (generation.current !== currentGeneration) {
          return { outcome: "superseded" }
        }
        hasLoaded.current = true
        setExecution(handle.current)
        setError(undefined)
        return { outcome: "loaded", execution: handle.current }
      } catch (cause) {
        if (generation.current !== currentGeneration) {
          return { outcome: "superseded" }
        }
        // With no run to show, the app must hear why, whichever read it was.
        if (reportFailure || !hasLoaded.current) {
          setError((known: unknown) => {
            if (known === undefined) return cause
            return !reportFailure || isSameRefusal(known, cause) ? known : cause
          })
        }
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
    hasLoaded.current = false
    let active = true
    let hasStream = true
    let hasSession = true
    const isFollowing = () => active && hasSession && !controller.signal.aborted
    let endWait = () => {}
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
          "approval_request.created",
          "approval_request.decided",
        ],
        signal: controller.signal,
      })) {
        if (!active || controller.signal.aborted) return
        if (isIrrelevant(update, executionId)) continue
        // An approval event comes just before the run pauses or resumes, so read often again.
        if (update.kind === "event") endWait()
        // A run can finish before the first connection opens or while the cursor has expired.
        if (await sync()) return
      }
    }
    // False when an event ended the wait early.
    async function waitToPoll(durationMs: number): Promise<boolean> {
      const wait = new AbortController()
      endWait = () => wait.abort()
      controller.signal.addEventListener("abort", endWait, { once: true })
      await pause(durationMs, wait.signal)
      controller.signal.removeEventListener("abort", endWait)
      return !wait.signal.aborted
    }
    // The wait doubles while the run reads the same or cannot be read; a change resets it.
    async function poll(seen: string | undefined): Promise<void> {
      let delayMs = pollIntervalMs
      let previous = seen
      while (isFollowing()) {
        if (!(await waitToPoll(delayMs))) {
          delayMs = pollIntervalMs
          continue
        }
        if (!isFollowing()) return
        // While the stream is open it reports its own failures, and the next read may work.
        const result = await load(false, !hasStream)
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
    // The same user may sign in again, so keep trying to read, then follow from the start.
    async function waitForReturn(): Promise<void> {
      while (active && !controller.signal.aborted) {
        await pause(pollIntervalMs, controller.signal)
        if (!active) return
        const result = await load(false, false)
        if (result.outcome === "loaded") {
          setReturns((count) => count + 1)
          return
        }
      }
    }
    async function follow(): Promise<void> {
      try {
        const first = await load(true)
        if (!active) return
        if (first.outcome === "loaded" && isFinished(first.execution)) return
        const polling = poll(
          first.outcome === "loaded"
            ? JSON.stringify(first.execution)
            : undefined
        )
        try {
          await followEvents()
        } catch (cause) {
          if (isStreamLimit(cause)) {
            hasStream = false
            await polling
            return
          }
          if (!isSessionEnd(cause)) throw cause
          hasSession = false
          setError(cause)
          endWait()
          await waitForReturn()
        }
      } catch (cause) {
        // Aborting the connection ourselves (finished run, unmount) is not a failure.
        if (active && !controller.signal.aborted) setError(cause)
      } finally {
        // The connection must not outlive following.
        controller.abort()
      }
    }
    void follow()
    return () => {
      active = false
      generation.current += 1
      controller.abort()
    }
  }, [client, user, executionId, load, returns])
  // A finished result from refresh() also ends following.
  useEffect(() => {
    if (execution?.id === executionId && isFinished(execution)) {
      following.current?.abort()
    }
  }, [execution, executionId])
  return { execution, isLoading, error, refresh }
}
