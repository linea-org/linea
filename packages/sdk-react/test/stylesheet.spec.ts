import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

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
})
