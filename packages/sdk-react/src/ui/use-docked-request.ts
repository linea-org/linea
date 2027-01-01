"use client"

import type { ApprovalRequest } from "@linealabs/sdk/user"
import { useCallback, useEffect, useRef, useState } from "react"

// Long enough to read the outcome, and for a request that follows at once to find it still there.
const outcomeMs = 3_000

/**
 * The request on the message box. One that ends stays there with its outcome, so the next never comes under a press meant for it:
 * with others pending until the user asks for the next, and otherwise for a moment.
 */
export function useDockedRequest(
  requests: ApprovalRequest[],
  pending: ApprovalRequest[]
): {
  docked: ApprovalRequest | undefined
  hasEnded: boolean
  showNext: () => void
  /** Puts an outcome with the messages at once, when nothing else is pending. */
  letGo: () => void
} {
  const [known, setKnown] = useState<ApprovalRequest>()
  const found = known && requests.find(({ id }) => id === known.id)
  const next = pending[0]
  if (!known && next) setKnown(next)
  if (found && found !== known) setKnown(found)
  // The API no longer has one that is not in the list.
  const docked: ApprovalRequest | undefined =
    found ?? (known && { ...known, status: "cancelled" })
  const hasEnded = docked !== undefined && docked.status !== "pending"
  const canGo = hasEnded && !next
  useEffect(() => {
    if (!canGo) return
    const timer = setTimeout(() => setKnown(undefined), outcomeMs)
    return () => clearTimeout(timer)
  }, [canGo])
  // A message can take a while to send, and a request may come meanwhile.
  const latest = useRef(canGo)
  useEffect(() => {
    latest.current = canGo
  })
  const letGo = useCallback(() => {
    if (latest.current) setKnown(undefined)
  }, [])
  const showNext = useCallback(() => setKnown(next), [next])
  return { docked, hasEnded, showNext, letGo }
}
