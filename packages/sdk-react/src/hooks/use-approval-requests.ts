"use client"

import { LineaUserApiError, LineaUserSessionError } from "@linealabs/sdk/user"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { ListApprovalRequestsQuery } from "@linealabs/protocol/resources"
import type { ApprovalRequest, UserEventUpdate } from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { isStreamLimit } from "./stream-limit.js"
import { useSessionRefresh } from "./use-session-refresh.js"
import { useUserChanges } from "./use-user-changes.js"

/** How the live Approval Request feed is doing. */
export type ApprovalRequestsConnection =
  "loading" | "ready" | "reconnecting" | "error"

/** Narrows {@link useApprovalRequests} to one Conversation with `conversationId`. */
export type ApprovalRequestsOptions = {
  conversationId?: string
}

/** What {@link useApprovalRequests} returns, including the feed's `connection` state. */
export type ApprovalRequestsState = {
  requests: ApprovalRequest[]
  pending: ApprovalRequest[]
  connection: ApprovalRequestsConnection
  error: unknown
  refresh: () => Promise<void>
}

function ordered(requests: ApprovalRequest[]): ApprovalRequest[] {
  return [...requests].sort((left, right) =>
    left.requestedAt.localeCompare(right.requestedAt)
  )
}

function mergeRequests(
  current: ApprovalRequest[],
  replacements: ApprovalRequest[]
): ApprovalRequest[] {
  const byId = new Map(current.map((request) => [request.id, request]))
  for (const request of replacements) byId.set(request.id, request)
  return ordered([...byId.values()])
}

function isNoSession(cause: unknown): boolean {
  return (
    cause instanceof LineaUserSessionError &&
    cause.code === "session_unavailable"
  )
}

/**
 * Keeps a live, ordered list of the end user's Approval Requests from the event stream, with a 15-second poll as a backstop.
 * When the stream fails or the session has none to spare, the poll keeps the list current and each successful one tries the stream again.
 * `connection` stays `loading` or `error` until a list has arrived, so an empty list with one of those does not mean that nothing is pending.
 * Signing out or signing in as a different user empties it; an expired session does not.
 *
 * @example
 * const { pending } = useApprovalRequests()
 * const { decide } = useDecision()
 * return pending.map((request) => (
 *   <ApprovalRequestCard
 *     key={request.id}
 *     request={request}
 *     onApprove={(comment) =>
 *       decide(request.id, { decision: "approved", comment })
 *     }
 *     onReject={(comment) =>
 *       decide(request.id, { decision: "rejected", comment })
 *     }
 *   />
 * ))
 */
export function useApprovalRequests(
  options: ApprovalRequestsOptions = {}
): ApprovalRequestsState {
  const client = useLineaUser()
  const user = useUserChanges(client)
  const generation = useRef(0)
  const scope = useRef({ client, user, conversationId: options.conversationId })
  if (
    scope.current.client !== client ||
    scope.current.user !== user ||
    scope.current.conversationId !== options.conversationId
  ) {
    scope.current = { client, user, conversationId: options.conversationId }
    generation.current += 1
  }
  // Lets a stream that stopped try again once a read has worked.
  const resumeStream = useRef<() => void>(() => undefined)
  const requestsRef = useRef<ApprovalRequest[]>([])
  // Until a list has arrived, an empty one does not mean that nothing is pending.
  const hasLoaded = useRef(false)
  const [requests, setRequests] = useState<ApprovalRequest[]>([])
  const [connection, setConnection] =
    useState<ApprovalRequestsConnection>("loading")
  const [error, setError] = useState<unknown>()
  // Reset while rendering, so the previous user's data is never shown to the next one.
  const [shownUser, setShownUser] = useState(user)
  if (shownUser !== user) {
    setShownUser(user)
    setRequests([])
    setConnection("loading")
    setError(undefined)
  }
  const replaceRequests = useCallback((next: ApprovalRequest[]) => {
    requestsRef.current = next
    setRequests(next)
  }, [])
  const loadPending = useCallback(async () => {
    const pending: ApprovalRequest[] = []
    let cursor: string | undefined
    do {
      const query: Partial<ListApprovalRequestsQuery> = {
        conversationId: options.conversationId,
        cursor,
        limit: 100,
      }
      const page = await client.approvalRequests.list(query)
      pending.push(...page.data)
      cursor = page.nextCursor ?? undefined
    } while (cursor)
    return pending
  }, [client, options.conversationId])
  const reconcile = useCallback(
    async (
      currentGeneration: number,
      authoritativePending?: ApprovalRequest[]
    ) => {
      const pending = authoritativePending ?? (await loadPending())
      const pendingIds = new Set(pending.map((request) => request.id))
      const stalePending = requestsRef.current.filter(
        (request) => request.status === "pending" && !pendingIds.has(request.id)
      )
      const resolved = await Promise.all(
        stalePending.map(async (request) => {
          try {
            return await client.approvalRequests.get(request.id)
          } catch (cause) {
            if (cause instanceof LineaUserApiError && cause.status === 404)
              return undefined
            throw cause
          }
        })
      )
      const historical = requestsRef.current.filter(
        (request) => request.status !== "pending"
      )
      if (generation.current !== currentGeneration) return
      hasLoaded.current = true
      replaceRequests(
        mergeRequests(historical, [
          ...pending,
          ...resolved.filter(
            (request): request is ApprovalRequest => request !== undefined
          ),
        ])
      )
    },
    [client, loadPending, replaceRequests]
  )
  // A refused refresh ends the session, so show the same error a call would.
  const watchSession = useSessionRefresh(client, user, (cause) => {
    // A read still running was sent before the session ended, so its result must not hide that.
    generation.current += 1
    setError(cause)
    setConnection("error")
  })
  const refresh = useCallback(async () => {
    // Also notices a session signed in after the hook mounted.
    watchSession()
    const currentGeneration = ++generation.current
    setError(undefined)
    try {
      await reconcile(currentGeneration)
      if (generation.current !== currentGeneration) return
      setConnection("ready")
      resumeStream.current()
    } catch (cause) {
      if (generation.current !== currentGeneration) return
      setError(cause)
      setConnection("error")
    }
  }, [reconcile, watchSession])
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    generation.current += 1
    hasLoaded.current = false
    replaceRequests([])
    setConnection("loading")
    setError(undefined)
    // True from a stream failure until a stream connects again.
    let polling = false
    async function applyEvent(
      event: Extract<UserEventUpdate, { kind: "event" }>["event"]
    ): Promise<void> {
      const approvalRequestId = event.data.approvalRequestId
      if (typeof approvalRequestId !== "string") return
      const currentGeneration = ++generation.current
      const request = await client.approvalRequests.get(approvalRequestId)
      if (generation.current !== currentGeneration) return
      replaceRequests(mergeRequests(requestsRef.current, [request]))
    }
    // Ends when the hook stops following; a stream that fails rejects.
    async function readStream(): Promise<void> {
      for await (const update of client.events.stream({
        conversationId: options.conversationId,
        eventType: [
          "approval_request.created",
          "approval_request.decided",
          "approval_request.cancelled",
        ],
        signal: controller.signal,
      })) {
        if (!active) return
        if (update.kind === "reconnecting") {
          if (hasLoaded.current) setConnection("reconnecting")
        } else if (update.kind === "connected") {
          polling = false
          await refresh()
        } else if (update.kind === "reconciled") {
          const currentGeneration = ++generation.current
          await reconcile(currentGeneration, update.approvalRequests)
          if (generation.current === currentGeneration) setConnection("ready")
        } else {
          await applyEvent(update.event)
        }
      }
    }
    async function followStream(): Promise<void> {
      try {
        await readStream()
      } catch (cause) {
        // While polling, the poll still works, so a failed retry is not news.
        if (!active || polling) return
        polling = true
        if (isStreamLimit(cause)) {
          // The stream may have dropped, so read what it missed and leave "reconnecting".
          await refresh()
          return
        }
        // "No session" says less than why it ended, when that is already known.
        setError((known: unknown) =>
          isNoSession(cause) && known instanceof LineaUserSessionError
            ? known
            : cause
        )
        setConnection("error")
      }
    }
    async function consume(): Promise<void> {
      await refresh()
      while (active) {
        await followStream()
        if (!active) return
        await new Promise<void>((resolve) => {
          resumeStream.current = resolve
        })
      }
    }
    const pollTimer = setInterval(() => {
      void refresh()
    }, 15_000)
    void consume()
    return () => {
      clearInterval(pollTimer)
      active = false
      resumeStream.current()
      generation.current += 1
      controller.abort()
    }
  }, [
    client,
    user,
    options.conversationId,
    reconcile,
    refresh,
    replaceRequests,
  ])
  const pending = useMemo(
    () => requests.filter((request) => request.status === "pending"),
    [requests]
  )
  return { requests, pending, connection, error, refresh }
}
