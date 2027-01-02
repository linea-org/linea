import { build } from "esbuild"
import { resolve } from "node:path"
import playwright, {
  type Browser,
  type BrowserContext,
  type Page,
} from "playwright"
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import { authorizationState, environmentId } from "../server.js"
import { decisionsPath, nadia, sam, TabsApi } from "./tabs-api.js"

// Far below the 15 seconds after which the feed would notice by itself.
const promptly = { timeout: 4_000 }
const wantedRefreshes = 20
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
  let api: TabsApi
  beforeEach(() => {
    api = new TabsApi(script)
  })
  beforeAll(async () => {
    browser = await playwright[inject("browser")].launch()
  })
  afterAll(() => browser.close())
  afterEach(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()))
    api.stop()
  })

  async function openTabs(
    count: number,
    prepare: (context: BrowserContext) => Promise<unknown> = async () => {}
  ) {
    const context = await browser.newContext()
    await prepare(context)
    const address = `${await api.start()}/?environment=${environmentId}`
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
    return { address, context, pages, first, second, third }
  }

  it("signs out of every tab, and every tab shows the next user", async () => {
    const { pages, first, third } = await openTabs(3)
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
    const { address, context, first, second } = await openTabs(2)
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
    const { first, second } = await openTabs(2)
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
      const { first, second } = await openTabs(2, (context) =>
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
    const { first, second } = await openTabs(2)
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
    const { first, second } = await openTabs(2)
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
    const { pages, first, second } = await openTabs(2)
    api.isDown = true
    await first.getByRole("button", { name: "Approve" }).press("Enter")
    await shows([first], "was not sent")
    expect(await text(second)).toContain("Refund for Nadia")
    api.isDown = false
    for (const page of pages) await page.reload()
    await shows(pages, "Refund for Nadia")
  })

  it("refreshes a session once for tabs that ask together", async () => {
    const { pages } = await openTabs(2)
    api.refreshAnswerMs = 300
    expect(
      await Promise.all(
        pages.map((page) => page.evaluate(() => window.refresh()))
      )
    ).toEqual([nadia, nadia])
    expect(api.refreshes).toBe(1)
    await stayedSignedIn(pages)
  })

  it("sends a decision after a refresh in another tab, not during it", async () => {
    const { pages, first, second } = await openTabs(2)
    api.refreshAnswerMs = 300
    const refreshing = first.evaluate(() => window.refresh())
    await expect.poll(() => api.refreshes).toBe(1)
    await second.getByRole("button", { name: "Approve" }).press("Enter")
    await shows([second], "Approved by you")
    expect(await refreshing).toBe(nadia)
    await stayedSignedIn(pages)
  })

  it("refreshes after a decision that is still on its way", async () => {
    const { pages, first, second } = await openTabs(2)
    api.arrivalMs.set(decisionsPath, 300)
    const sending = second.waitForRequest(/decisions$/)
    await second.getByRole("button", { name: "Approve" }).press("Enter")
    await sending
    expect(await first.evaluate(() => window.refresh())).toBe(nadia)
    await shows([second], "Approved by you")
    await stayedSignedIn(pages)
  })

  async function stayedSignedIn(pages: Page[]): Promise<void> {
    expect(api.lostSessions).toBe(0)
    for (const page of pages) await page.reload()
    await shows(pages, "Refund for Nadia")
  }

  it.each([
    [1, "with", ""],
    [2, "with", ""],
    [3, "with", ""],
    [
      1,
      "without",
      "Object.defineProperty(navigator, 'locks', { value: undefined })",
    ],
  ])(
    "keeps the session through many refreshes: %i open, %s Web Locks",
    async (count, _, content) => {
      const { pages, first } = await openTabs(count, (context) =>
        context.addInitScript({ content })
      )
      // The hooks refresh in the last minute, so this is a refresh about every 300 ms.
      api.sessionSeconds = 60.3
      await first.evaluate(() => window.refresh())
      for (const page of pages) await page.reload()
      await shows(pages, "Refund for Nadia")
      api.refreshAnswerMs = 60
      for (const page of pages)
        await page.evaluate(() => void window.keepCalling())
      const before = api.refreshes
      await expect
        .poll(() => api.refreshes + api.lostSessions * 1_000, {
          timeout: 20_000,
        })
        .toBeGreaterThan(before + wantedRefreshes)
      for (const page of pages)
        expect(await page.evaluate(() => window.callErrors)).toEqual([])
      // No more refreshes, as a reload during one would lose the new token.
      api.sessionSeconds = 3_600
      for (const _ of [1, 2]) await first.evaluate(() => window.refresh())
      await first.waitForTimeout(500)
      await stayedSignedIn(pages)
    }
  )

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
