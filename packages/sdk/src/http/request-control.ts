/* oxlint-disable typescript/prefer-promise-reject-errors --
   an abort reason is rethrown exactly as the aborter supplied it, the way fetch does, so it need
   not be an Error. */
/**
 * Per-call controls shared by every client method.
 *
 * `signal` cancels the call, including any retry that has not started yet. `timeoutMs` is one
 * deadline for the whole call: every attempt and every wait between attempts counts against it.
 * Neither has a default, so a call that sets neither behaves exactly as before.
 *
 * A call stopped by `signal` rejects with the signal's own reason (an `AbortError` unless the
 * caller passed another), the way `fetch` does. A call that hits `timeoutMs` rejects with the
 * client's network error (`LineaNetworkError` or `LineaUserNetworkError`) whose `cause.name` is
 * `TimeoutError`.
 */
export type RequestOptions = {
  signal?: AbortSignal
  timeoutMs?: number
}

/**
 * The key that makes a write safe to repeat, sent as `Idempotency-Key`.
 *
 * {@link LineaEnvironment} and {@link LineaUser} make a random key for each
 * write you do not give one, and reuse it on every retry inside that call. That
 * does not cover a call you repeat after a crash or restart: store your own key
 * to survive those. {@link Linea} sends no key unless you pass one, so pass
 * `idempotencyKey` to `executions.start` if you may retry it: a repeated key
 * returns the first Execution.
 *
 * @example
 * await environment.executions.start(input, {
 *   idempotencyKey: "order-1042-start",
 * })
 */
export type IdempotencyOptions = {
  idempotencyKey?: string
}

export type RequestControl = {
  /** Undefined when the caller set neither option, so fetch then gets no signal at all. */
  readonly signal: AbortSignal | undefined
  /** True once the deadline, not the caller, ended the call. */
  readonly timedOut: boolean
}

const unlimited: RequestControl = { signal: undefined, timedOut: false }

function timeoutReason(timeoutMs: number): Error {
  // DOMException is missing from some React Native runtimes, so a plain Error carries the name.
  const reason = new Error(`The request exceeded its ${timeoutMs} ms deadline`)
  reason.name = "TimeoutError"
  return reason
}

export function abortReason(signal: AbortSignal): unknown {
  if (signal.reason !== undefined) return signal.reason
  const reason = new Error("The operation was aborted")
  reason.name = "AbortError"
  return reason
}

/** Runs `run` under the caller's signal and deadline, and releases the timer and listener when it
 * settles so a finished call can never abort later. */
export async function withRequestControl<T>(
  options: RequestOptions | undefined,
  run: (control: RequestControl) => Promise<T>
): Promise<T> {
  const { signal, timeoutMs } = options ?? {}
  if (
    timeoutMs !== undefined &&
    !(timeoutMs > 0 && Number.isFinite(timeoutMs))
  ) {
    throw new RangeError("timeoutMs must be a positive, finite number")
  }
  if (signal === undefined && timeoutMs === undefined) return run(unlimited)

  const controller = new AbortController()
  let timedOut = false
  const control: RequestControl = {
    signal: controller.signal,
    get timedOut() {
      return timedOut
    },
  }
  const abortFromCaller = () => controller.abort(signal && abortReason(signal))
  let timer: ReturnType<typeof setTimeout> | undefined
  if (signal?.aborted) abortFromCaller()
  else signal?.addEventListener("abort", abortFromCaller, { once: true })
  if (timeoutMs !== undefined && !controller.signal.aborted) {
    timer = setTimeout(() => {
      timedOut = true
      controller.abort(timeoutReason(timeoutMs))
    }, timeoutMs)
  }
  try {
    return await run(control)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", abortFromCaller)
  }
}

/** Throws what a call cut short by `control` must reject with, or returns when it was not cut
 * short: the caller's own abort reason, or `wrapTimeout(reason)` for the deadline. */
export function throwIfInterrupted(
  control: RequestControl,
  wrapTimeout: (cause: unknown) => Error
): void {
  const signal = control.signal
  if (!signal?.aborted) return
  const reason = abortReason(signal)
  throw control.timedOut ? wrapTimeout(reason) : reason
}

/** Settles with `pending`, or rejects as soon as `signal` aborts, so a fetch implementation that
 * ignores its signal still cannot outlive the deadline. */
export function abortable<T>(
  pending: Promise<T>,
  signal: AbortSignal | undefined
): Promise<T> {
  if (!signal) return pending
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortReason(signal))
    // Attached first and on every path, so a rejection that loses the race is still observed.
    pending.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", onAbort)
    })
    if (signal.aborted) return onAbort()
    signal.addEventListener("abort", onAbort, { once: true })
  })
}

/** Waits `milliseconds`, rejecting with the abort reason if `signal` aborts first. */
export function sleep(
  milliseconds: number,
  signal: AbortSignal | undefined
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal))
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal && abortReason(signal))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, milliseconds)
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}
