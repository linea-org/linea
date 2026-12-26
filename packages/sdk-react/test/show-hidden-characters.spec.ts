import { describe, expect, it } from "vitest"
import { showHiddenCharacters } from "../src/components/show-hidden-characters.js"

describe("showHiddenCharacters", () => {
  it.each([
    [
      "the England flag",
      "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}",
    ],
    ["a keycap", "1\ufe0f\u20e3"],
    ["a Han variation selector", "\u845b\ufe00"],
    ["a CRLF line break", "one\r\ntwo"],
    ["braille with its blank cell", "\u2813\u280a\u2800\u2801"],
    ["no-break and ideographic spaces", "1\u00a0000\u3000yen"],
  ])("leaves %s as written", (_name, text) => {
    expect(showHiddenCharacters(text)).toBe(text)
  })

  it("shows a bare carriage return as its code", () => {
    expect(showHiddenCharacters("one\rtwo")).toBe("one[U+000D]two")
  })

  it("shows tag characters that do not spell one of the three flags", () => {
    expect(showHiddenCharacters("\u{1f3f4}\u{e0068}\u{e007f}")).toBe(
      "\u{1f3f4}[U+E0068][U+E007F]"
    )
  })
})
