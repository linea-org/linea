"use client"

import type { CreateMessage, LineaUser } from "@linealabs/sdk/user"
import { useCallback, useSyncExternalStore } from "react"
import { useUserScope } from "../hooks/use-user-scope.js"
import { useLineaUser } from "../index.js"

/** A message that was not sent. Its key stays the same, so the API keeps one of it even if an earlier try did arrive. */
export type UnsentMessage = { idempotencyKey: string; message: CreateMessage }

type Store = {
  byConversation: Map<string, readonly UnsentMessage[]>
  listeners: Set<() => void>
}

// Kept with the client, as the user may leave the page before a message fails.
const stores = new WeakMap<LineaUser, Store>()
const none: readonly UnsentMessage[] = []

function storeOf(client: LineaUser): Store {
  const known = stores.get(client)
  if (known) return known
  const started: Store = { byConversation: new Map(), listeners: new Set() }
  stores.set(client, started)
  client.session.onUserChange(() => {
    started.byConversation.clear()
    for (const listener of started.listeners) listener()
  })
  return started
}

/** The messages of a Conversation that were not sent, until they are sent or discarded or the user changes. */
export function useUnsentMessages(conversationId: string): {
  unsent: readonly UnsentMessage[]
  keep: (unsent: UnsentMessage) => void
  discard: (idempotencyKey: string) => void
} {
  const store = storeOf(useLineaUser())
  const { isCurrent } = useUserScope()
  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener)
      return () => store.listeners.delete(listener)
    },
    [store]
  )
  const unsent = useSyncExternalStore(
    subscribe,
    () => store.byConversation.get(conversationId) ?? none,
    () => none
  )
  function change(idempotencyKey: string, added: readonly UnsentMessage[]) {
    const current = store.byConversation.get(conversationId) ?? none
    store.byConversation.set(conversationId, [
      ...current.filter((other) => other.idempotencyKey !== idempotencyKey),
      ...added,
    ])
    for (const listener of store.listeners) listener()
  }
  return {
    unsent,
    keep: (message) => {
      if (isCurrent()) change(message.idempotencyKey, [message])
    },
    discard: (idempotencyKey) => {
      if (isCurrent()) change(idempotencyKey, [])
    },
  }
}
