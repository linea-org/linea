"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

// Less than this is only the space above the letters.
const slackPx = 2

/** Where the first words of `card` start, without the space around them. */
function topOfText(card: Element): number | undefined {
  const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    if (!texts.currentNode.textContent?.trim()) continue
    const range: Partial<Range> = document.createRange()
    range.selectNodeContents?.(texts.currentNode)
    // jsdom has no layout, and not this function either. Text that is not drawn, as the name of a picture, has no place.
    const place = range.getClientRects?.()[0]
    if (place) return place.top
  }
  return undefined
}

/** `element` and everything around it, also outside a shadow root. */
function boxesAround(element: Element): Element[] {
  const boxes: Element[] = []
  let box: Node | null = element
  while (box instanceof Element) {
    boxes.push(box)
    const parent: Node | null = box.assignedSlot ?? box.parentNode
    box = parent instanceof ShadowRoot ? parent.host : parent
  }
  return boxes
}

/** The edges that `element` goes under when it is scrolled. `header` is the height of what the app has fixed over the top of the page. */
function viewOf(
  element: Element,
  header: number
): { top: number; bottom: number } {
  let top = 0
  let bottom = window.innerHeight
  for (const box of boxesAround(element)) {
    const { overflowY, position } = getComputedStyle(box)
    if (box !== element && overflowY !== "visible") {
      const rect = box.getBoundingClientRect()
      top = Math.max(top, rect.top + box.clientTop)
      bottom = Math.min(bottom, rect.bottom)
    }
    // What is around a dialog does not cut it off, and the header is not over it.
    if (position === "fixed") return { top, bottom }
  }
  return { top: Math.max(top, header), bottom }
}

/**
 * Put it last in the element around a waiting request. While the request's first words are out of view, it shows the title at the top, with the words that there is more.
 * It lies over the request, so nothing moves when it comes or goes, and is hidden from screen readers, which have all of the request anyway.
 */
export function RequestBar({
  title,
  label,
}: Readonly<{ title: string; label: string }>): ReactNode {
  const track = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const shift = useRef(0)
  // By the edge of what is around the card, or by the part of the card that scrolls.
  const [cut, setCut] = useState<"outside" | "inside">()
  const measure = () => {
    const card = track.current?.parentElement
    if (!card || !bar.current) return
    const { top, bottom } = card.getBoundingClientRect()
    const style = getComputedStyle(bar.current)
    // Without the stylesheet it would lie over the request and hide it.
    if (style.position !== "sticky") return
    const view = viewOf(card, Number.parseFloat(style.top) || 0)
    const edge = Math.max(top, view.top)
    const isInView = top >= view.top - 1 && bottom <= view.bottom + 1
    // For the stylesheet, to leave room above a button that gets the focus. With all of it in view, the focus moves nothing.
    card.style.setProperty(
      "--_view-height",
      `${isInView ? 0 : Math.max(0, Math.round(view.bottom - view.top))}px`
    )
    const textTop = topOfText(card)
    const isCut =
      textTop !== undefined && textTop < edge - slackPx && bottom > edge
    const place = edge > top ? "outside" : "inside"
    setCut(isCut ? place : undefined)
    // `position: sticky` does this by itself, but not in an app that has `overflow: hidden` around the card.
    const box = bar.current.getBoundingClientRect()
    const wanted = Math.min(edge, bottom - box.height)
    const next = wanted - (box.top - shift.current)
    shift.current = Math.abs(next) < 1 ? 0 : next
    bar.current.style.translate = shift.current ? `0 ${shift.current}px` : ""
  }
  useIsomorphicLayoutEffect(measure)
  useEffect(() => {
    const card = track.current?.parentElement
    const stop = new AbortController()
    const options = { capture: true, passive: true, signal: stop.signal }
    addEventListener("scroll", measure, options)
    // The page does not hear of a scroll inside a shadow root.
    const root = card?.getRootNode()
    if (root instanceof ShadowRoot)
      root.addEventListener("scroll", measure, options)
    addEventListener("resize", measure, options)
    const observer =
      card && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measure)
        : undefined
    // What goes away above the card moves it without a scroll, and makes something around it lower.
    if (card) for (const box of boxesAround(card)) observer?.observe(box)
    return () => {
      stop.abort()
      observer?.disconnect()
    }
  }, [])
  return (
    <div ref={track} className="linea-approval-track" aria-hidden="true">
      <div ref={bar} className="linea-approval-bar" data-cut={cut}>
        {cut ? (
          <>
            <b className="linea-approval-bar-title" dir="auto">
              {title}
            </b>
            <span className="linea-approval-more">{label}</span>
          </>
        ) : null}
      </div>
    </div>
  )
}
