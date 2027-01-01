"use client"

import type { LineaUser } from "@linealabs/sdk/user"
import { useOptionalLineaUser } from "../provider/linea-user-provider.js"
import { countUserChanges, useUserChanges } from "./use-user-changes.js"

const clientIds = new WeakMap<LineaUser, number>()
let lastClientId = 0

function clientId(client: LineaUser): number {
  const known = clientIds.get(client)
  if (known !== undefined) return known
  lastClientId += 1
  clientIds.set(client, lastClientId)
  return lastClientId
}

/** The user a component is drawn for. */
export type UserScope = {
  client: LineaUser | undefined
  user: number
  /** As a React `key`, it drops everything a component kept for the previous user. */
  key: string
  /** False once that user is gone, also for a component that is no longer mounted. */
  isCurrent: () => boolean
}

/** Without a provider there is no user to follow, so the scope never ends. */
export function useUserScope(): UserScope {
  const client = useOptionalLineaUser()
  const user = useUserChanges(client)
  return {
    client,
    user,
    key: client ? `${clientId(client)}:${user}` : "",
    isCurrent: () => countUserChanges(client) === user,
  }
}
