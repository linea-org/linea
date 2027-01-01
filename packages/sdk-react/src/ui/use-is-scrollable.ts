"use client"

import { useEffect, useState, type RefObject } from "react"
import { useIsomorphicLayoutEffect } from "./use-isomorphic-layout-effect.js"

/** True while `box` has more in it than it shows. */
export function useIsScrollable(box: RefObject<HTMLElement | null>): boolean {
  const [isScrollable, setIsScrollable] = useState(false)
  const measure = () => {
    const element = box.current
    if (element) setIsScrollable(element.scrollHeight > element.clientHeight)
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
