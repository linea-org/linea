import {
  LineaUserApiError,
  LineaUserSessionError,
  type LineaUser,
} from "@linealabs/sdk/user"
import { LineaUserProvider } from "@linealabs/sdk-react"
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react"
import { people, type DemoPerson } from "./api"

export type SessionState =
  "starting" | "signed-in" | "expired" | "signing-out" | "signed-out"

const SessionEndContext = createContext<() => void>(() => undefined)
const PersonContext = createContext<DemoPerson>(people[0])

/** Who is signed in, for the page to greet. */
export function usePerson(): DemoPerson {
  return useContext(PersonContext)
}

function isSignedOut(error: unknown): boolean {
  return (
    error instanceof LineaUserSessionError ||
    (error instanceof LineaUserApiError &&
      (error.code === "session_revoked" || error.code === "session_expired"))
  )
}

/** Pass it to `onError`: it shows the sign-in screen once the session has ended. */
export function useSignInAgain(): (error: unknown) => void {
  const onSessionEnd = useContext(SessionEndContext)
  return useCallback(
    (error) => {
      if (isSignedOut(error)) onSessionEnd()
    },
    [onSessionEnd]
  )
}

// The page's own class, which the SDK's stylesheet follows.
export function useDarkMode(): [boolean, (isDark: boolean) => void] {
  const [isDark, setIsDark] = useState(() => {
    const asked = new URLSearchParams(location.search).get("theme")
    return asked
      ? asked === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches
  })
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", isDark)
  }, [isDark])
  return [isDark, setIsDark]
}

type SessionScreenProps = {
  client: LineaUser
  session: SessionState
  person: DemoPerson
  /** A new one loads the page's data again. */
  mountKey?: number
  brand: ReactNode
  /** Why signing in did not work, if it did not. */
  failure?: string
  /** The buttons that sign someone in. */
  signIn: ReactNode
  onSessionEnd: () => void
  children: ReactNode
}

/** The product for whoever is signed in, and the sign-in screen for everyone else. */
export function SessionScreen({
  client,
  session,
  person,
  mountKey,
  brand,
  failure,
  signIn,
  onSessionEnd,
  children,
}: Readonly<SessionScreenProps>): ReactNode {
  const isAsking = session === "expired" || session === "signed-out"
  return (
    <>
      {session === "starting" ? null : (
        // Hidden and not removed, so the same person finds their work again, and a leak to another would show.
        <div className="demo-content" hidden={isAsking}>
          <SessionEndContext.Provider value={onSessionEnd}>
            <LineaUserProvider key={mountKey} client={client}>
              <PersonContext value={person}>{children}</PersonContext>
            </LineaUserProvider>
          </SessionEndContext.Provider>
        </div>
      )}
      {isAsking ? (
        <main className="sign-in">
          <h1>{brand}</h1>
          <p>
            {session === "expired"
              ? "Your session has ended."
              : "You are signed out."}
          </p>
          {failure ? <output role="alert">{failure}</output> : null}
          <div>{signIn}</div>
        </main>
      ) : null}
    </>
  )
}
