import type { ApprovalRequest } from "@linealabs/sdk/user"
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

const sizes = [
  [320, 568],
  [375, 548],
  [375, 667],
  [390, 844],
  [667, 375],
  [768, 500],
  [1280, 500],
  [1280, 800],
] as const
const words = (count: number) =>
  "Refund the order that came back damaged "
    .repeat(Math.ceil(count / 40))
    .slice(0, count)
    .trim()
const ask = (title: number, description: number, details: number) => ({
  ...pending,
  display: {
    title: words(title),
    ...(description > 0 ? { description: words(description) } : {}),
    details: Object.fromEntries(
      Array.from({ length: details }, (_, index) => [
        `Detail ${index + 1}`,
        `Value ${index + 1}`,
      ])
    ),
  },
})
const short = ask(20, 0, 2)
const requests = {
  short,
  long: ask(90, 60, 12),
  // The API takes no longer title.
  "very long": ask(200, 1_500, 20),
  "only a long title": ask(200, 0, 2),
}

/** What a person can see and press now, by what is on top at each place. */
const look = (page: Page) =>
  page.evaluate(() => {
    const isOnTop = (element: Element, x: number, y: number) => {
      const top = document.elementFromPoint(x, y)
      return top !== null && (element.contains(top) || top === element)
    }
    const isLineShown = (element: Element, { left, top, bottom }: DOMRect) =>
      [top + 3, bottom - 3].every((y) => isOnTop(element, left + 2, y))
    const lines = (selector: string) =>
      [...document.querySelectorAll(selector)].flatMap((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return [...range.getClientRects()]
          .filter(({ width }) => width > 0)
          .map((rect) => isLineShown(element, rect))
      })
    const title = lines(
      ".linea-approval-title, .linea-queue-item h3 .linea-queue-title, main article header h3, main article h3"
    )
    const rest = lines(
      ".linea-approval-description, .linea-approval-details :is(dt, dd)"
    )
    const approve = document.querySelector(".linea-approval-approve")!
    const box = approve.getBoundingClientRect()
    return {
      canApprove: [2, box.height / 2, box.height - 2].some((y) =>
        isOnTop(approve, box.left + box.width / 2, box.top + y)
      ),
      hasTitle:
        title.includes(true) ||
        lines(".linea-approval-bar-title").includes(true),
      hasDetail: rest.includes(true),
      isCut: [...title, ...rest].includes(false),
      saysSo: lines(".linea-approval-more").includes(true),
    }
  })
// Every box around the buttons that scrolls, the page included.
const scrollers = (page: Page) =>
  page.evaluateHandle(() => {
    const found = [
      document.querySelector(".linea-approval-body"),
      document.querySelector(".linea-approval-approve"),
    ].flatMap((start) => {
      const boxes: Element[] = []
      for (let box = start; box; box = box.parentElement) boxes.push(box)
      return boxes
    })
    return [...new Set(found)].filter(
      (box) =>
        box.scrollHeight > box.clientHeight + 1 &&
        (box === document.scrollingElement ||
          /auto|scroll/.test(getComputedStyle(box).overflowY))
    )
  })
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        setTimeout(() => requestAnimationFrame(() => done()), 20)
      })
  )

const isLate = (seen: Awaited<ReturnType<typeof look>>) =>
  seen.canApprove && (!seen.hasTitle || seen.saysSo !== seen.isCut)

// A theme with more room around everything, as an app's own can be.
const roomy = `
  .linea { --linea-font: Georgia, serif; --linea-radius: 1rem }
  .linea-approval-title, .linea-queue-title { font-size: 1.5rem; line-height: 2rem }
  .linea-dock-approval { padding-bottom: 0.75rem }
  .linea-approval-actions { gap: 0.75rem; padding: 1rem }
  .linea-composer-input { padding: 1rem 1.5rem }`

/** Scrolls until the buttons are in view and the title is not. Not by the focus, after which WebKit scrolls a moment later. */
async function scrollToButtons(page: Page) {
  await page.locator(".linea-approval-approve").evaluate((button) => {
    button.scrollIntoView({ block: "end" })
    scrollBy(0, 60)
  })
  await settle(page)
  expect(await check(page, "at the buttons")).toMatchObject({
    canApprove: true,
    isCut: true,
  })
}

async function check(page: Page, place: string) {
  let seen = await look(page)
  // On a busy computer the browser can tell of a scroll later than `settle` waits.
  for (let tries = 0; tries < 40 && isLate(seen); tries += 1) {
    await settle(page)
    seen = await look(page)
  }
  if (seen.canApprove) {
    expect(seen, place).toMatchObject({
      hasTitle: true,
      saysSo: seen.isCut,
    })
  }
  if (seen.saysSo) expect(seen.isCut, place).toBe(true)
  return seen
}

async function checkEverySize(page: Page, scene: string) {
  for (const [width, height] of sizes) {
    const size = `${width}x${height}`
    await page.setViewportSize({ width, height })
    await settle(page)
    // As the keyboard gets there: the browser scrolls the button into view.
    await page.locator(".linea-approval-comment").focus()
    await page.locator(".linea-approval-approve").focus()
    await settle(page)
    const focused = await check(page, `${size}, focused`)
    expect(focused.canApprove, `${size}, focused`).toBe(true)
    const rem = await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
    )
    // Text twice as large on a phone leaves no room for a detail as well.
    const hasRoom = width >= 20 * rem && height >= 23 * rem
    if (hasRoom) expect(focused.hasDetail, `${size}, focused`).toBe(true)
    const boxes = await scrollers(page)
    const count = await boxes.evaluate((found) => found.length)
    for (let index = 0; index < count; index += 1) {
      for (const part of [0, 0.05, 0.4, 1]) {
        await boxes.evaluate(
          (found, [which, to]) => {
            const box = found[which]
            if (!box) return
            box.scrollTop = to * (box.scrollHeight - box.clientHeight)
          },
          [index, part] as const
        )
        await settle(page)
        const seen = await check(page, `${size}, box ${index} at ${part}`)
        // On a page the card also scrolls past, and then its details go before its buttons do.
        if (hasRoom && scene === "Conversation" && seen.canApprove)
          expect(seen.hasDetail, `${size}, ${index} at ${part}`).toBe(true)
      }
    }
  }
}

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
  problems: string[] = [],
  request: ApprovalRequest = pending
): Promise<Page> {
  const context = await browser.newContext({ viewport, reducedMotion })
  const page = await context.newPage()
  page.on("console", (entry) => problems.push(entry.text()))
  page.on("pageerror", (error) => problems.push(error.message))
  await page.route("**/*", answer)
  await page.route("**/v1/user/approval-requests?*", (route) =>
    route.fulfill({ json: { data: [request], nextCursor: null } })
  )
  await page.goto(origin)
  await page.evaluate(
    async ([name, request, values]) => window.mount(name, request, values),
    [scene, request, ids] as const
  )
  return page
}

describe("in a browser", () => {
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

describe("a request that does not fit", () => {
  const states = {
    "as it is": { css: " " },
    "after an answer that was not sent": { css: " ", hasFailed: true },
    "with text twice as large": { css: "html { font-size: 200% }" },
    "in an app's own theme": { css: roomy },
  }

  const inEveryState = ["CardOnPage", "QueueOnPage", "Conversation"].flatMap(
    (scene) =>
      Object.entries(states).map(([name, state]) => ({
        scene,
        name,
        hasFailed: false,
        ...state,
      }))
  )
  const asItIs = { name: "as it is", css: " ", hasFailed: false }
  it.each([
    ...inEveryState,
    { scene: "OwnHeaderOnPage", ...asItIs },
    { scene: "PictureHeaderOnPage", ...asItIs },
    { scene: "CardInDialog", ...asItIs },
  ])(
    "keeps its title and a detail next to the buttons, and says what is cut: $scene, $name",
    async ({ scene, css, hasFailed }) => {
      const problems: string[] = []
      // Next to each other, because every step waits for the browser to draw.
      await Promise.all(
        Object.values(requests).map(async (request) => {
          const page = await open(scene, "no-preference", problems, request)
          const approve = page.locator(".linea-approval-approve")
          await page.addStyleTag({ content: css })
          if (hasFailed) {
            await page.route("**/decisions", (route) =>
              route.fulfill({ status: 400, json: {} })
            )
            await page.evaluate(() => {
              window.failNext = true
            })
            await approve.press("Enter")
            await page.locator(".linea-approval-failure").waitFor()
          }
          await approve.waitFor()
          await checkEverySize(page, scene)
        })
      )
      expect(problems.join()).not.toContain("ResizeObserver")
    }
  )

  it.each(["CardOnPage", "QueueOnPage"])(
    "leaves room for a detail above a button that is scrolled into view from below: %s",
    async (scene) => {
      const page = await open(scene, "reduce", [], requests.long)
      const approve = page.locator(".linea-approval-approve")
      await page.setViewportSize({ width: 375, height: 548 })
      await page.route("**/decisions", (route) =>
        route.fulfill({ status: 400, json: {} })
      )
      await page.evaluate(() => {
        window.failNext = true
      })
      await approve.press("Enter")
      await page.locator(".linea-approval-failure").waitFor()
      // No further than needed, as WebKit on Linux does for the focus. Others put the button in the middle.
      await approve.evaluate((button) => {
        button.scrollIntoView({ block: "start" })
      })
      await settle(page)
      const seen = await check(page, scene)
      expect(seen).toMatchObject({ canApprove: true, hasDetail: true })
    }
  )

  it.each(["Conversation", "CardOnPage"])(
    "does not go back and forth, whatever the height: %s",
    async (scene) => {
      const page = await open(scene, "reduce", [], short)
      await page.locator(".linea-approval-approve").focus()
      for (let height = 300; height <= 620; height += 8) {
        await page.setViewportSize({ width: 375, height })
        // At the end of its own box and a little way down the one around it, where a change of size would scroll it back.
        await page.evaluate(() => {
          document.querySelector(".linea-approval-body")?.scrollTo(0, 1_000)
          document.querySelector(".linea-dock")?.scrollTo(0, 6)
        })
        await settle(page)
        // One late update is no harm. Going back and forth never stops.
        const changes = () =>
          page.evaluate(
            () =>
              new Promise<number>((done) => {
                let count = 0
                const observer = new MutationObserver((found) => {
                  count += found.length
                })
                observer.observe(document.body, {
                  childList: true,
                  subtree: true,
                })
                setTimeout(() => done(count), 60)
              })
          )
        await expect.poll(changes, { message: `${height}px` }).toBe(0)
        await check(page, `${height}px`)
      }
    }
  )

  it("leaves one that fits on the message box, with nothing between them", async () => {
    const page = await open("Conversation", "reduce", [], short)
    await page.locator(".linea-approval-approve").waitFor()
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await settle(page)
      const gap = await page.evaluate(() => {
        const box = (selector: string) =>
          document.querySelector(selector)!.getBoundingClientRect()
        return box(".linea-composer").top - box(".linea-approval").bottom
      })
      expect(Math.abs(gap), `${width}x${height}`).toBeLessThan(0.1)
    }
  })

  it("says it in the app's words, and not to screen readers, which have it all", async () => {
    const page = await open("Translated", "reduce", [], requests.long)
    const note = page.getByText("Nach unten scrollen")
    await note.waitFor()
    const body = page.locator(".linea-approval-body")
    await body.evaluate((box) => box.scrollTo(0, 150))
    await page.locator(".linea-approval-bar-title").waitFor()
    const region = page.getByRole("region", {
      name: requests.long.display.title,
    })
    const heard = await region.ariaSnapshot()
    expect(heard).not.toContain("Nach unten scrollen")
    expect(
      await page
        .locator(".linea-approval-bar-title")
        .evaluate((title) => title.closest("[aria-hidden=true]") !== null)
    ).toBe(true)
  })

  it("leaves room for a detail below a description of a few lines", async () => {
    const page = await open("Conversation", "reduce", [], ask(40, 110, 6))
    const detail = page.locator(".linea-approval-details dd").first()
    await detail.waitFor()
    for (const height of [420, 480, 568]) {
      await page.setViewportSize({ width: 320, height })
      await settle(page)
      const isShown = await detail.evaluate((element) => {
        const { left, top } = element.getBoundingClientRect()
        return [top + 3, top + 19].every((y) =>
          element.contains(document.elementFromPoint(left + 2, y))
        )
      })
      expect(isShown, `${height}px`).toBe(true)
    }
  })

  it("brings a focused button into view in a very low box", async () => {
    const page = await open("CardInDialog", "reduce", [], requests.long)
    const approve = page.locator(".linea-approval-approve")
    await approve.waitFor()
    // The box is 40 pixels lower than the page.
    await page.setViewportSize({ width: 667, height: 158 })
    await settle(page)
    await page.locator(".linea-approval-body").scrollIntoViewIfNeeded()
    await approve.focus()
    await settle(page)
    expect((await check(page, "focused")).canApprove).toBe(true)
    const inView = await approve.evaluate((button) => {
      const { top, bottom } = button.getBoundingClientRect()
      return top >= 20 && bottom <= window.innerHeight - 20
    })
    expect(inView).toBe(true)
  })

  it("keeps the title below a fixed header of the app's own", async () => {
    const page = await open("CardOnPage", "reduce", [], requests.long)
    await page.addStyleTag({ content: ":root { --linea-sticky-top: 60px }" })
    await scrollToButtons(page)
    const bar = page.locator(".linea-approval-bar-title")
    const top = async () => (await bar.boundingBox())?.y
    await expect.poll(top).toBeGreaterThanOrEqual(60)
    expect(await top()).toBeLessThan(75)
  })

  it.each(["Conversation", "CardInBox"])(
    "counts a fixed header only at the top of the page: %s",
    async (scene) => {
      const page = await open(scene, "reduce", [], short)
      await page.addStyleTag({
        content: `:root { --linea-sticky-top: 60px }
          #root { box-sizing: border-box; padding-top: 60px }`,
      })
      await page.locator(".linea-approval-approve").waitFor()
      for (const [width, height] of [
        [1280, 800],
        [390, 844],
        [375, 667],
      ] as const) {
        await page.setViewportSize({ width, height })
        await settle(page)
        expect(await look(page), `${width}x${height}`).toEqual({
          canApprove: true,
          hasTitle: true,
          hasDetail: true,
          isCut: false,
          saysSo: false,
        })
      }
    }
  )

  it("keeps the title at the top of the message box, whatever the height of a fixed header", async () => {
    const page = await open("Conversation", "reduce", [], requests.long)
    await page.addStyleTag({ content: ":root { --linea-sticky-top: 60px }" })
    await page.setViewportSize({ width: 375, height: 667 })
    const body = page.locator(".linea-approval-body")
    await body.evaluate((box) => box.scrollTo(0, 150))
    const title = page.locator(".linea-approval-bar-title")
    await title.waitFor()
    await check(page, "scrolled")
    const gap = (await title.boundingBox())!.y - (await body.boundingBox())!.y
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThan(20)
  })

  it.each(["ShadowInBox", "BoxInShadow"])(
    "keeps the title in the box that scrolls, also with a shadow root: %s",
    async (scene) => {
      const page = await open(scene, "reduce", [], requests.long)
      await page.setViewportSize({ width: 375, height: 548 })
      const box = page.locator("#box")
      const approve = page.locator(".linea-approval-approve")
      await approve.waitFor()
      await box.evaluate((element) => {
        const card = element.scrollHeight - 600
        element.scrollTop = card - element.clientHeight
      })
      const title = page.locator(".linea-approval-bar-title")
      await title.waitFor({ timeout: 2_000 })
      const top = (await box.boundingBox())!.y
      const bar = (await title.boundingBox())!.y
      expect(bar).toBeGreaterThanOrEqual(top)
      expect(bar).toBeLessThan(top + 20)
    }
  )

  it("leaves room for the title next to long words in a narrow card", async () => {
    const page = await open("LongWordsOnPage", "reduce", [], requests.long)
    await page.addStyleTag({ content: "main { width: 240px }" })
    await page.setViewportSize({ width: 1280, height: 470 })
    await page.locator(".linea-approval-approve").focus()
    const title = page.locator(".linea-approval-bar-title")
    await title.waitFor()
    expect((await title.boundingBox())!.width).toBeGreaterThan(150)
    await check(page, "narrow")
  })

  it.each([
    ".linea-approval { max-height: 320px; overflow: auto }",
    ".linea-approval-body { max-height: 200px; overflow: auto }",
  ])("says what is cut when the app makes it scroll: %s", async (css) => {
    const page = await open("CardOnPage", "reduce", [], requests.long)
    await page.addStyleTag({ content: css })
    await page.setViewportSize({ width: 375, height: 667 })
    const approve = page.locator(".linea-approval-approve")
    await approve.scrollIntoViewIfNeeded()
    const boxes = await scrollers(page)
    for (const part of [0, 0.5, 1]) {
      await boxes.evaluate((found, to) => {
        for (const box of found)
          if (box !== document.scrollingElement)
            box.scrollTop = to * box.scrollHeight
      }, part)
      await settle(page)
      await check(page, `${part}`)
    }
    expect(await look(page)).toMatchObject({
      canApprove: true,
      isCut: true,
      saysSo: true,
    })
  })

  it.each(["CardOnPage", "QueueOnPage"])(
    "does not move the page for the focus when all of it is in view: %s",
    async (scene) => {
      const page = await open(scene, "reduce", [], short)
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.locator(".linea-approval-approve").waitFor()
      // There is more above and below, and the whole card is in view.
      await page.evaluate(() => scrollTo(0, 260))
      await settle(page)
      for (const part of ["comment", "approve"]) {
        await page.locator(`.linea-approval-${part}`).focus()
        await settle(page)
        expect(await page.evaluate(() => scrollY), part).toBe(260)
      }
    }
  )

  it("puts a value below its label when the text is large", async () => {
    const page = await open("CardOnPage", "reduce", [], short)
    await page.setViewportSize({ width: 320, height: 568 })
    const isBelow = () =>
      page.evaluate(() => {
        const [label, value] = ["dt", "dd"].map((name) =>
          document
            .querySelector(`.linea-approval-details ${name}`)!
            .getBoundingClientRect()
        )
        return value.top >= label.bottom
      })
    await page.locator(".linea-approval-approve").waitFor()
    expect(await isBelow()).toBe(false)
    await page.addStyleTag({ content: "html { font-size: 200% }" })
    await expect.poll(isBelow).toBe(true)
  })

  it("stays below a toolbar of the app's own", async () => {
    const page = await open("CardOnPage", "reduce", [], requests.long)
    await page.evaluate(() => {
      const toolbar = document.createElement("div")
      toolbar.id = "toolbar"
      toolbar.style.cssText =
        "position: fixed; z-index: 1; inset: 0 0 auto; height: 30px"
      document.body.prepend(toolbar)
    })
    await scrollToButtons(page)
    const top = await page.evaluate(
      () => document.elementFromPoint(100, 15)?.id
    )
    expect(top).toBe("toolbar")
  })

  it("shows the title when what is above goes away without a scroll", async () => {
    const page = await open("CardOnPage", "reduce", [], requests.long)
    await page.addStyleTag({ content: "* { overflow-anchor: none }" })
    await page.setViewportSize({ width: 375, height: 548 })
    await page.evaluate(() => {
      const above = document.createElement("div")
      above.id = "above"
      above.style.height = "500px"
      document.querySelector("main")!.prepend(above)
      scrollTo(0, 700)
    })
    await settle(page)
    await page.evaluate(() => document.querySelector("#above")!.remove())
    await page.locator(".linea-approval-bar-title").waitFor({ timeout: 2_000 })
  })

  it("is a plain card without the stylesheet", async () => {
    const page = await open("CardOnPage", "reduce", [], requests.long)
    await page.evaluate(() => {
      for (const style of document.querySelectorAll("style")) style.remove()
    })
    await page.setViewportSize({ width: 375, height: 400 })
    await page.locator(".linea-approval-approve").focus()
    await settle(page)
    expect(await page.locator(".linea-approval-more").count()).toBe(0)
  })
})
