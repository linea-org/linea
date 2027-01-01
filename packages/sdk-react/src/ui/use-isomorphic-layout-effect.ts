import { useEffect, useLayoutEffect } from "react"

/** `useLayoutEffect`, without the warning React 18 gives for it on a server. */
export const useIsomorphicLayoutEffect =
  typeof document === "undefined" ? useEffect : useLayoutEffect
