"use client"

import { useRef, type MouseEvent, type RefObject } from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

// Longer than a double click, and too short to have read the request.
const settleMs = 1_000

/** Where `element` is in its page, which scrolling does not change. */
function placeOf(element: HTMLElement | null): string {
  let top = 0
  let left = 0
  let current: Element | null = element
  while (current instanceof HTMLElement) {
    top += current.offsetTop
    left += current.offsetLeft
    current = current.offsetParent
  }
  return `${top}/${left}`
}

/**
 * Ignores a press on a request that has only just come under the pointer, as it was meant for what was there before.
 * Each press starts the wait again, so pressing quickly does not get through. Keyboard and screen reader presses go by focus, and always count.
 */
export function usePressGuard(
  area: RefObject<HTMLElement | null>,
  requestId: string,
  status: string
): (event: MouseEvent) => void {
  const shown = useRef({ requestId: "", status, place: "", since: 0 })
  useIsomorphicLayoutEffect(() => {
    const last = shown.current
    const place = placeOf(area.current)
    // A card that changes its own size, as when an answer fails, is still the one the user was on.
    const isSettled =
      last.requestId === requestId &&
      (last.status !== status || last.place === place)
    const since = isSettled ? last.since : performance.now()
    shown.current = { requestId, status, place, since }
  })
  return (event) => {
    const isField =
      event.target instanceof Element &&
      event.target.closest("input, textarea, select") !== null
    const now = performance.now()
    if (
      isField ||
      event.detail === 0 ||
      now - shown.current.since >= settleMs
    ) {
      return
    }
    shown.current.since = now
    event.preventDefault()
    event.stopPropagation()
  }
}
