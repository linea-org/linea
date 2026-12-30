import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const files = [
  "README.md",
  "../sdk-react/README.md",
  "../../docs/versioning.md",
]
const month =
  "(January|February|March|April|May|June|July|August|September|October|November|December)"
const date = new RegExp(`\\b(\\d{1,2} ${month}|${month} \\d{1,2})\\b`)

describe("hosted API availability", () => {
  it.each(files)("names no date in %s", (file) => {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
    const dated = text
      .split(/\n>?[ \t]*\n/)
      .map((paragraph) => paragraph.replace(/\n>?[ \t]*/g, " "))
      .filter((paragraph) => /hosted|launch|early.access/i.test(paragraph))
      .filter((paragraph) => date.test(paragraph))

    expect(dated).toEqual([])
  })
})
