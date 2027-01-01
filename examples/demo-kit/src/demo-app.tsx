import {
  LineaUser,
  LineaUserApiError,
  LineaUserSessionError,
} from "@linealabs/sdk/user"
import { LineaUserProvider } from "@linealabs/sdk-react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react"
import {
  demoBaseUrl,
  demoEnvironmentId,
  people,
  type DemoApi,
  type DemoMode,
  type DemoPerson,
} from "./api"

const modes: { mode: DemoMode; label: string }[] = [
  { mode: "normal", label: "Normal" },
  { mode: "loading", label: "Loading" },
  { mode: "empty", label: "Empty" },
  { mode: "offline", label: "Offline" },
  { mode: "error", label: "Error" },
]

type SessionState =
  "starting" | "signed-in" | "expired" | "signing-out" | "signed-out"

const SessionEndContext = createContext<() => void>(() => undefined)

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
function useDarkMode(): [boolean, (isDark: boolean) => void] {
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

// In your app, startAuthorization gives a URL to send the user to, and your callback page completes it.
async function signIn(client: LineaUser): Promise<void> {
  const { authorizationUrl } = await client.session.startAuthorization({
    redirectUri: `${location.origin}/`,
  })
  await client.session.completeAuthorization({
    code: "demo-authorization-code",
    state: new URL(authorizationUrl).searchParams.get("state") ?? "",
  })
}

function initialMode(): DemoMode {
  const asked = new URLSearchParams(location.search).get("demo")
  // Signing in needs the network, so the page cannot open offline.
  if (asked === "offline") return "normal"
  return modes.find(({ mode }) => mode === asked)?.mode ?? "normal"
}

export type DemoAppProps = {
  api: DemoApi
  productName: string
  /** The states worth showing in this app. All of them by default. */
  availableModes?: DemoMode[]
  /** Extra buttons for the demo bar. */
  actions?: { label: string; run: () => void }[]
  children: ReactNode
}

/** A signed-in `LineaUser` on the demo API, below a bar that puts that API into different states. */
export function DemoApp({
  api,
  productName,
  availableModes = modes.map(({ mode }) => mode),
  actions = [],
  children,
}: Readonly<DemoAppProps>): ReactNode {
  const [client] = useState(
    () =>
      new LineaUser({
        environmentId: demoEnvironmentId,
        baseUrl: demoBaseUrl,
        fetch: api.fetch,
      })
  )
  const [mode, setMode] = useState(() => {
    const first = initialMode()
    api.setMode(first)
    return first
  })
  const [isDark, setIsDark] = useDarkMode()
  const [isSlow, setIsSlow] = useState(false)
  const [mountKey, setMountKey] = useState(0)
  const [session, setSession] = useState<SessionState>("starting")
  const [personId, setPersonId] = useState(people[0].id)
  const nextPerson = people.find(({ id }) => id !== personId) ?? people[0]

  const startSession = useCallback(
    async (asked?: DemoPerson) => {
      try {
        // A session kept from before a reload carries on.
        const kept = asked ? undefined : await client.session.get()
        const id = kept?.externalSubjectId ?? asked?.id ?? people[0].id
        api.setPerson(id)
        if (!kept) await signIn(client)
        setPersonId(id)
        setSession("signed-in")
      } catch {
        setSession("signed-out")
      }
    },
    [api, client]
  )
  useEffect(() => void startSession(), [startSession])

  async function signOut(): Promise<void> {
    setSession("signing-out")
    try {
      await client.session.revoke()
    } finally {
      setSession("signed-out")
    }
  }

  function chooseMode(next: DemoMode): void {
    api.setMode(next)
    // Losing and regaining the connection is shown live; the other states start from a fresh load.
    const isConnectionChange =
      next === "offline" || (mode === "offline" && next === "normal")
    if (!isConnectionChange) setMountKey((key) => key + 1)
    setMode(next)
  }

  const onSessionEnd = useCallback(
    () =>
      setSession((current) => (current === "signed-in" ? "expired" : current)),
    []
  )
  const isAsking = session === "expired" || session === "signed-out"

  return (
    <div className="demo-frame">
      <div className="demo-bar" role="toolbar" aria-label="Demo controls">
        <strong>Demo data</strong>
        <div className="demo-modes">
          {modes
            .filter((option) => availableModes.includes(option.mode))
            .map((option) => (
              <button
                key={option.mode}
                type="button"
                aria-pressed={mode === option.mode}
                onClick={() => chooseMode(option.mode)}
              >
                {option.label}
              </button>
            ))}
        </div>
        {actions.map((action) => (
          <button key={action.label} type="button" onClick={action.run}>
            {action.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={isSlow}
          onClick={() => {
            api.setSlow(!isSlow)
            setIsSlow(!isSlow)
          }}
        >
          Slow
        </button>
        <button type="button" onClick={() => api.endSession()}>
          End session
        </button>
        <button type="button" onClick={() => void startSession(nextPerson)}>
          Switch to {nextPerson.name}
        </button>
        <button type="button" onClick={() => void signOut()}>
          {session === "signing-out" ? "Signing out" : "Sign out"}
        </button>
        <button
          type="button"
          aria-pressed={isDark}
          onClick={() => setIsDark(!isDark)}
        >
          Dark
        </button>
      </div>
      {session === "starting" ? null : (
        // Hidden and not removed, so the same person finds their work again, and a leak to another would show.
        <div className="demo-content" hidden={isAsking}>
          <SessionEndContext.Provider value={onSessionEnd}>
            <LineaUserProvider key={mountKey} client={client}>
              {children}
            </LineaUserProvider>
          </SessionEndContext.Provider>
        </div>
      )}
      {isAsking ? (
        <main className="sign-in">
          <h1>{productName}</h1>
          <p>
            {session === "expired"
              ? "Your session has ended."
              : "You are signed out."}
          </p>
          {people.map((person) => (
            <button
              key={person.id}
              className="button"
              type="button"
              onClick={() => void startSession(person)}
            >
              Sign in as {person.name}
            </button>
          ))}
        </main>
      ) : null}
    </div>
  )
}
