import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http"
import type { AddressInfo } from "node:net"
import { approvalRequest } from "../fixtures.js"
import {
  authorizationState,
  environmentId,
  firstNonce,
  sessionNonce,
} from "../server.js"

// The sign-in code names the user, and a code has at least 20 characters.
export const nadia = "signs-in-as-subject-nadia"
export const sam = "signs-in-as-subject-sam"

type Session = { subject: string; token: string; isRevoked: boolean }

const pause = (milliseconds: number) =>
  new Promise<void>((done) => setTimeout(done, milliseconds))

export function requestOf(subject: string) {
  const isNadia = subject === nadia
  return {
    ...approvalRequest("pending"),
    id: `30000000-0000-4000-8000-00000000000${isNadia ? 1 : 2}`,
    expiresAt: null,
    display: { title: `Refund for ${isNadia ? "Nadia" : "Sam"}` },
  }
}
export const decisionsPath = `/v1/user/approval-requests/${requestOf(nadia).id}/decisions`

/**
 * The page and the API for every tab of one browser.
 * As the real API does, it revokes the whole session when a token that a refresh has replaced is sent again.
 */
export class TabsApi {
  readonly calls: { path: string; subject: string | undefined }[] = []
  sessionSeconds = 3_600
  /** How long the answer to a refresh takes, after the token has been replaced. */
  refreshAnswerMs = 0
  refreshes = 0
  lostSessions = 0
  isDown = false
  hasEnded = false
  /** Paths whose answer waits until it is let go. The API has read the token by then. */
  private readonly heldAnswers = new Map<string, Promise<void>>()
  /** Paths that take this long to reach the API. */
  readonly arrivalMs = new Map<string, number>()
  // By every token a session has had.
  private readonly sessions = new Map<string, Session>()
  private signingIn = nadia
  private sequence = 0
  private readonly server: Server

  constructor(private readonly script: string) {
    this.server = createServer((request, response) => {
      void this.answer(request, response)
    })
  }

  async start(): Promise<string> {
    await new Promise<void>((done) => {
      this.server.listen(0, "localhost", done)
    })
    const { port } = this.server.address() as AddressInfo
    return `http://localhost:${port}`
  }

  stop(): void {
    this.server.closeAllConnections()
    this.server.close()
  }

  hold(path: string): () => void {
    let letGo = () => {}
    this.heldAnswers.set(
      path,
      new Promise((done) => {
        letGo = done
      })
    )
    return letGo
  }

  sentTo(path: string) {
    return this.calls.filter((call) => call.path.endsWith(path))
  }

  private credential(session: Session) {
    session.token = `lnu_${String(++this.sequence).padStart(32, "0")}`
    this.sessions.set(session.token, session)
    return {
      accessToken: session.token,
      tokenType: "DPoP",
      dpopNonce: sessionNonce,
      expiresAt: this.expiry(),
    }
  }

  private expiry(): string {
    return new Date(Date.now() + this.sessionSeconds * 1_000).toISOString()
  }

  private async answer(
    request: IncomingMessage,
    response: ServerResponse
  ): Promise<void> {
    const path = new URL(request.url ?? "/", "http://localhost").pathname
    const send = (status: number, type: string, body?: string) => {
      response.writeHead(status, { "content-type": type }).end(body)
    }
    if (path === "/")
      return send(
        200,
        "text/html",
        `<!doctype html><div id="root"></div><script type="module" src="/page.js"></script>`
      )
    if (path === "/page.js")
      return send(200, "text/javascript; charset=utf-8", this.script)
    let text = ""
    for await (const chunk of request) text += String(chunk)
    const signIn = this.signInAnswer(path, text)
    if (signIn) return send(201, "application/json", JSON.stringify(signIn))
    if (!path.startsWith("/v1/")) return send(404, "text/plain")

    await pause(this.arrivalMs.get(path) ?? 0)
    const token = request.headers.authorization?.replace("DPoP ", "") ?? ""
    const session = this.sessions.get(token)
    this.calls.push({ path, subject: session?.subject })
    const refusal = this.refusalOf(session, token)
    const json =
      session && !refusal ? this.userAnswer(path, session) : undefined
    await this.heldAnswers.get(path)
    if (path.endsWith("/refresh")) await pause(this.refreshAnswerMs)
    if (this.isDown) return void request.socket.destroy()
    if (refusal) {
      const error = { code: refusal, message: refusal }
      return send(401, "application/json", JSON.stringify({ error }))
    }
    if (path === "/v1/user/events") {
      // Open and silent, so it cannot tell a tab anything.
      response.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
      })
      response.write(": connected\n\n")
      return
    }
    if (json === undefined) return send(204, "text/plain")
    const status = path.endsWith("/decisions") ? 201 : 200
    return send(status, "application/json", JSON.stringify(json))
  }

  private refusalOf(
    session: Session | undefined,
    token: string
  ): string | undefined {
    if (!session) return "authentication_failed"
    if (session.isRevoked) return "session_revoked"
    if (session.token !== token) {
      session.isRevoked = true
      this.lostSessions += 1
      return "session_rotated"
    }
    return this.hasEnded ? "session_expired" : undefined
  }

  private signInAnswer(path: string, body: string): unknown {
    if (path === "/v1/user-sessions")
      return this.credential({
        subject: this.signingIn,
        token: "",
        isRevoked: false,
      })
    if (path === "/v1/user-sessions/authorization") {
      return {
        authorizationUrl: `https://identity.example/?state=${authorizationState}`,
      }
    }
    if (path !== "/v1/user-sessions/exchange") return undefined
    this.signingIn = (JSON.parse(body) as { code: string }).code
    return {
      environmentId,
      externalSubjectId: this.signingIn,
      exchangeToken: `lnx_${"e".repeat(32)}`,
      dpopNonce: firstNonce,
      expiresAt: this.expiry(),
    }
  }

  private userAnswer(path: string, session: Session): unknown {
    const request = requestOf(session.subject)
    if (path === "/v1/user-sessions/current/refresh") {
      this.refreshes += 1
      return this.credential(session)
    }
    if (path === "/v1/user-sessions/current") {
      session.isRevoked = true
      return undefined
    }
    if (path.endsWith("/decisions")) return approvalRequest("approved").decision
    return path === "/v1/user/approval-requests"
      ? { data: [request], nextCursor: null }
      : request
  }
}
