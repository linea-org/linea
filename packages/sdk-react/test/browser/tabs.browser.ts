import { build } from "esbuild"
import { resolve } from "node:path"
import playwright, {
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
  type Route,
} from "playwright"
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { approvalRequest } from "../fixtures.js"
import {
  authorizationState,
  environmentId,
  firstNonce,
  sessionNonce,
} from "../server.js"

const origin = "https://app.example"
const address = `${origin}/?environment=${environmentId}`
// The sign-in code names the user, and a code has at least 20 characters.
const nadia = "signs-in-as-subject-nadia"
const sam = "signs-in-as-subject-sam"
// Far below the 15 seconds after which the feed would notice by itself.
const promptly = { timeout: 4_000 }
let script = ""

beforeAll(async () => {
  const result = await build({
    entryPoints: [resolve(import.meta.dirname, "tabs-page.tsx")],
    bundle: true,
    write: false,
    format: "esm",
    jsx: "automatic",
    platform: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
  })
  script = result.outputFiles[0]?.text ?? ""
})

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString()

/** The API for every tab of one browser. It knows who sent a call by its token. */
class Api {
  readonly calls: { path: string; subject: string | undefined }[] = []
  sessionMinutes = 60
  /** Paths that get no answer until they are let go. */
  readonly held = new Map<string, Promise<void>>()
  /** Calls with a token that a refresh had already replaced. */
  refusedTokens = 0
  isDown = false
  hasEnded = false
  private readonly subjects = new Map<string, string>()
  private signingIn = nadia
  private sequence = 0

  hold(path: string): () => void {
    let letGo = () => {}
    this.held.set(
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

  private credential(subject: string) {
    const accessToken = `lnu_${String(++this.sequence).padStart(32, "0")}`
    this.subjects.set(accessToken, subject)
    return {
      accessToken,
      tokenType: "DPoP",
      dpopNonce: sessionNonce,
      expiresAt: inMinutes(this.sessionMinutes),
    }
  }

  async answer(route: Route): Promise<void> {
    const request = route.request()
    const { pathname: path } = new URL(request.url())
    const file = files()[path]
    if (file) return route.fulfill(file)
    const signIn = this.signInAnswer(path, request)
    if (signIn) return route.fulfill({ status: 201, json: signIn })
    if (!path.startsWith("/v1/")) return route.fulfill({ status: 404 })
    return this.answerUser(route, path)
  }

  private signInAnswer(path: string, request: Request): unknown {
    if (path === "/v1/user-sessions") return this.credential(this.signingIn)
    if (path === "/v1/user-sessions/authorization") {
      return {
        authorizationUrl: `https://identity.example/?state=${authorizationState}`,
      }
    }
    if (path !== "/v1/user-sessions/exchange") return undefined
    this.signingIn = (request.postDataJSON() as { code: string }).code
    return {
      environmentId,
      externalSubjectId: this.signingIn,
      exchangeToken: `lnx_${"e".repeat(32)}`,
      dpopNonce: firstNonce,
      expiresAt: inMinutes(5),
    }
  }

  private async answerUser(route: Route, path: string): Promise<void> {
    const token =
      route.request().headers()["authorization"]?.replace("DPoP ", "") ?? ""
    const refuse = (code: string) =>
      route.fulfill({ status: 401, json: { error: { code, message: code } } })
    this.calls.push({ path, subject: this.subjects.get(token) })
    await this.held.get(path)
    if (this.isDown) return route.abort()
    const subject = this.subjects.get(token)
    if (!subject) {
      this.refusedTokens += 1
      return refuse("session_rotated")
    }
    if (this.hasEnded) return refuse("session_expired")
    if (path === "/v1/user-sessions/current")
      return route.fulfill({ status: 204 })
    const json = this.userAnswer(path, token, subject)
    // The event stream stays open and silent, so it cannot tell a tab anything.
    if (json === undefined) return
    const status = path.endsWith("/decisions") ? 201 : 200
    return route.fulfill({ status, json })
  }

  private userAnswer(path: string, token: string, subject: string): unknown {
    const request = requestOf(subject)
    if (path === "/v1/user-sessions/current/refresh") {
      this.subjects.delete(token)
      this.sessionMinutes = 60
      return this.credential(subject)
    }
    if (path.endsWith("/decisions")) return approvalRequest("approved").decision
    if (path === "/v1/user/approval-requests")
      return { data: [request], nextCursor: null }
    return path === `/v1/user/approval-requests/${request.id}`
      ? request
      : undefined
  }
}

function files(): Record<string, { contentType: string; body: string }> {
  return {
    "/": {
      contentType: "text/html",
      body: `<!doctype html><div id="root"></div><script type="module" src="/page.js"></script>`,
    },
    "/page.js": {
      contentType: "text/javascript; charset=utf-8",
      body: script,
    },
  }
}

function requestOf(subject: string) {
  const isNadia = subject === nadia
  return {
    ...approvalRequest("pending"),
    id: `30000000-0000-4000-8000-00000000000${isNadia ? 1 : 2}`,
    expiresAt: null,
    display: { title: `Refund for ${isNadia ? "Nadia" : "Sam"}` },
  }
}
const decisionsPath = `/v1/user/approval-requests/${requestOf(nadia).id}/decisions`

const signIn = (page: Page, subject: string) =>
  page.evaluate(([code, state]) => window.signIn(code, state), [
    subject,
    authorizationState,
  ] as const)
const signOut = (page: Page) => page.evaluate(() => window.signOut())
const text = (page: Page) => page.locator("body").innerText()
const comment = (page: Page) => page.getByRole("textbox")

async function shows(pages: Page[], name: string): Promise<void> {
  for (const page of pages)
    await expect.poll(() => text(page), promptly).toContain(name)
}
async function showsNothingOf(pages: Page[], name: string): Promise<void> {
  for (const page of pages) {
    await expect.poll(() => text(page), promptly).not.toContain(name)
    expect(await page.getByRole("button", { name: "Approve" }).count()).toBe(0)
  }
}

async function showsNadiaNowhere(pages: Page[]): Promise<void> {
  for (const page of pages) expect(await text(page)).not.toContain("Nadia")
}

describe("tabs of one app", () => {
  let browser: Browser
  beforeAll(async () => {
    browser = await playwright[inject("browser")].launch()
  })
  afterAll(() => browser.close())
  afterEach(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()))
  })

  async function openTabs(
    count: number,
    api = new Api(),
    prepare: (context: BrowserContext) => Promise<unknown> = async () => {}
  ) {
    const context = await browser.newContext()
    await prepare(context)
    await context.route("**/*", (route) => api.answer(route))
    const first = await context.newPage()
    await first.goto(address)
    await signIn(first, nadia)
    const pages = [first]
    while (pages.length < count) {
      const page = await context.newPage()
      await page.goto(address)
      pages.push(page)
    }
    await first.reload()
    await shows(pages, "Refund for Nadia")
    const [, second = first, third = second] = pages
    return { api, context, pages, first, second, third }
  }

  it("signs out of every tab, and every tab shows the next user", async () => {
    const { api, pages, first, third } = await openTabs(3)
    await signOut(first)
    await showsNothingOf(pages, "Nadia")
    await signIn(third, sam)
    await shows(pages, "Refund for Sam")
    await showsNadiaNowhere(pages)
    const before = api.calls.length
    for (const page of pages) {
      await page.getByRole("button", { name: "Approve" }).press("Enter")
      await shows([page], "Approved by you")
    }
    const later = api.calls.slice(before)
    expect(later.length).toBeGreaterThanOrEqual(3)
    expect(new Set(later.map(({ subject }) => subject))).toEqual(new Set([sam]))
  })

  it("does not wait for the API to answer a sign-out, even in a tab that closes", async () => {
    const { api, context, first, second } = await openTabs(2)
    api.hold("/v1/user-sessions/current")
    await signOut(first)
    await showsNothingOf([first, second], "Nadia")
    await first.close()
    const next = await context.newPage()
    await next.goto(address)
    await shows([next], "could not be loaded")
    expect(await text(next)).not.toContain("Nadia")
  })

  it("replaces the user everywhere when someone signs in without a sign-out", async () => {
    const { pages, first } = await openTabs(2)
    await signIn(first, sam)
    await shows(pages, "Refund for Sam")
    await showsNadiaNowhere(pages)
  })

  it("does not show or repeat a decision that was being sent at the sign-out", async () => {
    const { api, first, second } = await openTabs(2)
    const answerDecision = api.hold(decisionsPath)
    await second.getByRole("button", { name: "Approve" }).press("Enter")
    await expect.poll(() => api.sentTo("/decisions").length).toBe(1)
    await signOut(first)
    await showsNothingOf([first, second], "Nadia")
    // Lost, so a call of a signed-in user would be sent again.
    api.isDown = true
    answerDecision()
    await second.waitForTimeout(1_500)
    expect(api.sentTo("/decisions")).toHaveLength(1)
    expect(await text(second)).not.toMatch(/Nadia|Approved|not sent/)
  })

  it.each([
    ["missing", "delete window.BroadcastChannel"],
    [
      "refused",
      `window.BroadcastChannel = function () {
        throw new DOMException("Refused", "SecurityError")
      }`,
    ],
  ])(
    "ends the other tab when messages between tabs are %s",
    async (_, content) => {
      const { first, second } = await openTabs(2, new Api(), (context) =>
        context.addInitScript({ content })
      )
      expect(
        await second.evaluate(() => {
          try {
            return new BroadcastChannel("any").name
          } catch {
            return "no messages"
          }
        })
      ).toBe("no messages")
      await signOut(first)
      await showsNothingOf([first, second], "Nadia")
    }
  )

  it("keeps what the user typed when the same user signs in again", async () => {
    const { api, first, second } = await openTabs(2)
    await comment(second).fill("Half typed")
    await signIn(first, nadia)
    await second.waitForTimeout(500)
    expect(await comment(second).inputValue()).toBe("Half typed")
    await second.getByRole("button", { name: "Approve" }).press("Enter")
    await shows([second], "Approved by you")
    expect(api.sentTo("/decisions")).toEqual([
      { path: decisionsPath, subject: nadia },
    ])
  })

  it("keeps what the user typed when the session only ended", async () => {
    const { api, first, second } = await openTabs(2)
    await comment(second).fill("Half typed")
    api.hasEnded = true
    await first.getByRole("button", { name: "Approve" }).press("Enter")
    await shows([first], "was not sent")
    await second.waitForTimeout(500)
    expect(await comment(second).inputValue()).toBe("Half typed")
    api.hasEnded = false
    await signIn(first, nadia)
    await second.getByRole("button", { name: "Approve" }).press("Enter")
    await shows([second], "Approved by you")
  })

  it("signs nobody out when the API cannot be reached", async () => {
    const { api, pages, first, second } = await openTabs(2)
    api.isDown = true
    await first.getByRole("button", { name: "Approve" }).press("Enter")
    await shows([first], "was not sent")
    expect(await text(second)).toContain("Refund for Nadia")
    api.isDown = false
    for (const page of pages) await page.reload()
    await shows(pages, "Refund for Nadia")
  })

  it("refreshes a session once for all tabs, and keeps them signed in", async () => {
    const api = new Api()
    // In its last minute, so every tab wants to refresh at once.
    api.sessionMinutes = 0.5
    const release = api.hold("/v1/user-sessions/current/refresh")
    const { pages } = await openTabs(2, api)
    await pages[0]?.waitForTimeout(500)
    release()
    await pages[0]?.waitForTimeout(500)
    for (const page of pages) await page.reload()
    await shows(pages, "Refund for Nadia")
    expect(api.refusedTokens).toBe(0)
  })

  it.runIf(inject("browser") === "chromium")(
    "ends a tab that was frozen in the background once it is back",
    async () => {
      const { context, first, second } = await openTabs(2)
      const session = await context.newCDPSession(second)
      await session.send("Page.setWebLifecycleState", { state: "frozen" })
      await signOut(first)
      await showsNothingOf([first], "Nadia")
      await session.send("Page.setWebLifecycleState", { state: "active" })
      await showsNothingOf([second], "Nadia")
    }
  )
})
