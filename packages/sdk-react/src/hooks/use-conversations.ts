"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Conversation } from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { countUserChanges, useUserChanges } from "./use-user-changes.js"

/** What {@link useConversations} returns. `refresh` starts again from the first page. */
export type ConversationsState = {
  conversations: Conversation[]
  isLoading: boolean
  error: unknown
  hasMore: boolean
  loadMore: () => Promise<void>
  refresh: () => Promise<void>
}

/**
 * Lists the End-User's Conversations, a page at a time. It does not follow later ones, as the API has no event for them, so call `refresh`.
 *
 * @example
 * import { useConversations } from "@linealabs/sdk-react"
 *
 * export function Chats() {
 *   const { conversations, hasMore, loadMore } = useConversations()
 *   return (
 *     <nav>
 *       {conversations.map(({ id, title }) => (
 *         <a key={id} href={`/chat/${id}`}>
 *           {title ?? "Untitled"}
 *         </a>
 *       ))}
 *       {hasMore ? <button onClick={() => void loadMore()}>More</button> : null}
 *     </nav>
 *   )
 * }
 */
export function useConversations(): ConversationsState {
  const client = useLineaUser()
  const user = useUserChanges(client)
  const generation = useRef(0)
  // The load that `loadMore` started, until it ends.
  const loadingMore = useRef<number>(undefined)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<unknown>()
  // Reset while rendering, so the previous user's data is never shown to the next one.
  const [shownUser, setShownUser] = useState(user)
  if (shownUser !== user) {
    setShownUser(user)
    setConversations([])
    setNextCursor(null)
    setIsLoading(true)
    setError(undefined)
  }

  const load = useCallback(
    async (cursor?: string) => {
      const current = ++generation.current
      setIsLoading(true)
      setError(undefined)
      try {
        const page = await client.conversations.list({ cursor })
        if (generation.current !== current) return
        setConversations((loaded) => {
          if (cursor === undefined) return page.data
          // One that moved between pages since would otherwise be listed twice.
          const known = new Set(loaded.map(({ id }) => id))
          return [...loaded, ...page.data.filter(({ id }) => !known.has(id))]
        })
        setNextCursor(page.nextCursor)
      } catch (cause) {
        if (generation.current === current) setError(cause)
      } finally {
        if (generation.current === current) setIsLoading(false)
      }
    },
    [client]
  )
  const refresh = useCallback(() => load(), [load])
  const loadMore = useCallback(async () => {
    // The cursor belongs to the user this function was made for.
    if (nextCursor === null || countUserChanges(client) !== user) return
    if (loadingMore.current === generation.current) return
    const loading = load(nextCursor)
    const current = generation.current
    loadingMore.current = current
    await loading
    if (loadingMore.current === current) loadingMore.current = undefined
  }, [client, user, load, nextCursor])
  useEffect(() => {
    setConversations([])
    setNextCursor(null)
    void refresh()
    return () => {
      generation.current += 1
    }
  }, [refresh, user])

  return {
    conversations,
    isLoading,
    error,
    hasMore: nextCursor !== null,
    loadMore,
    refresh,
  }
}
