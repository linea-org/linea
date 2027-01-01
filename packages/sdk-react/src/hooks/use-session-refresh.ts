"use client"

import { useCallback, useEffect, useRef } from "react"
import { LineaUserSessionError, type LineaUser } from "@linealabs/sdk/user"

const refreshWindowMs = 60_000
// The longest delay a timer accepts; a longer wait is taken in steps.
const longestTimerMs = 2_147_483_647

function remainingMs(expiresAt: string): number {
  return Date.parse(expiresAt) - Date.now()
}

/**
 * Refreshes the session once in its last minute; `onRefused` reports a refusal, which has ended it.
 * It starts over when `user` changes. The same user signing in again is not announced, so call the returned function where the hook already does work.
 */
export function useSessionRefresh(
  client: LineaUser,
  user: number,
  onRefused: (error: LineaUserSessionError) => void
): () => void {
  const refused = useRef(onRefused)
  const look = useRef<() => void>(() => undefined)
  useEffect(() => {
    refused.current = onRefused
  })
  useEffect(() => {
    let active = true
    // True while a timer is set or a refresh is running.
    let busy = false
    let timer: ReturnType<typeof setTimeout> | undefined
    // Sessions, by expiry, that need no further attempt.
    const handled = new Set<string>()

    async function currentExpiry(): Promise<string | undefined> {
      try {
        return (await client.session.get())?.expiresAt
      } catch {
        // No storage to read, so no session to look after.
        return undefined
      }
    }

    async function schedule(): Promise<void> {
      if (busy) return
      busy = true
      const expiresAt = await currentExpiry()
      if (!active) return
      if (expiresAt === undefined || handled.has(expiresAt)) {
        busy = false
        return
      }
      const wait = remainingMs(expiresAt) - refreshWindowMs
      timer = setTimeout(
        () => void refresh(),
        Math.min(Math.max(wait, 0), longestTimerMs)
      )
    }

    async function refresh(): Promise<void> {
      const expiresAt = await currentExpiry()
      if (!active) return
      if (expiresAt === undefined) {
        busy = false
        return
      }
      // Another hook, or the caller, may have refreshed since this timer was set.
      if (remainingMs(expiresAt) > refreshWindowMs) {
        busy = false
        return schedule()
      }
      handled.add(expiresAt)
      try {
        const next = await client.session.refresh()
        // A refresh that left too little time would only ask again at once.
        if (remainingMs(next.expiresAt) <= refreshWindowMs) {
          handled.add(next.expiresAt)
        }
      } catch (error) {
        busy = false
        if (active && error instanceof LineaUserSessionError) {
          refused.current(error)
        }
        return
      }
      busy = false
      if (active) await schedule()
    }

    look.current = () => void schedule()
    void schedule()
    return () => {
      active = false
      look.current = () => undefined
      clearTimeout(timer)
    }
  }, [client, user])
  return useCallback(() => look.current(), [])
}
