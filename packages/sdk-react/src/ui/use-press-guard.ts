"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

// Longer than a double click, and time to see what is there now.
const settleMs = 1_000
const checkMs = 200
// Too little to bring one request's button to where another's was.
const slackPx = 8
const scrollKeys = new Set(
  "ArrowUp ArrowDown ArrowLeft ArrowRight PageUp PageDown Home End".split(" ")
).add(" ")

/** Where the buttons are on the screen, and how far everything around them is scrolled. */
type Spot = { x: number; right: number; y: number; left: number; top: number }

function spotOf(element: HTMLElement): Spot {
  const { left: x, right, bottom: y } = element.getBoundingClientRect()
  let left = 0
  let top = 0
  for (let box = element.parentElement; box; box = box.parentElement) {
    left += box.scrollLeft
    top += box.scrollTop
  }
  return { x, right, y, left, top }
}

function isNear(a: number, b: number): boolean {
  return Math.abs(a - b) <= slackPx
}

function isSameOnScreen(a: Spot, b: Spot): boolean {
  return isNear(a.x, b.x) && isNear(a.right, b.right) && isNear(a.y, b.y)
}

function isSameOnPage(a: Spot, b: Spot): boolean {
  return (
    isNear(a.x + a.left, b.x + b.left) &&
    isNear(a.right + a.left, b.right + b.left) &&
    isNear(a.y + a.top, b.y + b.top)
  )
}

function isOver(
  element: HTMLElement,
  { clientX, clientY }: { clientX: number; clientY: number }
): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect()
  return (
    clientX >= left && clientX <= right && clientY >= top && clientY <= bottom
  )
}

/** When the user last scrolled, so that a page that scrolls by itself can be told apart. */
function useUserScroll(isWatching: boolean): RefObject<number> {
  const scrolledAt = useRef(-Infinity)
  useEffect(() => {
    if (!isWatching) return
    const note = () => {
      scrolledAt.current = performance.now()
    }
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (scrollKeys.has(key)) note()
    }
    // It goes on by itself after a flick.
    const onScroll = () => {
      if (performance.now() - scrolledAt.current < checkMs) note()
    }
    const options = { capture: true, passive: true }
    document.addEventListener("wheel", note, options)
    document.addEventListener("touchmove", note, options)
    document.addEventListener("keydown", onKeyDown, options)
    document.addEventListener("scroll", onScroll, options)
    return () => {
      document.removeEventListener("wheel", note, options)
      document.removeEventListener("touchmove", note, options)
      document.removeEventListener("keydown", onKeyDown, options)
      document.removeEventListener("scroll", onScroll, options)
    }
  }, [isWatching])
  return scrolledAt
}

/** Spread it on the element around the buttons that answer a request. */
export type PressGuardProps = {
  ref: (element: HTMLElement | null) => void
  onClickCapture: (event: MouseEvent) => void
  onPointerDownCapture: (event: MouseEvent) => void
}

/**
 * A mouse or touch press counts once this request's buttons have been in the same place on the screen for a second, so it cannot be one meant for what was there before.
 * `isReady` is false until then, for the buttons to show. An ignored press starts the second again, so pressing quickly does not get through.
 * A press on something that covers the buttons starts it again too, so the second click of a double click on an overlay does not get through.
 * It measures on a timer as well as on a press, because a card can move without rendering. Scrolling by the user does not count as moving.
 * Keyboard and assistive technology presses without a pointer go by focus, and always count.
 * It does nothing until `pressGuardProps` are on an element, and starts the second again when they move to another.
 */
export function usePressGuard(
  requestId: string,
  status: string,
  isOpen: boolean
): { isReady: boolean; pressGuardProps: PressGuardProps } {
  const [area, setArea] = useState<HTMLElement | null>(null)
  const isWatching = isOpen && area !== null
  const [isReady, setIsReady] = useState(false)
  const still = useRef<{ spot: Spot | undefined; since: number }>({
    spot: undefined,
    since: 0,
  })
  const scrolledAt = useUserScroll(isWatching)
  const pressed = useRef<{ event: Event; since: number }>(undefined)

  const check = useCallback(() => {
    if (!area) return false
    const now = performance.now()
    const spot = spotOf(area)
    const { spot: last = spot, since } = still.current
    const isUserScroll =
      now - scrolledAt.current < 2 * checkMs && isSameOnPage(last, spot)
    if (isUserScroll) still.current = { spot, since }
    else if (!isSameOnScreen(last, spot)) still.current = { spot, since: now }
    const next = now - still.current.since >= settleMs
    setIsReady(next)
    return next
  }, [area, scrolledAt])

  useIsomorphicLayoutEffect(() => {
    still.current = {
      spot: area ? spotOf(area) : undefined,
      since: performance.now(),
    }
    setIsReady(false)
  }, [area, requestId])
  useIsomorphicLayoutEffect(() => {
    // A card that changes its own size, as when an answer fails, is still the one the user was on.
    if (area) still.current.spot = spotOf(area)
  }, [area, status])
  useEffect(() => {
    if (!isWatching) return
    const timer = setInterval(check, checkMs)
    return () => clearInterval(timer)
  }, [isWatching, check])

  useEffect(() => {
    if (!isWatching) return
    // Takes every press at this place for one on something else, until `notePress` finds that it was on the card.
    const onPress = (event: PointerEvent | globalThis.MouseEvent) => {
      const isKeyboard = event.type === "click" && event.detail === 0
      if (isKeyboard || !isOver(area, event)) return
      pressed.current = { event, since: still.current.since }
      still.current.since = performance.now()
    }
    // On the window, to come before React, which listens on the document when it renders the whole page.
    window.addEventListener("pointerdown", onPress, true)
    window.addEventListener("click", onPress, true)
    return () => {
      window.removeEventListener("pointerdown", onPress, true)
      window.removeEventListener("click", onPress, true)
    }
  }, [area, isWatching])

  function notePress({ nativeEvent }: MouseEvent) {
    if (pressed.current?.event === nativeEvent)
      still.current.since = pressed.current.since
  }
  function guardPress(event: MouseEvent) {
    notePress(event)
    const isField =
      event.target instanceof Element &&
      event.target.closest("input, textarea, select") !== null
    if (!isOpen || isField || event.detail === 0 || check()) return
    still.current.since = performance.now()
    event.preventDefault()
    event.stopPropagation()
  }
  return {
    isReady,
    pressGuardProps: {
      ref: setArea,
      onClickCapture: guardPress,
      onPointerDownCapture: notePress,
    },
  }
}
