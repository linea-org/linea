"use client"

import { useCallback, useSyncExternalStore } from "react"
import type { LineaUser } from "@linealabs/sdk/user"

// Counted once per client, so a change between a hook's render and its subscription is not missed.
const changes = new WeakMap<LineaUser, { count: number }>()

function changesOf(client: LineaUser): { count: number } {
  const known = changes.get(client)
  if (known) return known
  const started = { count: 0 }
  changes.set(client, started)
  client.session.onUserChange(() => {
    started.count += 1
  })
  return started
}

/** The number {@link useUserChanges} gives, read at once. */
export function countUserChanges(client: LineaUser | undefined): number {
  return client ? changesOf(client).count : 0
}

/** A number that changes when the user of `client` signs out or someone else signs in; what a hook loaded before then must go. */
export function useUserChanges(client: LineaUser | undefined): number {
  const getCount = useCallback(() => countUserChanges(client), [client])
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!client) return () => undefined
      changesOf(client)
      return client.session.onUserChange(listener)
    },
    [client]
  )
  return useSyncExternalStore(subscribe, getCount, () => 0)
}
