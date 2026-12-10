"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { LineaUser } from "@linealabs/sdk/user"

const LineaUserContext = createContext<LineaUser | undefined>(undefined)

export type LineaUserProviderProps = {
  client: LineaUser
  children: ReactNode
}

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

export function useLineaUser(): LineaUser {
  const client = useContext(LineaUserContext)
  if (!client) throw new Error("Linea hooks require LineaUserProvider")
  return client
}
