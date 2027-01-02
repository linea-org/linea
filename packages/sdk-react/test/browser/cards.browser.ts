import { build } from "esbuild"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import playwright, { type Browser, type Page, type Route } from "playwright"
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  inject,
  it,
} from "vitest"
import {
  approvalRequest,
  conversation,
  conversationId,
  execution,
  executionId,
  message,
} from "../fixtures.js"
import {
  authorizationState,
  environmentId,
  externalSubjectId,
  firstNonce,
  sessionNonce,
} from "../server.js"

declare module "vitest" {
  interface ProvidedContext {
    browser: "chromium" | "firefox" | "webkit"
  }
}

const origin = "https://app.example"
const viewport = { width: 900, height: 600 }
const later = "2099-01-01T00:00:00.000Z"
const ids = { environmentId, conversationId, executionId, authorizationState }
const pending = { ...approvalRequest("pending"), expiresAt: null }
let script = ""
let styles = ""

beforeAll(async () => {
  const result = await build({
    entryPoints: [resolve(import.meta.dirname, "page.tsx")],
    bundle: true,
    write: false,
    format: "esm",
    jsx: "automatic",
    platform: "browser",
    define: { "process.env.NODE_ENV": '"development"' },
  })
  script = result.outputFiles[0]?.text ?? ""
  styles = await readFile(
    resolve(import.meta.dirname, "../../src/ui/styles.css"),
    "utf8"
  )
})

const answers: Record<string, unknown> = {
  "/v1/user-sessions/authorization": {
    authorizationUrl: `https://identity.example/?state=${authorizationState}`,
  },
  "/v1/user-sessions/exchange": {
    environmentId,
    externalSubjectId,
    exchangeToken: `lnx_${"e".repeat(32)}`,
    dpopNonce: firstNonce,
    expiresAt: later,
  },
  "/v1/user-sessions": {
    accessToken: `lnu_${"a".repeat(32)}`,
    tokenType: "DPoP",
    dpopNonce: sessionNonce,
    expiresAt: later,
  },
  "/v1/user/approval-requests": { data: [pending], nextCursor: null },
  [`/v1/user/conversations/${conversationId}`]: conversation,
  [`/v1/user/conversations/${conversationId}/messages`]: {
    data: [message],
    nextCursor: null,
  },
  [`/v1/user/executions/${executionId}`]: { ...execution, status: "running" },
}

function answer(route: Route): Promise<void> {
  const { pathname } = new URL(route.request().url())
  if (pathname === "/") {
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>html, body, #root { height: 100%; margin: 0 }</style>
        <style>${styles}</style>
        <style>.spaced { display: flex; flex-direction: column; gap: 24px }</style>
        <div id="root"></div><script type="module" src="/page.js"></script>`,
    })
  }
  if (pathname === "/page.js") {
    return route.fulfill({
      contentType: "text/javascript; charset=utf-8",
      body: script,
    })
  }
  const json = pathname.endsWith("/decisions")
    ? approvalRequest("rejected").decision
    : answers[pathname]
  // The event stream stays open and silent.
  if (json === undefined) return Promise.resolve()
  const status = route.request().method() === "POST" ? 201 : 200
  return route.fulfill({ status, json })
}

async function centerOf(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error(`${selector} is not on the page`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
async function press(page: Page, selector: string) {
  const { x, y } = await centerOf(page, selector)
  await page.mouse.click(x, y)
}
const sent = (page: Page) => page.evaluate(() => window.sent)
const isHeldBack = (page: Page, selector = "#approve") =>
  page.locator(selector).getAttribute("aria-disabled")
async function untilReady(page: Page, selector = "#approve") {
  await page
    .locator(`${selector}[aria-disabled="false"]`)
    .waitFor({ timeout: 5_000 })
}

describe("in a browser", () => {
  let browser: Browser
  beforeAll(async () => {
    browser = await playwright[inject("browser")].launch()
  })
  afterAll(() => browser.close())
  afterEach(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()))
  })

  async function open(
    scene: string,
    reducedMotion: "reduce" | "no-preference" = "no-preference",
    problems: string[] = []
  ): Promise<Page> {
    const context = await browser.newContext({ viewport, reducedMotion })
    const page = await context.newPage()
    page.on("console", (entry) => problems.push(entry.text()))
    await page.route("**/*", answer)
    await page.goto(origin)
    await page.evaluate(
      async ([name, request, values]) => window.mount(name, request, values),
      [scene, pending, ids] as const
    )
    return page
  }

  it.each(["Plain", "Submit", "SubmitActions"])(
    "ignores an early press, then counts one: %s",
    async (scene) => {
      const page = await open(scene)
      await page.locator("#approve").waitFor()
      expect(await isHeldBack(page)).toBe("true")
      await press(page, "#approve")
      expect(await sent(page)).toEqual([])
      await untilReady(page)
      await press(page, "#approve")
      await expect.poll(() => sent(page)).toEqual(["approved"])
    }
  )

  it.each(["Plain", "Submit", "SubmitActions"])(
    "counts the keyboard at once: %s",
    async (scene) => {
      const page = await open(scene)
      await page.locator("#approve").press("Enter")
      await expect.poll(() => sent(page)).toEqual(["approved"])
    }
  )

  it.each(["Swap", "SwapAnswers", "SwappedActions"])(
    "ignores a press when the buttons have just changed places: %s",
    async (scene) => {
      const page = await open(scene)
      await untilReady(page)
      const { x, y } = await centerOf(page, "#reject")
      await page.evaluate(() => window.change())
      await page.mouse.click(x, y)
      expect(await sent(page)).toEqual([])
      await untilReady(page)
    }
  )

  it("ignores a press when something that loaded late has just moved the button", async () => {
    const page = await open("LateSibling")
    await untilReady(page)
    await page.evaluate(() => window.change())
    await press(page, "#approve")
    expect(await sent(page)).toEqual([])
  })

  it.each(["Confirm", "ConfirmActions"])(
    "ignores the second click of a double click that opened a dialog: %s",
    async (scene) => {
      const page = await open(scene)
      await page.locator("#ask").waitFor()
      // Long enough for the buttons under the dialog to be ready.
      await page.waitForTimeout(1_400)
      const { x, y } = await centerOf(page, "#ask")
      await page.mouse.dblclick(x, y)
      await page.locator("#approve").waitFor()
      expect(await sent(page)).toEqual([])
      await page.waitForTimeout(1_400)
      await press(page, "#approve")
      await expect.poll(() => sent(page)).toEqual(["approved"])
    }
  )

  it.each(["Invisible", "Transparent"])(
    "ignores a press on a button that was there and only now shows: %s",
    async (scene) => {
      const page = await open(scene)
      await page.locator("#approve").waitFor({ state: "attached" })
      await page.waitForTimeout(1_400)
      const { x, y } = await centerOf(page, "#approve")
      await page.evaluate(() => window.change())
      await page.mouse.click(x, y)
      expect(await sent(page)).toEqual([])
      await page.waitForTimeout(1_400)
      await page.mouse.click(x, y)
      await expect.poll(() => sent(page)).toEqual(["approved"])
    }
  )

  it("leaves a button alone that takes the place of an answered one", async () => {
    const page = await open("Done")
    await untilReady(page)
    await press(page, "#approve")
    await page.getByText("Done").waitFor()
    await page.evaluate(() => window.change())
    await press(page, "#approve")
    await expect.poll(() => sent(page)).toEqual(["approved", "done"])
  })

  it("leaves a button alone that takes the place of one that was not pressed", async () => {
    const page = await open("TwoSteps")
    await press(page, "#approve")
    await page.getByText("Confirm").waitFor()
    await press(page, "#cancel")
    await page.getByText("Ask").waitFor()
    await press(page, "#approve")
    await page.getByText("Confirm").waitFor({ timeout: 2_000 })
    await press(page, "#approve")
    expect(await sent(page)).toEqual([])
  })

  it("ignores an early press that a component passes on from another event", async () => {
    const page = await open("FastPress")
    await press(page, "#approve")
    expect(await sent(page)).toEqual([])
    await page.waitForTimeout(1_400)
    await press(page, "#approve")
    await expect.poll(() => sent(page)).toEqual(["approved"])
  })

  it("still guards a submit button that did not get the attribute, and says so", async () => {
    const problems: string[] = []
    const page = await open("SubmitWithoutMark", "no-preference", problems)
    await press(page, "#approve")
    expect(await sent(page)).toEqual([])
    expect(problems.join()).toContain("did not get the `data-linea-answer`")
    await untilReady(page)
    await press(page, "#approve")
    await expect.poll(() => sent(page)).toEqual(["approved"])
  })

  it("ignores every press, and says why, when the button did not get the ref", async () => {
    const problems: string[] = []
    const page = await open("NoRef", "no-preference", problems)
    await page.locator("#approve").waitFor()
    await page.waitForTimeout(1_400)
    expect(await isHeldBack(page)).toBe("true")
    await press(page, "#approve")
    expect(await sent(page)).toEqual([])
    expect(problems.join()).toContain("did not get all of its props")
  })

  it("goes on with one of two buttons for the same answer", async () => {
    const page = await open("Twice")
    await untilReady(page, "#second")
    await page.evaluate(() => window.change())
    await page.waitForTimeout(1_400)
    await press(page, "#approve")
    await expect.poll(() => sent(page)).toEqual(["approved"])
  })

  it("ignores a press when a failure has just put a button where the other was", async () => {
    const page = await open("Stacked")
    await untilReady(page)
    await page.evaluate(() => {
      window.failNext = true
    })
    const { x, y } = await centerOf(page, "#approve")
    await page.mouse.click(x, y)
    await page.getByText("!").waitFor()
    await page.mouse.click(x, y)
    expect(await sent(page)).toEqual(["approved"])
  })

  it("draws the rest of the card once while the buttons become ready", async () => {
    const page = await open("Designed")
    await untilReady(page, ".linea-approval-approve")
    expect(await page.evaluate(() => window.headerRenders)).toBe(1)
  })

  it.each(["CardInScroller", "QueueInScroller", "ConversationInScroller"])(
    "does not make the page longer, or scroll it: %s",
    async (scene) => {
      const page = await open(scene)
      const reject = page.getByRole("button", { name: "Reject" })
      await reject.scrollIntoViewIfNeeded()
      const measure = () =>
        page.evaluate(() => [
          document.documentElement.scrollHeight,
          window.scrollY,
        ])
      expect(await measure()).toEqual([viewport.height, 0])
      // With the keyboard, because scrolling to the button has just moved it, and a mouse press would not count yet.
      await reject.press("Enter")
      await page.getByText("Rejected by you").first().waitFor()
      expect(await measure()).toEqual([viewport.height, 0])
    }
  )

  it("keeps the hidden heading that takes the focus next to its card", async () => {
    const page = await open("ConversationInScroller")
    const heading = page.locator(
      ".linea-dock-approval > .linea-visually-hidden"
    )
    await heading.waitFor({ state: "attached" })
    const distance = await heading.evaluate((element) => {
      const card = document.querySelector(".linea-dock .linea-approval")
      if (!card) throw new Error("There is no card")
      return Math.abs(
        element.getBoundingClientRect().top - card.getBoundingClientRect().top
      )
    })
    expect(distance).toBeLessThan(2)
  })

  it("adds nothing to a queue that is laid out with gaps", async () => {
    const page = await open("Queue")
    await page.getByRole("button", { name: "Approve" }).waitFor()
    const gap = await page.evaluate(() => {
      const box = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect()
      return box(".linea-queue-list").top - box(".linea-queue-heading").bottom
    })
    expect(gap).toBe(24)
  })

  it.each([
    { preference: "reduce", arrow: "0s", dot: "none" },
    { preference: "no-preference", arrow: "0.15s", dot: "linea-pulse" },
  ] as const)("moves as asked: $preference", async (expected) => {
    const style = async (scene: string, selector: string) => {
      const page = await open(scene, expected.preference)
      return page
        .locator(selector)
        .first()
        .evaluate((element) => {
          const { transitionDuration, animationName } =
            getComputedStyle(element)
          return { transitionDuration, animationName }
        })
    }
    const arrow = await style("Queue", ".linea-icon-chevron")
    const dot = await style("Run", '.linea-run[data-status="running"] i')
    expect(arrow.transitionDuration).toBe(expected.arrow)
    expect(dot.animationName).toBe(expected.dot)
  })
})
