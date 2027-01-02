/* oxlint-disable typescript/prefer-promise-reject-errors --
   an abort reason is passed on as it is, as in request-control.ts. */
import { abortReason } from "../http/request-control.js"

// A refresh goes ahead after this long, as a call unanswered for longer has reached the API or never will.
const unansweredCallMs = 5_000

type Mode = "shared" | "exclusive"
type Release = () => void

/** The same first-come order as Web Locks, for one client. */
class ClientLocks {
  private readonly waiting: { mode: Mode; grant: () => void }[] = []
  private shared = 0
  private isExclusive = false

  hold(mode: Mode, signal: AbortSignal | undefined): Promise<Release> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortReason(signal))
      const onAbort = () => {
        this.waiting.splice(this.waiting.indexOf(turn), 1)
        reject(signal && abortReason(signal))
        this.grantNext()
      }
      const turn = {
        mode,
        grant: () => {
          signal?.removeEventListener("abort", onAbort)
          resolve(() => {
            if (mode === "shared") this.shared -= 1
            else this.isExclusive = false
            this.grantNext()
          })
        },
      }
      this.waiting.push(turn)
      signal?.addEventListener("abort", onAbort, { once: true })
      this.grantNext()
    })
  }

  private grantNext(): void {
    const next = this.waiting[0]
    if (!next || this.isExclusive) return
    if (next.mode === "exclusive" && this.shared > 0) return
    this.waiting.shift()
    if (next.mode === "shared") this.shared += 1
    else this.isExclusive = true
    next.grant()
    this.grantNext()
  }
}

/**
 * Keeps calls and refreshes apart, in every tab. The API replaces the token before the answer to a refresh arrives,
 * and ends the whole session when it then receives the old one.
 */
export class RefreshTurns {
  private readonly clientLocks = new Map<string, ClientLocks>()

  constructor(private readonly name: string) {}

  /** Waits while a refresh runs. Call the result once the API has answered, because it has read the token by then. */
  async startCall(signal: AbortSignal | undefined): Promise<Release> {
    const letRefreshStart = await this.hold("refresh", "shared", signal)
    try {
      return await this.hold("calls", "shared", signal)
    } finally {
      letRefreshStart()
    }
  }

  /** Runs `refresh` once the calls already sent are answered. New ones wait for it. */
  async refresh<T>(signal: AbortSignal, refresh: () => Promise<T>): Promise<T> {
    const letCallsStart = await this.hold("refresh", "exclusive", signal)
    try {
      await this.waitForCalls()
      return await refresh()
    } finally {
      letCallsStart()
    }
  }

  private async waitForCalls(): Promise<void> {
    const limit = new AbortController()
    const timer = setTimeout(() => limit.abort(), unansweredCallMs)
    try {
      const release = await this.hold("calls", "exclusive", limit.signal)
      release()
    } catch (error) {
      if (!limit.signal.aborted) throw error
    } finally {
      clearTimeout(timer)
    }
  }

  private async hold(
    lock: "refresh" | "calls",
    mode: Mode,
    signal: AbortSignal | undefined
  ): Promise<Release> {
    // Only a page has other tabs. Elsewhere one process can serve many users, who must not wait for each other.
    if (typeof document !== "undefined" && globalThis.navigator?.locks) {
      try {
        return await holdInEveryTab(`${this.name}|${lock}`, mode, signal)
      } catch (error) {
        // Refused, as in a sandboxed frame.
        if (signal?.aborted) throw error
      }
    }
    const locks = this.clientLocks.get(lock) ?? new ClientLocks()
    this.clientLocks.set(lock, locks)
    return locks.hold(mode, signal)
  }
}

function holdInEveryTab(
  name: string,
  mode: Mode,
  signal: AbortSignal | undefined
): Promise<Release> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(
        name,
        { mode, signal },
        () => new Promise<void>((release) => resolve(release))
      )
      .catch(reject)
  })
}
