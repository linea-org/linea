"use client"

import { useEffect, useRef, type RefObject } from "react"

/** False once the component is gone, for work that ends later. */
export function useIsMounted(): RefObject<boolean> {
  const isMounted = useRef(true)
  useEffect(() => {
    // Strict Mode runs the cleanup and then the effect once more.
    isMounted.current = true
    return () => {
      isMounted.current = false
    }
  }, [])
  return isMounted
}
