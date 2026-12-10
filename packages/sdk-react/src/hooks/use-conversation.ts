"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Conversation, CreateMessage, Message } from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"

export type ConversationState = {
  conversation: Conversation | undefined
  messages: Message[]
  isLoading: boolean
  isSending: boolean
  error: unknown
  refresh: () => Promise<void>
  sendMessage: (input: CreateMessage) => Promise<Message>
}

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
      const nextMessages: Message[] = []
      let cursor: string | undefined
      do {
        const page = await client.messages.list(conversationId, {
          cursor,
          limit: 100,
        })
        nextMessages.push(...page.data)
        cursor = page.nextCursor ?? undefined
      } while (cursor)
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
