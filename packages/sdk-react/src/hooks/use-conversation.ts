"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  Conversation,
  CreateMessage,
  LineaUser,
  Message,
} from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"

/**
 * What {@link useConversation} returns: the Conversation and its Messages,
 * `isLoading` and `isSending` flags, the last `error`, `refresh` and
 * `sendMessage`.
 */
export type ConversationState = {
  conversation: Conversation | undefined
  messages: Message[]
  isLoading: boolean
  isSending: boolean
  error: unknown
  refresh: () => Promise<void>
  sendMessage: (input: CreateMessage) => Promise<Message>
}

// Each page names the next, so the pages are fetched one after another.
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
  const rest = await listAllMessages(client, conversationId, page.nextCursor)
  return [...page.data, ...rest]
}

/**
 * Loads a Conversation with all its Messages and sends new ones. It loads once
 * and does not follow the Conversation: the API has no event for a new Message,
 * so call `refresh` to see what was written since.
 *
 * @example
 * const { messages, sendMessage } = useConversation(conversationId)
 * await sendMessage({ content: "Ship it" })
 */
export function useConversation(conversationId: string): ConversationState {
  const client = useLineaUser()
  const generation = useRef(0)
  const scope = useRef({ client, conversationId })
  scope.current = { client, conversationId }
  const [conversation, setConversation] = useState<Conversation>()
  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [pendingSends, setPendingSends] = useState(0)
  const [error, setError] = useState<unknown>()
  const refresh = useCallback(async () => {
    const currentGeneration = ++generation.current
    setIsLoading(true)
    setError(undefined)
    try {
      const nextConversation = await client.conversations.get(conversationId)
      const nextMessages = await listAllMessages(client, conversationId)
      if (generation.current !== currentGeneration) return
      setConversation(nextConversation)
      setMessages(nextMessages)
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
  }, [refresh])
  const sendMessage = useCallback(
    async (input: CreateMessage) => {
      setPendingSends((count) => count + 1)
      setError(undefined)
      try {
        const message = await client.messages.create(conversationId, input)
        if (
          scope.current.client === client &&
          scope.current.conversationId === conversationId
        ) {
          setMessages((current) => [...current, message])
        }
        return message
      } catch (cause) {
        if (
          scope.current.client === client &&
          scope.current.conversationId === conversationId
        ) {
          setError(cause)
        }
        throw cause
      } finally {
        if (
          scope.current.client === client &&
          scope.current.conversationId === conversationId
        ) {
          setPendingSends((count) => count - 1)
        }
      }
    },
    [client, conversationId]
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
