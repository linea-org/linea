import { LineaTimeoutError } from "./http/errors.js"
import { abortReason, sleep } from "./http/request-control.js"

const finishedStatuses = new Set(["succeeded", "failed", "cancelled"])

/**
 * How `executions.wait` polls: `intervalMs` (default 1000), `timeoutMs`
 * (default 300000, five minutes) and an abort `signal`.
 */
export type WaitOptions = {
  /** Milliseconds between polls. Defaults to 1000. */
  intervalMs?: number
  /** Milliseconds before giving up with `LineaTimeoutError`. Defaults to 300000. */
  timeoutMs?: number
  /** Stops the wait and its in-flight read; the wait then rejects with the signal's reason. */
  signal?: AbortSignal
}

/** Polls until the status is succeeded, failed or cancelled; a paused execution keeps waiting.
 * A read still pending at the deadline or abort is aborted through the signal `read` receives. */
export function waitUntilFinished<T>(
  executionId: string,
  read: (signal: AbortSignal) => Promise<T>,
  status: (value: T) => string,
  options: WaitOptions
): Promise<T> {
  const intervalMs = options.intervalMs ?? 1000
  const deadline = Date.now() + (options.timeoutMs ?? 300_000)
  const poll = async (lastStatus?: string): Promise<T> => {
    if (options.signal?.aborted) throw abortReason(options.signal)
    const reading = new AbortController()
    const value = await whileWaiting(
      read(reading.signal),
      reading,
      deadline,
      options.signal,
      () => new LineaTimeoutError({ executionId, status: lastStatus })
    )
    const current = status(value)
    if (finishedStatuses.has(current)) return value
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      throw new LineaTimeoutError({ executionId, status: current })
    }
    await sleep(Math.min(intervalMs, remaining), options.signal)
    return poll(current)
  }
  return poll()
}

// The rejection is issued before the abort so it, not the read's own abort error, settles the race.
function whileWaiting<T>(
  pending: Promise<T>,
  reading: AbortController,
  deadline: number,
  signal: AbortSignal | undefined,
  timeout: () => Error
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  let onAbort: (() => void) | undefined
  const interrupted = new Promise<never>((_, reject) => {
    const stop = (reason: unknown) => {
      // An abort reason reaches the caller untouched, as it does from fetch.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      reject(reason)
      reading.abort(reason)
    }
    timer = setTimeout(
      () => stop(timeout()),
      Math.max(0, deadline - Date.now())
    )
    if (signal) {
      onAbort = () => stop(abortReason(signal))
      signal.addEventListener("abort", onAbort, { once: true })
    }
  })
  return Promise.race([pending, interrupted]).finally(() => {
    clearTimeout(timer)
    if (signal && onAbort) signal.removeEventListener("abort", onAbort)
  })
}
