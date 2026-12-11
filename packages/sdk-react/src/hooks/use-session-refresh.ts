"use client"

import { useEffect, useRef } from "react"
import { LineaUserSessionError, type LineaUser } from "@linealabs/sdk/user"

// How long before it expires a session is refreshed.
const refreshWindowMs = 60_000
// The longest delay a timer accepts; a longer wait is taken in steps.
const longestTimerMs = 2_147_483_647

function remainingMs(expiresAt: string): number {
  return Date.parse(expiresAt) - Date.now()
}

/**
 * Refreshes the signed-in session once, in the last minute before it expires,
 * and again for the new session if that one is long enough to need it. It
 * does nothing without a session, retries nothing, and stops on unmount.
 * `onRefused` hears of a refresh the server refused, which has ended the
 * session.
 */
export function useSessionRefresh(
  client: LineaUser,
  onRefused: (error: LineaUserSessionError) => void
): void {
  const refused = useRef(onRefused)
  useEffect(() => {
    refused.current = onRefused
  })
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined

    async function currentExpiry(): Promise<string | undefined> {
      try {
        return (await client.session.get())?.expiresAt
      } catch {
        // No storage to read: there is no session to look after.
        return undefined
      }
    }

    async function schedule(): Promise<void> {
      const expiresAt = await currentExpiry()
      if (!active || expiresAt === undefined) return
      const wait = remainingMs(expiresAt) - refreshWindowMs
      timer = setTimeout(
        () => void refresh(),
        Math.min(Math.max(wait, 0), longestTimerMs)
      )
    }

    async function refresh(): Promise<void> {
      const expiresAt = await currentExpiry()
      if (!active || expiresAt === undefined) return
      // Another hook, or the caller, may have refreshed since this timer was set.
      if (remainingMs(expiresAt) > refreshWindowMs) return schedule()
      try {
        const next = await client.session.refresh()
        // A refresh that left too little time would only ask again at once.
        if (active && remainingMs(next.expiresAt) > refreshWindowMs) {
          await schedule()
        }
      } catch (error) {
        if (active && error instanceof LineaUserSessionError) {
          refused.current(error)
        }
      }
    }

    void schedule()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [client])
}
