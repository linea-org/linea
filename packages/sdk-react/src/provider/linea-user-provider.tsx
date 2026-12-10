"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { LineaUser } from "@linealabs/sdk/user"

const LineaUserContext = createContext<LineaUser | undefined>(undefined)

/**
 * Props for `LineaUserProvider`: the `LineaUser` client to share and the
 * `children` that use the hooks.
 */
export type LineaUserProviderProps = {
  client: LineaUser
  children: ReactNode
}

/**
 * Makes a `LineaUser` client available to the Linea hooks and components below
 * it. Mount it once near the root; the hooks throw outside it.
 */
export function LineaUserProvider({
  client,
  children,
}: LineaUserProviderProps): ReactNode {
  return (
    <LineaUserContext.Provider value={client}>
      {children}
    </LineaUserContext.Provider>
  )
}

/**
 * Returns the `LineaUser` client from the nearest `LineaUserProvider`. Throws
 * when used outside one. Use it for calls the other hooks do not cover.
 */
export function useLineaUser(): LineaUser {
  const client = useContext(LineaUserContext)
  if (!client) throw new Error("Linea hooks require LineaUserProvider")
  return client
}
