import { LineaUser } from "@linealabs/sdk/user"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { DemoBar } from "./demo-bar"
import type { LiveConfig } from "./live"
import { useScrollNote } from "./scroll-note"
import { SessionScreen, useDarkMode, type SessionState } from "./session-screen"

/** Finishes a sign-in that the identity provider sent back here, or carries on a kept session. */
function openSession(client: LineaUser) {
  const callback = new URL(location.href)
  const code = callback.searchParams.get("code")
  const state = callback.searchParams.get("state")
  if (!code || !state) return client.session.get()
  // Before the call, as a code works once and a reload must not send it again.
  history.replaceState({}, "", callback.pathname)
  return client.session.completeAuthorization({ code, state })
}

// React runs effects twice in development, and a code works once.
const sessions = new WeakMap<LineaUser, ReturnType<typeof openSession>>()

export type LiveAppProps = {
  config: LiveConfig
  /** The product's name or logo, for the sign-in screen. */
  brand: ReactNode
  /** What is real here, who decides, and what is still made up. */
  note: string
  controls?: ReactNode
  showTeamLink?: boolean
  children: ReactNode
}

/** The same frame as `DemoApp`, on a real Linea: real sign-in, and no controls that change what the API does. */
export function LiveApp({
  config,
  brand,
  note,
  controls,
  showTeamLink = true,
  children,
}: Readonly<LiveAppProps>): ReactNode {
  useScrollNote()
  const [client] = useState(
    () =>
      new LineaUser({
        environmentId: config.environmentId,
        baseUrl: config.apiUrl,
      })
  )
  const [session, setSession] = useState<SessionState>("starting")
  const [subjectId, setSubjectId] = useState("")
  const [failure, setFailure] = useState<string>()
  const [isOpening, setIsOpening] = useState(false)
  const [isDark, setIsDark] = useDarkMode()

  useEffect(() => {
    const opening = sessions.get(client) ?? openSession(client)
    sessions.set(client, opening)
    opening.then(
      (opened) => {
        setSubjectId(opened?.externalSubjectId ?? "")
        setSession(opened ? "signed-in" : "signed-out")
      },
      () => {
        setFailure("Signing in did not work. Try again.")
        setSession("signed-out")
      }
    )
  }, [client])

  async function signIn(): Promise<void> {
    if (isOpening) return
    setIsOpening(true)
    setFailure(undefined)
    try {
      const { authorizationUrl } = await client.session.startAuthorization({
        redirectUri: `${location.origin}/`,
      })
      location.assign(authorizationUrl)
    } catch {
      setFailure("Linea or the identity provider did not answer. Try again.")
    } finally {
      setIsOpening(false)
    }
  }

  async function signOut(): Promise<void> {
    setSession("signing-out")
    try {
      await client.session.revoke()
    } catch {
      // This browser forgets the session even when Linea cannot be told.
    }
    setSession("signed-out")
  }

  const onSessionEnd = useCallback(
    () =>
      setSession((current) => (current === "signed-in" ? "expired" : current)),
    []
  )

  return (
    <div className="demo-frame">
      <DemoBar label={`Live: ${new URL(config.apiUrl).host}`}>
        {controls}
        {showTeamLink ? (
          <div className="demo-bar-group">
            <a href={config.dashboardUrl} target="_blank" rel="noreferrer">
              Answer as the team
            </a>
          </div>
        ) : null}
        <div className="demo-bar-group">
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
      </DemoBar>
      <p className="live-note">{note}</p>
      <SessionScreen
        client={client}
        session={session}
        person={{ id: subjectId, name: "" }}
        brand={brand}
        failure={failure}
        onSessionEnd={onSessionEnd}
        signIn={
          <button
            className="button button-primary"
            type="button"
            aria-disabled={isOpening}
            onClick={() => void signIn()}
          >
            {isOpening ? "Opening sign-in" : "Sign in"}
          </button>
        }
      >
        {children}
      </SessionScreen>
    </div>
  )
}
