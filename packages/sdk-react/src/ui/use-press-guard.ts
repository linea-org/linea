"use client"

import type { DecideApprovalRequest } from "@linealabs/sdk/user"
import { useEffect, useState, type MouseEvent } from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

type Decision = DecideApprovalRequest["decision"]

/** Everything a button needs to give one answer. Spread it on a `<button>`, or on a component of yours that passes all of it, `ref` included, to one. */
export type ApprovalButtonProps = {
  ref: (element: HTMLElement | null) => void
  type: "button"
  "aria-disabled": boolean
  /** Tells the guard that the element is still this button, because React can reuse it for another one. */
  "data-linea-answer": Decision
  onClick: (event?: MouseEvent) => void
}

// Longer than a double click, and time to see what is there now.
const settleMs = 1_000
const checkMs = 200
// Too little to bring one request's button to where another's was.
const slackPx = 8
const scrollKeys = new Set(
  "ArrowUp ArrowDown ArrowLeft ArrowRight PageUp PageDown Home End".split(" ")
).add(" ")
const pressInputs =
  'input:is([type="submit"], [type="button"], [type="reset"], [type="image"])'
const controls = `button, summary, a[href], [role="button"], ${pressInputs}`
const fields = `input:not(${pressInputs}), textarea, select`

/** Where something is on the screen, whether it shows, and how far everything around it is scrolled. */
type Spot = {
  isVisible: boolean
  left: number
  right: number
  top: number
  bottom: number
  scrolledX: number
  scrolledY: number
}
type Spots = ReadonlyMap<Element, Spot>

// A browser without `checkVisibility` counts everything as visible.
function isVisible(element: Partial<Element>): boolean {
  return (
    element.checkVisibility?.({
      checkOpacity: true,
      checkVisibilityCSS: true,
    }) ?? true
  )
}

function spotOf(element: Element): Spot {
  const { left, right, top, bottom } = element.getBoundingClientRect()
  let scrolledX = 0
  let scrolledY = 0
  for (let box = element.parentElement; box; box = box.parentElement) {
    scrolledX += box.scrollLeft
    scrolledY += box.scrollTop
  }
  return {
    isVisible: isVisible(element),
    left,
    right,
    top,
    bottom,
    scrolledX,
    scrolledY,
  }
}

function isNear(a: number, b: number): boolean {
  return Math.abs(a - b) <= slackPx
}

function isSameOnScreen(a: Spot, b: Spot): boolean {
  return (
    a.isVisible === b.isVisible &&
    isNear(a.left, b.left) &&
    isNear(a.right, b.right) &&
    isNear(a.top, b.top) &&
    isNear(a.bottom, b.bottom)
  )
}

function onPage(spot: Spot): Spot {
  return {
    ...spot,
    left: spot.left + spot.scrolledX,
    right: spot.right + spot.scrolledX,
    top: spot.top + spot.scrolledY,
    bottom: spot.bottom + spot.scrolledY,
  }
}

function isSameOnPage(a: Spot, b: Spot): boolean {
  return isSameOnScreen(onPage(a), onPage(b))
}

function areSame(
  before: Spots,
  after: Spots,
  isSame: (a: Spot, b: Spot) => boolean
): boolean {
  return (
    before.size === after.size &&
    [...after].every(([element, spot]) => {
      const last = before.get(element)
      return last !== undefined && isSame(last, spot)
    })
  )
}

function overlaps(a: Spot, b: Spot): boolean {
  return (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > slackPx &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slackPx
  )
}

function isOver(
  element: Element,
  { clientX, clientY }: { clientX: number; clientY: number }
): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect()
  return (
    clientX >= left && clientX <= right && clientY >= top && clientY <= bottom
  )
}

/** Without a pointer. Other events than a click have no `detail` to go by. */
function isKeyboardPress({
  type,
  detail,
}: Pick<UIEvent, "type" | "detail">): boolean {
  return type.startsWith("key") || (type === "click" && detail === 0)
}

/** Watches the buttons of one card. `buttons` are those with {@link ApprovalButtonProps}; `area` is what the designed card has around a part of your own, whose buttons it looks for itself. */
function createPressGuard(showReady: (isReady: boolean) => void) {
  const buttons = new Map<HTMLElement, Decision>()
  let area: HTMLElement | null = null
  let spots: Spots = new Map()
  let stillSince = 0
  // When the user last scrolled, so that a page that scrolls by itself can be told apart.
  let scrolledAt = -Infinity
  let pressedInAreaAt = -Infinity
  let pressed: { event: Event; stillSince: number } | undefined

  function watched(): Element[] {
    for (const button of buttons.keys()) {
      const isOurs = button.isConnected && "lineaAnswer" in button.dataset
      if (!isOurs) buttons.delete(button)
    }
    const found = area ? [area, ...area.querySelectorAll(controls)] : []
    return [...buttons.keys(), ...found]
  }
  function measure(): Spots {
    return new Map(
      watched().map((element) => {
        const spot = spotOf(element)
        // A card may grow above its buttons.
        return [
          element,
          element === area ? { ...spot, top: spot.bottom } : spot,
        ]
      })
    )
  }
  function restart() {
    spots = measure()
    stillSince = performance.now()
    showReady(false)
  }
  function check(): boolean {
    const now = performance.now()
    const next = measure()
    const isUserScroll =
      now - scrolledAt < 2 * checkMs && areSame(spots, next, isSameOnPage)
    if (isUserScroll) spots = next
    else if (!areSame(spots, next, isSameOnScreen)) {
      spots = next
      stillSince = now
    }
    const isReady = spots.size > 0 && now - stillSince >= settleMs
    showReady(isReady)
    return isReady
  }
  // The press was on the card itself, so it does not count as one on something that covers it.
  function notePress(event: Event) {
    if (pressed?.event === event) stillSince = pressed.stillSince
  }
  function ignore(event: Event) {
    stillSince = performance.now()
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  // On the button itself, so that it also holds for an `onClick` or a form of your own.
  function guardButton(this: HTMLElement, event: globalThis.MouseEvent) {
    watched()
    if (!buttons.has(this)) return
    notePress(event)
    if (!isKeyboardPress(event) && !check()) ignore(event)
  }
  function addButton(element: HTMLElement | null, decision: Decision) {
    // React does not say which one has gone, and `watched` finds out.
    if (!element) return
    // A component dropped it, so nothing can tell when the element becomes another button. Guard it for good, which is the safe side.
    if (!("lineaAnswer" in element.dataset)) {
      element.dataset["lineaAnswer"] = decision
      console.error(
        `Linea: your "${decision}" button did not get the \`data-linea-answer\` of its props. It is guarded, but so will be any other button that React puts in its place. Pass all of the props to one HTML element.`
      )
    }
    buttons.set(element, decision)
    element.addEventListener("pointerdown", notePress, true)
    element.addEventListener("click", guardButton, true)
    restart()
  }

  return {
    restart,
    /** After the card changed its own size, as when an answer fails: still the one the user was on, unless a button is now where another was. */
    keep() {
      const next = measure()
      const isSwapped = [...next].some(
        ([element, spot]) =>
          element !== area &&
          [...spots].some(
            ([other, last]) =>
              other !== element && other !== area && overlaps(spot, last)
          )
      )
      if (isSwapped) restart()
      else spots = next
    },
    watch() {
      const noteScroll = () => {
        scrolledAt = performance.now()
      }
      const onKeyDown = ({ key }: KeyboardEvent) => {
        if (scrollKeys.has(key)) noteScroll()
      }
      // It goes on by itself after a flick.
      const onScroll = () => {
        if (performance.now() - scrolledAt < checkMs) noteScroll()
      }
      // Takes every press at this place for one on something else, until `notePress` finds that it was on the card.
      const onPress = (event: PointerEvent | globalThis.MouseEvent) => {
        if (isKeyboardPress(event)) return
        if (!watched().some((one) => isOver(one, event))) return
        pressed = { event, stillSince }
        stillSince = performance.now()
      }
      const stop = new AbortController()
      const options = { capture: true, passive: true, signal: stop.signal }
      document.addEventListener("wheel", noteScroll, options)
      document.addEventListener("touchmove", noteScroll, options)
      document.addEventListener("keydown", onKeyDown, options)
      document.addEventListener("scroll", onScroll, options)
      // On the window, to come before React, which listens on the document when it renders the whole page.
      window.addEventListener("pointerdown", onPress, options)
      window.addEventListener("click", onPress, options)
      const timer = setInterval(check, checkMs)
      return () => {
        stop.abort()
        clearInterval(timer)
      }
    },
    /** For a press that did not come as a click on the button, as from a component that left out the `ref`, or answers on another event. */
    allows(decision: Decision): boolean {
      watched()
      if ([...buttons.values()].includes(decision)) return check()
      console.error(
        `Linea: a press on your "${decision}" button was ignored, because the button did not get all of its props. Pass them, \`ref\` included, to one HTML element.`
      )
      return false
    },
    refs: {
      approved: (element: HTMLElement | null) => addButton(element, "approved"),
      rejected: (element: HTMLElement | null) => addButton(element, "rejected"),
    },
    setArea: (element: HTMLElement | null) => {
      area = element
      if (element) restart()
    },
    notePressInArea: ({ nativeEvent }: MouseEvent) => notePress(nativeEvent),
    guardArea: (event: MouseEvent) => {
      const { nativeEvent, target } = event
      notePress(nativeEvent)
      if (!(target instanceof Element) || target.closest(fields)) return
      // `guardButton` sees to these.
      if ([...buttons.keys()].some((button) => button.contains(target))) return
      const now = performance.now()
      const isInArea = area?.contains(target) === true
      // A dialog that a part of your own opens elsewhere on the page. Its buttons are not watched, but the press that opened it is known.
      const isAllowed =
        isKeyboardPress(event) ||
        (isInArea ? check() : now - pressedInAreaAt >= settleMs)
      if (isInArea || !isAllowed) pressedInAreaAt = now
      if (isAllowed) return
      ignore(nativeEvent)
      event.stopPropagation()
    },
  }
}

/**
 * A mouse or touch press counts once this request's buttons have all been in the same place on the screen for a second, so it cannot be one meant for what was there before.
 * `isReady` is false until then, for the buttons to show. An ignored press starts the second again, so pressing quickly does not get through.
 * A button that comes, goes, shows, hides or changes places starts it again, and so does a press on something that covers one, as the second click of a double click on an overlay would be.
 * It measures on a timer as well as on a press, because a card can move without rendering. Scrolling by the user does not count as moving.
 * Keyboard and assistive technology presses without a pointer go by focus, and always count.
 */
export function usePressGuard({
  requestId,
  status,
  isOpen,
  canDecide,
  decide,
}: {
  requestId: string
  status: string
  isOpen: boolean
  canDecide: boolean
  decide: (decision: Decision) => Promise<void>
}) {
  const [isReady, setIsReady] = useState(false)
  const [guard] = useState(() => createPressGuard(setIsReady))
  useIsomorphicLayoutEffect(() => guard.restart(), [guard, requestId])
  useIsomorphicLayoutEffect(() => guard.keep(), [guard, status])
  useEffect(() => (isOpen ? guard.watch() : undefined), [guard, isOpen])

  const buttonProps = (decision: Decision): ApprovalButtonProps => ({
    ref: guard.refs[decision],
    type: "button",
    "aria-disabled": !canDecide || !isReady,
    "data-linea-answer": decision,
    onClick: (event) => {
      const isKeyboard = event !== undefined && isKeyboardPress(event)
      if (isKeyboard || guard.allows(decision)) void decide(decision)
    },
  })
  return {
    isReady,
    approveButtonProps: buttonProps("approved"),
    rejectButtonProps: buttonProps("rejected"),
    /** For the element around a part of your own. */
    areaProps: {
      ref: guard.setArea,
      onClickCapture: isOpen ? guard.guardArea : undefined,
      onPointerDownCapture: guard.notePressInArea,
    },
  }
}
