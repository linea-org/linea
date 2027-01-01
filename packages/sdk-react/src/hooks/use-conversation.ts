"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  Conversation,
  CreateMessage,
  IdempotencyOptions,
  LineaUser,
  Message,
} from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { countUserChanges, useUserChanges } from "./use-user-changes.js"

/** What {@link useConversation} returns, with `refresh` and `sendMessage`. */
export type ConversationState = {
  conversation: Conversation | undefined
  messages: Message[]
  isLoading: boolean
  isSending: boolean
  error: unknown
  refresh: () => Promise<void>
  /** Each call is a new Message, unless you send one again with the `idempotencyKey` it had. */
  sendMessage: (
    input: CreateMessage,
    options?: IdempotencyOptions
  ) => Promise<Message>
}

// The first page holds the newest Messages and each page names the one before it, so the pages are fetched one after another.
async function listAllMessages(
  client: LineaUser,
  conversationId: string,
  cursor?: string
): Promise<Message[]> {
  const page = await client.messages.list(conversationId, {
    cursor,
    limit: 100,
  })
  if (!page.nextCursor) return page.data
  const older = await listAllMessages(client, conversationId, page.nextCursor)
  return [...older, ...page.data]
}

// A Message can arrive twice, from the call that sent it and from a list read meanwhile.
function addMissing(messages: Message[], others: Message[]): Message[] {
  const known = new Set(messages.map(({ id }) => id))
  const missing = others.filter(({ id }) => !known.has(id))
  return missing.length === 0 ? messages : [...messages, ...missing]
}

type SentListener = (conversationId: string, message: Message) => void

// The user may leave a Conversation and open it again before a send ends, so a sent Message goes to every hook that shows it.
const sentListeners = new WeakMap<LineaUser, Set<SentListener>>()

function onSent(client: LineaUser, listener: SentListener): () => void {
  const listeners = sentListeners.get(client) ?? new Set()
  sentListeners.set(client, listeners.add(listener))
  return () => listeners.delete(listener)
}

/**
 * Loads a Conversation with all its Messages and sends new ones. It does not follow later ones, as the API has no event for them, so call `refresh`.
 *
 * @example
 * const { messages, sendMessage } = useConversation(conversationId)
 * await sendMessage({ content: "Ship it" })
 */
export function useConversation(conversationId: string): ConversationState {
  const client = useLineaUser()
  const user = useUserChanges(client)
  const generation = useRef(0)
  // Sent since the last refresh began, so its list may be too old to have them.
  const sentLately = useRef<Message[]>([])
  const scope = useRef({ client, user, conversationId })
  scope.current = { client, user, conversationId }
  const [conversation, setConversation] = useState<Conversation>()
  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [pendingSends, setPendingSends] = useState(0)
  const [error, setError] = useState<unknown>()
  // Reset while rendering, so the previous user's data is never shown to the next one.
  const [shownUser, setShownUser] = useState(user)
  if (shownUser !== user) {
    setShownUser(user)
    setConversation(undefined)
    setMessages([])
    setPendingSends(0)
    setIsLoading(true)
    setError(undefined)
  }
  const refresh = useCallback(async () => {
    const currentGeneration = ++generation.current
    sentLately.current = []
    setIsLoading(true)
    setError(undefined)
    try {
      const nextConversation = await client.conversations.get(conversationId)
      const nextMessages = await listAllMessages(client, conversationId)
      if (generation.current !== currentGeneration) return
      setConversation(nextConversation)
      setMessages(addMissing(nextMessages, sentLately.current))
    } catch (cause) {
      if (generation.current === currentGeneration) setError(cause)
    } finally {
      if (generation.current === currentGeneration) setIsLoading(false)
    }
  }, [client, conversationId])
  useEffect(() => {
    setConversation(undefined)
    setMessages([])
    setPendingSends(0)
    void refresh()
    return () => {
      generation.current += 1
    }
  }, [refresh, user])
  useEffect(
    () =>
      onSent(client, (sentTo, message) => {
        if (sentTo !== conversationId) return
        sentLately.current.push(message)
        setMessages((current) => addMissing(current, [message]))
      }),
    [client, conversationId]
  )
  const sendMessage = useCallback(
    async (input: CreateMessage, options?: IdempotencyOptions) => {
      const isCurrent = () =>
        scope.current.client === client &&
        scope.current.user === user &&
        scope.current.conversationId === conversationId
      setPendingSends((count) => count + 1)
      setError(undefined)
      try {
        const message = await client.messages.create(
          conversationId,
          input,
          options
        )
        if (countUserChanges(client) === user)
          for (const listener of sentListeners.get(client) ?? [])
            listener(conversationId, message)
        return message
      } catch (cause) {
        if (isCurrent()) {
          setError(cause)
        }
        throw cause
      } finally {
        if (isCurrent()) {
          setPendingSends((count) => count - 1)
        }
      }
    },
    [client, user, conversationId]
  )
  return {
    conversation,
    messages,
    isLoading,
    isSending: pendingSends > 0,
    error,
    refresh,
    sendMessage,
  }
}
