"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { LineaUser } from "@linealabs/sdk/user"

const LineaUserContext = createContext<LineaUser | undefined>(undefined)

/** The `client` to share with the Linea hooks below. */
export type LineaUserProviderProps = {
  client: LineaUser
  children: ReactNode
}

/**
 * Shares one {@link LineaUser} with every Linea hook and component below. Mount it once, near the root of a Client Component.
 *
 * @example
 * const client = new LineaUser({
 *   environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
 *   baseUrl: "https://api.getlinea.app", // local stack: "http://localhost:3000"
 * })
 *
 * function App() {
 *   return (
 *     <LineaUserProvider client={client}>
 *       <Approvals />
 *     </LineaUserProvider>
 *   )
 * }
 */
export function LineaUserProvider({
  client,
  children,
}: Readonly<LineaUserProviderProps>): ReactNode {
  return (
    <LineaUserContext.Provider value={client}>
      {children}
    </LineaUserContext.Provider>
  )
}

/** The provider's client, for what also works without one. */
export function useOptionalLineaUser(): LineaUser | undefined {
  return useContext(LineaUserContext)
}

/**
 * Returns the provider's {@link LineaUser}, for calls the other hooks do not cover.
 *
 * @throws {Error} It is used outside a {@link LineaUserProvider}.
 */
export function useLineaUser(): LineaUser {
  const client = useContext(LineaUserContext)
  if (!client) throw new Error("Linea hooks require LineaUserProvider")
  return client
}
