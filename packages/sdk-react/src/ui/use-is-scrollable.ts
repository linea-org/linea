"use client"

import { useEffect, useState, type RefObject } from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

/** True while `box` has more in it than it shows. `note` is in it only to say so, and does not count. */
export function useIsScrollable(
  box: RefObject<HTMLElement | null>,
  note: RefObject<HTMLElement | null>
): boolean {
  const [isScrollable, setIsScrollable] = useState(false)
  const measure = () => {
    const element = box.current
    if (!element) return
    const canScroll = getComputedStyle(element).overflowY !== "visible"
    const height = element.scrollHeight - (note.current?.offsetHeight ?? 0)
    // All are rounded, so they can be one off with the note and not without it. That must not bring the note back and forth.
    setIsScrollable(
      (was) => canScroll && height > element.clientHeight + (was ? 0 : 1)
    )
  }
  useIsomorphicLayoutEffect(measure)
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [box])
  return isScrollable
}
