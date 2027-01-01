"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

/** A value handed from a hook to the tool cards CopilotKit draws elsewhere in the page. */
export type LatestStore<Value> = {
  get: () => Value
  set: (value: Value) => void
  subscribe: (listener: () => void) => () => void
}

function createStore<Value>(initial: Value): LatestStore<Value> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(value, next)) return
      value = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/**
 * Keeps `value` where a tool card can read it. CopilotKit mounts a card again when its `render` function changes, which would
 * lose what the user typed, so `render` stays the same and the card follows this store.
 */
export function useLatestStore<Value>(value: Value): LatestStore<Value> {
  const [store] = useState(() => createStore(value))
  useEffect(() => store.set(value))
  return store
}

export function useStoreValue<Value>(store: LatestStore<Value>): Value {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
