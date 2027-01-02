import { screen } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ApprovalCard, ApprovalQueue, ConversationView } from "../src/ui.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequest, conversationId } from "./fixtures.js"
import { renderWithLinea, serveApi } from "./ui-fixtures.js"

const style = document.createElement("style")
style.textContent = readFileSync(
  resolve(import.meta.dirname, "../src/ui/styles.css"),
  "utf8"
)
beforeEach(() => document.head.append(style))
afterEach(() => style.remove())

function movingRules(rules: CSSRuleList, media = ""): string[] {
  return [...rules].flatMap((rule) => {
    if (rule instanceof CSSMediaRule)
      return movingRules(rule.cssRules, rule.conditionText)
    if (rule instanceof CSSStyleRule)
      return /\b(?:animation|transition)/.test(rule.style.cssText)
        ? [media]
        : []
    return "cssRules" in rule
      ? movingRules(rule.cssRules as CSSRuleList, media)
      : []
  })
}

describe("the stylesheet", () => {
  it("moves nothing when the user asks for reduced motion", () => {
    if (!style.sheet) throw new Error("The stylesheet was not read")
    const allowed = "(prefers-reduced-motion: no-preference)"
    expect(movingRules(style.sheet.cssRules)).toEqual([
      allowed,
      allowed,
      allowed,
    ])
  })

  // Text that is placed against something outside a scrolling container does not scroll with it, and makes the page longer.
  it.each([
    {
      name: "ApprovalCard",
      view: (
        <ApprovalCard
          request={approvalRequest("pending")}
          onDecide={() => Promise.resolve()}
        />
      ),
      count: 1,
    },
    { name: "ApprovalQueue", view: <ApprovalQueue />, count: 2 },
    {
      name: "ConversationView",
      view: <ConversationView conversationId={conversationId} />,
      count: 2,
    },
  ])(
    "keeps the hidden text of $name next to what it is about",
    async ({ view, count }) => {
      serveApi()
      renderWithLinea(await authenticatedClient(), view)
      await screen.findByRole("button", { name: "Approve" })
      const hidden = [...document.querySelectorAll(".linea *")].filter(
        (element) => getComputedStyle(element).position === "absolute"
      )
      expect(hidden).toHaveLength(count)
      for (const { parentElement } of hidden) {
        expect(parentElement && getComputedStyle(parentElement).position).toBe(
          "relative"
        )
      }
    }
  )
})
