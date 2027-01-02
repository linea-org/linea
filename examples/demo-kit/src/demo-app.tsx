import { LineaUser } from "@linealabs/sdk/user"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import {
  demoBaseUrl,
  demoEnvironmentId,
  people,
  type DemoApi,
  type DemoMode,
  type DemoPerson,
} from "./api"
import { DemoBar } from "./demo-bar"
import { useScrollNote } from "./scroll-note"
import { SessionScreen, useDarkMode, type SessionState } from "./session-screen"

const modes: { mode: DemoMode; label: string }[] = [
  { mode: "normal", label: "Normal" },
  { mode: "loading", label: "Loading" },
  { mode: "empty", label: "Empty" },
  { mode: "offline", label: "Offline" },
  { mode: "error", label: "Error" },
]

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
  /** The product's name or logo, for the sign-in screen. */
  brand: ReactNode
  /** The states worth showing in this app. All of them by default. */
  availableModes?: DemoMode[]
  /** Extra buttons for the demo bar. */
  actions?: { label: string; run: () => void }[]
  /** More controls that belong to the demo and not to the product. */
  controls?: ReactNode
  children: ReactNode
}

/** A signed-in `LineaUser` on the demo API, below a bar that puts that API into different states. */
export function DemoApp({
  api,
  brand,
  availableModes = modes.map(({ mode }) => mode),
  actions = [],
  controls,
  children,
}: Readonly<DemoAppProps>): ReactNode {
  useScrollNote()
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
  const person = people.find(({ id }) => id === personId) ?? people[0]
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

  return (
    <div className="demo-frame">
      <DemoBar label="Demo data">
        <div className="demo-bar-group">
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
        <div className="demo-bar-group">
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
        </div>
        <div className="demo-bar-group">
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
        {controls}
      </DemoBar>
      <SessionScreen
        client={client}
        session={session}
        person={person}
        mountKey={mountKey}
        brand={brand}
        onSessionEnd={onSessionEnd}
        signIn={people.map(({ id, name }) => (
          <button
            key={id}
            className={id === personId ? "button button-primary" : "button"}
            type="button"
            onClick={() => void startSession({ id, name })}
          >
            Sign in as {name}
          </button>
        ))}
      >
        {children}
      </SessionScreen>
    </div>
  )
}
